"""저장소 연결이 끊긴 뒤에도 아이의 그림과 동화가 한 번만 저장되는지 확인한다."""

import json
import os
import time
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import LEGACY, MARKER, album, compact
from browser_dev import local_page
from browser_handoff import ALBUM, guarded
from browser_recovery import records
from browser_release_review import read_local, ready, seed_local
from browser_tale import field, make, mine
from browser_tale_draft import LINE, TITLE, draft, edit
from browser_tale_shelf import volumes


SHELF = "ludus.toy.tales.v1"
WAIT_MS = 12_000


def intercept(database=ALBUM, *, hold="success", first=1):
    # 실제 요청·연결을 사용하고 첫 성공 알림이나 거래 완료 알림만 붙잡는다.
    # 검사용 records(), volumes()는 버전 지정 없이 연결하므로 계측에 섞이지 않는다.
    return """(() => {
        const name = %s, hold = %s, first = %d;
        const state = window.openProbe = {issued: 0, closed: [], transactions: []};
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (database, ...args) {
            const request = open.call(this, database, ...args);
            if (database !== name || !args.length) return request;
            const serial = ++state.issued;
            function delay(target, event) {
                event.stopImmediatePropagation();
                window.deliver = () => {
                    delete window.deliver;
                    target.dispatchEvent(new Event(event.type));
                };
            }
            request.addEventListener('success', event => {
                const db = request.result;
                const transaction = db.transaction.bind(db);
                const close = db.close.bind(db);
                db.close = () => { state.closed.push(serial); close(); };
                db.transaction = function (stores, mode, ...opts) {
                    state.transactions.push([serial, mode]);
                    const tx = transaction(stores, mode, ...opts);
                    if (serial === first && hold === 'complete') {
                        tx.addEventListener('complete', e => delay(tx, e), {once:true});
                    }
                    return tx;
                };
                if (serial === first && hold === 'success') delay(request, event);
            }, {once:true});
            return request;
        };
    })()""" % (json.dumps(database), json.dumps(hold), first)


def on_next_load(page, *, first=1):
    page.evaluate("sessionStorage.setItem('hold-next-open','yes')")
    page.add_init_script("""if (location.pathname === '/toy/' && sessionStorage.getItem('hold-next-open')) {
        sessionStorage.removeItem('hold-next-open');
        %s;
    }""" % intercept(first=first))


def waiting(page):
    page.wait_for_function("typeof window.deliver === 'function'")
    return page.evaluate("window.openProbe")


def deliver(page):
    page.evaluate("window.deliver()")


def visibility(page, hidden):
    page.evaluate("""hidden => {
        Object.defineProperty(document, 'hidden', {configurable:true, value:hidden});
        Object.defineProperty(document, 'visibilityState', {
            configurable:true, value:hidden ? 'hidden' : 'visible'
        });
        document.dispatchEvent(new Event('visibilitychange'));
    }""", hidden)


class StoreStall(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, real=False, migration=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if not real:
            page.clock.install()
        seed_local(page, LEGACY, compact(album()))
        if migration:
            on_next_load(page, first=2)
        page.goto(page.url + "toy/", wait_until="commit")
        if not migration:
            ready(page)
        return page

    def late(self, page, *, serial=1):
        # 12초가 지난 연결을 뒤늦게 넘겨도 이 연결로는 읽기조차 시작하지 않는다.
        before = waiting(page)
        self.assertNotIn(serial, before["closed"])
        deliver(page)
        page.wait_for_function("n => openProbe.closed.includes(n)", arg=serial)
        after = page.evaluate("window.openProbe")
        self.assertEqual(after["closed"].count(serial), 1)
        self.assertEqual(after["transactions"], before["transactions"])
        self.assertEqual(after["issued"], before["issued"])
        self.assertFalse([tx for tx in after["transactions"] if tx[0] == serial])

    def test_first_read_timeout_shows_a_read_only_book_until_explicit_reopen(self):
        page = self.open()
        # 예전 문자열과 다른 최신판을 만든다. 실패 시 낡은 문자열로 돌아가면 안 된다.
        edit(page)
        field(page, "title").fill(TITLE)
        ready(page)
        before = records(page)
        on_next_load(page)
        page.reload(wait_until="commit")
        self.assertEqual(waiting(page)["issued"], 1)
        page.clock.fast_forward(WAIT_MS - 1000)
        expect(page.locator("#opening")).to_be_visible()
        expect(page.locator("main")).to_be_hidden()
        page.clock.fast_forward(1100)
        ready(page)
        expect(page.locator("#opening")).to_be_hidden()
        expect(page.locator("#warning")).to_be_visible()
        expect(page.locator("#draw")).to_be_hidden()
        expect(page.locator("#reopen-book")).to_be_enabled()
        self.assertEqual(records(page), before)
        self.assertEqual(read_local(page, LEGACY), compact(album()))
        self.assertEqual(read_local(page, MARKER), "indexeddb")
        self.late(page)
        expect(page.locator("#warning")).to_be_visible()
        self.assertEqual(records(page), before)
        page.click("#reopen-book")
        with page.expect_navigation():
            page.click("#discard-changes")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        expect(page.locator("#draw")).to_be_visible()
        self.assertEqual(records(page), before)
        mine(page)
        expect(page.locator(".my-copy h3")).to_have_text(TITLE)

    def test_migration_timeout_preserves_the_only_local_copy_and_allows_retry(self):
        page = self.open(migration=True)
        self.assertEqual(waiting(page)["transactions"], [[1, "readonly"]])
        page.clock.fast_forward(WAIT_MS + 100)
        ready(page)
        expect(page.locator("#retry-save")).to_be_enabled()
        self.assertEqual(read_local(page, LEGACY), compact(album()))
        self.assertIsNone(read_local(page, MARKER))
        self.assertEqual(records(page), {})
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        committed = records(page)
        self.assertEqual(committed["header"]["ids"], [0, 1, 2])
        self.assertEqual(read_local(page, MARKER), "indexeddb")
        self.late(page, serial=2)
        self.assertEqual(records(page), committed)
        self.assertEqual(read_local(page, LEGACY), compact(album()))

    def test_real_timeout_drains_the_whole_typing_queue_and_retry_commits_once(self):
        page = self.open(real=True)
        before = records(page)
        edit(page)
        page.evaluate(intercept())
        started = time.monotonic()
        field(page, "title").fill("달")
        waiting(page)
        expect(page.locator("#save-status")).to_be_visible()
        self.assertEqual(json.loads(draft(page))["tale"]["title"], "달")
        self.assertTrue(guarded(page))
        field(page, "title").fill(TITLE)
        field(page, "line").fill("달님")
        field(page, "line").fill(LINE)
        expect(page.locator(".journey #retry-save")).to_be_visible(timeout=15_000)
        self.assertGreaterEqual(time.monotonic() - started, WAIT_MS / 1000 - 0.05)
        ready(page)
        expect(page.locator("#save-status")).to_be_hidden()
        expect(page.locator("#retry-save")).to_be_enabled()
        self.assertEqual(waiting(page)["issued"], 1)
        self.assertEqual(records(page), before)
        # 이탈 경고도 임시본을 만들 수 있어, 그 전에 최신 원고가 남았는지 확인한다.
        saved = json.loads(draft(page))["tale"]
        self.assertEqual(saved["title"], TITLE)
        self.assertEqual(saved["pages"][0]["line"], LINE)
        self.assertTrue(guarded(page))
        expect(field(page, "title")).to_have_value(TITLE)
        expect(field(page, "line")).to_have_value(LINE)
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertIsNone(draft(page))
        self.assertFalse(guarded(page))
        committed = records(page)
        self.assertEqual(waiting(page)["transactions"], [[2, "readwrite"]])
        self.late(page)
        self.assertEqual(records(page), committed)
        tale = json.loads(committed["member:1"])["tale"]
        self.assertEqual(tale["title"], TITLE)
        self.assertEqual(tale["pages"][0]["line"], LINE)
        self.assertEqual(committed["ink:1"], before["ink:1"])
        self.assertEqual(committed["companion:1"], before["companion:1"])

    def test_background_time_is_free_and_visible_time_restarts_from_zero(self):
        page = self.open()
        before = records(page)
        edit(page)
        page.evaluate(intercept())
        field(page, "title").fill(TITLE)
        waiting(page)
        page.clock.fast_forward(9000)
        visibility(page, True)
        page.clock.fast_forward(90_000)
        expect(page.locator("#album")).to_have_attribute("aria-busy", "true")
        self.assertEqual(json.loads(draft(page))["tale"]["title"], TITLE)
        visibility(page, False)
        page.clock.fast_forward(WAIT_MS - 1000)
        expect(page.locator("#album")).to_have_attribute("aria-busy", "true")
        self.assertEqual(records(page), before)
        deliver(page)
        ready(page)
        self.assertIsNone(draft(page))
        page.clock.fast_forward(WAIT_MS * 2)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertEqual(json.loads(records(page)["member:1"])["tale"]["title"], TITLE)
        self.assertEqual(page.evaluate("openProbe.transactions"), [[1, "readwrite"]])

    def test_returned_page_times_out_again_and_cannot_overwrite_the_other_tab(self):
        page = self.open()
        edit(page)
        page.evaluate(intercept())
        field(page, "title").fill(TITLE)
        waiting(page)
        page.clock.fast_forward(8000)
        visibility(page, True)
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
        peer = page.context.new_page()
        errors = []
        peer.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(peer.close)
        peer.goto(page.url)
        ready(peer)
        edit(peer)
        field(peer, "title").fill("다른 창의 새 동화")
        ready(peer)
        winner = records(peer)
        self.assertEqual(json.loads(winner["member:1"])["tale"]["title"], "다른 창의 새 동화")
        page.clock.fast_forward(60_000)
        page.bring_to_front()
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
        visibility(page, False)
        page.clock.fast_forward(WAIT_MS - 1000)
        expect(page.locator("#album")).to_have_attribute("aria-busy", "true")
        page.clock.fast_forward(1100)
        ready(page)
        expect(page.locator("#retry-save")).to_be_visible()
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_contain_text("다른 창")
        expect(field(page, "title")).to_have_value(TITLE)
        self.assertEqual(json.loads(draft(page))["tale"]["title"], TITLE)
        self.late(page)
        self.assertEqual(records(page), winner)
        self.assertEqual(records(peer), winner)
        self.assertTrue(guarded(page))

    def test_drawing_timeout_holds_the_original_stroke_and_retry_allocates_one_friend(self):
        page = self.open()
        before = records(page)
        page.click("#draw")
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Space"):
            page.keyboard.press(key)
        stroke = page.locator('[data-paint="strokes"] path')
        expect(stroke).to_have_count(1)
        line = stroke.get_attribute("d")
        page.evaluate(intercept())
        save = page.locator('[data-paint="save"]')
        save.click()
        waiting(page)
        page.clock.fast_forward(WAIT_MS + 100)
        ready(page)
        expect(page.locator(".toy-paint #warning")).to_be_visible()
        expect(save).to_be_enabled()
        expect(stroke).to_have_attribute("d", line)
        self.assertEqual(records(page), before)
        save.click()
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "3")
        expect(page.locator(".toy-paint")).to_have_count(0)
        committed = records(page)
        self.assertEqual(committed["header"]["ids"], [0, 1, 2, 3])
        self.assertEqual(len(json.loads(committed["ink:3"])), 1)
        self.assertEqual(committed["member:1"], before["member:1"])
        self.assertEqual(waiting(page)["transactions"], [[2, "readwrite"]])
        self.late(page)
        self.assertEqual(records(page), committed)

    def test_archive_timeout_cannot_append_a_second_copy_after_a_successful_retry(self):
        page = self.open()
        before = records(page)
        mine(page)
        page.evaluate(intercept(SHELF))
        make(page, "archive")
        waiting(page)
        expect(page.locator("[data-make=archive]")).to_be_disabled()
        self.assertTrue(guarded(page))
        page.clock.fast_forward(WAIT_MS + 100)
        expect(page.locator(".my-storage [role=status]")).to_contain_text("못")
        expect(page.locator("[data-make=archive]")).to_be_enabled()
        expect(page.locator("[data-make=new]")).to_have_count(0)
        self.assertEqual(volumes(page), {})
        self.assertFalse(guarded(page))
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        stored = volumes(page)
        self.assertEqual(len(stored), 1)
        self.assertEqual(json.loads(next(iter(stored.values())))["tale"], album()["friends"][1]["tale"])
        self.assertEqual(waiting(page)["transactions"], [[2, "readwrite"]])
        self.late(page)
        self.assertEqual(volumes(page), stored)
        self.assertEqual(records(page), before)

    def test_delayed_commit_acknowledgment_never_times_out_or_invites_a_duplicate(self):
        page = self.open()
        mine(page)
        page.evaluate(intercept(SHELF, hold="complete"))
        make(page, "archive")
        self.assertEqual(waiting(page)["transactions"], [[1, "readwrite"]])
        page.clock.fast_forward(60_000)
        expect(page.locator("[data-make=archive]")).to_be_disabled()
        expect(page.locator("[data-make=new]")).to_have_count(0)
        self.assertTrue(guarded(page))
        stored = volumes(page)
        self.assertEqual(len(stored), 1)
        deliver(page)
        expect(page.locator("[data-make=new]")).to_be_visible()
        self.assertFalse(guarded(page))
        self.assertEqual(page.evaluate("openProbe.issued"), 1)
        self.assertEqual(volumes(page), stored)

    def test_committed_friend_keeps_its_draft_and_guard_until_the_write_is_acknowledged(self):
        page = self.open()
        edit(page)
        page.evaluate(intercept(hold="complete"))
        field(page, "line").fill(LINE)
        self.assertEqual(waiting(page)["transactions"], [[1, "readwrite"]])
        page.clock.fast_forward(60_000)
        expect(page.locator("#album")).to_have_attribute("aria-busy", "true")
        expect(page.locator("#retry-save")).to_be_disabled()
        expect(page.locator("#warning")).to_be_hidden()
        self.assertEqual(json.loads(draft(page))["tale"]["pages"][0]["line"], LINE)
        self.assertTrue(guarded(page))
        # 브라우저는 이미 확정했다. 뒤늦은 완료 알림은 같은 거래를 한 번만 끝내야 한다.
        stored = records(page)
        self.assertEqual(json.loads(stored["member:1"])["tale"]["pages"][0]["line"], LINE)
        deliver(page)
        ready(page)
        self.assertIsNone(draft(page))
        self.assertFalse(guarded(page))
        self.assertEqual(page.evaluate("openProbe.issued"), 1)
        self.assertEqual(records(page), stored)


if __name__ == "__main__":
    unittest.main(verbosity=2)
