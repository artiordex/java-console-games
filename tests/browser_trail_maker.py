# 내 길을 만들고 저장한 뒤 친구와 풀며, 도전 전용 길과 실패 안내를 확인한다.
import json
import os
import subprocess

from playwright.sync_api import expect, sync_playwright

import browser_dev
from browser_dev import local_page


def leave_warns(page):
    return page.evaluate("""() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }""")


def open_maker(page):
    page.goto(page.url + "toy/")
    page.click("#journey")
    book = page.locator(".journey")
    page.click('.journey-bar [data-mode="path"]')
    opener = book.locator('[data-do="custom"]')
    expect(opener).to_be_visible()
    opener.click()
    maker = page.locator("dialog.trail-maker[open]")
    expect(maker).to_be_visible()
    return book, opener, maker


def trail_maker(page):
    page.emulate_media(reduced_motion="reduce")
    book, opener, maker = open_maker(page)
    expect(maker.locator(".tm-friend > svg")).to_be_visible()
    expect(maker.locator('[role="gridcell"]')).to_have_count(12)

    # A roving grid focus lets a keyboard player select each cell by arrows.
    maker.locator('[data-cell="8"]').focus()
    page.keyboard.press("ArrowRight")
    expect(maker.locator('[data-cell="9"]')).to_be_focused()
    expect(maker.locator('[data-cell="9"]')).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Home")
    expect(maker.locator('[data-cell="8"]')).to_be_focused()

    # The start cannot become a zero-step custom goal.
    maker.locator('[data-tool="goal"]').click()
    maker.locator('[data-cell="8"]').click()
    expect(maker.locator(".tm-edit-status")).to_contain_text("별은 출발 칸과 다른 곳")
    expect(maker.locator('[data-cell="6"]')).to_have_attribute("aria-label", "2행 3열, 별")

    # Rocks that isolate the start explain the problem and block saving.
    maker.locator('[data-tool="rock"]').click()
    maker.locator('[data-cell="4"]').click()
    maker.locator('[data-cell="8"]').focus()
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Enter")
    expect(maker.locator(".tm-status")).to_contain_text("8칸 안에 별까지 갈 수 없어요")
    expect(maker.locator('[data-tm="save"]')).to_be_disabled()
    expect(maker.locator('[data-tm="challenge"]')).to_be_disabled()
    page.keyboard.press("Escape")
    expect(maker.locator(".tm-confirm")).to_be_visible()
    expect(maker.locator('[data-confirm="save-close"]')).to_be_hidden()
    expect(maker).to_be_visible()
    maker.locator('[data-confirm="stay"]').click()
    expect(maker.locator(".tm-confirm")).to_be_hidden()
    maker.locator('[data-tm="undo-place"]').click()
    expect(maker.locator(".tm-status")).to_contain_text("이 길로 별까지 갈 수 있어")
    expect(maker.locator('[data-tm="save"]')).to_be_enabled()
    assert leave_warns(page)

    # The saved board is the only source for entering the challenge mode.
    maker.locator('[data-tm="save"]').click()
    expect(maker.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
    assert not leave_warns(page)
    expect(maker.locator('[data-tm="challenge"]')).to_be_enabled()
    maker.locator('[data-tm="challenge"]').click()
    expect(maker).to_have_attribute("data-mode", "solve")
    expect(maker.locator(".tm-map")).to_be_visible()
    expect(maker.locator(".tm-place")).to_be_visible()
    expect(maker.locator(".tm-place h3")).to_be_hidden()

    # Each hint follows a shortest path from the current command prefix.
    maker.locator('[data-tm="hint"]').click()
    expect(maker.locator('[data-move="right"]')).to_have_class("tm-hint-arrow")
    maker.locator('[data-move="right"]').click()
    maker.locator('[data-tm="hint"]').click()
    expect(maker.locator('[data-move="right"]')).to_have_class("tm-hint-arrow")
    maker.locator('[data-move="right"]').click()
    maker.locator('[data-tm="hint"]').click()
    expect(maker.locator('[data-move="up"]')).to_have_class("tm-hint-arrow")
    maker.locator('[data-move="up"]').click()
    maker.locator('[data-tm="run"]').click()
    expect(maker.locator('[data-tm="run"]')).to_have_attribute("data-solved", "true")
    expect(maker.locator(".tm-play-status")).to_contain_text("별을 찾았어")

    # The pad matches the basic game. A wrong suffix after reaching the
    # goal is shown as one repair, leaving every successful step intact.
    assert maker.locator("[data-move]").evaluate_all(
        "buttons => buttons.map(button => button.dataset.move)"
    ) == ["left", "up", "down", "right"]
    for direction in ("right", "up", "left"):
        maker.locator(f'[data-move="{direction}"]').click()
    maker.locator('[data-tm="hint"]').click()
    expect(maker.locator(".tm-step.tm-done")).to_have_count(3)
    expect(maker.locator(".tm-step.tm-blocked")).to_have_count(3)
    expect(maker.locator(".tm-play-status")).to_contain_text("뒤에서 3칸")
    expect(maker.locator('[data-tm="undo-move"]')).to_have_class("tm-hint-arrow")
    for _ in range(3):
        maker.locator('[data-tm="undo-move"]').click()
    expect(maker.locator(".tm-hint-arrow")).to_have_count(0)
    maker.locator('[data-tm="hint"]').click()
    expect(maker.locator('[data-tm="run"]')).to_have_class("tm-primary tm-hint-arrow")

    page.set_viewport_size({"width": 320, "height": 568})
    assert maker.evaluate("el => el.clientWidth >= el.scrollWidth")

    # A post-save edit compares against the latest saved board, not the first draft.
    maker.locator('[data-tm="edit"]').click()
    maker.locator('[data-tool="goal"]').click()
    maker.locator('[data-cell="10"]').click()
    maker.locator('[data-tm="save"]').click()
    expect(maker.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
    maker.locator('[data-tool="goal"]').click()
    maker.locator('[data-cell="6"]').click()
    assert leave_warns(page)
    page.keyboard.press("Escape")
    expect(maker.locator(".tm-confirm")).to_be_visible()
    maker.locator('[data-confirm="save-close"]').click()
    expect(maker).to_have_count(0)
    assert not leave_warns(page)
    expect(opener).to_be_focused()
    page.keyboard.press("Escape")
    expect(book).to_have_count(0)


def maker_module(page):
    source_url = "./" + (browser_dev.build.TS_OUT / "studio/toy/trail-maker.js").relative_to(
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
            "--sourcefile=trail-maker-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=f"export {{ openTrailMaker }} from {json.dumps(source_url)};".encode(),
    )
    module_url = page.url + "__test-trail-maker.mjs"
    page.context.route(
        module_url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=bundle
        ),
    )
    return module_url


def failure_and_challenge_only(page):
    page.emulate_media(reduced_motion="reduce")
    page.goto(page.url + "toy/")
    module_url = maker_module(page)
    page.evaluate("""async (moduleUrl) => {
      const { openTrailMaker } = await import(moduleUrl);
      const hero = { id: 0, ink: [], position: { x: 0, y: 0 },
        dance: [{ x: 0, y: 0, angle: 0 }], care: [] };
      openTrailMaker(hero, undefined, async () => false, document.querySelector('#journey'));
    }""", module_url)
    maker = page.locator("dialog.trail-maker[open]")
    maker.locator('[data-tool="goal"]').click()
    maker.locator('[data-cell="5"]').click()
    assert leave_warns(page)
    maker.locator('[data-tm="save"]').click()
    expect(maker.locator(".tm-edit-status")).to_contain_text("저장하지 못했어")
    expect(maker.locator('[data-tm="save"]')).to_have_text("내 길 저장")
    expect(maker.locator(".tm-save-error")).to_be_visible()
    assert leave_warns(page)
    expect(maker.locator('.tm-save-status[data-saved="false"]')).to_be_visible()
    expect(maker.locator('[data-tm="challenge"]')).to_be_disabled()
    page.keyboard.press("Escape")
    expect(maker.locator(".tm-confirm")).to_be_visible()
    maker.locator('[data-confirm="discard"]').click()
    expect(maker).to_have_count(0)
    assert not leave_warns(page)

    # Closing an untouched new board does not ask a second time.
    page.evaluate("""async (moduleUrl) => {
      const { openTrailMaker } = await import(moduleUrl);
      const hero = { id: 0, ink: [], position: { x: 0, y: 0 },
        dance: [{ x: 0, y: 0, angle: 0 }], care: [] };
      openTrailMaker(hero, undefined, async () => false, document.querySelector('#journey'));
    }""", module_url)
    maker = page.locator("dialog.trail-maker[open]")
    page.keyboard.press("Escape")
    expect(maker).to_have_count(0)

    # Escape and the close controls stay blocked until a pending write ends.
    page.evaluate("""async (moduleUrl) => {
      const { openTrailMaker } = await import(moduleUrl);
      const hero = { id: 0, ink: [], position: { x: 0, y: 0 },
        dance: [{ x: 0, y: 0, angle: 0 }], care: [] };
      window.resolveTrailMakerSave = undefined;
      const save = () => new Promise(resolve => { window.resolveTrailMakerSave = resolve; });
      openTrailMaker(hero, undefined, save, document.querySelector('#journey'));
    }""", module_url)
    maker = page.locator("dialog.trail-maker[open]")
    maker.locator('[data-tool="goal"]').click()
    maker.locator('[data-cell="5"]').click()
    page.keyboard.press("Escape")
    maker.locator('[data-confirm="save-close"]').click()
    expect(maker.locator('[data-tm="close"]')).to_be_disabled()
    expect(maker.locator('[data-confirm="stay"]')).to_be_disabled()
    expect(maker.locator('[data-confirm="discard"]')).to_be_disabled()
    page.keyboard.press("Escape")
    expect(maker).to_be_visible()
    page.evaluate("window.resolveTrailMakerSave(false)")
    expect(maker.locator(".tm-confirm-feedback")).to_contain_text("저장에 실패했어")
    maker.locator('[data-confirm="discard"]').click()
    expect(maker).to_have_count(0)

    page.evaluate("""async (moduleUrl) => {
      const { openTrailMaker } = await import(moduleUrl);
      const hero = { id: 0, ink: [], position: { x: 0, y: 0 },
        dance: [{ x: 0, y: 0, angle: 0 }], care: [] };
      openTrailMaker(hero, { version: 1, goal: 6, rocks: [1, 3] }, undefined,
        document.querySelector('#journey'));
    }""", module_url)
    maker = page.locator("dialog.trail-maker[open]")
    expect(maker).to_have_attribute("data-mode", "solve")
    expect(maker.locator(".tm-map")).to_be_visible()
    expect(maker.locator('[data-tool]:visible')).to_have_count(0)
    expect(maker.locator('[data-tm="save"]')).to_have_count(0)
    for move in ("right", "right", "up"):
        maker.locator(f'[data-move="{move}"]').click()
    maker.locator('[data-tm="run"]').click()
    expect(maker.locator('[data-tm="run"]')).to_have_attribute("data-solved", "true")
    page.keyboard.press("Escape")
    expect(maker).to_have_count(0)


if __name__ == "__main__":
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        with local_page(browser, "learning", has_touch=True) as page:
            trail_maker(page)
        with local_page(browser, "learning", has_touch=True) as page:
            failure_and_challenge_only(page)
        browser.close()
    print("직접 만든 길 편집·저장·풀이 · 브라우저 검증 통과")
