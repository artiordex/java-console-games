"""친구첩의 마지막 그림 원본을 새로고침·경합·복구 뒤에도 안전하게 되돌린다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, remove, tools
from browser_release_review import full_album, ready, seed_local


def open_page(testcase, seed=None):
    page = testcase.enterContext(local_page(testcase.browser, "learning", has_touch=True))
    page.emulate_media(reduced_motion="reduce")
    if seed is not None:
        seed_local(page, "ludus.toy.v2", seed)
    page.goto(page.url + "toy/")
    ready(page)
    expect(page.locator("#warning")).to_be_hidden()
    return page


def edit_friend(page, number=100):
    page.click("#album")
    album = page.locator("dialog.toy-album[open]")
    action = album.locator(f'[data-album="edit"][data-id="{number}"]')
    expect(action).to_be_visible()
    action.click()
    paint = page.locator("dialog.toy-paint[open]")
    expect(paint).to_be_visible()
    return paint


def draw_mark(page, paint, color="주황", start=0.18):
    paint.get_by_role("button", name=color, exact=True).click()
    paint.get_by_role("button", name="가는 선", exact=True).click()
    box = paint.locator(".paint-board").bounding_box()
    assert box
    points = [(start, 0.74), (start + 0.19, 0.25), (start + 0.39, 0.65)]
    page.mouse.move(box["x"] + box["width"] * points[0][0], box["y"] + box["height"] * points[0][1])
    page.mouse.down()
    for x, y in points[1:]:
        page.mouse.move(box["x"] + box["width"] * x, box["y"] + box["height"] * y, steps=5)
    page.mouse.up()


def fail_last_ink_once(page):
    page.evaluate("""() => {
        const original = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function(value, key) {
            if (this.transaction.db.name === 'ludus.toy.v2.books' &&
                this.name === 'book' && key === 'last-ink') {
                IDBObjectStore.prototype.put = original;
                throw new DOMException('합성 그림 복구 기록 한도', 'QuotaExceededError');
            }
            return original.apply(this, arguments);
        };
    }""")


def drawing_record(snapshot):
    return json.loads(snapshot["last-ink"])


class PreviousDrawing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, seed=None):
        return open_page(self, seed)

    def other_tab(self, page):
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

    def test_full_album_previous_drawing_survives_reload_and_flips_on_restore(self):
        page = self.open(full_album())
        original = records(page)
        self.assertEqual(original["header"]["ids"], list(range(101)))
        old_ink = original["ink:100"]

        paint = edit_friend(page)
        draw_mark(page, paint)
        expect(paint.locator('[data-paint="strokes"] path')).to_have_count(2)
        paint.locator('[data-paint="save"]').click()
        ready(page)
        changed = records(page)
        self.assertEqual(changed["header"]["ids"], list(range(101)))
        self.assertNotEqual(changed["ink:100"], old_ink)
        revision = drawing_record(changed)
        self.assertEqual(revision["version"], 1)
        self.assertEqual(revision["id"], 100)
        self.assertEqual(revision["origin"], changed["header"]["origins"][100])
        self.assertEqual(revision["before"], old_ink)
        self.assertEqual(revision["after"], changed["ink:100"])

        # The live book must provide the previous drawing before any reload.
        paint = edit_friend(page)
        previous = paint.locator('[data-paint="previous"]')
        expect(previous).to_be_visible()
        expect(previous).to_be_enabled()
        paint.locator('[data-paint="close"]').click()

        page.reload()
        ready(page)
        paint = edit_friend(page)
        previous = paint.locator('[data-paint="previous"]')
        expect(previous).to_be_visible()
        previous.click()
        expect(paint.locator('[data-paint="strokes"] path')).to_have_count(1)
        expect(paint.locator(".paint-status")).to_contain_text("저장 전 그림")
        # Previewing does not write the database until the child presses finish.
        self.assertEqual(records(page), changed)
        paint.locator('[data-paint="save"]').click()
        ready(page)

        restored = records(page)
        self.assertEqual(restored["header"]["ids"], list(range(101)))
        self.assertEqual(restored["ink:100"], old_ink)
        reversed_revision = drawing_record(restored)
        self.assertEqual(reversed_revision["id"], 100)
        self.assertEqual(reversed_revision["origin"], restored["header"]["origins"][100])
        self.assertEqual(reversed_revision["before"], changed["ink:100"])
        self.assertEqual(reversed_revision["after"], old_ink)

    def test_care_and_selection_keep_history_and_next_real_edit_replaces_it(self):
        page = self.open(full_album())
        paint = edit_friend(page)
        draw_mark(page, paint)
        paint.locator('[data-paint="save"]').click()
        ready(page)
        first = records(page)
        first_history = first["last-ink"]

        page.click("#care")
        page.click('[data-care="snack"]')
        ready(page)
        page.click("#album")
        page.locator('dialog.toy-album[open] [data-album="select"][data-id="99"]').click()
        ready(page)
        after_unrelated = records(page)
        self.assertEqual(after_unrelated["last-ink"], first_history)

        paint = edit_friend(page)
        prior_ink = after_unrelated["ink:100"]
        draw_mark(page, paint, color="초록", start=0.32)
        paint.locator('[data-paint="save"]').click()
        ready(page)
        second = records(page)
        self.assertNotEqual(second["ink:100"], prior_ink)
        revision = drawing_record(second)
        self.assertEqual(revision["id"], 100)
        self.assertEqual(revision["before"], prior_ink)
        self.assertEqual(revision["after"], second["ink:100"])

    def test_removing_and_restoring_another_friend_keeps_drawing_history_separate(self):
        page = self.open(full_album())
        paint = edit_friend(page)
        draw_mark(page, paint)
        paint.locator('[data-paint="save"]').click()
        ready(page)
        committed = records(page)
        history = committed["last-ink"]

        # Friend 99 shares the visible page with friend 100 but is not the
        # drawing revision's target.
        remove(page, 99)
        removed = records(page)
        self.assertIn("last-removed", removed)
        self.assertEqual(removed["last-ink"], history)

        tools(page)
        page.click("#restore-last")
        page.click("#restore-confirm")
        ready(page)
        restored = records(page)
        self.assertNotIn("last-removed", restored)
        self.assertEqual(restored["header"]["ids"], list(range(101)))
        self.assertEqual(restored["last-ink"], history)

    def test_reused_slot_never_offers_the_previous_friends_picture(self):
        page = self.open(full_album())
        old = records(page)
        old_origin = old["header"]["origins"][100]
        paint = edit_friend(page)
        draw_mark(page, paint)
        paint.locator('[data-paint="save"]').click()
        ready(page)
        self.assertIn("last-ink", records(page))

        remove(page, 100)
        after_remove = records(page)
        self.assertNotIn("last-ink", after_remove)
        self.assertIn("last-removed", after_remove)

        page.click("#draw")
        paint = page.locator("dialog.toy-paint[open]")
        paint.locator('[data-paint="hamster"]').click()
        paint.locator('[data-paint="save"]').click()
        ready(page)
        reused = records(page)
        self.assertEqual(reused["header"]["ids"], list(range(101)))
        self.assertNotEqual(reused["header"]["origins"][100], old_origin)
        self.assertNotIn("last-ink", reused)

        paint = edit_friend(page)
        expect(paint.locator('[data-paint="previous"]')).to_be_hidden()

    def test_last_ink_transaction_failure_keeps_original_and_retry_saves_once(self):
        page = self.open(full_album())
        before = records(page)
        paint = edit_friend(page)
        draw_mark(page, paint)
        fail_last_ink_once(page)
        paint.locator('[data-paint="save"]').click()
        expect(paint).to_be_visible()
        self.assertEqual(records(page), before)

        paint.locator('[data-paint="save"]').click()
        ready(page)
        saved = records(page)
        self.assertNotEqual(saved["ink:100"], before["ink:100"])
        self.assertEqual(drawing_record(saved)["before"], before["ink:100"])
        self.assertEqual(drawing_record(saved)["after"], saved["ink:100"])

    def test_stale_tab_cannot_restore_over_a_newer_drawing_revision(self):
        page = self.open(full_album())
        paint = edit_friend(page)
        draw_mark(page, paint)
        paint.locator('[data-paint="save"]').click()
        ready(page)

        stale = self.other_tab(page)
        first_editor = edit_friend(page)
        stale_editor = edit_friend(stale)
        expect(stale_editor.locator('[data-paint="previous"]')).to_be_visible()
        draw_mark(page, first_editor, color="초록", start=0.29)
        first_editor.locator('[data-paint="save"]').click()
        ready(page)
        winner = records(page)

        stale_editor.locator('[data-paint="previous"]').click()
        stale_editor.locator('[data-paint="save"]').click()
        expect(stale_editor).to_be_visible()
        self.assertEqual(records(stale), winner)
        self.assertEqual(records(page), winner)


if __name__ == "__main__":
    unittest.main(verbosity=2)
