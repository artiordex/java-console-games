"""책장 검색을 닫으면 실제 IndexedDB 커서가 취소되고 다음 검색에 섞이지 않는다."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import LEGACY, album, compact, watch_writes
from browser_dev import local_page
from browser_handoff import pause_open
from browser_release_review import ready, seed_local
from browser_shelf_scale import COUNT, DATABASE, manuscript, resume_cancelled_search
from browser_tale_shelf import open_shelf, shelf, volumes


def observe_cursors(page):
    page.evaluate("""database => {
        const stats = window.shelfCursorStats = {
            phase: 'cancel', cancelTag: 'cancel', closeMode: 'button', closed: false,
            groups: Object.create(null), writes: [],
        };
        const tags = new WeakMap();
        const watched = new WeakSet();
        const group = tag => stats.groups[tag] ??= {
            opens: 0, rows: 0, continues: 0, completed: 0, aborted: 0,
        };
        const factory = IDBFactory.prototype;
        const originalOpen = factory.open;
        factory.open = function(name, ...args) {
            const request = originalOpen.call(this, name, ...args);
            const tag = stats.phase;
            if (name === database) {
                group(tag);
                request.addEventListener('success', () => tags.set(request.result, tag));
            }
            return request;
        };
        const store = IDBObjectStore.prototype;
        const originalCursor = store.openCursor;
        store.openCursor = function(...args) {
            const request = originalCursor.apply(this, args);
            const tx = this.transaction;
            if (tx.db.name !== database || this.name !== 'volumes') return request;
            const tag = tags.get(tx.db) ?? stats.phase;
            const record = group(tag);
            record.opens++;
            if (!watched.has(tx)) {
                watched.add(tx);
                tx.addEventListener('complete', () => record.completed++);
                tx.addEventListener('abort', () => record.aborted++);
            }
            request.addEventListener('success', () => {
                if (!request.result) return;
                record.rows++;
                if (tag === stats.cancelTag && record.rows === 3 && !stats.closed) {
                    stats.closed = true;
                    const dialog = document.querySelector('dialog.tale-shelf[open]');
                    if (stats.closeMode === 'escape') {
                        dialog.dispatchEvent(new KeyboardEvent('keydown', {
                            key: 'Escape', bubbles: true, cancelable: true,
                        }));
                    } else {
                        dialog.querySelector('[data-do="close"]').click();
                    }
                }
            });
            return request;
        };
        const cursor = IDBCursor.prototype;
        const originalContinue = cursor.continue;
        cursor.continue = function(...args) {
            const source = this.source;
            const tx = source.transaction;
            if (tx.db.name === database && source.name === 'volumes') {
                const tag = tags.get(tx.db) ?? stats.phase;
                group(tag).continues++;
            }
            return originalContinue.apply(this, args);
        };
        for (const operation of ['add', 'put', 'delete', 'clear']) {
            const original = store[operation];
            store[operation] = function(...args) {
                if (this.transaction.db.name === database) stats.writes.push([this.name, operation]);
                return original.apply(this, args);
            };
        }
    }""", DATABASE)


def search(page, query):
    box = shelf(page)
    box.locator('[data-shelf="find"]').click()
    box.locator('[data-search-input]').fill(query)
    box.locator('[data-search="submit"]').press("Enter")


class ShelfCancel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, LEGACY, compact(album()))
        page.goto(page.url + "toy/")
        ready(page)
        if page.locator("#help[open]").count():
            page.locator("#help .close").click()
        open_shelf(page)
        expect(shelf(page).locator('.shelf-list p')).to_be_visible()
        original = volumes(page, add_raw=[manuscript(key) for key in range(1, COUNT + 1)])
        self.assertEqual(len(original), COUNT)
        shelf(page).locator('[data-do="close"]').click()
        page.click("#open-tales")
        expect(shelf(page)).to_be_visible()
        expect(shelf(page).locator('[data-volume]')).to_have_count(4)
        return page, original

    def cancel_after_third_row(self, page, original, method):
        observe_cursors(page)
        page.evaluate("method => window.shelfCursorStats.closeMode = method", method)
        search(page, "아침")
        expect(shelf(page)).to_have_count(0)
        page.wait_for_function("window.shelfCursorStats.groups.cancel.completed + window.shelfCursorStats.groups.cancel.aborted > 0")
        stats = page.evaluate("window.shelfCursorStats")
        self.assertTrue(stats["closed"])
        self.assertEqual(stats["groups"]["cancel"]["rows"], 3, stats)
        self.assertEqual(stats["groups"]["cancel"]["aborted"], 1, stats)
        self.assertEqual(stats["writes"], [])
        self.assertEqual(volumes(page), original)

    def test_close_button_stops_a_real_cursor_after_the_third_row(self):
        page, original = self.open()
        watch_writes(page)
        self.cancel_after_third_row(page, original, "button")
        self.assertEqual(page.evaluate("albumWrites"), [])
        page.click("#open-tales")
        search(page, "아침 13호")
        expect(shelf(page).locator('[data-volume]')).to_have_count(1)
        expect(shelf(page).locator('[data-volume]').first).to_have_attribute("data-volume", "13")
        self.assertEqual(volumes(page), original)

    def test_escape_stops_cursor_and_late_open_cannot_replace_the_next_search(self):
        page, original = self.open()
        watch_writes(page)
        observe_cursors(page)
        pause_open(page, DATABASE)
        page.evaluate("window.shelfCursorStats.phase = 'stale'")
        search(page, "아침")
        page.wait_for_function("typeof window.resumeOpen === 'function'")
        page.keyboard.press("Escape")
        expect(shelf(page)).to_have_count(0)

        page.evaluate("window.shelfCursorStats.phase = 'fresh'")
        page.click("#open-tales")
        expect(shelf(page).locator('[data-volume]')).to_have_count(4)
        search(page, "아침 13호")
        expect(shelf(page).locator('[data-volume]')).to_have_count(1)
        expect(shelf(page).locator('[data-volume]').first).to_have_attribute("data-volume", "13")

        self.assertEqual(resume_cancelled_search(page), ["abort", "readonly"])
        expect(shelf(page).locator('[data-volume]')).to_have_count(1)
        expect(shelf(page).locator('[data-volume]').first).to_have_attribute("data-volume", "13")
        stats = page.evaluate("window.shelfCursorStats")
        self.assertEqual(stats["groups"].get("stale", {}).get("opens", 0), 0, stats)
        self.assertEqual(stats["writes"], [])
        self.assertEqual(page.evaluate("albumWrites"), [])
        self.assertEqual(volumes(page), original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
