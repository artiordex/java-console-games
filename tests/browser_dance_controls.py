"""춤 만들기·저장·중단을 로컬 미리보기와 합성 자료로 검증한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records
from browser_release_review import full_album, ready, seed_local
from browser_store_stall import deliver, intercept, waiting


class DanceControls(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, reduce=True, size=(568, 850)):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce" if reduce else "no-preference")
        page.set_viewport_size({"width": size[0], "height": size[1]})
        base = page.url
        seed_local(page, "ludus.toy.v2", full_album())
        page.goto(base + "toy/")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        return page

    def editor(self, page):
        page.click("#guide")
        page.click("#compose")
        panel = page.locator("dialog#step-editor[open]")
        expect(panel).to_be_visible()
        return panel

    def make_sixteen_steps(self, panel):
        panel.locator('[data-step="right"]').click()
        panel.locator('[data-step="up"]').click()
        repeat = panel.locator('[data-step="repeat"]')
        for _ in range(7):
            repeat.click()
        expect(panel.locator(".step-sequence span")).to_have_count(16)
        expect(panel.locator('[data-step="play"]')).to_be_focused()

    def test_deleting_the_only_arrow_keeps_keyboard_focus_in_the_step_pad(self):
        page = self.open()
        panel = self.editor(page)
        panel.locator('[data-step="right"]').click()
        undo = panel.locator('[data-step="undo"]')
        expect(undo).to_be_enabled()
        undo.focus()
        page.keyboard.press("Enter")
        expect(panel.locator('.step-sequence[aria-label="내가 만든 춤 순서 빈칸"]')).to_be_visible()
        self.assertEqual(
            page.evaluate("document.activeElement?.getAttribute('data-step')"), "right"
        )

    def test_sixteen_steps_keep_focus_after_preview_and_retry_a_failed_save(self):
        page = self.open(size=(320, 568))
        before = records(page)
        panel = self.editor(page)
        self.make_sixteen_steps(panel)
        expect(panel.locator('[data-step="play"]')).to_be_in_viewport()
        page.keyboard.press("Enter")
        expect(panel).to_have_count(0)
        expect(page.locator("#keep")).to_be_focused()
        expect(page.locator("#keep")).to_be_in_viewport()
        expect(page.locator("#words")).to_be_visible()
        expect(page.locator("#words")).to_have_text("이 춤, 기억할까?")
        fail_once(page)
        page.click("#keep")
        expect(page.locator("#retry-save")).to_be_visible()
        expect(page.locator("#retry-save")).to_be_focused()
        self.assertEqual(records(page), before)

        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        saved = records(page)
        old_member = json.loads(before["member:100"])
        saved_member = json.loads(saved["member:100"])
        self.assertNotEqual(saved_member["dance"], old_member["dance"])
        self.assertEqual(saved["ink:100"], before["ink:100"])

        page.click("#turn")
        expect(page.locator("#stage")).to_have_attribute("data-room", "garden")
        ready(page)
        page.reload()
        ready(page)
        expect(page.locator("#stage")).to_have_attribute("data-room", "garden")
        self.assertEqual(json.loads(records(page)["member:100"])["dance"], saved_member["dance"])
        page.locator("#friend").press("Enter")
        expect(page.locator("#words")).to_be_visible()
        expect(page.locator("#words")).to_have_text("춤을 췄어!")

    def test_escaping_or_moving_a_preview_returns_focus_to_the_friend(self):
        page = self.open(size=(320, 568))
        panel = self.editor(page)
        panel.locator('[data-step="right"]').click()
        panel.locator('[data-step="play"]').click()
        expect(page.locator("#keep")).to_be_focused()
        page.keyboard.press("Escape")
        expect(page.locator("#memory")).to_be_hidden()
        expect(page.locator("#friend")).to_be_focused()

        panel = self.editor(page)
        panel.locator('[data-step="up"]').click()
        panel.locator('[data-step="play"]').click()
        expect(page.locator("#keep")).to_be_focused()
        page.click("#move")
        expect(page.locator("#memory")).to_be_hidden()
        expect(page.locator("#friend")).to_be_focused()

    def test_reduced_motion_traces_the_steps_until_the_child_requests_replay(self):
        page = self.open(size=(320, 480))
        before = records(page)
        panel = self.editor(page)
        panel.locator('[data-step="right"]').click()
        panel.locator('[data-step="up"]').click()
        panel.locator('[data-step="play"]').click()
        expect(page.locator("#keep")).to_be_focused()
        line = page.locator("#path polyline").first
        points = line.get_attribute("points")
        self.assertEqual(len(points.split()), 17)
        expect(page.locator("#friend.dancing")).to_have_count(0)
        page.get_by_role("button", name="춤 보기").press("Enter")
        expect(page.locator("#friend.dancing")).to_be_visible()
        expect(page.locator("#friend.dancing")).to_have_count(0)
        expect(line).to_have_attribute("points", points)
        page.keyboard.press("Escape")
        expect(line).to_have_attribute("points", "")
        self.assertEqual(records(page), before)

    def test_delayed_save_blocks_duplicate_memory_and_finishes_once(self):
        page = self.open()
        before = records(page)
        panel = self.editor(page)
        panel.locator('[data-step="right"]').click()
        panel.locator('[data-step="up"]').click()
        panel.locator('[data-step="play"]').click()
        expect(page.locator("#keep")).to_be_focused()
        page.evaluate(intercept(hold="complete"))
        page.click("#keep")
        waiting(page)
        expect(page.locator("#album")).to_have_attribute("aria-busy", "true")
        expect(page.locator("#retry-save")).to_be_disabled()
        expect(page.locator("#friend")).to_be_focused()
        # A hidden memory control cannot enqueue a second identical save.
        page.evaluate("document.querySelector('#keep').click()")
        self.assertEqual(page.evaluate("openProbe.transactions"), [[1, "readwrite"]])
        deliver(page)
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        committed = records(page)
        self.assertNotEqual(
            json.loads(committed["member:100"])["dance"],
            json.loads(before["member:100"])["dance"],
        )

    def test_resize_second_pointer_and_hidden_screen_cancel_a_held_dance(self):
        page = self.open(size=(320, 568))
        before = records(page)
        friend = page.locator("#friend")
        rect = friend.bounding_box()
        x = round(rect["x"] + rect["width"] / 2)
        y = round(rect["y"] + rect["height"] / 2)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 16, y + 8, steps=2)
        expect(friend).to_have_class(re.compile(r"(^|\s)held(\s|$)"))
        page.set_viewport_size({"width": 568, "height": 320})
        expect(friend).not_to_have_class(re.compile(r"(^|\s)held(\s|$)"))
        page.mouse.up()
        expect(page.locator("#memory")).to_be_hidden()
        self.assertEqual(records(page), before)

        page.set_viewport_size({"width": 320, "height": 568})
        rect = friend.bounding_box()
        x = round(rect["x"] + rect["width"] / 2)
        y = round(rect["y"] + rect["height"] / 2)
        client = page.context.new_cdp_session(page)
        self.addCleanup(client.detach)
        def touch(kind, points):
            client.send("Input.dispatchTouchEvent", {
                "type": "touch" + kind,
                "touchPoints": [
                    {"x": px, "y": py, "id": identifier}
                    for identifier, px, py in points
                ],
            })

        touch("Start", [(1, x, y)])
        touch("Move", [(1, x + 18, y + 8)])
        touch("Start", [(1, x + 18, y + 8), (2, x + 40, y + 40)])
        touch("Move", [(1, x + 30, y + 12), (2, x + 40, y + 40)])
        touch("End", [])
        expect(friend).not_to_have_class(re.compile(r"(^|\s)held(\s|$)"))
        expect(page.locator("#memory")).to_be_hidden()
        self.assertEqual(records(page), before)

        rect = friend.bounding_box()
        x = round(rect["x"] + rect["width"] / 2)
        y = round(rect["y"] + rect["height"] / 2)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 16, y + 8, steps=2)
        page.evaluate("""() => {
            Object.defineProperty(document, 'hidden', {configurable:true, value:true});
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        expect(friend).not_to_have_class(re.compile(r"(^|\s)held(\s|$)"))
        page.evaluate("""() => {
            Object.defineProperty(document, 'hidden', {configurable:true, value:false});
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        page.mouse.up()
        expect(page.locator("#memory")).to_be_hidden()
        self.assertEqual(records(page), before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
