"""임시 Chromium에서 마지막에 뺀 동화의 확인·취소·복구와 경합을 검증한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, tools
from browser_release_review import ready
from browser_tale import close_book, field, make, mine
from browser_tale_shelf import (
    abort_next_write,
    archive,
    books,
    confirm_remove,
    open_shelf,
    request_remove,
    shelf,
    volumes,
)


def removed(page):
    return page.evaluate(
        """async () => {
            const db = await new Promise((resolve, reject) => {
                const request = indexedDB.open('ludus.toy.tales.v1');
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            try {
                const tx = db.transaction('removed', 'readonly');
                const store = tx.objectStore('removed');
                const keys = store.getAllKeys(), values = store.getAll();
                await new Promise((resolve, reject) => {
                    tx.oncomplete = resolve;
                    tx.onabort = () => reject(tx.error);
                });
                return Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]]));
            } finally {
                db.close();
            }
        }"""
    )


class TaleUndoReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        page.click("#draw")
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Space"):
            page.keyboard.press(key)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        ready(page)
        self.page = page

    def other_tab(self):
        tab = self.page.context.new_page()
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        tab.goto(self.page.url)
        ready(tab)
        return tab

    def archive_one(self, title):
        mine(self.page)
        field(self.page, "line").fill("친구와 함께 만든 원고")
        archive(self.page, title)
        return volumes(self.page)

    def test_retry_tap_cannot_confirm_removal_or_replace_the_only_recovery_copy(self):
        page = self.page
        page.set_viewport_size({"width": 480, "height": 320})
        self.archive_one("지운 판본")
        make(page, "shelf")
        books(page).first.press("Enter")
        request_remove(page)
        confirm_remove(page)
        box = shelf(page)
        expect(box.locator("[data-restore-review]")).to_be_visible()
        backup = removed(page)
        self.assertEqual(len(backup), 1)
        box.locator("[data-do=close]").press("Enter")
        make(page, "edit")
        archive(page, "작은 구슬")
        original = volumes(page)
        self.assertEqual(len(original), 1)
        make(page, "edit")
        fail_once(page)
        field(page, "title").fill("새 제목")
        retry = page.locator("#retry-save")
        expect(retry).to_be_visible()
        page.locator("[data-make=read]").press("Enter")
        page.locator("[data-make=shelf]").press("Enter")
        books(page).first.press("Enter")
        box.locator(".shelf-remove").press("Enter")
        expect(box.locator("[data-shelf=cancel]")).to_be_focused()

        # The notice and the destructive confirmation can share a screen
        # position. Keep two touches inside the input guard on slow machines.
        page.evaluate("performance.now = () => 700")
        x, y = retry.evaluate("""b => {
          const r = b.getBoundingClientRect();
          return [r.x + r.width * 0.65, r.y + r.height / 2];
        }""")
        page.touchscreen.tap(x, y)
        expect(retry).to_be_hidden()
        ready(page)
        page.touchscreen.tap(x, y)
        expect(box.locator("[data-shelf=remove]")).to_be_enabled()
        self.assertEqual(volumes(page), original)
        self.assertEqual(removed(page), backup)
        box.locator("[data-shelf=cancel]").press("Enter")
        expect(box.locator(".shelf-remove")).to_be_visible()
        self.assertEqual(volumes(page), original)
        self.assertEqual(removed(page), backup)

    def test_last_removed_tale_survives_reload_and_cancel_before_restore(self):
        page = self.page
        mine(page)
        field(page, "line").fill("다시 책장에 돌아올 원고")
        archive(page, "돌아올 동화")
        original = volumes(page)
        self.assertEqual(len(original), 1)

        make(page, "shelf")
        box = shelf(page)
        books(page).click()
        request_remove(page)
        expect(box.locator(".shelf-ask p:not([role])")).to_contain_text("마지막 한 권")
        confirm_remove(page)
        expect(books(page)).to_have_count(0)
        expect(box.locator("[data-restore-review]")).to_be_visible()
        self.assertEqual(volumes(page), {})
        self.assertEqual(len(removed(page)), 1)

        page.reload()
        ready(page)
        mine(page)
        make(page, "shelf")
        box = shelf(page)
        expect(box.locator("[data-restore-review]")).to_contain_text("동화 확인")
        expect(box.locator(".shelf-recovery")).to_contain_text("돌아올 동화")

        box.locator("[data-restore-review]").press("Enter")
        expect(box.locator('[data-restore="cancel"]')).to_be_focused()
        page.keyboard.press("Escape")
        expect(box.locator("[data-restore-review]")).to_be_focused()
        self.assertEqual(volumes(page), {})
        self.assertEqual(len(removed(page)), 1)

        box.locator("[data-restore-review]").press("Enter")
        box.locator('[data-restore="cancel"]').press("Enter")
        expect(box.locator("[data-restore-review]")).to_be_focused()
        box.locator("[data-restore-review]").press("Enter")
        box.locator('[data-restore="confirm"]').press("Enter")
        expect(books(page)).to_have_count(1)
        expect(books(page)).to_contain_text("돌아올 동화")
        self.assertEqual(volumes(page), original)
        self.assertEqual(removed(page), {})

    def test_restore_transaction_failure_keeps_both_source_and_recovery_copy(self):
        page = self.page
        original = self.archive_one("실패 뒤에도 돌아올 동화")
        make(page, "shelf")
        books(page).click()
        request_remove(page)
        confirm_remove(page)
        expect(shelf(page).locator("[data-restore-review]")).to_be_visible()
        self.assertEqual(volumes(page), {})
        backup = removed(page)
        self.assertEqual(len(backup), 1)

        shelf(page).locator("[data-restore-review]").click()
        abort_next_write(page, "add")
        shelf(page).locator('[data-restore="confirm"]').click()
        expect(shelf(page).locator('[role="alert"]')).to_be_visible()
        self.assertEqual(volumes(page), {})
        self.assertEqual(removed(page), backup)

        shelf(page).locator('[data-restore="confirm"]').click()
        expect(books(page)).to_have_count(1)
        self.assertEqual(volumes(page), original)
        self.assertEqual(removed(page), {})

    def test_unknown_or_multiple_recovery_records_block_replacement(self):
        page = self.page
        mine(page)
        field(page, "line").fill("앞에 꽂힌 책")
        archive(page, "먼저 꽂은 동화")
        make(page, "new")
        field(page, "line").fill("아직 남아 있는 책")
        archive(page, "나중에 꽂은 동화")
        all_volumes = volumes(page)

        make(page, "shelf")
        books(page).first.click()
        request_remove(page)
        confirm_remove(page)
        remaining = volumes(page)
        expect(shelf(page).locator("[data-restore-review]")).to_be_visible()
        backup = removed(page)
        (token,) = backup.keys()
        future = {**backup[token], "edition": 2}
        page.evaluate(
            """async ([key, value]) => {
                const db = await new Promise((resolve, reject) => {
                    const request = indexedDB.open('ludus.toy.tales.v1');
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => reject(request.error);
                });
                try {
                    const tx = db.transaction('removed', 'readwrite');
                    tx.objectStore('removed').put(value, Number(key));
                    await new Promise((resolve, reject) => {
                        tx.oncomplete = resolve;
                        tx.onabort = () => reject(tx.error);
                    });
                } finally { db.close(); }
            }""",
            [str(token), future],
        )
        future_backup = removed(page)
        shelf(page).locator('[data-do="close"]').click()
        make(page, "shelf")
        expect(shelf(page).locator(".shelf-recovery-note")).to_contain_text("원문은 그대로")
        books(page).click()
        request_remove(page)
        confirm_remove(page)
        expect(shelf(page).locator("[role=alert]")).to_contain_text("복구본을 확인할 수 없어")
        self.assertEqual(volumes(page), remaining)
        self.assertEqual(removed(page), future_backup)

        shelf(page).locator('[data-do="close"]').click()
        make(page, "shelf")
        page.evaluate(
            """async () => {
                const db = await new Promise((resolve, reject) => {
                    const request = indexedDB.open('ludus.toy.tales.v1');
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => reject(request.error);
                });
                try {
                    const tx = db.transaction('removed', 'readwrite');
                    tx.objectStore('removed').add({ key: 700, raw: '{unsupported'});
                    await new Promise((resolve, reject) => {
                        tx.oncomplete = resolve;
                        tx.onabort = () => reject(tx.error);
                    });
                } finally { db.close(); }
            }"""
        )
        shelf(page).locator('[data-volume]').click()
        request_remove(page)
        confirm_remove(page)
        expect(shelf(page).locator("[role=alert]")).to_contain_text("복구본을 확인할 수 없어")
        self.assertEqual(volumes(page), remaining)
        self.assertEqual(len(removed(page)), 2)
        self.assertEqual(len(all_volumes), 2)

    def test_key_collision_keeps_both_the_existing_value_and_recovery_copy(self):
        page = self.page
        mine(page)
        field(page, "line").fill("키를 비워 두는 첫 책")
        archive(page, "키 충돌 전 첫 동화")
        make(page, "new")
        field(page, "line").fill("키 충돌 전 두 번째 책")
        archive(page, "키 충돌 전 두 번째 동화")
        make(page, "shelf")
        books(page).first.click()
        request_remove(page)
        confirm_remove(page)
        backup = removed(page)
        (token,) = backup.keys()
        removed_key = backup[token]["key"]
        conflict_raw = '{"future":"occupied-key"}'
        page.evaluate(
            """async ([key, raw]) => {
                const db = await new Promise((resolve, reject) => {
                    const request = indexedDB.open('ludus.toy.tales.v1');
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => reject(request.error);
                });
                try {
                    const tx = db.transaction('volumes', 'readwrite');
                    tx.objectStore('volumes').put(raw, key);
                    await new Promise((resolve, reject) => {
                        tx.oncomplete = resolve;
                        tx.onabort = () => reject(tx.error);
                    });
                } finally { db.close(); }
            }""",
            [removed_key, conflict_raw],
        )
        shelf(page).locator('[data-do="close"]').click()
        make(page, "shelf")
        current = volumes(page)
        shelf(page).locator("[data-restore-review]").click()
        shelf(page).locator('[data-restore="confirm"]').click()
        expect(shelf(page).locator("[role=alert]")).to_contain_text("같은 책 번호에 다른 동화")
        self.assertEqual(volumes(page), current)
        self.assertEqual(removed(page), backup)

        shelf(page).locator('[data-shelf="list"]').click()
        books(page).click()
        request_remove(page)
        confirm_remove(page)
        expect(shelf(page).locator("[role=alert]")).to_contain_text("기존 책과 복구본은 그대로")
        self.assertEqual(volumes(page), current)
        self.assertEqual(removed(page), backup)

    def test_stale_restore_cannot_take_the_other_tabs_new_last_removed_tale(self):
        page = self.page
        mine(page)
        field(page, "line").fill("첫 번째 원고")
        archive(page, "첫 번째 동화")
        make(page, "new")
        field(page, "line").fill("두 번째 원고")
        archive(page, "두 번째 동화")
        self.assertEqual(len(volumes(page)), 2)

        stale = self.other_tab()
        open_shelf(stale)
        make(page, "shelf")
        books(page).first.click()
        request_remove(page)
        confirm_remove(page)
        box = shelf(page)
        box.locator("[data-restore-review]").click()

        books(stale).last.click()
        request_remove(stale)
        confirm_remove(stale)
        expect(shelf(stale).locator("[data-restore-review]")).to_be_visible()
        box.locator('[data-restore="confirm"]').click()
        expect(box.locator('[role="alert"]')).to_contain_text("다른 창에서 마지막 복구본이 바뀌었어")
        self.assertEqual(volumes(page), {})
        self.assertEqual(len(removed(page)), 1)

        box.locator('[data-restore="cancel"]').click()
        expect(box.locator(".shelf-recovery")).to_contain_text("첫 번째 동화")
        box.locator("[data-restore-review]").click()
        box.locator('[data-restore="confirm"]').click()
        expect(books(page)).to_have_count(1)
        expect(books(page)).to_contain_text("첫 번째 동화")
        self.assertEqual(len(volumes(page)), 1)

    def test_guest_cannot_open_owner_recovery_card(self):
        page = self.page
        self.archive_one("손님에게 숨길 복구본")
        make(page, "shelf")
        books(page).click()
        request_remove(page)
        confirm_remove(page)
        expect(shelf(page).locator("[data-restore-review]")).to_be_visible()
        shelf(page).locator('[data-do="close"]').click()
        expect(shelf(page)).to_have_count(0)
        close_book(page)

        tools(page)
        page.click("#lend")
        expect(page.locator("#open-tales")).to_be_hidden()
        page.evaluate("document.querySelector('#open-tales').click()")
        expect(shelf(page)).to_have_count(0)
        self.assertEqual(len(removed(page)), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
