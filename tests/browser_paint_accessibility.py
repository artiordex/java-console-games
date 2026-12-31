"""독립 그림판의 고대비 선택 표시, 키보드 초점, 지연 저장 복구를 확인한다."""

import json
import os
import subprocess
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "http://paint.test/"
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
            "--sourcefile=paint-accessibility.mjs",
        ],
        cwd=ROOT,
        input=f"export {{openPaint}} from {json.dumps(str(source))};".encode(),
    )


def start_page(context, bundle, forced_colors="none"):
    def serve(route):
        if route.request.url == BASE_URL:
            route.fulfill(
                status=200,
                content_type="text/html",
                body="<!doctype html><meta charset=utf-8><title>그림판 확인</title>",
            )
        elif route.request.url == MODULE_URL:
            route.fulfill(status=200, content_type="text/javascript", body=bundle)
        else:
            route.abort()

    context.route("**/*", serve)
    page = context.new_page()
    page.emulate_media(forced_colors=forced_colors)
    page.goto(BASE_URL)
    return page


def open_paint(page, save_mode="success", base=None):
    page.evaluate(
        """({module, saveMode, base}) => import(module).then(({openPaint}) => {
            window.openPaint = openPaint;
            const save = saveMode === 'pending'
                ? ink => {
                    localStorage.setItem('paint-late-success', JSON.stringify(ink));
                    return new Promise(resolve => { window.finishPaintSave = resolve; });
                }
                : () => true;
            openPaint(base ?? [], save);
        })""",
        {"module": MODULE_URL, "saveMode": save_mode, "base": base},
    )


class PaintAccessibility(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.bundle = paint_bundle()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(
            viewport={"width": 900, "height": 700}, accept_downloads=False
        )
        self.addCleanup(self.context.close)

    def test_forced_colors_keep_current_color_and_width_visible(self):
        page = start_page(self.context, self.bundle, "active")
        open_paint(page)
        paint = page.locator(".toy-paint")

        selected_color = paint.locator('.paint-color[aria-pressed="true"]')
        expect(selected_color).to_have_count(1)
        expect(selected_color).to_have_attribute("aria-label", "주황")
        selected_width = paint.locator('.paint-width[aria-pressed="true"]')
        expect(selected_width).to_have_count(1)

        page.get_by_role("button", name="하늘", exact=True).click()
        page.get_by_role("button", name="굵은 선", exact=True).click()
        page.get_by_role("button", name="획 지우개", exact=True).click()

        selected = page.locator(
            '.paint-color[aria-label="하늘"][aria-pressed="true"]'
        )
        expect(selected).to_have_count(1)
        expect(
            page.locator('.paint-width[data-width="27"][aria-pressed="true"]')
        ).to_have_count(1)
        expect(page.locator('.paint-eraser[aria-pressed="true"]')).to_have_count(1)

        presentation = page.locator(
            '.paint-width[data-width="27"] span'
        ).evaluate(
            "element => ({adjust:getComputedStyle(element).forcedColorAdjust, "
            "background:getComputedStyle(element).backgroundColor})"
        )
        self.assertEqual(presentation["adjust"], "none")
        self.assertNotIn(presentation["background"], ("transparent", "rgba(0, 0, 0, 0)"))
        border = selected.evaluate("element => getComputedStyle(element).borderTopWidth")
        self.assertEqual(border, "3px")

    def test_last_undo_and_redo_move_focus_to_the_available_history_action(self):
        page = start_page(self.context, self.bundle)
        open_paint(page)
        paint = page.locator(".toy-paint")
        paint.locator('[data-paint="hamster"]').click()
        paths = paint.locator('[data-paint="strokes"] path')
        expect(paths).not_to_have_count(0)

        undo = paint.locator('[data-paint="undo"]')
        redo = paint.locator('[data-paint="redo"]')
        undo.focus()
        page.keyboard.press("Enter")
        expect(paths).to_have_count(0)
        expect(redo).to_be_focused()

        page.keyboard.press("Enter")
        expect(paths).not_to_have_count(0)
        expect(undo).to_be_focused()

    def test_late_success_response_keeps_an_explicit_draft_after_reload(self):
        page = start_page(self.context, self.bundle)
        open_paint(page, "pending")
        paint = page.locator(".toy-paint")
        paint.locator('[data-paint="hamster"]').click()
        paint.locator('[data-paint="save"]').click()
        expect(paint).to_have_attribute("aria-busy", "true")
        page.wait_for_function("typeof window.finishPaintSave === 'function'")
        saved_draft = page.evaluate(
            "sessionStorage.getItem('ludus.toy.paint.draft.v1:new')"
        )
        self.assertIsNotNone(saved_draft)
        persisted_ink = page.evaluate(
            "JSON.parse(localStorage.getItem('paint-late-success'))"
        )
        self.assertTrue(persisted_ink)

        page.reload()
        open_paint(page, base=persisted_ink)
        paint = page.locator(".toy-paint")
        expect(paint.locator('[data-paint="draft-choice"]')).to_be_visible()
        expect(paint.locator(".paint-workbench")).to_be_hidden()
        expect(paint.locator('[data-paint="resume"]')).to_have_text("새 친구로 이어 그리기")
        paint.locator('[data-paint="resume"]').click()
        expect(paint.locator('[data-paint="strokes"] path')).not_to_have_count(0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
