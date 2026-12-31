"""동화의 동작 순서 편집 창만 실제 Chromium에서 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import compact
from browser_dev import local_page
from browser_recovery import records
from browser_release_review import ready, seed_local
from browser_tale import mine
from browser_tap_play import sample


LIMIT = 6


class TapEditorReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, programmed=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed_local(
            page,
            "ludus.toy.v2",
            compact(sample(empty=not programmed, programmed=programmed)),
        )
        page.goto(page.url + "toy/")
        ready(page)
        mine(page)
        if programmed:
            page.locator("[data-make=edit]").click()
        return page

    def editor(self, page):
        trigger = page.locator("[data-make=taps]")
        expect(trigger).to_be_visible()
        trigger.press("Enter")
        panel = page.locator("dialog.tap-editor[open]")
        expect(panel).to_be_visible()
        return panel

    def saved_page(self, page):
        return json.loads(records(page)["member:1"])["tale"]["pages"][0]

    def test_six_slots_repeat_undo_and_save_preserve_focus_on_small_screen(self):
        page = self.open()
        page.set_viewport_size({"width": 320, "height": 480})
        trigger = page.locator("[data-make=taps]")
        before = records(page)
        panel = self.editor(page)
        expect(panel.locator("[data-tap-index]")).to_have_count(LIMIT)
        expect(panel.locator("[data-tap-index][data-motion]")).to_have_count(0)
        expect(panel.locator("[data-tap=actor]")).to_be_disabled()
        self.assertEqual(records(page), before)

        for action in ("spin", "rest", "hop", "dance"):
            panel.locator(f"[data-tap={action}]").press("Enter")
        expect(panel.locator('[data-tap-index="0"]')).to_have_attribute("data-motion", "spin")
        expect(panel.locator('[data-tap-index="3"]')).to_have_attribute("data-motion", "dance")
        panel.locator("[data-tap=repeat]").click()
        expect(panel.locator("[data-tap-index][data-motion]")).to_have_count(6)
        expect(panel.locator('[data-tap-index="4"]')).to_have_attribute("data-motion", "hop")
        expect(panel.locator('[data-tap-index="5"]')).to_have_attribute("data-motion", "dance")
        for action in ("hop", "spin", "dance", "rest"):
            expect(panel.locator(f"[data-tap={action}]")).to_be_disabled()
        expect(panel.locator("[data-tap=repeat]")).to_be_disabled()
        expect(panel.locator("[data-tap-index][aria-current=step]")).to_have_count(0)
        expect(panel.locator(".tap-motion-icon")).to_have_count(10)

        panel.locator("[data-tap=save]").press("Enter")
        expect(panel).to_have_count(0)
        ready(page)
        trigger = page.locator("[data-make=taps]")
        expect(trigger).to_be_focused()
        box = trigger.bounding_box()
        self.assertIsNotNone(box)
        self.assertGreaterEqual(box["y"], 0)
        self.assertLess(box["y"], 480)
        self.assertEqual(
            self.saved_page(page).get("taps"),
            ["spin", "rest", "hop", "dance", "hop", "dance"],
        )

    def test_preview_advances_from_either_control_wraps_and_clear_saves_undefined(self):
        page = self.open(programmed=True)
        panel = self.editor(page)
        expect(panel.locator("[data-tap-index][data-motion]")).to_have_count(6)
        panel.locator("[data-tap=clear]").click()
        expect(panel.locator("[data-tap-index][data-motion]")).to_have_count(0)
        for action in ("hop", "spin", "rest"):
            panel.locator(f"[data-tap={action}]").click()
        actor = panel.locator("[data-tap=actor]")
        expect(actor).to_be_enabled()

        panel.locator("[data-tap=try]").click()
        expect(panel.locator('[data-tap-index="0"]')).to_have_attribute("aria-current", "step")
        self.assertIn("다음 동작 2 / 3칸 보기", actor.get_attribute("aria-label"))
        actor.click()
        expect(panel.locator('[data-tap-index="1"]')).to_have_attribute("aria-current", "step")
        actor.press("Enter")
        expect(panel.locator('[data-tap-index="2"]')).to_have_attribute("aria-current", "step")
        actor.press("Space")
        expect(panel.locator('[data-tap-index="0"]')).to_have_attribute("aria-current", "step")
        self.assertIn("다음 동작 2 / 3칸 보기", actor.get_attribute("aria-label"))

        panel.locator("[data-tap=save]").press("Enter")
        expect(panel).to_have_count(0)
        ready(page)
        self.assertEqual(self.saved_page(page).get("taps"), ["hop", "spin", "rest"])

        panel = self.editor(page)
        actor = panel.locator("[data-tap=actor]")
        panel.locator("[data-tap=undo]").click()
        expect(panel.locator('[data-tap-index="2"]')).to_have_count(1)
        expect(panel.locator('[data-tap-index="2"]')).not_to_have_attribute("data-motion", "rest")
        panel.locator("[data-tap=clear]").click()
        expect(panel.locator("[data-tap-index][data-motion]")).to_have_count(0)
        expect(actor).to_be_disabled()
        before = records(page)
        panel.locator("[data-tap=save]").press("Enter")
        expect(panel).to_have_count(0)
        ready(page)
        self.assertEqual(self.saved_page(page).get("taps"), None)
        # An empty optional sequence is removed, not stored as an empty array.
        current = records(page)
        self.assertNotEqual(current["member:1"], before["member:1"])
        self.assertNotIn('"taps":[]', current["member:1"])

    def test_escape_discards_the_draft_and_returns_focus_to_the_opener(self):
        page = self.open()
        before = records(page)
        panel = self.editor(page)
        panel.locator("[data-tap=dance]").click()
        expect(panel.locator('[data-tap-index="0"]')).to_have_attribute("data-motion", "dance")
        page.keyboard.press("Escape")
        expect(panel).to_have_count(0)
        trigger = page.locator("[data-make=taps]")
        expect(trigger).to_be_focused()
        self.assertEqual(records(page), before)
        expect(trigger).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)
