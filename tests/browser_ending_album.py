# 파일명: browser_ending_album.py
# 경로: tests/browser_ending_album.py
# 목적: 결말 그림과 초점, 읽기 기록, 손님과 보관본의 분리를 확인함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import compact, drawing, watch_writes
from browser_confirm_tap import tap_twice
from browser_dev import local_page
from browser_reading_path import arrive, choose_route, expect_discovery, seed_for
from browser_recovery import records, tools
from browser_release_review import ready, seed_local
from browser_tale import branch, close_book, field, make, mine
from browser_tale_shelf import books, open_shelf, volumes


def fixture(large=False):
    family = json.loads(seed_for())
    friend = family["friends"][100]
    if large:
        friend["ink"] = drawing("#7241bf", True)
    for p in friend["tale"]["pages"]:
        n = p["no"]
        p.update(motion=["hop", "spin", "dance", "rest"][n % 4],
                 place=["sky", "dawn", "home", "moon", "leaf", "meadow"][n % 6],
                 look=["baby", "play", "bud", "snack", "hug"][n % 5], line=f"비밀{n}")
    return compact(family)


def show(page, found, current):
    page.locator(".my-discovery").press("Enter")
    box = page.locator(".ending-album[open]")
    expect(box).to_be_visible()
    expect(box.locator("h2")).to_contain_text(f"{len(found)} / 8")
    expect(box.locator(f'[data-ending="{current}"]')).to_be_focused()
    assert box.locator("[data-ending]").evaluate_all(
        "items => items.map(item => Number(item.dataset.ending))"
    ) == found
    assert "비밀" not in box.inner_html()
    return box


class EndingAlbum(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, large=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.set_viewport_size(dict(width=320, height=480))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, "ludus.toy.v2", fixture(large))
        page.goto(page.url + "toy/")
        ready(page)
        mine(page)
        expect(page.locator(".my-discovery")).to_have_count(0)
        return page

    def test_largest_drawing_eight_endings_contrast_and_rotation(self):
        page = self.open(large=True)
        watch_writes(page)
        before = records(page)
        for no in range(8, 16):
            choose_route(page, no)
            if no < 15:
                make(page, "read")
        box = show(page, list(range(8, 16)), 15)
        expect(box.locator("#ending-ink")).to_have_count(1)
        expect(box.locator('.tale-hero use[href="#ending-ink"]')).to_have_count(7)
        expect(box.locator("[data-ending='10'] .shape")).to_have_count(0)
        expect(box.locator("[data-ending='11'] .shape")).to_have_count(1)
        expect(box.locator("[data-ending='11'] .tale-picture")).to_have_attribute("data-scene", "meadow")
        expect(box.locator("[data-ending='11']")).to_contain_text("가만히")
        for width, height, step in ((320, 480, 2), (568, 320, 4)):
            page.set_viewport_size(dict(width=width, height=height))
            page.emulate_media(forced_colors="active", color_scheme="dark", reduced_motion="reduce")
            self.assertTrue(box.evaluate("""box => {
                const grid = box.querySelector('.ending-grid');
                return grid.scrollWidth === grid.clientWidth && box.scrollWidth === box.clientWidth &&
                  !box.getAnimations({subtree:true}).length &&
                  [...grid.children].every(b => b.clientHeight >= 44 && b.scrollHeight === b.clientHeight &&
                    b.scrollWidth === b.clientWidth && b.querySelector('.tale-hero').clientHeight > 30);
            }"""))
            for key, no in (("Home", 8), ("ArrowDown", 8 + step), ("ArrowRight", 9 + step), ("End", 15)):
                page.keyboard.press(key)
                expected = box.locator(f'[data-ending="{no}"]')
                expect(expected).to_be_focused()
                expect(expected).to_be_in_viewport(ratio=0.95)
        page.keyboard.press("Escape")
        expect(page.locator(".my-discovery")).to_be_focused()
        expect(page.locator(".my-discovery")).to_be_in_viewport(ratio=0.95)
        self.assertEqual(records(page), before)
        self.assertEqual(page.evaluate("albumWrites"), [])

    def test_reopen_path_in_owner_shelf_and_guest_without_writes(self):
        page = self.open()
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        close_book(page)
        watch_writes(page)
        before = records(page), volumes(page)
        for reader in ("owner", "shelf", "guest"):
            if reader == "owner":
                mine(page)
            elif reader == "shelf":
                open_shelf(page)
                books(page).first.click()
            else:
                tools(page)
                page.click("#lend-tale")
                expect(page.locator("#visitor")).to_be_visible()
            expect(page.locator(".my-discovery")).to_have_count(0)
            choose_route(page, 15)
            make(page, "read")
            choose_route(page, 8)
            box = show(page, [8, 15], 8)
            expect(box.locator("[data-ending='8']")).to_have_attribute("aria-current", "page")
            box.locator("[data-ending='15']").tap()
            arrive(page, 15)
            expect(page.locator(".my-copy h2")).to_be_focused()
            expect(page.locator(".my-actor")).to_have_attribute("data-playing", "rest")
            expect(page.locator(".my-actor")).to_have_attribute("data-look", "baby")
            expect_discovery(page, 2, 8)
            make(page, "up")
            arrive(page, 7)
            expect(branch(page, 15)).to_have_attribute("data-state", "read")
            expect(branch(page, 14)).to_have_attribute("data-state", "new")
            show(page, [8, 15], 8)
            page.keyboard.press("Enter")
            arrive(page, 8)
            make(page, "another")
            arrive(page, 4)
            expect(branch(page, 9)).to_be_focused()
            page.keyboard.press("Enter")
            arrive(page, 9)
            expect_discovery(page, 3, 8)
            make(page, "read")
            for no in (2, 3):
                expect(branch(page, no)).to_have_attribute("data-state", "more")
            if reader == "shelf":
                page.locator(".tale-shelf [data-do=close]").press("Enter")
                page.locator("#help .close").press("Enter")
            else:
                close_book(page)
            self.assertEqual(page.evaluate("albumWrites"), [])
            self.assertEqual((records(page), volumes(page)), before)

    def test_double_tap_cancel_replays_and_edit_reset(self):
        page = self.open()
        choose_route(page, 8)
        make(page, "read")
        choose_route(page, 9)
        page.locator(".my-actor").press("Enter")
        tap_twice(page, ".my-discovery", "[data-ending='8']")
        tap_twice(page, "[data-ending-close]", "[data-make=read]")
        arrive(page, 9)
        expect(page.locator(".my-actor")).to_have_attribute("data-step", "1")
        show(page, [8, 9], 9)
        tap_twice(page, "[data-ending='8']", "[data-make=another]")
        arrive(page, 8)
        expect(page.locator(".my-actor")).to_have_attribute("data-step", "0")
        make(page, "edit")
        field(page, "line").fill("새 이야기")
        ready(page)
        make(page, "read")
        expect(page.locator(".my-discovery")).to_have_count(0)
        choose_route(page, 9)
        show(page, [9], 9)


if __name__ == "__main__":
    unittest.main(verbosity=2)
