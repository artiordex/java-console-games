"""돌아가기와 이어 만들기를 반복해도 저장 중인 그림과 길을 잃지 않는다."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_handoff import pause_open
from browser_recovery import fail_once, records
from browser_release_review import ready


class EditorDismiss(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open_editor(self, drawing):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.set_viewport_size({"width": 568, "height": 320})
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        if drawing:
            page.tap("#draw")
            return page, page.locator(".toy-paint[open]")
        page.tap("#journey")
        page.tap("#journey-tab-path")
        page.tap(".journey [data-do=custom]")
        page.tap('.tm-cell[data-cell="2"]')
        return page, page.locator(".trail-maker[open]")

    def test_refusing_to_lose_the_only_copy_of_a_drawing_keeps_it_open(self):
        page, paint = self.open_editor(True)
        before = records(page)
        page.evaluate("""() => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) {
                if (key.startsWith('ludus.toy.paint.draft')) {
                    throw new DOMException('합성 용량 부족', 'QuotaExceededError');
                }
                return set.call(this, key, value);
            };
        }""")
        paint.locator(".paint-board").tap()
        messages = []
        page.on("dialog", lambda dialog: (messages.append(dialog.message), dialog.dismiss()))
        for _ in range(5):
            page.keyboard.press("Escape")
            expect(paint.locator('[data-paint="strokes"] path')).to_have_count(1)
        self.assertEqual(len(messages), 5)
        self.assertEqual(before, records(page))
        paint.locator('[data-paint="save"]').tap()
        expect(paint).to_have_count(0)
        self.assertIn("ink:1", records(page))

    def test_repeated_back_only_opens_and_cancels_the_unsaved_trail_prompt(self):
        page, trail = self.open_editor(False)
        before = records(page)
        for _ in range(4):
            page.keyboard.press("Escape")
            expect(trail.locator('[data-confirm="stay"]')).to_be_focused()
            page.keyboard.press("Escape")
            expect(trail.locator(".tm-confirm")).to_be_hidden()
            expect(trail.locator('[data-tm="save"]')).to_be_enabled()
        self.assertEqual(before, records(page))

    def test_second_tap_on_resume_cannot_move_the_star_and_erase_the_draft(self):
        page, trail = self.open_editor(False)
        page.set_viewport_size({"width": 1024, "height": 768})
        trail.locator('[data-cell="11"]').press("Enter")
        trail.locator('[data-tm="save"]').press("Enter")
        expect(trail.locator('[data-tm="challenge"]')).to_be_enabled()
        before = records(page)
        trail.locator('[data-cell="2"]').press("Enter")
        page.keyboard.press("Escape")
        trail.locator('[data-confirm="later"]').press("Enter")
        expect(trail).to_have_count(0)
        page.locator(".journey [data-do=custom]").press("Enter")
        resume = trail.locator("[data-draft=resume]")
        expect(resume).to_be_visible()
        box = resume.bounding_box()
        point = [round(box[axis] + box[size] / 2) for axis, size in (("x", "width"), ("y", "height"))]
        page.touchscreen.tap(*point)
        page.touchscreen.tap(*point)
        expect(trail.locator(".tm-goal")).to_have_attribute("data-cell", "2")
        page.once("dialog", lambda dialog: dialog.accept())
        page.reload()
        ready(page)
        self.assertEqual(before, records(page))
        for selector in ("#journey", "#journey-tab-path", ".journey [data-do=custom]", "[data-draft=resume]"):
            page.locator(selector).press("Enter")
        expect(trail.locator(".tm-goal")).to_have_attribute("data-cell", "2")

    def test_tab_and_escape_while_saving_keep_the_failed_edit_available_for_retry(self):
        for kind in ("paint", "trail", "save-close"):
            with self.subTest(kind=kind):
                page, editor = self.open_editor(kind == "paint")
                before = records(page)
                if kind == "paint":
                    editor.locator(".paint-board").tap()
                    save = editor.locator('[data-paint="save"]')
                elif kind == "save-close":
                    page.keyboard.press("Escape")
                    save = editor.locator('[data-confirm="save-close"]')
                else:
                    save = editor.locator('[data-tm="save"]')
                pause_open(page)
                fail_once(page)
                save.tap()
                page.wait_for_function('typeof window.resumeOpen === "function"')
                for _ in range(2):
                    page.keyboard.press("Tab")
                    for _ in range(4):
                        page.keyboard.press("Escape")
                    expect(editor).to_be_visible()
                    expect(save).to_be_disabled()
                page.evaluate("resumeOpen()")
                expect(save).to_be_enabled()
                self.assertEqual(before, records(page))
                save.tap()
                if kind == "trail":
                    expect(editor.locator('[data-tm="challenge"]')).to_be_enabled()
                else:
                    expect(editor).to_have_count(0)
                self.assertNotEqual(before, records(page))


if __name__ == "__main__":
    unittest.main(verbosity=2)
