# 낙서판의 탭 임시 보관, 명시적 복구, 실패 재시도와 입력 접근성을 확인함
# 작성일: 2026-12-27

import json
import os
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
import browser_dev


def paint_module(page):
    source_url = "./" + (browser_dev.build.TS_OUT / "studio/toy/paint.js").relative_to(
        browser_dev.build.ROOT
    ).as_posix()
    bundle = subprocess.check_output(
        [
            browser_dev.build.ESBUILD,
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=paint-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=f"export {{openPaint}} from {json.dumps(source_url)};".encode(),
    )
    module_url = page.url + "__test-paint.mjs"
    page.context.route(
        module_url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=bundle
        ),
    )
    return module_url


def draw_line(page, paint, color, width, points):
    paint.get_by_role("button", name=color, exact=True).click()
    paint.get_by_role("button", name=width, exact=True).click()
    board = paint.locator(".paint-board").bounding_box()
    assert board

    def paper_point(point):
        return (
            board["x"] + board["width"] * point[0],
            board["y"] + board["height"] * point[1],
        )

    page.mouse.move(*paper_point(points[0]))
    page.mouse.down()
    for point in points[1:]:
        page.mouse.move(*paper_point(point), steps=5)
    page.mouse.up()


def application_drafts(page):
    page.goto(page.url + "toy/")
    paint = page.locator(".toy-paint")
    page.click("#draw")
    draw_line(page, paint, "보라", "굵은 선", [(0.25, 0.68), (0.5, 0.32), (0.75, 0.68)])
    paint.locator('[data-paint="close"]').click()
    expect(paint).to_have_count(0)

    # sessionStorage survives reload within this tab. The old drawing is only
    # offered, never inserted into the canvas before an explicit choice.
    page.reload()
    page.click("#draw")
    choice = paint.locator('[data-paint="draft-choice"]')
    expect(choice).to_be_visible()
    expect(paint.locator('[data-paint="resume"]')).to_be_focused()
    expect(paint.locator('[data-paint="strokes"] path')).to_have_count(0)
    page.set_viewport_size({"width": 320, "height": 640})
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    paint.locator('[data-paint="resume"]').click()
    paths = paint.locator('[data-paint="strokes"] path')
    expect(paths).to_have_count(1)

    # The keyboard can add a separate stroke after resuming.
    board = paint.locator(".paint-board")
    board.focus()
    page.keyboard.press("ArrowRight")
    page.keyboard.press(" ")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowRight")
    page.keyboard.press(" ")
    expect(paths).to_have_count(2)

    # Undo/redo shortcuts and the single-stroke eraser share the same history.
    board.focus()
    page.keyboard.press("Control+z")
    expect(paths).to_have_count(1)
    page.keyboard.press("Control+Shift+z")
    expect(paths).to_have_count(2)
    eraser = paint.get_by_role("button", name="획 지우개", exact=True)
    eraser.click()
    expect(eraser).to_have_attribute("aria-pressed", "true")
    expect(paint.locator(".paint-status")).to_contain_text("되돌리기로 다시 살릴 수 있어요")
    box = board.bounding_box()
    assert box
    page.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.32)
    expect(paths).to_have_count(1)
    paint.locator('[data-paint="undo"]').click()
    expect(paths).to_have_count(2)
    paint.locator('[data-paint="redo"]').click()
    expect(paths).to_have_count(1)
    paint.locator('[data-paint="undo"]').click()
    expect(paths).to_have_count(2)

    # A dismissed full-clear prompt keeps the drawing; an accepted clear is undoable.
    page.once("dialog", lambda dialog: dialog.dismiss())
    paint.locator('[data-paint="clear"]').click()
    expect(paths).to_have_count(2)
    page.once("dialog", lambda dialog: dialog.accept())
    paint.locator('[data-paint="clear"]').click()
    expect(paths).to_have_count(0)
    paint.locator('[data-paint="undo"]').click()
    expect(paths).to_have_count(2)
    page.set_viewport_size({"width": 1366, "height": 900})
    paint.locator('[data-paint="save"]').click()
    expect(paint).to_have_count(0)
    expect(page.locator("#friend")).to_have_attribute("data-id", "1")

    # A closed edit stays out of the saved friend and resumes only on request.
    page.click("#album")
    album = page.locator("dialog.toy-album[open]")
    album.locator('[data-album="edit"][data-id="1"]').click()
    draw_line(page, paint, "노랑", "가는 선", [(0.4, 0.42), (0.58, 0.52)])
    paint.locator('[data-paint="close"]').click()
    expect(page.locator('#friend svg path[stroke="#f2bd36"]')).to_have_count(0)

    page.click("#album")
    page.locator('dialog.toy-album[open] [data-album="edit"][data-id="1"]').click()
    expect(choice).to_be_visible()
    expect(paint.locator('[data-paint="strokes"] path[stroke="#f2bd36"]')).to_have_count(0)
    paint.locator('[data-paint="resume"]').click()
    expect(paint.locator('[data-paint="strokes"] path')).to_have_count(3)
    paint.locator('[data-paint="save"]').click()
    expect(paint).to_have_count(0)
    expect(page.locator('#friend svg path[stroke="#f2bd36"]')).to_have_count(1)

    # Start-over deletes that target’s temporary edit and keeps the saved ink.
    page.click("#album")
    page.locator('dialog.toy-album[open] [data-album="edit"][data-id="1"]').click()
    expect(choice).to_be_hidden()
    expect(paint.locator('[data-paint="strokes"] path')).to_have_count(3)
    draw_line(page, paint, "초록", "가는 선", [(0.3, 0.3), (0.4, 0.35)])
    paint.locator('[data-paint="close"]').click()
    page.click("#album")
    page.locator('dialog.toy-album[open] [data-album="edit"][data-id="1"]').click()
    expect(choice).to_be_visible()
    expect(choice.locator('[data-paint="draft-preview"] path')).to_have_count(4)
    expect(choice.locator('[data-paint="base-preview"] path')).to_have_count(3)
    page.once("dialog", lambda dialog: dialog.accept())
    paint.locator('[data-paint="start-over"]').click()
    expect(choice).to_be_hidden()
    expect(paint.locator('[data-paint="strokes"] path')).to_have_count(3)
    paint.locator('[data-paint="close"]').click()
    page.click("#album")
    page.locator('dialog.toy-album[open] [data-album="edit"][data-id="1"]').click()
    expect(choice).to_be_hidden()
    paint.locator('[data-paint="close"]').click()


def save_retry(page):
    module_url = paint_module(page)
    page.evaluate(
        "module => import(module).then(({openPaint}) => openPaint([], async () => false))",
        module_url,
    )
    paint = page.locator(".toy-paint")
    draw_line(page, paint, "빨강", "보통 선", [(0.22, 0.6), (0.7, 0.42)])
    paint.locator('[data-paint="save"]').click()
    expect(paint.locator(".paint-status")).to_contain_text("친구첩에 저장하지 못했어")
    paint.locator('[data-paint="close"]').click()
    expect(paint).to_have_count(0)

    page.evaluate(
        "module => import(module).then(({openPaint}) => openPaint([], async () => true))",
        module_url,
    )
    expect(paint.locator('[data-paint="draft-choice"]')).to_be_visible()
    paint.locator('[data-paint="resume"]').click()
    expect(paint.locator('[data-paint="strokes"] path')).to_have_count(1)
    paint.locator('[data-paint="save"]').click()
    expect(paint).to_have_count(0)


if __name__ == "__main__":
    with sync_playwright() as engine:
        browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        with browser_dev.local_page(browser, "learning", has_touch=True) as page:
            application_drafts(page)
        with browser_dev.local_page(browser, "learning") as page:
            save_retry(page)
        browser.close()
    print("낙서판 임시 보관·재시도 · 브라우저 검증 통과")
