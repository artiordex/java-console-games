# 파일명: browser_first_story.py
# 경로: tests/browser_first_story.py
# 목적: 성장 그림책에서 여는 첫 동화의 입력과 원고 보존을 확인함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_care_preview import add_drawn_friend, real_care
from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import ready
from browser_tale import branch, check_page, close_book, field, make, saved_member
from browser_tale_fork_storage import (
    book_writes,
    fork_picker,
    member_writes,
    watch_member_writes,
)


def first_story(page):
    return page.get_by_role("button", name="두 갈래 동화 만들기")


class FirstStory(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        add_drawn_friend(page)
        self.page = page

    def test_first_tab_enters_picker_from_growth_and_cancel_does_not_write(self):
        page = self.page
        before = records(page)
        watch_member_writes(page)
        page.locator("#journey").press("Enter")
        expect(page.locator("#journey-tab-picture")).to_have_attribute("aria-selected", "true")
        page.keyboard.press("Tab")
        expect(first_story(page)).to_be_focused()
        page.keyboard.down("Enter")
        page.keyboard.down("Enter")
        page.keyboard.up("Enter")
        picker = fork_picker(page)
        expect(picker).to_have_count(1)
        expect(picker.locator("[data-fork-place]").first).to_be_focused()
        expect(picker.locator('[data-fork-place][aria-pressed="true"]')).to_have_count(0)
        page.keyboard.press("Space")
        expect(picker.locator("[data-fork-apply]")).to_be_disabled()
        page.keyboard.press("Escape")
        expect(picker).to_have_count(0)
        check_page(page, 1, "edit")
        expect(page.locator("[data-make=fork]")).to_be_focused()
        expect(page.locator("#journey-tab-mine")).to_have_attribute("aria-selected", "true")

        # 빈 원고를 읽거나 다른 편집 도구를 먼저 열어도 첫 쪽에서 다시 시작함
        for view in ("read", "looks", "append"):
            make(page, view)
            page.locator("#journey-tab-picture").press("Enter")
            first_story(page).press("Space")
            expect(picker).to_have_count(1)
            picker.locator("[data-fork-cancel]").press("Enter")
            check_page(page, 1, "edit")
            expect(page.locator("[data-make=fork]")).to_be_focused()
        close_book(page)
        self.assertEqual(records(page), before)
        self.assertEqual(book_writes(page), [])

    def test_wordless_touch_commit_once_undo_and_reopen(self):
        page = self.page
        real_care(page, "snack")
        real_care(page, "hug")
        before = saved_member(page)
        watch_member_writes(page)
        page.tap("#journey")
        for width, height in ((320, 480), (568, 320)):
            page.set_viewport_size({"width": width, "height": height})
            expect(first_story(page)).to_be_in_viewport(ratio=1)
            self.assertGreaterEqual(first_story(page).bounding_box()["height"], 44)
            self.assertTrue(page.locator("dialog.journey").evaluate(
                "el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight"
            ))
            page.tap('[data-picture="2"]')
            expect(first_story(page)).to_have_count(0)
            expect(page.locator("[data-do=try-care]")).to_be_visible()
            page.tap('[data-picture="1"]')
            box = first_story(page).bounding_box()
            for _ in range(2):
                page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            picker = fork_picker(page)
            expect(picker).to_have_count(1)
            expect(picker.locator("[data-fork-apply]")).to_be_disabled()
            picker.locator("[data-fork-place=meadow]").tap()
            expect(picker.locator("[data-fork-apply]")).to_be_disabled()
            picker.locator("[data-fork-place=sky]").tap()
            expect(picker.locator("[data-fork-apply]")).to_be_enabled()
            self.assertEqual(saved_member(page), before)
            self.assertEqual(book_writes(page), [])
            picker.locator("[data-fork-apply]").tap()
            ready(page)
            expect(branch(page, 2)).to_be_focused()
            expect(branch(page, 3)).to_be_visible()
            self.assertEqual(member_writes(page), [["put", "member:1"]])
            saved = saved_member(page)
            self.assertEqual([scene["place"] for scene in saved["tale"]["pages"]],
                             ["meadow", "meadow", "sky"])
            self.assertEqual(saved["tale"]["title"], "")
            self.assertEqual(saved["care"], before["care"])
            page.tap("#journey-tab-picture")
            expect(first_story(page)).to_have_count(0)
            page.tap("#journey-tab-mine")
            if width == 320:
                make(page, "undo")
                ready(page)
                self.assertEqual(saved_member(page), before)
                page.evaluate("forkBookWrites.length = 0")
                page.tap("#journey-tab-picture")
        close_book(page)
        page.reload()
        ready(page)
        page.tap("#journey")
        expect(first_story(page)).to_have_count(0)
        page.tap("#journey-tab-mine")
        check_page(page, 1, "read")
        self.assertEqual(saved_member(page), saved)

    def test_single_written_page_and_unwritten_guest_have_no_shortcut(self):
        page = self.page
        page.click("#journey")
        page.click("#journey-tab-mine")
        check_page(page, 1, "edit")
        field(page, "title").fill("한 장의 꿈")
        ready(page)
        before = records(page)
        page.click("#journey-tab-picture")
        expect(first_story(page)).to_have_count(0)
        close_book(page)
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#journey")
        expect(first_story(page)).to_have_count(0)
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        self.assertEqual(records(page), before)

    def test_read_only_album_has_no_shortcut(self):
        page = self.page
        add_drawn_friend(page)
        before = records(page, "ink:2")
        page.reload()
        expect(page.locator("#warning")).to_be_visible()
        page.click("#album")
        page.click('[data-album="select"][data-id="1"]')
        page.click("#journey")
        expect(first_story(page)).to_have_count(0)
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        self.assertEqual(records(page), before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
