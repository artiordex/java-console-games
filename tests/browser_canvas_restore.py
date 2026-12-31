"""저장 전 그림을 명시적으로 불러오고 임시본·새 친구와 분리되는지 확인한다."""

import json
import os
import subprocess
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "http://canvas-restore.test/"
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
            "--sourcefile=canvas-restore.mjs",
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
                body="<!doctype html><meta charset=utf-8><title>저장 전 그림 확인</title>",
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


def open_paint(page, current, previous, *, friend_id=1, save_mode="success"):
    page.evaluate(
        """({module, current, previous, friendId, saveMode}) => import(module).then(({openPaint}) => {
            window.saveCalls = 0;
            window.savedInk = null;
            window.savedAsNew = null;
            const save = (ink, asNew) => {
                window.saveCalls += 1;
                window.savedInk = structuredClone(ink);
                window.savedAsNew = asNew;
                return saveMode === 'pending'
                    ? new Promise(resolve => { window.finishPaintSave = resolve; })
                    : true;
            };
            openPaint(current, save, friendId === null ? undefined : friendId,
                false, 'friend-origin', undefined, previous);
        })""",
        {
            "module": MODULE_URL,
            "current": current,
            "previous": previous,
            "friendId": friend_id,
            "saveMode": save_mode,
        },
    )


class CanvasRestore(unittest.TestCase):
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

    def test_previous_drawing_is_an_undoable_preview_until_complete_is_pressed(self):
        current = [
            {"color": "#338d79", "width": 12, "points": [{"x": 220, "y": 230}]},
        ]
        previous = [
            {
                "color": "#438ec4",
                "width": 5,
                "points": [{"x": 30, "y": 45}, {"x": 70, "y": 90}],
            },
            {"color": "#ce4941", "width": 27, "points": [{"x": 310, "y": 120}]},
        ]
        page = new_page(self.context, self.bundle)
        open_paint(page, current, previous)
        paint = page.locator(".toy-paint")
        paths = paint.locator('[data-paint="strokes"] path')
        expect(paths).to_have_count(1)
        self.assertEqual(paths.nth(0).get_attribute("stroke"), "#338d79")

        restore = paint.locator('[data-paint="previous"]')
        expect(restore).to_be_visible()
        expect(restore).to_be_enabled()
        restore.click()
        expect(paths).to_have_count(2)
        expect(paths.nth(0)).to_have_attribute("stroke", "#438ec4")
        expect(paths.nth(1)).to_have_attribute("stroke", "#ce4941")
        expect(paint.locator(".paint-status")).to_contain_text("완성!")
        expect(paint.locator(".paint-board")).to_be_focused()
        self.assertEqual(page.evaluate("window.saveCalls"), 0)
        self.assertEqual(current[0]["color"], "#338d79")

        undo = paint.locator('[data-paint="undo"]')
        redo = paint.locator('[data-paint="redo"]')
        undo.click()
        expect(paths).to_have_count(1)
        expect(paths.nth(0)).to_have_attribute("stroke", "#338d79")
        redo.click()
        expect(paths).to_have_count(2)
        expect(paths.nth(0)).to_have_attribute("stroke", "#438ec4")
        self.assertEqual(page.evaluate("window.saveCalls"), 0)

        paint.locator('[data-paint="save"]').click()
        expect(paint).to_have_count(0)
        self.assertEqual(page.evaluate("window.saveCalls"), 1)
        self.assertFalse(page.evaluate("window.savedAsNew"))
        self.assertEqual(page.evaluate("window.savedInk"), previous)

    def test_button_is_absent_for_new_protected_or_separated_pictures(self):
        previous = [
            {"color": "#438ec4", "width": 12, "points": [{"x": 40, "y": 50}]},
        ]
        current = [
            {"color": "#338d79", "width": 12, "points": [{"x": 60, "y": 70}]},
        ]

        new_friend = new_page(self.context, self.bundle)
        open_paint(new_friend, [], previous, friend_id=None)
        expect(new_friend.locator('[data-paint="previous"]')).to_be_hidden()

        protected = new_page(self.context, self.bundle)
        protected.evaluate(
            "raw => sessionStorage.setItem('ludus.toy.paint.draft.v1:friend:1', raw)",
            json.dumps({"version": 2, "target": 1, "layers": ["keep"]}),
        )
        open_paint(protected, current, previous)
        expect(protected.locator('[data-paint="previous"]')).to_be_hidden()
        self.assertEqual(
            protected.evaluate(
                "sessionStorage.getItem('ludus.toy.paint.draft.v1:friend:1')"
            ),
            json.dumps({"version": 2, "target": 1, "layers": ["keep"]}),
        )

        separated = new_page(self.context, self.bundle)
        old_draft = {
            "version": 1,
            "target": 1,
            "origin": "older-origin",
            "base": [],
            "ink": previous,
        }
        separated.evaluate(
            "raw => sessionStorage.setItem('ludus.toy.paint.draft.v1:friend:1', raw)",
            json.dumps(old_draft, separators=(",", ":")),
        )
        open_paint(separated, current, previous)
        expect(separated.locator('[data-paint="draft-choice"]')).to_be_visible()
        expect(separated.locator('[data-paint="previous"]')).to_be_hidden()
        separated.locator('[data-paint="resume"]').click()
        expect(separated.locator('[data-paint="previous"]')).to_be_hidden()

    def test_started_edits_and_saving_disable_restore_without_replacing_work(self):
        current = [
            {"color": "#338d79", "width": 12, "points": [{"x": 210, "y": 210}]},
        ]
        previous = [
            {"color": "#438ec4", "width": 12, "points": [{"x": 40, "y": 50}]},
        ]
        page = new_page(self.context, self.bundle)
        open_paint(page, current, previous)
        paint = page.locator(".toy-paint")
        restore = paint.locator('[data-paint="previous"]')
        expect(restore).to_be_enabled()

        board = paint.locator(".paint-board")
        board.focus()
        page.keyboard.press(" ")
        page.keyboard.press("ArrowRight")
        page.keyboard.press(" ")
        expect(restore).to_be_disabled()
        original_paths = [
            paint.locator('[data-paint="strokes"] path').nth(index).get_attribute("d")
            for index in range(paint.locator('[data-paint="strokes"] path').count())
        ]
        restore.evaluate("button => button.click()")
        after = [
            paint.locator('[data-paint="strokes"] path').nth(index).get_attribute("d")
            for index in range(paint.locator('[data-paint="strokes"] path').count())
        ]
        self.assertEqual(after, original_paths)

        # A fresh editor shows the button until saving begins, then locks it.
        second = new_page(self.context, self.bundle)
        open_paint(second, current, previous, save_mode="pending")
        editor = second.locator(".toy-paint")
        second_restore = editor.locator('[data-paint="previous"]')
        expect(second_restore).to_be_enabled()
        editor.locator('[data-paint="save"]').click()
        expect(editor).to_have_attribute("aria-busy", "true")
        expect(second_restore).to_be_disabled()

    def test_button_fits_narrow_screens_and_focuses_the_visible_canvas(self):
        current = [
            {"color": "#338d79", "width": 12, "points": [{"x": 210, "y": 210}]},
        ]
        previous = [
            {"color": "#438ec4", "width": 12, "points": [{"x": 40, "y": 50}]},
        ]
        for width, height in ((320, 480), (568, 320)):
            with self.subTest(width=width, height=height):
                page = new_page(self.context, self.bundle, width, height)
                open_paint(page, current, previous)
                paint = page.locator(".toy-paint")
                restore = paint.locator('[data-paint="previous"]')
                expect(restore).to_be_visible()
                box = restore.bounding_box()
                self.assertIsNotNone(box)
                self.assertGreaterEqual(box["x"], 0)
                self.assertLessEqual(box["x"] + box["width"], width)
                restore.click()
                board = paint.locator(".paint-board")
                expect(board).to_be_focused()
                board_box = board.bounding_box()
                self.assertIsNotNone(board_box)
                self.assertGreaterEqual(board_box["y"], 0)
                self.assertLessEqual(board_box["y"] + board_box["height"], height)


if __name__ == "__main__":
    unittest.main(verbosity=2)
