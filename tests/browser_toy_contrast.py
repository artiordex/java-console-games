"""고대비 모드에서는 아이의 그림을 보존하고 조작 선은 시스템 색을 쓴다."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_release_review import add_friend, ready


class ToyContrast(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def test_navigation_follows_the_system_foreground_in_both_palettes(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.set_viewport_size({"width": 320, "height": 480})
        page.goto(page.url + "toy/")
        ready(page)
        add_friend(page)
        ready(page)

        def drawing():
            return page.locator("#friend svg path").evaluate_all("""paths =>
              paths.map(p => [getComputedStyle(p).fill, getComputedStyle(p).stroke])""")

        initial = drawing()
        self.assertTrue(initial)

        def check(selector):
            button = page.locator(selector)
            expect(button).to_be_visible()
            colors = button.evaluate("""b => {
              const path = b.querySelector('path');
              return [getComputedStyle(b).color, getComputedStyle(path).stroke];
            }""")
            self.assertEqual(colors[0], colors[1], selector)

        for theme in ("dark", "light"):
            with self.subTest(theme=theme):
                page.emulate_media(forced_colors="active", color_scheme=theme, reduced_motion="reduce")
                self.assertEqual(drawing(), initial)
                for selector in ("#guide", "#sound", "#turn"):
                    check(selector)
                page.click("#care")
                check("#cancel-care")
                page.click("#cancel-care")
                page.click("#album")
                for action in ("close", "prev", "next"):
                    check(f"[data-album={action}]")
                page.click("[data-album=close]")
                page.click("#journey")
                check(".journey-bar [data-do=close]")
                page.locator("[data-do=read-shelf]").press("Enter")
                check(".tale-shelf [data-do=close]")
                page.locator(".tale-shelf [data-do=close]").press("Enter")
                expect(page.locator(".tale-shelf")).to_have_count(0)
                page.get_by_role("button", name="내 책 닫기").press("Enter")
                expect(page.locator("dialog.journey[open]")).to_have_count(0)
                page.click("#guide")
                check("#help .close")
                page.click("#help .close")


if __name__ == "__main__":
    unittest.main()
