"""낙서책의 실제 IndexedDB, 충돌, 복원, 빌려주기 및 키보드 탐색을 검증한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page, toy_decoder
from browser_release_review import add_friend, full_album, ready, rename, seed_local


def records(page, damage_key=None):
    return page.evaluate("""async key => {
        const req = indexedDB.open('ludus.toy.v2.books');
        const db = await new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        const tx = db.transaction('book', key ? 'readwrite' : 'readonly');
        const book = tx.objectStore('book');
        if (key) book.put('damaged', key);
        const keys = book.getAllKeys(), data = book.getAll();
        await new Promise((resolve, reject) => {
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error);
        });
        db.close();
        return Object.fromEntries(keys.result.map((k,i) => [k,data.result[i]]));
    }""", damage_key)


def fail_once(page):
    page.evaluate("""() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function(value, key) {
            if (key === 'header') {
                IDBObjectStore.prototype.put = put;
                throw new DOMException('합성 한도 초과', 'QuotaExceededError');
            }
            return put.apply(this, arguments);
        };
    }""")


def tools(page):
    page.click("#guide")
    if not page.locator("#owner-tools[open]").count():
        page.click("#owner-tools summary")


def remove(page, number):
    page.click("#album")
    page.click(f'[data-album="remove"][data-id="{number}"]')
    page.click('[data-album="confirm"]')
    ready(page)


class Recovery(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, seed=None):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if seed:
            seed_local(page, "ludus.toy.v2", seed)
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def test_overlapping_writers_commit_exactly_one_complete_friend(self):
        # 각자 같은 판본을 읽은 저장 핸들이 서로 다른 그림과 이름을 함께 쓴다.
        # 첫 쓰기와 기존 그림의 교체 모두 한 트랜잭션의 결과만 남아야 한다.
        page = self.enterContext(local_page(self.browser, "learning"))
        decoder = toy_decoder(page, page.url)
        results = page.evaluate("""async decoder => {
            const {openPersistentBook, change, readPersistedFamily, encodeFamily} =
                await import(decoder);
            const reports = [];
            let prior;
            for (let round = 0; round < 12; ++round) {
                const issues = Array.from({length: 8}, () => []);
                const books = await Promise.all(issues.map(log => openPersistentBook(
                    () => localStorage, () => indexedDB, issue => log.push(issue))));
                const candidates = books.map(({initial}, writer) => {
                    if (prior && encodeFamily(initial) !== prior) throw Error("stale read");
                    const ink = [{color: "#438ec4", width: 8,
                        points: [{x: 50 + writer, y: 90 + round}, {x: 260, y: 230}]}];
                    const drawn = change(initial, {type: round ? "draw" : "add", ink});
                    return change(drawn, {type: "name", name: "별" + round + "호" + writer});
                });
                const saved = await Promise.all(books.map((book, i) => book.save(candidates[i])));
                const winner = saved.indexOf(true);
                if (winner < 0) throw Error("no committed writer: " + JSON.stringify(issues));
                prior = encodeFamily(candidates[winner]);
                const stored = await readPersistedFamily(() => indexedDB);
                const conflicts = issues.filter((log, i) =>
                    !saved[i] && log.length === 1 && log[0] === "conflict").length;
                reports.push([saved.filter(Boolean).length, conflicts, encodeFamily(stored) === prior]);
            }
            return reports;
        }""", decoder)
        self.assertEqual(results, [[1, 7, True]] * 12)

    def test_guest_does_not_write_or_reveal_names(self):
        page = self.open(full_album())
        actual = records(page)
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#draw")).to_be_hidden()
        expect(page.locator("#album")).to_be_hidden()
        expect(page.locator("#pals button")).to_have_count(0)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        page.tap("#care")
        page.tap('[data-care="play"]')
        page.tap("#journey")
        expect(page.locator('[data-do="rename"]')).to_have_count(0)
        page.tap('.journey-bar [data-mode="story"]')
        page.tap('[data-choice="7"]')
        page.tap('[data-choice="15"]')
        expect(page.locator("body")).not_to_contain_text("별조각")
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_count(0)
        self.assertEqual(actual, records(page))
        page.add_init_script("""
            if (location.hash === '#visit') {
                window.opens = 0;
                IDBFactory.prototype.open = () => { ++opens; throw Error('test'); };
            }
        """)
        page.reload()
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#friend")).to_have_attribute("data-id", "0")
        self.assertEqual(page.evaluate("opens"), 0)
        page.click("#return-owner")
        page.keyboard.press("Escape")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#friend")).to_have_attribute("data-id", "100")
        self.assertEqual(actual, records(page))

    def test_paint_close_cannot_steal_the_next_keyboard_action(self):
        page = self.open()
        page.click("#draw")
        page.locator("[data-paint=hamster]").click()
        # 저장 직후 친구를 고른다. close 알림은 open 속성 변경보다 늦게 도착한다.
        page.evaluate("""() => {
            const paint = document.querySelector('.toy-paint');
            const observer = new MutationObserver(() => {
                if (paint.open) return;
                observer.disconnect();
                document.querySelector('#friend').focus();
                window.choseFriend = true;
            });
            observer.observe(paint, { attributes: true, attributeFilter: ['open'] });
        }""")
        page.click("[data-paint=save]")
        page.wait_for_function("window.choseFriend")
        expect(page.locator(".toy-paint")).to_have_count(0)
        expect(page.locator("#friend")).to_be_focused()
        page.keyboard.press("Shift+Enter")
        expect(page.locator("#step-editor[open]")).to_be_visible()
        expect(page.locator(".toy-paint")).to_have_count(0)

    def test_reopen_in_the_same_turn_has_one_paint_title_and_one_draft(self):
        page = self.open()
        page.click("#draw")
        page.locator("[data-paint=hamster]").click()
        count = page.evaluate("""() => {
            document.querySelector('[data-paint=close]').click();
            document.querySelector('#draw').click();
            return document.querySelectorAll('#toy-paint-title').length;
        }""")
        self.assertEqual(count, 1)
        expect(page.locator("[data-paint=resume]")).to_be_focused()
        page.keyboard.press("Enter")
        expect(page.locator("[data-paint=save]")).to_be_enabled()
        page.click("[data-paint=save]")
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        self.assertEqual(len([k for k in records(page) if k.startswith("ink:")]), 2)

    def test_dance_by_keyboard_and_touch_previews_before_committing(self):
        page = self.open()
        add_friend(page)
        before = records(page)
        page.set_viewport_size({"width": 320, "height": 568})
        page.locator("#friend").focus()
        page.keyboard.press("Shift+Enter")
        expect(page.locator('[data-step="play"]')).to_be_disabled()
        page.keyboard.press("ArrowRight")
        page.keyboard.press("ArrowUp")
        page.tap('[data-step="repeat"]')
        expect(page.locator(".step-sequence")).to_have_text("→↑→↑")
        page.keyboard.press("Backspace")
        expect(page.locator(".step-sequence")).to_have_text("→↑→")
        self.assertTrue(page.locator("#step-editor").evaluate("d=>d.scrollWidth<=d.clientWidth"))
        page.keyboard.press("Escape")
        expect(page.locator("#friend")).to_be_focused()
        self.assertEqual(records(page), before)
        page.set_viewport_size({"width": 568, "height": 320})
        page.tap("#guide")
        page.tap("#compose")
        self.assertTrue(page.locator("#step-editor").evaluate("d=>d.scrollWidth<=d.clientWidth"))
        page.tap('[data-step="right"]')
        page.tap('[data-step="up"]')
        page.tap('[data-step="repeat"]')
        page.tap('[data-step="play"]')
        expect(page.locator("#keep")).to_be_focused()
        self.assertEqual(records(page), before)
        fail_once(page)
        page.click("#keep")
        expect(page.locator("#retry-save")).to_be_visible()
        expect(page.locator("#words")).not_to_contain_text("기억했어!")
        self.assertEqual(records(page), before)
        page.click("#retry-save")
        ready(page)
        page.reload()
        ready(page)
        result = records(page)
        dance = json.loads(result["member:1"])["dance"]
        self.assertEqual(len(dance), (4 * 320 // 40 + 1) * 3)
        self.assertEqual(dance[-3:-1], [16000, -16000])
        self.assertEqual(result["ink:1"], before["ink:1"])

    def test_deleted_friend_survives_reload_slot_reuse_and_restore_failure(self):
        page = self.open()
        add_friend(page)
        page.click("#journey")
        rename(page, "밤하늘")
        page.click('.journey-bar [data-mode="story"]')
        page.click('[data-choice="7"]')
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_count(0)
        original = records(page)
        remove(page, 1)
        self.assertIn("last-removed", records(page))
        page.reload()
        add_friend(page)
        before = records(page)
        tools(page)
        page.click("#restore-last")
        expect(page.locator("#save-detail")).to_contain_text("밤하늘")
        fail_once(page)
        page.click("#restore-confirm")
        expect(page.locator("#retry-save")).to_be_visible()
        self.assertEqual(before, records(page))
        page.click("#retry-save")
        page.click("#restore-confirm")
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        page.reload()
        ready(page)
        after = records(page)
        self.assertNotIn("last-removed", after)
        self.assertEqual(before["member:1"], after["member:1"])
        self.assertEqual(original["ink:1"], after["ink:2"])
        for key in ("dance", "name", "care", "progress"):
            self.assertEqual(json.loads(original["member:1"])[key], json.loads(after["member:2"])[key])

    def test_immediate_undo_can_retry_without_a_second_recovery_copy(self):
        page = self.open()
        add_friend(page)
        remove(page, 1)
        fail_once(page)
        page.click("#undo-remove")
        expect(page.locator("#retry-save")).to_be_visible()
        self.assertIn("last-removed", records(page))
        page.click("#retry-save")
        ready(page)
        data = records(page)
        self.assertNotIn("last-removed", data)
        self.assertIn("ink:1", data)

    def test_failed_deletion_cannot_free_the_slot(self):
        page = self.open()
        add_friend(page)
        before = records(page)
        fail_once(page)
        remove(page, 1)
        expect(page.locator('[data-album="confirm"]')).to_have_text("다시 지우기")
        self.assertEqual(before, records(page))
        page.click('[data-album="cancel"]')
        page.click('[data-album="close"]')
        add_friend(page)
        data = records(page)
        self.assertEqual(data["header"]["ids"], [0,1,2])
        self.assertEqual(data["member:1"], before["member:1"])

    def test_same_hamster_in_same_slot_is_a_different_friend(self):
        page = self.open()
        add_friend(page)
        page.click("#album")
        page.click('[data-album="edit"][data-id="1"]')
        page.locator(".paint-board").focus()
        page.keyboard.press(" ")
        page.keyboard.press("ArrowRight")
        page.keyboard.press(" ")
        page.keyboard.press("Escape")
        expect(page.locator(".toy-paint")).to_have_count(0)
        other = page.context.new_page()
        other.goto(page.url)
        ready(other)
        before = records(other)
        remove(other, 1)
        page.reload()
        ready(page)
        tools(page)
        expect(page.locator("#orphan-drafts button")).to_have_text("1번에 그리던 그림 열기")
        add_friend(other)
        current = records(other)
        other.close()
        self.assertEqual(current["ink:1"], before["ink:1"])
        self.assertNotEqual(current["header"]["origins"][1], before["header"]["origins"][1])
        page.reload()
        page.click("#album")
        page.click('[data-album="edit"][data-id="1"]')
        expect(page.locator('[data-paint="resume"]')).to_have_text("새 친구로 이어 그리기")
        page.click('[data-paint="resume"]')
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        result = records(page)
        self.assertEqual(result["ink:1"], current["ink:1"])
        self.assertNotEqual(result["ink:1"], result["ink:2"])

    def test_no_tab_storage_warns_before_losing_an_unsaved_drawing(self):
        page = self.open()
        page.evaluate("""() => {
            const original = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (this === sessionStorage) throw new DOMException('test', 'QuotaExceededError');
                return original.apply(this, arguments);
            };
        }""")
        page.click("#draw")
        page.click('[data-paint="hamster"]')
        expect(page.locator(".paint-status")).to_contain_text("보관할 수 없어")
        guarded = """() => !window.dispatchEvent(new Event('beforeunload', {cancelable: true}))"""
        self.assertTrue(page.evaluate(guarded))
        fail_once(page)
        page.click('[data-paint="save"]')
        expect(page.locator(".toy-paint #warning")).to_be_visible()
        self.assertTrue(page.evaluate(guarded))
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        self.assertFalse(page.evaluate(guarded))

    def test_conflict_discard_does_not_resurrect_the_discarded_draft(self):
        page = self.open()
        page.click("#draw")
        page.click('[data-paint="hamster"]')
        other = page.context.new_page()
        other.goto(page.url)
        add_friend(other)
        other.close()
        page.click('[data-paint="save"]')
        page.click("#discard-changes")
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        page.click("#draw")
        expect(page.locator('[data-paint="draft-choice"]')).to_be_hidden()

    def test_failed_restore_cannot_switch_owner_of_an_open_journey(self):
        page = self.open()
        add_friend(page)
        add_friend(page)
        remove(page, 1)
        tools(page)
        page.click("#restore-last")
        fail_once(page)
        page.click("#restore-confirm")
        expect(page.locator("#retry-save")).to_be_visible()
        page.keyboard.press("Escape")
        page.click("#journey")
        expect(page.locator("#retry-save")).to_be_hidden()
        rename(page, "소라")
        page.keyboard.press("Escape")
        data = records(page)
        self.assertEqual(json.loads(data["member:2"])["name"], "소라")
        self.assertIn("last-removed", data)

    def test_damaged_member_with_unchanged_revision_is_never_replaced(self):
        for key in ["ink:1", "member:1"]:
            with self.subTest(key=key):
                page = self.open()
                add_friend(page)
                before = records(page, key)
                page.click("#care")
                page.click('[data-care="snack"]')
                expect(page.locator("#warning")).to_contain_text("읽지 못")
                self.assertEqual(records(page), before)
                page.reload()
                expect(page.locator("#warning")).to_contain_text("읽지 못")
                self.assertEqual(records(page), before)

    def test_new_drawing_in_a_stale_window_can_be_saved_as_a_copy(self):
        page = self.open()
        page.click("#draw")
        page.click('[data-paint="hamster"]')
        other = page.context.new_page()
        errors = []
        other.on("pageerror", lambda error: errors.append(str(error)))
        other.goto(page.url)
        add_friend(other)
        other.click("#journey")
        rename(other, "먼저")
        before = records(other)
        other.close()
        self.assertEqual(errors, [])
        page.click('[data-paint="save"]')
        expect(page.locator("#rescue-changes")).to_be_visible()
        page.click("#rescue-changes")
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        ready(page)
        after = records(page)
        self.assertEqual(before["member:1"], after["member:1"])
        self.assertEqual(before["ink:1"], after["ink:1"])
        self.assertIn("ink:2", after)
        page.click("#draw")
        expect(page.locator('[data-paint="draft-choice"]')).to_be_hidden()

    def test_damaged_active_drawing_opens_only_the_intact_friends_read_only(self):
        page = self.open(full_album())
        before = records(page, "ink:100")
        page.reload()
        expect(page.locator("#warning")).to_contain_text("99마리")
        expect(page.locator("#draw")).to_be_hidden()
        page.click("#album")
        expect(page.locator('[data-album="edit"]').first).to_be_hidden()
        expect(page.locator('[data-album="remove"]').first).to_be_hidden()
        page.click('[data-album="select"][data-id="3"]')
        page.click("#journey")
        expect(page.locator('[data-do="rename"]')).to_have_count(0)
        page.click('.journey-bar [data-mode="story"]')
        page.click('[data-choice="4"]')
        page.keyboard.press("Escape")
        page.click("#care")
        page.click('[data-care="snack"]')
        self.assertEqual(records(page), before)

    def test_failed_add_reopens_editor_and_saves_only_once(self):
        page = self.open()
        page.click("#draw")
        page.click('[data-paint="hamster"]')
        fail_once(page)
        page.click('[data-paint="save"]')
        expect(page.locator(".toy-paint #warning")).to_be_visible()
        self.assertEqual(records(page), {})
        page.keyboard.press("Escape")
        expect(page.locator("#retry-save")).to_have_text("그림 다시 열기")
        page.click("#retry-save")
        page.click('[data-paint="resume"]')
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        self.assertEqual(records(page)["header"]["ids"], [0,1])

    def test_album_search_keyboard_touch_and_narrow_views(self):
        page = self.open(full_album())
        for width, height in [(320,568), (568,320), (768,1024)]:
            page.set_viewport_size({"width":width, "height":height})
            page.tap("#album")
            page.tap('[data-album="find"]')
            field = page.locator(".album-search input")
            expect(field).to_be_focused()
            field.fill("안보여")
            expect(page.locator(".album-search [role=status]")).to_contain_text("못 찾았어")
            field.fill("조각")
            expect(page.locator("[data-match]")).to_have_count(1)
            self.assertTrue(page.locator(".album-search").evaluate("d=>d.scrollWidth<=d.clientWidth"))
            page.keyboard.press("Escape")
            expect(page.locator('[data-album="find"]')).to_be_focused()
            page.keyboard.press("Enter")
            field.fill("6번")
            page.keyboard.press("Enter")
            expect(page.locator('[data-album="select"][data-id="6"]')).to_be_focused()
            page.keyboard.press("Enter")
            expect(page.locator("#friend")).to_have_attribute("data-id", "6")
            ready(page)
            page.tap("#album")
            page.tap('[data-album="find"]')
            field.fill("100")
            page.tap("[data-match='100']")
            page.tap('[data-album="select"][data-id="100"]')
            ready(page)
            expect(page.locator("#friend")).to_have_attribute("data-id", "100")


if __name__ == "__main__":
    unittest.main(verbosity=2)
