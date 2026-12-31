# 친구 지우기의 확인 입력과 IME 검색 Enter가 실수로 이어지지 않는지 검사한다.
import json
import os
import subprocess

from playwright.sync_api import expect, sync_playwright

import browser_dev
from browser_dev import local_page


def family_fixture():
    return {
        "version": 2,
        "room": "bedroom",
        "active": 3,
        "friends": [
            {
                "id": friend_id,
                "name": None if friend_id == 0 else f"친구 {friend_id}",
                "ink": [],
                "position": {"x": 530, "y": 445},
                "dance": [{"x": 0, "y": 0, "angle": 0}],
                "care": [],
            }
            for friend_id in range(7)
        ],
    }


def album_module(page):
    bundle = subprocess.check_output(
        [
            browser_dev.build.ESBUILD,
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=album-safety-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=b'export { openAlbum } from "./studio/toy/album.ts";',
    )
    url = page.url + "__test-album-safety.mjs"
    page.context.route(
        url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=bundle
        ),
    )
    return url


def open_synthetic_album(page, module_url):
    page.evaluate(
        """async (moduleUrl) => {
          const { openAlbum } = await import(moduleUrl);
          const state = window.albumSafety;
          window.openSyntheticAlbum = () => openAlbum(
            state.family,
            intent => {
              state.intents.push(intent);
              if (intent?.type === 'remove') {
                state.family.friends = state.family.friends.filter(member => member.id !== intent.id);
              }
            },
            async id => {
              state.lastRemoved = id;
              state.writes.push(id);
              return true;
            }
          );
          window.openSyntheticAlbum();
        }""",
        module_url,
    )
    return page.locator("dialog.toy-album[open]")


def touch_center(page, locator):
    box = locator.bounding_box()
    assert box, "터치 대상이 화면에 있어야 함"
    return (round(box["x"] + box["width"] / 2), round(box["y"] + box["height"] / 2))


def remove_accidental_repeat(page, module_url, width, height):
    page.set_viewport_size({"width": width, "height": height})
    page.evaluate(
        "family => window.albumSafety = {family, lastRemoved: null, writes: [], intents: []}",
        family_fixture(),
    )

    # Keep a prior recovery item, then make the next deletion attempt.
    album = open_synthetic_album(page, module_url)
    album.locator('[data-album="next"]').click()
    album.locator('[data-album="remove"][data-id="6"]').click()
    confirm = page.locator("dialog.toy-album-confirm[open] [data-album=confirm]")
    confirm.focus()
    page.keyboard.press("Enter")
    expect(album).to_have_count(0)
    assert page.evaluate("window.albumSafety.writes") == [6]
    assert page.evaluate("window.albumSafety.lastRemoved") == 6

    album = open_synthetic_album(page, module_url)
    remove = album.locator('[data-album="remove"][data-id="3"]')
    point = touch_center(page, remove)
    page.touchscreen.tap(*point)
    confirm = page.locator("dialog.toy-album-confirm[open] [data-album=confirm]")
    expect(confirm).to_be_visible()
    confirm_point = touch_center(page, confirm)
    assert abs(confirm_point[0] - point[0]) + abs(confirm_point[1] - point[1]) > 24, (
        "명시적인 확인 터치는 첫 탭 지점과 구별되어야 함",
        point,
        confirm_point,
        width,
        height,
    )

    # A second tap at the same screen point, about 178 ms later, must not
    # replace the last recoverable friend or save the pending deletion.
    page.wait_for_timeout(165)
    page.touchscreen.tap(*point)
    page.wait_for_timeout(80)
    expect(page.locator("dialog.toy-album-confirm[open]")).to_be_visible()
    assert page.evaluate("window.albumSafety.writes") == [6]
    assert page.evaluate("window.albumSafety.lastRemoved") == 6
    assert page.evaluate("window.albumSafety.family.friends.some(m => m.id === 3)")

    # A deliberate tap on the separately located confirmation is accepted at once.
    confirm = page.locator("dialog.toy-album-confirm[open] [data-album=confirm]")
    page.touchscreen.tap(*touch_center(page, confirm))
    expect(album).to_have_count(0)
    assert page.evaluate("window.albumSafety.writes") == [6, 3]
    assert page.evaluate("window.albumSafety.lastRemoved") == 3
    assert not page.evaluate("window.albumSafety.family.friends.some(m => m.id === 3)")
    assert page.evaluate("window.albumSafety.family.friends.some(m => m.id === 6)") is False


def ime_enter_keeps_search_open(page, module_url):
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate(
        "family => window.albumSafety = {family, lastRemoved: null, writes: [], intents: []}",
        family_fixture(),
    )
    album = open_synthetic_album(page, module_url)
    album.locator('[data-album="find"]').click()
    search = page.locator("dialog.album-search[open]")
    input_box = search.locator("input")
    cdp = page.context.new_cdp_session(page)
    for value in ("ㅎ", "하", "한"):
        cdp.send(
            "Input.imeSetComposition",
            {"text": value, "selectionStart": len(value), "selectionEnd": len(value)},
        )
    page.keyboard.press("Enter")
    expect(search).to_be_visible()
    expect(album).to_be_visible()
    expect(input_box).to_be_visible()
    search.locator("[data-album-search-close]").click()
    expect(search).to_have_count(0)
    page.keyboard.press("Escape")
    expect(album).to_have_count(0)


def album_safety(page):
    page.goto(page.url + "toy/")
    page.set_viewport_size({"width": 390, "height": 844})
    module_url = album_module(page)
    for width, height in ((390, 844), (320, 568), (844, 390)):
        remove_accidental_repeat(page, module_url, width, height)
    ime_enter_keeps_search_open(page, module_url)


if __name__ == "__main__":
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        with local_page(browser, "learning", has_touch=True) as page:
            album_safety(page)
        browser.close()
    print("앨범 연속 탭·확인 보존·IME 검색 · 브라우저 검증 통과")
