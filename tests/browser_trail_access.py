"""길찾기에서 키보드의 다음 조작과 강제색에서 보이는 칸을 확인한다."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_release_review import ready


class TrailAccess(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def play(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        page.click("#journey")
        page.click("#journey-tab-path")
        return page

    def check_commands(self, page, board):
        custom = board.locator(".tm-code").count()
        prefix = "data-tm" if custom else "data-do"
        undo = board.locator('[data-tm="undo-move"]' if custom else '[data-do="undo"]')
        right = board.locator('[data-move="right"]')
        run = board.locator(f'[{prefix}="run"]')
        right.press("Enter")
        expect(right).to_be_focused()
        expect(board.get_by_role("img", name="1번째, 오른쪽")).to_have_count(1)
        undo.press("Enter")
        expect(board.locator("[data-move]").first).to_be_focused()
        self.assertTrue(page.evaluate("document.hasFocus()"))
        right.focus()
        for count in range(8):
            page.keyboard.press("Enter")
            if count < 7:
                expect(right).to_be_focused()
        expect(run).to_be_focused()
        expect(run).to_be_in_viewport()
        expect(right).to_be_disabled()
        undo.press("Enter")
        expect(undo).to_be_focused()
        expect(right).to_be_enabled()

    def test_keyboard_stays_on_the_pad_or_moves_to_run(self):
        for w, h in [(320, 480), (568, 320), (768, 1024), (1366, 900)]:
            with self.subTest(width=w):
                page = self.play()
                page.set_viewport_size({"width": w, "height": h})
                self.check_commands(page, page.locator(".journey"))
                page.click('[data-do="custom"]')
                page.click('[data-tm="save"]')
                page.click('[data-tm="challenge"]')
                self.check_commands(page, page.locator(".trail-maker"))

    def test_repeat_when_one_space_remains_and_solved_keyboard_path(self):
        page = self.play()
        for _ in range(5):
            page.press('[data-move="right"]', "Enter")
        page.press('[data-do="twice"]', "Enter")
        expect(page.locator("[data-move]").first).to_be_focused()
        undo = page.locator('[data-do="undo"]')
        for _ in range(5):
            undo.press("Enter")
        page.press('[data-move="up"]', "Enter")
        run = page.locator('[data-do="run"]')
        run.press("Enter")
        expect(run).to_have_text("다음 길")
        expect(run).to_be_focused()
        run.press("Enter")
        expect(page.locator(".journey h2")).to_be_focused()

    def test_forced_colors_preserves_map_and_move_feedback(self):
        page = self.play()
        page.emulate_media(forced_colors="active", reduced_motion="reduce")
        self.assertEqual(page.locator(".trail-tile").evaluate_all("""tiles =>
            tiles.filter(tile => parseFloat(getComputedStyle(tile).borderWidth) >= 1).length"""), 12)
        page.press('[data-move="left"]', "Enter")
        page.press('[data-do="hint"]', "Enter")
        expect(page.locator(".trail-code .blocked")).to_have_css("border-top-style", "double")
        expect(page.locator('[data-do="undo"]')).to_have_css("border-top-style", "double")


if __name__ == "__main__":
    unittest.main()
