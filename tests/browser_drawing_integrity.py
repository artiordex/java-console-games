"""이전 손그림의 판본과 원본을 함께 보존하는지 로컬 Chromium에서 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import album, compact, delete_record, watch_writes
from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import ready, seed_local
from browser_toy_edges import add_line, replace_record


HISTORY = "last-ink"
PREVIOUS = '[data-paint="previous"]'


def open_editor(page, slot=1):
    page.click("#album")
    page.click(f'[data-album="edit"][data-id="{slot}"]')
    expect(page.locator(".paint-board")).to_be_visible()


def finish(page):
    page.click('[data-paint="save"]')
    expect(page.locator(".toy-paint")).to_have_count(0)
    ready(page)


class DrawingIntegrity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, data=None):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, "ludus.toy.v2", compact(data or album()))
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def changed(self, page):
        initial = records(page)
        self.assertNotIn(HISTORY, initial)
        open_editor(page)
        expect(page.locator(PREVIOUS)).to_be_hidden()
        add_line(page)
        finish(page)
        updated = records(page)
        self.assertEqual(json.loads(updated[HISTORY])["before"], initial["ink:1"])
        self.assertEqual(json.loads(updated[HISTORY])["after"], updated["ink:1"])
        return updated

    def test_old_book_and_a_noop_keep_the_previous_drawing_until_an_actual_edit(self):
        page = self.open()
        after = self.changed(page)
        watch_writes(page)
        open_editor(page)
        expect(page.locator(PREVIOUS)).to_be_visible()
        finish(page)
        self.assertEqual(records(page)[HISTORY], after[HISTORY])
        page.click("#turn")
        ready(page)
        page.click("#care")
        page.click('[data-care="hug"]')
        ready(page)
        writes = page.evaluate("albumWrites")
        self.assertFalse([key for _, key in writes if key.startswith("ink:") or key == HISTORY], writes)
        open_editor(page, 2)
        expect(page.locator(PREVIOUS)).to_be_hidden()
        add_line(page)
        finish(page)
        newer = records(page)
        self.assertEqual(json.loads(newer[HISTORY])["before"], after["ink:2"])
        self.assertEqual(newer["ink:1"], after["ink:1"])
        page.reload()
        ready(page)
        open_editor(page)
        expect(page.locator(PREVIOUS)).to_be_hidden()

    def test_foreign_record_is_not_offered_or_lost_on_play(self):
        page = self.open()
        current = self.changed(page)
        history = json.loads(current[HISTORY])
        for patch in [{"version": 7}, {"before": "[1]"}, {"origin": "f" * 32},
                      {"after": current["ink:2"]}, {"id": 2}]:
            with self.subTest(patch=patch):
                raw = compact({**history, **patch})
                replace_record(page, HISTORY, raw)
                page.reload()
                ready(page)
                expect(page.locator("#warning")).to_be_hidden()
                open_editor(page)
                expect(page.locator(PREVIOUS)).to_be_hidden()
                page.keyboard.press("Escape")
                page.click("#turn")
                ready(page)
                updated = records(page)
                self.assertEqual(updated[HISTORY], raw)
                self.assertEqual(updated["ink:1"], current["ink:1"])
        open_editor(page)
        add_line(page)
        page.click('[data-paint="save"]')
        expect(page.locator(".toy-paint #warning")).to_be_visible()
        self.assertEqual(records(page), updated)

    def test_changed_or_missing_recovery_record_during_restore_aborts_the_whole_save(self):
        for missing in (True, False):
            with self.subTest(missing=missing):
                page = self.open()
                current = self.changed(page)
                open_editor(page)
                page.click(PREVIOUS)
                if missing:
                    delete_record(page, HISTORY)
                else:
                    raw = {**json.loads(current[HISTORY]), "before": current["ink:2"]}
                    replace_record(page, HISTORY, compact(raw))
                expected = records(page)
                page.click('[data-paint="save"]')
                expect(page.locator(".toy-paint #warning")).to_be_visible()
                self.assertEqual(records(page), expected)

    def test_large_prior_drawing_is_available_only_after_returning_to_owner(self):
        page = self.open(album(large=True))
        original = records(page)
        open_editor(page)
        page.once("dialog", lambda dialog: dialog.accept())
        page.click('[data-paint="clear"]')
        page.click('[data-paint="hamster"]')
        finish(page)
        changed = records(page)
        tools(page)
        page.click("#lend")
        expect(page.locator(PREVIOUS)).to_have_count(0)
        self.assertNotIn("#7241bf", page.locator("body").inner_html())
        page.reload()
        expect(page.locator("#visitor")).to_be_visible()
        self.assertEqual(records(page), changed)
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        open_editor(page)
        page.tap(PREVIOUS)
        expect(page.locator('[data-paint="strokes"] path')).to_have_count(5)
        self.assertEqual(records(page), changed)
        finish(page)
        page.reload()
        ready(page)
        restored = records(page)
        for key in ("member:1", "ink:1", "companion:1"):
            self.assertEqual(restored[key], original[key], key)
        self.assertEqual(json.loads(restored[HISTORY])["before"], changed["ink:1"])


if __name__ == "__main__":
    unittest.main()
