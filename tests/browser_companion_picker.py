# 다른 친구의 그림만 짝꿍으로 고르고 친구첩은 그대로 두는지 확인한다.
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
        "active": 11,
        "friends": [
            {
                "id": friend_id,
                "name": None if friend_id == 0 else "별조각" if friend_id == 100 else f"친구 {friend_id}",
                "ink": [],
                "position": {"x": 530, "y": 445},
                "dance": [{"x": 0, "y": 0, "angle": 0}],
                "care": [],
            }
            for friend_id in range(101)
        ],
    }


def picker_module(page):
    source_url = "./" + (browser_dev.build.TS_OUT / "studio/toy/album.js").relative_to(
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
            "--sourcefile=companion-picker-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=f"export {{ chooseCompanion }} from {json.dumps(source_url)};".encode(),
    )
    url = page.url + "__test-companion-picker.mjs"
    page.context.route(
        url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=bundle
        ),
    )
    return url


def open_picker(page, module_url):
    page.evaluate("""async (moduleUrl) => {
      const { chooseCompanion } = await import(moduleUrl);
      const opener = document.querySelector('#companion-opener');
      opener.focus();
      window.companionBefore = JSON.stringify(window.companionFixture);
      chooseCompanion(window.companionFixture, member => window.companionPicks.push(member.id));
    }""", module_url)
    return page.locator("dialog.toy-album[open]")


def companion_picker(page):
    page.goto(page.url + "toy/")
    page.set_viewport_size({"width": 320, "height": 568})
    module_url = picker_module(page)
    page.evaluate("""(family) => {
      const opener = document.createElement('button');
      opener.id = 'companion-opener';
      opener.type = 'button';
      opener.textContent = '짝꿍 고르기';
      document.body.append(opener);
      window.companionFixture = family;
      window.companionPicks = [];
    }""", family_fixture())

    album = open_picker(page, module_url)
    expect(album).to_have_attribute("data-mode", "companion")
    expect(album).to_have_class("toy-album read-only companion-picker")
    expect(album.locator("#toy-album-title")).to_have_text("짝꿍 그림 고르기")
    expect(album.locator(".album-companion-note")).to_contain_text("그림만 가져와")
    assert album.evaluate("el => el.clientWidth >= el.scrollWidth")
    expect(album).to_have_attribute("data-page", "3")
    album.locator('[data-album="prev"]').click()
    expect(album).to_have_attribute("data-page", "2")
    expect(album.locator('[data-slot="6"]')).to_be_visible()
    album.locator('[data-album="next"]').click()
    expect(album).to_have_attribute("data-page", "3")
    album.locator('[data-album="page"]').select_option("19")
    expect(album).to_have_attribute("data-page", "20")
    expect(album.locator('[data-slot="100"]')).to_be_visible()
    album.locator('[data-album="page"]').select_option("2")
    expect(album).to_have_attribute("data-page", "3")
    expect(album.locator(".album-grid .album-member")).to_have_count(6)
    protagonist = album.locator('[data-album="select"][data-id="11"]')
    expect(protagonist).to_be_disabled()
    expect(protagonist).to_have_attribute("aria-label", "11번, 친구 11, 아기, 주인공, 짝꿍으로 고를 수 없음")
    expect(album.locator('[data-slot="11"] .album-playing')).to_contain_text("주인공")
    expect(album.locator(".album-actions:visible")).to_have_count(0)
    expect(album.locator('[data-album="add"]:visible')).to_have_count(0)
    expect(album.locator('[data-album="vacancy"]:visible')).to_have_count(0)

    # The page cards still offer the default friend when another friend is the protagonist.
    expect(album.locator('[data-album="select"][data-id="0"]')).to_be_enabled()
    expect(album.locator('[data-album="select"][data-id="0"]')).to_contain_text("귤이")
    album.locator('[data-album="select"][data-id="0"]').click()
    expect(album).to_have_count(0)
    expect(page.locator("#companion-opener")).to_be_focused()
    assert page.evaluate("window.companionPicks") == [0]
    assert page.evaluate("JSON.stringify(window.companionFixture)") == page.evaluate("window.companionBefore")

    # Searching the active friend cannot pick it; a name or number can pick another page.
    album = open_picker(page, module_url)
    album.locator('[data-album="find"]').click()
    search = page.locator("dialog.album-search[open]")
    search.locator("input").fill("11번")
    active_match = search.locator('[data-match="11"]')
    expect(active_match).to_be_disabled()
    expect(active_match).to_contain_text("주인공")
    page.keyboard.press("Enter")
    expect(search).to_be_visible()
    expect(album).to_be_visible()
    search.locator("input").fill("별조각")
    expect(search.locator('[data-match="100"]')).to_be_enabled()
    page.keyboard.press("Enter")
    expect(album).to_have_count(0)
    assert page.evaluate("window.companionPicks") == [0, 100]
    assert page.evaluate("JSON.stringify(window.companionFixture)") == page.evaluate("window.companionBefore")
    expect(page.locator("#companion-opener")).to_be_focused()

    # The default friend is blocked when it is the current protagonist.
    page.evaluate("window.companionFixture.active = 0")
    album = open_picker(page, module_url)
    expect(album.locator('[data-album="select"][data-id="0"]')).to_be_disabled()
    expect(album.locator('[data-slot="0"] .album-playing')).to_have_text("주인공")
    album.locator('[data-album="select"][data-id="1"]').click()
    expect(album).to_have_count(0)
    assert page.evaluate("window.companionPicks") == [0, 100, 1]
    assert page.evaluate("JSON.stringify(window.companionFixture)") == page.evaluate("window.companionBefore")

    album = open_picker(page, module_url)
    page.keyboard.press("Escape")
    expect(album).to_have_count(0)
    assert page.evaluate("window.companionPicks") == [0, 100, 1]
    expect(page.locator("#companion-opener")).to_be_focused()


if __name__ == "__main__":
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        with local_page(browser, "learning", has_touch=True) as page:
            companion_picker(page)
        browser.close()
    print("짝꿍 그림 선택·친구첩 보존 · 브라우저 검증 통과")
