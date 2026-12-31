"""동화 각 쪽의 길을 붙이고 읽고 보관하고 빌려주는 여정을 임시 Chromium에서 검증한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records, tools
from browser_release_review import ready, rename
from browser_tale import append, branch, check_page, close_book, field, make, mine, saved_member
from browser_tale_shelf import books, open_shelf, volumes
from browser_toy_edges import add_line
from browser_trail_storage import maker, save


FIRST = {"version": 1, "goal": 10, "rocks": [1, 3, 4]}
SECOND = {"version": 1, "goal": 9, "rocks": [1, 3]}
TITLE = "밤하늘을 건너는 작은 친구"


def map_in_book(page):
    page.click("#journey-tab-path")
    page.click('[data-do="custom"]')
    expect(maker(page)).to_have_attribute("data-mode", "edit")
    return maker(page)


def change_map(page, goal=10, *, save_on_close=False):
    dialog = map_in_book(page)
    dialog.locator(f'[data-cell="{goal}"]').tap()
    dialog.locator('[data-tool="rock"]').tap()
    dialog.locator('[data-cell="4"]').tap()
    if save_on_close:
        page.keyboard.press("Escape")
        dialog.locator('[data-confirm="save-close"]').click()
    else:
        save(page)
        page.keyboard.press("Escape")
    expect(maker(page)).to_have_count(0)
    expect(page.locator('[data-do="custom"]')).to_be_focused()
    ready(page)
    page.click("#journey-tab-mine")


def fork(page):
    field(page, "title").fill(TITLE)
    append(page, "sky")
    field(page, "sign").fill("구름 위의 별길")
    field(page, "line").fill("반짝이는 별을 찾자!")
    make(page, "attach")
    make(page, "up")
    append(page, "sky")
    field(page, "sign").fill("구름 위의 쉼터")
    make(page, "read")
    ready(page)


def puzzles(hero):
    return {p["no"]: p["trail"] for p in hero["tale"]["pages"] if "trail" in p}


def scroll_offsets(page):
    return page.evaluate("""() => Array.from(document.querySelectorAll(
        'html, body, .journey, .shelf-body, .my-spread, .my-copy, .my-bubble'
    ), el => [el.scrollLeft, el.scrollTop])""")


class TalePuzzle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        page.click("#draw")
        add_line(page)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        ready(page)
        page.click("#journey")

    def check_width(self):
        overflow = self.page.evaluate("""() => Array.from(document.querySelectorAll(
            'html, .journey, .my-copy, .my-trail, .my-ways, .my-bubble, .trail-maker,' +
            '.tm-layout, .tm-place, .tm-solve, .tm-arrows, .tm-play-controls'
        )).filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          .map(el => [el.className || el.tagName, el.clientWidth, el.scrollWidth])""")
        self.assertEqual(overflow, [], self.page.viewport_size)

    def solve(self, *, keyboard=False):
        page = self.page
        self.check_width()
        check_page(page, 2, "read")
        opener = page.locator('[data-make="solve"]')
        opener.evaluate("button => button.scrollIntoView({block:'center'})")
        expect(opener).to_be_in_viewport(ratio=0.95)
        before = scroll_offsets(page)
        if keyboard:
            opener.press("Enter")
        else:
            opener.tap()
        dialog = maker(page)
        expect(dialog).to_have_attribute("data-mode", "solve")
        if page.locator("#visitor").is_visible():
            self.assertNotIn("별솔나무", page.locator("body").inner_html())
        expect(dialog.locator('[data-tm="save"],[data-tm="edit"]')).to_have_count(0)
        expect(dialog.locator('[data-cell]:disabled')).to_have_count(12)
        expect(dialog.locator(".tm-goal")).to_have_attribute("data-cell", "10")
        rocks = dialog.locator(".tm-rock").evaluate_all("els => els.map(el => +el.dataset.cell)")
        self.assertEqual(rocks, FIRST["rocks"])
        self.check_width()
        for _ in range(2):
            dialog.locator('[data-move="right"]').tap()
        run = dialog.locator('[data-tm="run"]')
        run.tap()
        expect(run).to_have_attribute("data-solved", "true")
        expect(dialog.locator(".tm-play-status")).to_contain_text("별을 찾았어")
        self.check_width()
        if keyboard:
            page.keyboard.press("Escape")
        else:
            dialog.locator('[data-tm="close"]').tap()
        expect(page.locator(".trail-maker")).to_have_count(0)
        expect(opener).to_be_focused()
        check_page(page, 2, "read")
        self.assertEqual(scroll_offsets(page), before, page.viewport_size)
        return before

    def test_small_portrait_and_landscape_keep_the_page_scroll_and_focus(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 480})
        change_map(page)
        fork(page)
        branch(page, 2).tap()
        make(page, "edit")
        field(page, "line").fill("달" * 48)
        field(page, "sign").fill("해" * 14)
        append(page, "home")
        make(page, "up")
        append(page, "moon")
        make(page, "read")
        ready(page)
        initial = records(page)
        for width, height in [(320, 480), (568, 320)]:
            with self.subTest(width=width, height=height):
                page.set_viewport_size({"width": width, "height": height})
                branch(page, 2).tap()
                offsets = self.solve(keyboard=width > height)
                self.assertTrue(any(top for left, top in offsets), offsets)
                expect(page.locator(".my-bubble")).to_have_text("달" * 48)
                branch(page, 5).tap()
                check_page(page, 5, "read")
                expect(page.locator(".my-trail")).to_have_count(0)
                make(page, "read")
                self.assertEqual(records(page), initial)

    def test_archived_story_keeps_its_own_page_when_both_sources_change(self):
        page = self.page
        change_map(page)
        fork(page)
        make(page, "archive")
        expect(page.locator('[data-make="new"]')).to_be_visible()
        stored = volumes(page)
        archived = json.loads(stored["1"])
        self.assertEqual(puzzles(archived), {2: FIRST})
        self.assertNotIn("trail", archived)
        change_map(page, 9)
        branch(page, 2).click()
        make(page, "edit")
        make(page, "detach")
        make(page, "attach")
        close_book(page)
        page.reload()
        ready(page)
        self.assertEqual(puzzles(saved_member(page)), {2: SECOND})
        current = records(page)
        page.set_viewport_size({"width": 568, "height": 320})
        open_shelf(page)
        books(page).click()
        expect(page.locator(".my-copy h3")).to_have_text(TITLE)
        branch(page, 2).click()
        expect(page.locator('[data-make="edit"]')).to_have_count(0)
        self.solve(keyboard=True)
        self.assertEqual(volumes(page), stored)
        self.assertEqual(records(page), current)

    def test_guest_can_only_solve_the_map_inside_the_shared_story(self):
        page = self.page
        rename(page, "별솔나무")
        change_map(page)
        fork(page)
        change_map(page, 9)
        close_book(page)
        current = records(page)
        page.set_viewport_size({"width": 320, "height": 480})
        tools(page)
        page.tap("#lend-tale")
        check_page(page, 1, "read")
        expect(page.locator(".my-copy h3")).to_have_text(TITLE)
        branch(page, 3).tap()
        expect(page.locator(".my-trail")).to_have_count(0)
        make(page, "up")
        branch(page, 2).tap()
        expect(page.locator('[data-make="edit"],[data-make="attach"],[data-make="detach"]')).to_have_count(0)
        self.solve()
        self.assertNotIn("별솔나무", page.locator("body").inner_html())
        page.click("#journey-tab-path")
        expect(page.locator('[data-do="custom"]')).to_have_count(0)
        close_book(page)
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)
        tools(page)
        page.tap("#lend-trail")
        expect(maker(page).locator(".tm-goal")).to_have_attribute("data-cell", "9")
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        self.assertNotIn(TITLE, page.locator("body").inner_html())
        self.assertEqual(records(page), current)

    def test_failed_attachment_can_be_retried_after_play_without_replacing_the_map(self):
        page = self.page
        change_map(page)
        fork(page)
        change_map(page, 9)
        branch(page, 2).click()
        make(page, "edit")
        current = records(page)
        fail_once(page)
        make(page, "detach")
        expect(page.locator(".journey #warning")).to_be_visible()
        self.assertEqual(records(page), current)
        make(page, "undo")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertEqual(puzzles(saved_member(page)), {2: FIRST})
        branch_data = records(page)
        make(page, "up")
        branch(page, 3).click()
        fail_once(page)
        make(page, "attach")
        expect(page.locator(".journey #warning")).to_be_visible()
        self.assertEqual(records(page), branch_data)
        make(page, "solve")
        expect(maker(page).locator(".tm-goal")).to_have_attribute("data-cell", "9")
        page.keyboard.press("Escape")
        expect(page.locator(".journey #retry-save")).to_be_visible()
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        check_page(page, 3, "edit")
        close_book(page)
        page.reload()
        ready(page)
        saved = saved_member(page)
        self.assertEqual(saved["trail"], SECOND)
        self.assertEqual(puzzles(saved), {2: FIRST, 3: SECOND})

    def test_returning_to_the_opening_layout_after_a_save_requires_a_choice(self):
        page = self.page
        dialog = map_in_book(page)
        dialog.locator('[data-cell="10"]').click()
        save(page)
        dialog.locator('[data-cell="6"]').click()
        expect(dialog.locator('[data-tm="save"]')).to_be_enabled()
        page.keyboard.press("Escape")
        expect(dialog.locator(".tm-confirm")).to_be_visible()
        dialog.locator('[data-confirm="save-close"]').click()
        expect(dialog).to_have_count(0)
        page.click("#journey-tab-mine")
        make(page, "attach")
        ready(page)
        self.assertEqual(puzzles(saved_member(page))[1]["goal"], 6)

    def test_each_branch_keeps_the_attached_layout_through_detach_and_undo(self):
        page = self.page
        page.click("#journey-tab-mine")
        expect(page.locator(".my-trail")).to_have_count(0)
        change_map(page)
        expect(page.locator('[data-make="attach"]')).to_be_visible()
        fork(page)
        self.assertEqual(puzzles(saved_member(page)), {2: FIRST})
        change_map(page, 9, save_on_close=True)
        branch(page, 3).click()
        check_page(page, 3, "read")
        expect(page.locator(".my-trail")).to_have_count(0)
        make(page, "edit")
        make(page, "attach")
        expect(page.locator('[data-make="solve"]')).to_be_focused()
        ready(page)
        self.assertEqual(puzzles(saved_member(page)), {2: FIRST, 3: SECOND})
        make(page, "up")
        branch(page, 2).click()
        make(page, "detach")
        expect(page.locator('[data-make="attach"]')).to_be_focused()
        ready(page)
        self.assertEqual(puzzles(saved_member(page)), {3: SECOND})
        make(page, "undo")
        check_page(page, 2, "edit")
        field(page, "line").fill("오늘도 별이 떴어.")
        close_book(page)
        page.reload()
        ready(page)
        saved = saved_member(page)
        self.assertEqual(saved["trail"], SECOND)
        self.assertEqual(puzzles(saved), {2: FIRST, 3: SECOND})
        mine(page)
        branch(page, 2).click()
        expect(page.locator(".my-bubble")).to_have_text("오늘도 별이 떴어.")


if __name__ == "__main__":
    unittest.main(verbosity=2)
