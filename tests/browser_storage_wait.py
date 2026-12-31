"""실제 다른 탭의 Web Lock 대기 취소와 저장 재시도를 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_book_storage import PREFIX, cover, publish, records as book_records
from browser_dev import local_page
from browser_recovery import records as toy_records
from browser_release_review import full_album, read_local, ready, seed_local


WAIT_MS = 12_000
TOY_LOCK = "ludus.toy.v2"
TOY_KEY = "ludus.toy.v2"
TOY_MARKER = "ludus.toy.v2.store"
BOOK_LOCK = "ludus:books:2:storage"
AUTHOR_KEY = "ludus:learning-v1:learning:edit:data"
AUTHOR_LOCK = "ludus:learning-v1:save:" + AUTHOR_KEY


def hold_lock(page, name):
    page.evaluate(
        """name => {
            window.lockAcquired = false;
            let release;
            window.releaseStorageLock = () => release();
            window.lockRequest = navigator.locks.request(
                name, {mode: 'exclusive'}, async () => {
                    window.lockAcquired = true;
                    await new Promise(resolve => { release = resolve; });
                    window.lockReleased = true;
                },
            ).catch(error => { window.lockError = String(error); });
        }""",
        name,
    )
    page.wait_for_function("window.lockAcquired === true")


def wait_for_queued_lock(page, name):
    page.wait_for_function(
        """async name => {
            const state = await navigator.locks.query();
            return state.pending.some(lock => lock.name === name);
        }""",
        arg=name,
    )


def show_visibility(page, hidden):
    page.evaluate(
        """hidden => {
            Object.defineProperty(document, 'hidden', {configurable: true, value: hidden});
            Object.defineProperty(document, 'visibilityState', {
                configurable: true, value: hidden ? 'hidden' : 'visible',
            });
            document.dispatchEvent(new Event('visibilitychange'));
        }""",
        hidden,
    )


class StorageWaitReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def holder(self, page, base_url, name):
        tab = page.context.new_page()
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.goto(base_url)
        hold_lock(tab, name)
        return tab

    def test_toy_legacy_migration_timeout_keeps_source_and_retries_once(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        base_url = page.url
        page.clock.install()
        source = full_album()
        seed_local(page, TOY_KEY, source)
        holder = self.holder(page, base_url, TOY_LOCK)

        page.goto(base_url + "toy/")
        wait_for_queued_lock(page, TOY_LOCK)
        page.clock.fast_forward(WAIT_MS)
        ready(page)
        expect(page.locator("#retry-save")).to_be_visible()
        self.assertEqual(read_local(page, TOY_KEY), source)
        self.assertIsNone(read_local(page, TOY_MARKER))
        self.assertEqual(toy_records(page), {})

        holder.evaluate("window.releaseStorageLock()")
        self.assertEqual(read_local(page, TOY_KEY), source)
        self.assertEqual(toy_records(page), {})
        self.assertIsNone(read_local(page, TOY_MARKER))

        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        saved = toy_records(page)
        self.assertEqual(saved["header"]["ids"], list(range(101)))
        self.assertEqual(read_local(page, TOY_MARKER), "indexeddb")
        self.assertEqual(read_local(page, TOY_KEY), source)

    def test_acquired_toy_migration_can_finish_after_twelve_seconds(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        base_url = page.url
        page.clock.install()
        seed_local(page, TOY_KEY, full_album())
        page.add_init_script(
            """(() => {
                const transaction = IDBDatabase.prototype.transaction;
                IDBDatabase.prototype.transaction = function (...args) {
                    const tx = transaction.apply(this, args);
                    if (this.name !== 'ludus.toy.v2.books' || args[1] !== 'readwrite' || window.txHeld) {
                        return tx;
                    }
                    tx.addEventListener('complete', event => {
                        event.stopImmediatePropagation();
                        window.txHeld = true;
                        window.releaseHeldTransaction = () => {
                            if (!window.txHeld) return;
                            window.txHeld = false;
                            tx.dispatchEvent(new Event('complete'));
                        };
                    }, {once: true});
                    return tx;
                };
            })()"""
        )
        holder = self.holder(page, base_url, TOY_LOCK)

        page.goto(base_url + "toy/")
        wait_for_queued_lock(page, TOY_LOCK)
        holder.evaluate("window.releaseStorageLock()")
        page.wait_for_function("window.txHeld === true")
        page.clock.fast_forward(WAIT_MS * 2)
        expect(page.locator("#retry-save")).to_be_hidden()
        self.assertEqual(read_local(page, TOY_KEY), full_album())

        page.evaluate("window.releaseHeldTransaction()")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertEqual(read_local(page, TOY_MARKER), "indexeddb")
        self.assertEqual(toy_records(page)["header"]["ids"], list(range(101)))

    def test_book_reading_save_times_out_without_late_write_then_retries(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        base_url = page.url
        page.goto(base_url + "book/")
        book_id = publish(page)
        cover(page).click()
        page.click('[data-to="2"]')
        expect(page.locator("#reading-save-state")).to_have_text("저장됨")
        page.clock.install()
        before = book_records(page)
        holder = self.holder(page, base_url, BOOK_LOCK)

        page.click("#write")
        page.fill("#note", "잠금이 풀리면 다시 저장할게.")
        page.click("#keep")
        wait_for_queued_lock(page, BOOK_LOCK)
        page.clock.fast_forward(WAIT_MS)
        expect(page.locator("#retry-log")).to_be_visible()
        expect(page.locator("#reading-save-state")).to_have_text("저장 실패")
        self.assertEqual(book_records(page), before)

        holder.evaluate("window.releaseStorageLock()")
        self.assertEqual(book_records(page), before)
        page.click("#retry-log")
        expect(page.locator("#reading-save-state")).to_have_text("저장됨")
        after = book_records(page)
        self.assertNotEqual(after, before)
        logs = [
            json.loads(raw)
            for key, raw in after.items()
            if key.startswith(PREFIX + "reading:")
        ]
        self.assertEqual(len(logs), 1)
        self.assertEqual(logs[0]["notes"], {"2": "잠금이 풀리면 다시 저장할게."})
        self.assertIn(PREFIX + "work:" + book_id, after)

    def test_author_visible_wait_expires_and_explicit_retry_keeps_latest_choice(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        base_url = page.url
        page.clock.install()
        before = page.evaluate("key => localStorage.getItem(key)", AUTHOR_KEY)
        holder = self.holder(page, base_url, AUTHOR_LOCK)

        page.click('[data-act="choose"][data-i="2"]')
        wait_for_queued_lock(page, AUTHOR_LOCK)
        page.clock.fast_forward(9_000)
        show_visibility(page, True)
        page.clock.fast_forward(90_000)
        expect(page.locator("#save-label")).to_have_text("저장 중")
        self.assertEqual(page.evaluate("key => localStorage.getItem(key)", AUTHOR_KEY), before)

        show_visibility(page, False)
        page.clock.fast_forward(10_000)
        expect(page.locator("#save-label")).to_have_text("저장 중")
        page.clock.fast_forward(2_000)
        expect(page.locator("#save-label")).to_contain_text("저장 불가")
        expect(page.locator("#save-action")).to_be_enabled()
        self.assertEqual(page.evaluate("key => localStorage.getItem(key)", AUTHOR_KEY), before)

        holder.evaluate("window.releaseStorageLock()")
        self.assertEqual(page.evaluate("key => localStorage.getItem(key)", AUTHOR_KEY), before)
        page.click("#save-action")
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        saved = json.loads(page.evaluate("key => localStorage.getItem(key)", AUTHOR_KEY))
        self.assertEqual(saved["selected"], 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
