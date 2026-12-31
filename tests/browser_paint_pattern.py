"""친구 그림 밑그림과 종이 좌우 뒤집기의 독립 브라우저 검증."""

import json
import os
import subprocess
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "http://paint-pattern.test/"
MODULE_URL = BASE_URL + "paint.mjs"


def paint_bundle():
    source = ROOT / "studio" / "toy" / "paint.ts"
    return subprocess.check_output(
        [
            str(ROOT / "node_modules" / ".bin" / "esbuild"),
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=paint-pattern.mjs",
        ],
        cwd=ROOT,
        input=f"export {{openPaint}} from {json.dumps(str(source))};".encode(),
    )


def new_page(context, bundle, width=900, height=700):
    def serve(route):
        if route.request.url == BASE_URL:
            route.fulfill(
                status=200,
                content_type="text/html",
                body="<!doctype html><meta charset=utf-8><title>친구 그림 밑그림 확인</title>",
            )
        elif route.request.url == MODULE_URL:
            route.fulfill(status=200, content_type="text/javascript", body=bundle)
        else:
            route.abort()

    context.route("**/*", serve)
    page = context.new_page()
    page.set_viewport_size({"width": width, "height": height})
    page.goto(BASE_URL)
    return page


def open_paint(page, pattern=True):
    page.evaluate(
        """({module, pattern}) => import(module).then(({openPaint}) => {
            window.pendingPattern = null;
            window.pickCalls = 0;
            window.savedInk = null;
            const picker = pattern ? place => {
                window.pendingPattern = place;
                window.pickCalls += 1;
            } : undefined;
            const save = ink => {
                window.savedInk = structuredClone(ink);
                return true;
            };
            openPaint([], save, undefined, false, '', picker);
        })""",
        {"module": MODULE_URL, "pattern": pattern},
    )


class PaintPattern(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.bundle = paint_bundle()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(accept_downloads=False, has_touch=True)
        self.addCleanup(self.context.close)

    def test_pattern_is_a_copy_with_one_undo_redo_and_a_saved_draft(self):
        page = new_page(self.context, self.bundle)
        open_paint(page)
        paint = page.locator(".toy-paint")
        pattern = [
            {
                "color": "#438ec4",
                "width": 12,
                "points": [{"x": 40, "y": 50}, {"x": 100, "y": 130}],
            },
        ]

        expect(paint.locator('[data-paint="pattern"]')).to_be_visible()
        paint.locator('[data-paint="pattern"]').click()
        self.assertEqual(page.evaluate("window.pickCalls"), 1)
        page.evaluate("ink => { window.selectedPattern = structuredClone(ink); window.pendingPattern(window.selectedPattern); }", pattern)

        board = paint.locator(".paint-board")
        expect(board).to_be_focused()
        paths = paint.locator('[data-paint="strokes"] path')
        expect(paths).to_have_count(1)
        self.assertEqual(paths.get_attribute("d"), "M 40 50 L 100 130")
        draft = page.evaluate("JSON.parse(sessionStorage.getItem('ludus.toy.paint.draft.v1:new'))")
        self.assertEqual(draft["ink"], pattern)

        page.evaluate("window.selectedPattern[0].points[0].x = 350")
        self.assertEqual(paths.get_attribute("d"), "M 40 50 L 100 130")
        paint.locator('[data-paint="undo"]').click()
        expect(paths).to_have_count(0)
        paint.locator('[data-paint="redo"]').click()
        expect(paths).to_have_count(1)
        self.assertEqual(paths.get_attribute("d"), "M 40 50 L 100 130")

        paint.locator('[data-paint="save"]').click()
        expect(paint).to_have_count(0)
        self.assertEqual(page.evaluate("window.savedInk"), pattern)

    def test_cancelled_or_late_picker_result_cannot_replace_a_new_stroke(self):
        page = new_page(self.context, self.bundle)
        open_paint(page)
        paint = page.locator(".toy-paint")
        paint.locator('[data-paint="pattern"]').click()
        page.evaluate("window.stalePattern = window.pendingPattern; window.pendingPattern = null")
        expect(paint.locator('[data-paint="strokes"] path')).to_have_count(0)
        self.assertIsNone(page.evaluate("sessionStorage.getItem('ludus.toy.paint.draft.v1:new')"))

        board = paint.locator(".paint-board")
        board.focus()
        page.keyboard.press(" ")
        page.keyboard.press("ArrowRight")
        page.keyboard.press(" ")
        path = paint.locator('[data-paint="strokes"] path')
        expect(path).to_have_count(1)
        own_path = path.get_attribute("d")

        page.evaluate(
            "pattern => window.stalePattern(pattern)",
            [{"color": "#ce4941", "width": 27, "points": [{"x": 10, "y": 10}]}],
        )
        self.assertEqual(path.get_attribute("d"), own_path)
        self.assertEqual(path.get_attribute("stroke"), "#e8753e")

    def test_mirror_is_one_undoable_action_and_two_flips_restore_coordinates(self):
        page = new_page(self.context, self.bundle)
        open_paint(page, pattern=False)
        paint = page.locator(".toy-paint")
        board = paint.locator(".paint-board")
        board.focus()
        page.keyboard.press("Shift+ArrowRight")
        page.keyboard.press("Enter")
        path = paint.locator('[data-paint="strokes"] path')
        expect(path).to_have_count(1)
        self.assertEqual(path.get_attribute("d"), "M 224 200 L 224 200")

        mirror = paint.locator('[data-paint="mirror"]')
        expect(mirror).to_be_visible()
        mirror.click()
        strokes = paint.locator('[data-paint="strokes"]')
        expect(strokes).to_have_attribute("transform", "translate(400 0) scale(-1 1)")
        paint.locator('[data-paint="undo"]').click()
        expect(strokes).not_to_have_attribute("transform", "translate(400 0) scale(-1 1)")
        paint.locator('[data-paint="redo"]').click()
        expect(strokes).to_have_attribute("transform", "translate(400 0) scale(-1 1)")
        paint.locator('[data-paint="save"]').click()
        expect(paint).to_have_count(0)
        self.assertEqual(page.evaluate("window.savedInk[0].points[0].x"), 176)

        open_paint(page, pattern=False)
        paint = page.locator(".toy-paint")
        board = paint.locator(".paint-board")
        board.focus()
        page.keyboard.press("Shift+ArrowRight")
        page.keyboard.press("Enter")
        mirror = paint.locator('[data-paint="mirror"]')
        mirror.click()
        mirror.click()
        paint.locator('[data-paint="save"]').click()
        self.assertEqual(page.evaluate("window.savedInk[0].points[0].x"), 224)

    def test_clearing_or_erasing_the_last_stroke_resets_the_blank_paper(self):
        page = new_page(self.context, self.bundle)
        open_paint(page, pattern=False)
        paint = page.locator(".toy-paint")
        board = paint.locator(".paint-board")
        board.focus()
        page.keyboard.press("Shift+ArrowRight")
        page.keyboard.press("Enter")
        paint.locator('[data-paint="mirror"]').click()
        strokes = paint.locator('[data-paint="strokes"]')
        expect(strokes).to_have_attribute("transform", "translate(400 0) scale(-1 1)")

        page.once("dialog", lambda dialog: dialog.accept())
        paint.locator('[data-paint="clear"]').click()
        expect(paint.locator('[data-paint="strokes"] path')).to_have_count(0)
        expect(strokes).not_to_have_attribute("transform", "translate(400 0) scale(-1 1)")

        paint.locator('[data-paint="hamster"]').click()
        expect(paint.locator('[data-paint="strokes"] path')).not_to_have_count(0)
        expect(strokes).not_to_have_attribute("transform", "translate(400 0) scale(-1 1)")

        page.once("dialog", lambda dialog: dialog.accept())
        paint.locator('[data-paint="clear"]').click()
        box = board.bounding_box()
        self.assertIsNotNone(box)
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        paint.locator('[data-paint="mirror"]').click()
        paint.locator('[data-paint="eraser"]').click()
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        expect(paint.locator('[data-paint="strokes"] path')).to_have_count(0)
        expect(strokes).not_to_have_attribute("transform", "translate(400 0) scale(-1 1)")

    def test_confirmed_clear_moves_keyboard_focus_to_undo(self):
        page = new_page(self.context, self.bundle)
        open_paint(page, pattern=False)
        paint = page.locator(".toy-paint")
        paint.locator('[data-paint="hamster"]').click()
        clear = paint.locator('[data-paint="clear"]')
        clear.focus()
        page.once("dialog", lambda dialog: dialog.accept())
        page.keyboard.press("Enter")
        expect(paint.locator('[data-paint="strokes"] path')).to_have_count(0)
        expect(paint.locator('[data-paint="undo"]')).to_be_focused()

    def test_pattern_button_and_board_focus_stay_on_small_screens(self):
        for width, height in ((320, 480), (568, 320)):
            with self.subTest(width=width, height=height):
                page = new_page(self.context, self.bundle, width, height)
                open_paint(page)
                paint = page.locator(".toy-paint")
                pattern_button = paint.locator('[data-paint="pattern"]')
                expect(pattern_button).to_be_visible()
                box = pattern_button.bounding_box()
                self.assertIsNotNone(box)
                self.assertGreaterEqual(box["x"], 0)
                self.assertLessEqual(box["x"] + box["width"], width)
                pattern_button.click()
                page.evaluate(
                    "window.pendingPattern([{color:'#438ec4',width:12,points:[{x:30,y:40}]}])"
                )
                board = paint.locator(".paint-board")
                expect(board).to_be_focused()
                board_box = board.bounding_box()
                self.assertIsNotNone(board_box)
                self.assertGreaterEqual(board_box["y"], 0)
                self.assertLessEqual(board_box["y"] + board_box["height"], height)
                self.assertLessEqual(
                    page.evaluate("document.documentElement.scrollWidth"), width
                )

    def test_pointer_down_and_up_at_the_same_place_remain_a_dot_after_controls_hide(self):
        for width, height in ((320, 480), (375, 812), (420, 800)):
            with self.subTest(width=width, height=height):
                page = new_page(self.context, self.bundle, width, height)
                open_paint(page, pattern=False)
                board = page.locator(".paint-board")
                box = board.bounding_box()
                self.assertIsNotNone(box)
                x = box["x"] + box["width"] / 2
                y = box["y"] + box["height"] / 2
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.up()
                path = page.locator('[data-paint="strokes"] path')
                expect(path).to_have_count(1)
                self.assertEqual(path.get_attribute("d"), "M 200 200 L 200 200")

    def test_flip_message_stays_until_stroke_finishes_without_moving_paper(self):
        page = new_page(self.context, self.bundle, 320, 480)
        open_paint(page, pattern=False)
        paint = page.locator(".toy-paint")
        board = paint.locator(".paint-board")
        box = board.bounding_box()
        self.assertIsNotNone(box)
        center = (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.click(*center)
        paint.locator('[data-paint="mirror"]').click()
        expect(paint.locator(".paint-status")).to_contain_text("뒤집었어")

        box = board.bounding_box()
        self.assertIsNotNone(box)
        center = (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.move(*center)
        page.mouse.down()
        expect(paint.locator(".paint-status")).to_contain_text("뒤집었어")
        page.mouse.up()
        last_path = paint.locator('[data-paint="strokes"] path').last
        coordinates = last_path.get_attribute("d").split(" ")
        self.assertEqual(coordinates[1:3], coordinates[4:6])

    def test_touch_stroke_continues_while_mouse_clicks_disabled_mirror(self):
        page = new_page(self.context, self.bundle, 568, 320)
        open_paint(page)
        paint = page.locator(".toy-paint")
        paint.locator('[data-paint="pattern"]').click()
        page.evaluate(
            "window.pendingPattern([{color:'#438ec4',width:12,points:[{x:30,y:40},{x:80,y:90}]}])"
        )
        mirror = paint.locator('[data-paint="mirror"]')
        mirror.click()
        board = paint.locator(".paint-board")
        board_box = board.bounding_box()
        mirror_box = mirror.bounding_box()
        self.assertIsNotNone(board_box)
        self.assertIsNotNone(mirror_box)
        x = round(board_box["x"] + board_box["width"] * 0.37)
        y = round(board_box["y"] + board_box["height"] * 0.82)
        mx = round(mirror_box["x"] + mirror_box["width"] / 2)
        my = round(mirror_box["y"] + mirror_box["height"] / 2)
        cdp = page.context.new_cdp_session(page)
        send = lambda kind, points: cdp.send(
            "Input.dispatchTouchEvent", {"type": kind, "touchPoints": points}
        )
        touch = {"x": x, "y": y, "id": 1}
        send("touchStart", [touch])
        send("touchMove", [{**touch, "x": x + 9, "y": y - 7}])
        expect(mirror).to_be_disabled()
        page.mouse.click(mx, my)
        page.mouse.click(mx, my)
        send("touchMove", [{**touch, "x": x + 13, "y": y - 12}])
        send("touchEnd", [])
        cdp.detach()

        last_path = paint.locator('[data-paint="strokes"] path').last
        self.assertGreaterEqual(last_path.get_attribute("d").count(" L "), 2)
        self.assertTrue(mirror.is_enabled())
        before = page.evaluate(
            "JSON.parse(sessionStorage.getItem('ludus.toy.paint.draft.v1:new')).ink"
        )
        mirror.click()
        mirror.click()
        after = page.evaluate(
            "JSON.parse(sessionStorage.getItem('ludus.toy.paint.draft.v1:new')).ink"
        )
        self.assertEqual(after, before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
