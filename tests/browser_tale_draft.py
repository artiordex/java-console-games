"""저장 도중 떠난 동화와 이전에 남은 원고를 탭별 임시 저장소에서 복구한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import album, compact
from browser_dev import local_page
from browser_handoff import guarded, pause_open
from browser_merge import conflict, merge, name_friend
from browser_recovery import fail_once, records, tools
from browser_release_review import ready, seed_local
from browser_tale import close_book, field, make, mine
from browser_tale_shelf import abort_next_write, books, volumes


PREFIX = "ludus.toy.tale.draft.v1:"
TITLE = '<q>비 온 뒤</q> & 달빛'
LINE = "달님, 구름 위에서 다시 만나자!"


def draft(page, slot=1):
    return page.evaluate("key => sessionStorage.getItem(key)", PREFIX + str(slot))


def put_draft(page, slot, raw):
    page.evaluate("([key, value]) => sessionStorage.setItem(key, value)",
                  [PREFIX + str(slot), raw])


def older_copy(slot, title):
    # 로컬 보관본 형식으로 별도의 접속에서 남긴 원문을 합성한다.
    hero = album()["friends"][slot]
    hero["position"] = [53000, 44500]
    hero["tale"] = {
        "version": 1, "title": title,
        "pages": [{"no": 1, "place": "sky", "motion": "rest", "line": "조금 쉬자.", "sign": ""}],
    }
    return compact(hero)


def edit(page):
    mine(page)
    make(page, "edit")


def failed_title(page, text=TITLE):
    fail_once(page)
    field(page, "title").fill(text)
    ready(page)
    expect(page.locator(".journey #retry-save")).to_be_visible()


def hidden(page):
    # 헤드리스 창의 포커스와 페이지 가시성은 별개다. 실제 visibilitychange 처리기를 호출한다.
    page.evaluate("""() => {
        Object.defineProperty(document, "visibilityState", {configurable: true, value: "hidden"});
        Object.defineProperty(document, "hidden", {configurable: true, value: true});
        try {
            document.dispatchEvent(new Event("visibilitychange"));
        } finally {
            delete document.visibilityState;
            delete document.hidden;
        }
    }""")


def history_of_drafts(page):
    page.evaluate("""prefix => {
        window.draftWrites = [];
        const put = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (this === sessionStorage && key.startsWith(prefix)) draftWrites.push([key, value]);
            return put.apply(this, arguments);
        };
    }""", PREFIX)


def reload_owner(page):
    def accept(dialog):
        if dialog.type != "beforeunload":
            dialog.dismiss()
            raise AssertionError(f"예상과 다른 대화상자 {dialog.type}")
        dialog.accept()

    page.on("dialog", accept)
    try:
        page.reload()
    finally:
        page.remove_listener("dialog", accept)
    ready(page)


def banner(page, count):
    expect(page.locator("#pending-tales")).to_have_attribute("data-count", str(count))
    expect(page.locator("#review-drafts")).to_be_visible()
    expect(page.locator("#review-drafts")).to_have_accessible_name(re.compile("저장 못 한 동화"))


def review(page, slot=1):
    page.locator("#review-drafts").press("Enter")
    panel = page.locator("dialog.tale-recovery[open]")
    expect(panel).to_be_visible()
    panel.locator(f'button[data-draft-id="{slot}"]').press("Enter")
    expect(panel.locator('button[data-draft="archive"]')).to_be_enabled()
    return panel


class TaleDraftReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, previous=None):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, "ludus.toy.v2", compact(album()))
        for slot, raw in (previous or {}).items():
            put_draft(page, slot, raw)
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def tab(self, page):
        tab = page.context.new_page()
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        tab.goto(page.url)
        ready(tab)
        return tab

    def assert_volume(self, raw, *, title=TITLE, line=None):
        self.assertIsNotNone(raw)
        expected = album()["friends"][1]
        expected["position"] = [53000, 44500]
        expected["tale"]["title"] = title
        if line is not None:
            expected["tale"]["pages"][0]["line"] = line
        self.assertEqual(json.loads(raw), expected)

    def test_normal_saves_and_visible_events_never_write_session_copies(self):
        page = self.open()
        history_of_drafts(page)
        edit(page)
        field(page, "title").fill(TITLE)
        field(page, "line").fill(LINE)
        close_book(page)
        hidden(page)
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
        self.assertEqual(page.evaluate("window.draftWrites"), [])
        self.assertIsNone(draft(page))
        self.assertFalse(guarded(page))
        expect(page.locator("#pending-tales")).to_be_hidden()
        self.assertEqual(json.loads(records(page)["member:1"])["tale"]["title"], TITLE)

    def test_pending_hidden_and_pagehide_capture_the_latest_input_then_clear_on_commit(self):
        page = self.open()
        edit(page)
        before = records(page)
        history_of_drafts(page)
        pause_open(page)
        field(page, "title").fill(TITLE)
        page.wait_for_function("typeof resumeOpen === 'function'")
        # 눈에 보이는 상태로 전환하는 이벤트 자체는 임시본을 만들지 않는다.
        self.assertEqual(page.evaluate("""() => {
            const before = draftWrites.length;
            document.dispatchEvent(new Event('visibilitychange'));
            return draftWrites.length - before;
        }"""), 0)
        hidden(page)
        self.assert_volume(draft(page))
        field(page, "line").fill(LINE)
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
        self.assert_volume(draft(page), line=LINE)
        self.assertTrue(guarded(page))
        self.assertEqual(records(page), before)
        page.evaluate("resumeOpen()")
        ready(page)
        self.assertFalse(guarded(page))
        self.assertIsNone(draft(page))
        saved = json.loads(records(page)["member:1"])["tale"]
        self.assertEqual(saved["pages"][0]["line"], LINE)
        self.assertEqual(saved["title"], TITLE)

    def test_stalled_visible_save_keeps_a_copy_until_the_original_write_finishes(self):
        page = self.open()
        before = records(page)
        edit(page)
        pause_open(page)
        field(page, "title").fill(TITLE)
        # 저장 지연 자체가 임시본을 만들었는지 먼저 본다. 이탈 이벤트는 보내지 않는다.
        expect(page.locator("#save-status")).to_be_visible()
        self.assert_volume(draft(page))
        self.assertEqual(records(page), before)
        page.evaluate("resumeOpen()")
        ready(page)
        expect(page.locator("#save-status")).to_be_hidden()
        self.assertIsNone(draft(page))
        self.assertEqual(json.loads(records(page)["member:1"])["tale"]["title"], TITLE)

    def test_actual_reload_during_a_pending_write_recovers_both_queued_fields(self):
        page = self.open()
        before = records(page)
        edit(page)
        pause_open(page)
        field(page, "title").fill(TITLE)
        page.wait_for_function("typeof resumeOpen === 'function'")
        field(page, "line").fill(LINE)
        # 끊긴 연결을 재개하지 않고 새 문서에서 확인한다.
        reload_owner(page)
        banner(page, 1)
        self.assert_volume(draft(page), line=LINE)
        self.assertEqual(records(page), before)
        edit(page)
        expect(field(page, "title")).to_have_value("두 그림의 여행")
        close_book(page)
        panel = review(page)
        expect(panel.locator("q")).to_have_count(0)
        page.keyboard.press("Escape")
        expect(panel.locator('[data-draft-id="1"]')).to_be_focused()
        page.keyboard.press("Escape")
        expect(panel).to_have_count(0)
        expect(page.locator("#review-drafts")).to_be_focused()
        self.assert_volume(draft(page), line=LINE)
        self.assertEqual(records(page), before)

    def test_failed_archive_preserves_each_slot_then_retry_adds_only_the_selected_copy(self):
        older = older_copy(2, "둘째 친구의 이야기")
        page = self.open({2: older})
        page.set_viewport_size({"width": 320, "height": 480})
        original = records(page)
        edit(page)
        failed_title(page)
        raw = draft(page)
        self.assert_volume(raw)
        self.assertEqual(records(page), original)
        reload_owner(page)
        banner(page, 2)
        panel = review(page)
        save = panel.locator('button[data-draft="archive"]')
        abort_next_write(page, "add")
        save.click()
        expect(panel.locator('[role="alert"]')).to_contain_text("못")
        expect(save).to_be_enabled()
        expect(save).to_be_focused()
        self.assertEqual(volumes(page), {})
        self.assertEqual(draft(page), raw)
        self.assertEqual(draft(page, 2), older)
        self.assertEqual(records(page), original)
        save.click()
        page.wait_for_function("key => sessionStorage.getItem(key) === null", arg=PREFIX + "1")
        show = panel.locator('[data-draft="shelf"]')
        expect(show).to_be_focused()
        expect(page.locator("#pending-tales")).to_have_attribute("data-count", "1")
        self.assertEqual(list(volumes(page).values()), [raw])
        self.assertEqual(draft(page, 2), older)
        self.assertEqual(records(page), original)
        show.press("Enter")
        books(page).click()
        expect(page.locator(".my-copy h3")).to_have_text(TITLE)
        expect(page.locator(".my-copy q")).to_have_count(0)
        self.assertEqual(records(page), original)
        page.reload()
        ready(page)
        banner(page, 1)

    def test_orange_at_slot_zero_can_archive_its_only_unfinished_story(self):
        page = self.open()
        page.click("#album")
        page.click('[data-album="select"][data-id="0"]')
        ready(page)
        original = records(page)
        mine(page)
        failed_title(page, "귤이의 사라진 그림자")
        raw = draft(page, 0)
        self.assertIsNotNone(raw)
        self.assertEqual(json.loads(raw)["id"], 0)
        self.assertEqual(json.loads(raw)["ink"], [])
        reload_owner(page)
        banner(page, 1)
        panel = review(page, 0)
        panel.locator('[data-draft="archive"]').click()
        expect(panel.locator('[data-draft="shelf"]')).to_be_visible()
        expect(page.locator("#pending-tales")).to_have_attribute("data-count", "0")
        expect(page.locator("#pending-tales")).to_be_hidden()
        self.assertIsNone(draft(page, 0))
        self.assertEqual(list(volumes(page).values()), [raw])
        self.assertEqual(records(page), original)

    def test_newer_text_in_the_same_slot_survives_an_inflight_archive(self):
        earlier = older_copy(1, "책장에 넣을 원고")
        current = older_copy(1, "그 뒤에 쓴 다른 원고")
        page = self.open({1: earlier})
        before = records(page)
        panel = review(page)
        pause_open(page, "ludus.toy.tales.v1")
        panel.locator('[data-draft="archive"]').click()
        page.wait_for_function("typeof resumeOpen === 'function'")
        put_draft(page, 1, current)
        page.keyboard.press("Escape")
        expect(panel).to_be_visible()
        page.evaluate("resumeOpen()")
        expect(panel.locator('[data-draft="shelf"]')).to_be_visible()
        self.assertEqual(draft(page), current)
        self.assertEqual(list(volumes(page).values()), [earlier])
        self.assertEqual(records(page), before)
        page.reload()
        ready(page)
        banner(page, 1)
        expect(review(page).locator("h2")).to_have_text("그 뒤에 쓴 다른 원고")

    def test_when_both_stores_fail_the_text_and_unload_warning_remain_until_retry(self):
        page = self.open()
        original = records(page)
        edit(page)
        page.evaluate("""prefix => {
            const put = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (this === sessionStorage && key.startsWith(prefix))
                    throw new DOMException('합성 임시본 한도', 'QuotaExceededError');
                return put.apply(this, arguments);
            };
        }""", PREFIX)
        failed_title(page)
        expect(page.locator(".journey #warning")).to_contain_text("임시본")
        expect(field(page, "title")).to_have_value(TITLE)
        self.assertTrue(guarded(page))
        self.assertIsNone(draft(page))
        self.assertEqual(records(page), original)
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertFalse(guarded(page))
        self.assertEqual(json.loads(records(page)["member:1"])["tale"]["title"], TITLE)

    def test_successful_retry_clears_only_the_copy_created_by_this_document(self):
        previous = older_copy(2, "다른 친구의 원고")
        page = self.open({2: previous})
        original = records(page)
        edit(page)
        failed_title(page)
        self.assert_volume(draft(page))
        fail_once(page)
        field(page, "line").fill(LINE)
        ready(page)
        self.assert_volume(draft(page), line=LINE)
        self.assertEqual(records(page), original)
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertIsNone(draft(page))
        self.assertEqual(draft(page, 2), previous)
        page.reload()
        ready(page)
        banner(page, 1)
        mine(page)
        expect(page.locator(".my-copy h3")).to_have_text(TITLE)
        expect(page.locator(".my-bubble")).to_have_text(LINE)

    def test_older_unreviewed_tale_survives_a_second_failure_and_successful_retry(self):
        page = self.open()
        edit(page)
        failed_title(page, "지난번에 남긴 판본")
        previous = draft(page)
        self.assert_volume(previous, title="지난번에 남긴 판본")
        reload_owner(page)
        banner(page, 1)
        edit(page)
        failed_title(page)
        self.assertEqual(draft(page), previous)
        hidden(page)
        self.assertEqual(draft(page), previous)
        page.click("#retry-save")
        ready(page)
        self.assertEqual(draft(page), previous)
        page.reload()
        ready(page)
        self.assertEqual(json.loads(records(page)["member:1"])["tale"]["title"], TITLE)
        banner(page, 1)
        self.assertEqual(draft(page), previous)

    def test_damaged_future_and_wrong_number_copies_are_never_silently_replaced(self):
        page = self.open()
        future = json.loads(older_copy(1, "새 판본"))
        future["tale"]["version"] = 2
        for number, raw in enumerate(("{", compact(future), older_copy(2, "다른 번호"))):
            with self.subTest(case=number):
                put_draft(page, 1, raw)
                page.reload()
                ready(page)
                self.assertEqual(draft(page), raw)
                edit(page)
                failed_title(page, f"다시 쓴 동화 {number}")
                self.assertEqual(draft(page), raw)
                page.click("#retry-save")
                ready(page)
                self.assertEqual(draft(page), raw)
                close_book(page)

    def test_conflict_cancel_preserves_local_copy_and_explicit_discard_keeps_the_winner(self):
        page = self.open()
        other = self.tab(page)
        edit(page)
        field(page, "title").fill("먼저 저장한 친구")
        ready(page)
        winner = records(page)
        edit(other)
        field(other, "title").fill(TITLE)
        conflict(other)
        self.assert_volume(draft(other))
        other.click("#merge-changes")
        expect(other.locator("#merge-changes")).to_be_enabled()
        other.click("#save-cancel")
        self.assert_volume(draft(other))
        self.assertEqual(records(other), winner)
        conflict(other)
        with other.expect_navigation():
            other.click("#discard-changes")
        ready(other)
        self.assertIsNone(draft(other))
        expect(other.locator("#pending-tales")).to_be_hidden()
        self.assertEqual(records(page), winner)

    def test_successful_merge_clears_only_the_losing_tabs_temporary_copy(self):
        original = older_copy(1, "다른 창의 임시본")
        page = self.open({1: original})
        stale = self.tab(page)
        self.assertIsNone(draft(stale))
        name_friend(page, "밤구름별")
        winner = records(page)
        edit(stale)
        field(stale, "title").fill(TITLE)
        conflict(stale)
        self.assert_volume(draft(stale))
        self.assertEqual(records(stale), winner)
        combined = merge(stale)
        self.assertIsNone(draft(stale))
        self.assertEqual(draft(page), original)
        hero = json.loads(combined["member:1"])
        self.assertEqual(hero["name"], "밤구름별")
        self.assertEqual(hero["tale"]["title"], TITLE)
        self.assertEqual(combined["ink:1"], winner["ink:1"])
        self.assertEqual(combined["companion:1"], winner["companion:1"])

    def test_rescuing_the_story_alone_keeps_other_changes_guarded_without_duplicate_drafts(self):
        page = self.open()
        other = self.tab(page)
        name_friend(page, "햇살구름")
        winner = records(page)
        edit(other)
        field(other, "title").fill(TITLE)
        close_book(other)
        other.locator("#friend").press("ArrowRight")
        conflict(other, available=False)
        raw = draft(other)
        self.assert_volume(raw)
        abort_next_write(other, "add")
        other.click("#rescue-tale")
        expect(other.locator("#save-feedback")).to_contain_text("못")
        self.assertEqual(draft(other), raw)
        self.assertEqual(volumes(other), {})
        other.click("#rescue-tale")
        expect(other.locator("#rescue-tale")).to_be_hidden()
        expect(other.locator("#save-feedback")).to_contain_text("책장")
        self.assertEqual(list(volumes(other).values()), [raw])
        self.assertTrue(guarded(other))
        hidden(other)
        self.assertIsNone(draft(other))
        self.assertEqual(records(other), winner)
        reload_owner(other)
        expect(other.locator("#pending-tales")).to_be_hidden()
        self.assertEqual(list(volumes(other).values()), [raw])

    def test_guest_never_reads_the_draft_or_keeps_the_recovery_dialog_in_the_dom(self):
        secret = "말하지 않은 이야기"
        previous = older_copy(1, secret)
        page = self.open({1: previous})
        banner(page, 1)
        panel = review(page)
        page.keyboard.press("Escape")
        expect(panel.locator('[data-draft-id="1"]')).to_be_focused()
        page.keyboard.press("Escape")
        expect(page.locator(".tale-recovery")).to_have_count(0)
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#pending-tales")).to_be_hidden()
        expect(page.locator("#review-drafts")).to_be_hidden()
        self.assertNotIn(secret, page.locator("body").inner_html())
        page.add_init_script("""if (location.hash === '#visit') {
            window.draftAccess = [];
            for (const op of ["getItem", "setItem", "removeItem"]) {
                const original = Storage.prototype[op];
                Storage.prototype[op] = function(key, ...args) {
                    if (this === sessionStorage && key.startsWith('ludus.toy.tale.draft.')) {
                        draftAccess.push([op, key]);
                    }
                    return original.call(this, key, ...args);
                };
            }
        }""")
        page.reload()
        ready(page)
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#pending-tales")).to_be_hidden()
        expect(page.locator(".tale-recovery")).to_have_count(0)
        self.assertEqual(page.evaluate("window.draftAccess"), [])
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)
        banner(page, 1)
        self.assertEqual(draft(page), previous)


if __name__ == "__main__":
    unittest.main(verbosity=2)
