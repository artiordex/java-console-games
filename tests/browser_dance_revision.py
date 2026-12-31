"""화살표 춤 수정, 반복 키 입력, 게스트 및 슬롯 편집을 격리 브라우저에서 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import full_album, ready, seed_local


class DanceRevision(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, size=(568, 850)):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.set_viewport_size({"width": size[0], "height": size[1]})
        base = page.url
        seed_local(page, "ludus.toy.v2", full_album())
        page.goto(base + "toy/")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        return page

    def sixteen(self, panel):
        panel.locator('[data-step="right"]').click()
        panel.locator('[data-step="up"]').click()
        for _ in range(7):
            panel.locator('[data-step="repeat"]').click()
        expect(panel.locator(".step-sequence span")).to_have_count(16)
        expect(panel.locator('[data-step="play"]')).to_be_focused()

    def sequence_label(self, panel):
        return panel.locator(".step-sequence").get_attribute("aria-label")

    def test_immediate_revision_never_duplicates_editor_or_its_accessible_title(self):
        page = self.open()
        before = records(page)
        page.click("#steps")
        page.keyboard.press("ArrowLeft")
        counts = page.evaluate("""() => Array.from({length: 12}, () => {
            document.querySelector('#step-editor[open] [data-step="play"]').click();
            document.querySelector('#revise').click();
            return ['#step-editor', '#step-title', '#step-editor [data-slot="0"]']
                .map(key => document.querySelectorAll(key).length);
        })""")
        self.assertEqual(counts, [[1, 1, 1]] * 12)
        expect(page.locator('#step-editor [data-step="left"]')).to_be_focused()
        page.keyboard.press("Escape")
        expect(page.locator("#revise")).to_be_focused()
        self.assertEqual(records(page), before)

    def test_main_steps_repeat_enter_tap_revise_and_save_only_on_keep(self):
        page = self.open(size=(320, 480))
        before = records(page)
        expect(page.locator("#steps")).to_be_visible()
        expect(page.locator("#steps")).to_be_in_viewport()
        page.click("#steps")
        panel = page.locator("dialog#step-editor[open]")
        self.sixteen(panel)
        play = panel.locator('[data-step="play"]')
        expect(play).to_be_in_viewport()

        # Hold Enter as the editor closes and focus moves to “remember”.
        page.keyboard.down("Enter")
        expect(page.locator("#memory")).to_be_visible()
        expect(page.locator("#keep")).to_be_focused()
        page.keyboard.down("Enter")
        page.keyboard.down("Enter")
        page.keyboard.up("Enter")
        ready(page)
        self.assertEqual(records(page), before)
        expect(page.locator("#memory")).to_be_visible()
        expect(page.locator("#revise")).to_be_visible()

        # Playing and keyboard movement leave the proposed dance in memory.
        page.locator("#friend").click()
        expect(page.locator("#memory")).to_be_visible()
        expect(page.locator("#revise")).to_be_visible()
        page.locator("#friend").focus()
        page.keyboard.press("ArrowRight")
        expect(page.locator("#memory")).to_be_visible()
        expect(page.locator("#revise")).to_be_visible()
        ready(page)
        pending = records(page)
        self.assertEqual(pending, before)

        page.click("#revise")
        panel = page.locator("dialog#step-editor[open]")
        original = self.sequence_label(panel)
        panel.locator('[data-slot="0"]').click()
        expect(panel.locator('[data-step="right"]')).to_be_focused()
        panel.locator('[data-step="left"]').click()
        expect(panel.locator('[data-step="left"]')).to_be_focused()
        changed = self.sequence_label(panel)
        self.assertNotEqual(changed, original)
        panel.locator('[data-step="cancel"]').click()
        self.assertEqual(self.sequence_label(panel), original)
        panel.locator('[data-step="close"]').click()
        expect(page.locator("#memory")).to_be_visible()
        self.assertEqual(records(page), pending)

        page.click("#revise")
        panel = page.locator("dialog#step-editor[open]")
        original = self.sequence_label(panel)
        panel.locator('[data-slot="0"]').click()
        panel.locator('[data-step="left"]').click()
        panel.locator('[data-step="apply"]').click()
        revised = self.sequence_label(panel)
        self.assertNotEqual(revised, original)
        panel.locator('[data-step="play"]').press("Enter")
        expect(page.locator("#memory")).to_be_visible()
        expect(page.locator("#revise")).to_be_visible()
        self.assertEqual(records(page), pending)

        page.click("#keep")
        ready(page)
        after = records(page)
        self.assertNotEqual(after["member:100"], pending["member:100"])
        self.assertEqual(after["ink:100"], pending["ink:100"])
        for key in pending:
            if key not in {"member:100", "header"}:
                self.assertEqual(after[key], pending[key], key)
        page.reload()
        ready(page)
        reloaded = records(page)
        self.assertEqual(reloaded["member:100"], after["member:100"])
        self.assertEqual(json.loads(reloaded["member:100"])["dance"], json.loads(after["member:100"])["dance"])

    def test_selected_slot_escape_repeats_keep_editor_open_and_cancel_only_candidate(self):
        page = self.open(size=(320, 480))
        page.click("#steps")
        panel = page.locator("dialog#step-editor[open]")
        panel.locator('[data-step="right"]').click()
        panel.locator('[data-step="up"]').click()
        panel.locator('[data-step="play"]').click()
        page.click("#revise")
        panel = page.locator("dialog#step-editor[open]")
        before = self.sequence_label(panel)

        panel.locator('[data-slot="0"]').click()
        panel.locator('[data-step="left"]').click()
        expect(panel.locator('[data-step="left"]')).to_be_focused()
        # The first Escape cancels the picked edit. Repeated held Escapes must
        # not dismiss the still-open editor after that cancellation.
        page.keyboard.down("Escape")
        page.keyboard.down("Escape")
        page.keyboard.down("Escape")
        page.keyboard.up("Escape")
        expect(panel).to_be_visible()
        self.assertEqual(self.sequence_label(panel), before)
        expect(panel.locator('[data-slot="0"]')).to_be_focused()
        for index in (1, 0, 1, 0):
            slot = panel.locator(f'[data-slot="{index}"]')
            slot.press("Enter")
            page.keyboard.press("ArrowDown")
            expect(panel.locator('[data-step="down"]')).to_be_focused()
            page.keyboard.press("Escape")
            expect(slot).to_be_focused()
            self.assertEqual(self.sequence_label(panel), before)
        panel.locator('[data-step="close"]').click()
        expect(page.locator("#memory")).to_be_visible()

    def test_guest_can_revise_arrow_dance_without_writing_owner_book(self):
        page = self.open()
        before = records(page)
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#steps")
        panel = page.locator("dialog#step-editor[open]")
        panel.locator('[data-step="right"]').click()
        panel.locator('[data-step="up"]').click()
        panel.locator('[data-step="play"]').click()
        expect(page.locator("#revise")).to_be_visible()
        page.click("#revise")
        panel = page.locator("dialog#step-editor[open]")
        label = self.sequence_label(panel)
        panel.locator('[data-slot="0"]').click()
        panel.locator('[data-step="left"]').click()
        panel.locator('[data-step="apply"]').click()
        self.assertNotEqual(self.sequence_label(panel), label)
        panel.locator('[data-step="play"]').click()
        expect(page.locator("#revise")).to_be_visible()
        page.click("#keep")
        expect(page.locator("#visitor")).to_be_visible()
        self.assertEqual(records(page), before)

    def test_direct_drag_preview_does_not_offer_arrow_editor(self):
        page = self.open()
        friend = page.locator("#friend")
        box = friend.bounding_box()
        x = round(box["x"] + box["width"] / 2)
        y = round(box["y"] + box["height"] / 2)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 48, y + 20, steps=3)
        page.mouse.up()
        expect(page.locator("#memory")).to_be_visible()
        expect(page.locator("#revise")).to_be_hidden()


if __name__ == "__main__":
    unittest.main(verbosity=2)
