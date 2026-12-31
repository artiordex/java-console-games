"""동화 지도의 갈림길 탐색, 원문 보존과 읽기 전용 화면을 임시 Chromium에서 확인한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import album, compact, watch_writes
from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import ready, seed_local
from browser_tale import append, branch, check_page, close_book, field, make, mine
from browser_tale_shelf import books, open_shelf, volumes


FULL = tuple(range(1, 16))
TITLE = '<q>달빛</q> & "별"'.ljust(20, "꽃")


def scene(no):
    page = {
        "no": no,
        "place": "sky" if no % 2 else "leaf",
        "motion": "hop",
        "line": f'<q>{no}</q> & "말풍선"'.ljust(48, "달"),
        "sign": f"<q>{no}</q> &".ljust(14, "별") if no != 1 else "",
    }
    if no == 1:
        page["duet"] = "meet"
    if no == 14:
        page["duet"] = "flip"
        page["trail"] = {"version": 1, "goal": 10, "rocks": [1, 3, 4]}
    return page


def dialog(page):
    return page.locator("dialog.tale-map[open]")


def opener(page):
    return page.locator('[data-make="map"]')


def choice(page, number):
    return dialog(page).locator(f'button[data-map-page="{number}"]')


def open_map(page, current):
    opener(page).press("Enter")
    expect(dialog(page)).to_be_visible()
    expect(dialog(page).locator('[aria-current="page"]')).to_have_count(1)
    expect(choice(page, current)).to_have_attribute("aria-current", "page")
    expect(choice(page, current)).to_be_focused()


def arrive(page, number):
    expect(page.locator("dialog.tale-map")).to_have_count(0)
    check_page(page, number, "edit")
    expect(page.locator("#journey-tab-mine")).to_have_attribute("aria-selected", "true")


def press(page, key, number):
    page.keyboard.press(key)
    expect(choice(page, number)).to_be_focused()
    expect(choice(page, number)).to_be_in_viewport(ratio=0.9)


class TaleMapReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, numbers=FULL, *, edit=True):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed = album()
        story = seed["friends"][1]["tale"]
        story["title"] = TITLE
        story["pages"] = [scene(no) for no in numbers]
        seed_local(page, "ludus.toy.v2", compact(seed))
        page.goto(page.url + "toy/")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        watch_writes(page)
        mine(page)
        check_page(page, 1, "read")
        if edit:
            make(page, "edit")
        return page

    def assert_tree(self, page, numbers):
        ends = [n for n in numbers if 2*n not in numbers and 2*n+1 not in numbers]
        view = dialog(page)
        buttons = view.locator("button[data-map-page]")
        data = buttons.evaluate_all("""nodes => nodes.map(button => ({
            no: Number(button.dataset.mapPage), label: button.getAttribute('aria-label'),
            name: button.querySelector('span').textContent,
            end: button.textContent.includes('★'),
        }))""")
        self.assertEqual(sorted(item["no"] for item in data), list(numbers))
        self.assertEqual(sorted(item["no"] for item in data if item["end"]), ends)
        expect(view.locator("header")).to_contain_text(f"{len(numbers)}쪽 · 결말 {len(ends)}개")
        expect(view.locator("q")).to_have_count(0)
        for item in data:
            no = item["no"]
            name = TITLE if no == 1 else scene(no)["sign"]
            self.assertEqual(item["name"], name)
            self.assertIn(name, item["label"])
            self.assertIn(f"{no}쪽", item["label"])
            self.assertEqual("결말" in item["label"], no in ends)

    def assert_no_writes(self, page, original):
        ready(page)
        self.assertEqual(page.evaluate("window.albumWrites"), [])
        self.assertEqual(records(page), original)

    def test_full_map_navigates_all_levels_without_writing_and_escape_restores_focus(self):
        page = self.open()
        original = records(page)
        open_map(page, 1)
        self.assert_tree(page, FULL)
        expect(choice(page, 1)).to_have_accessible_name(re.compile("짝꿍"))
        expect(choice(page, 14)).to_have_accessible_name(re.compile("길 찾기"))
        expect(choice(page, 14)).to_have_accessible_name(re.compile("변신"))
        for key, target in [
            ("ArrowRight", 2), ("ArrowDown", 3), ("ArrowUp", 2),
            ("ArrowRight", 4), ("ArrowDown", 5), ("ArrowRight", 10),
            ("ArrowUp", 9), ("ArrowLeft", 4), ("Home", 1), ("End", 15),
        ]:
            press(page, key, target)
        expect(choice(page, 1)).to_have_attribute("aria-current", "page")
        page.keyboard.press("Enter")
        arrive(page, 15)
        expect(page.locator(".my-copy h2")).to_be_focused()
        expect(field(page, "sign")).to_have_value(scene(15)["sign"])
        expect(field(page, "line")).to_have_value(scene(15)["line"])
        open_map(page, 15)
        press(page, "Home", 1)
        page.keyboard.press("Escape")
        arrive(page, 15)
        expect(opener(page)).to_be_focused()
        self.assert_no_writes(page, original)

    def test_missing_children_and_gaps_between_cousins_are_skipped(self):
        numbers = (1, 2, 3, 5, 7, 10, 15)
        page = self.open(numbers)
        original = records(page)
        open_map(page, 1)
        self.assert_tree(page, numbers)
        for key, target in [
            ("ArrowRight", 2), ("ArrowRight", 5), ("ArrowDown", 7),
            ("ArrowRight", 15), ("ArrowUp", 10), ("ArrowLeft", 5),
            ("ArrowLeft", 2), ("End", 15),
        ]:
            press(page, key, target)
        choice(page, 7).tap()
        arrive(page, 7)
        make(page, "up")
        check_page(page, 3, "edit")
        self.assert_no_writes(page, original)

    def test_end_uses_the_last_branch_and_a_jump_does_not_consume_undo(self):
        # 앞 갈래의 번호가 더 커도 마지막 결말은 지도에서 맨 아래인 3쪽이다.
        numbers = (1, 2, 3, 4, 5, 8, 9, 10)
        page = self.open(numbers)
        original = records(page)
        open_map(page, 1)
        self.assert_tree(page, numbers)
        press(page, "End", 3)
        press(page, "ArrowRight", 3)
        press(page, "ArrowLeft", 1)
        press(page, "Tab", 2)
        page.keyboard.press("Enter")
        arrive(page, 2)
        field(page, "line").fill("지도를 열기 전의 수정")
        ready(page)
        revised = records(page)
        self.assertNotEqual(revised["member:1"], original["member:1"])
        open_map(page, 2)
        choice(page, 10).tap()
        arrive(page, 10)
        self.assertEqual(records(page), revised)
        make(page, "undo")
        check_page(page, 2, "edit")
        ready(page)
        expect(field(page, "line")).to_have_value(scene(2)["line"])
        self.assertEqual(records(page)["member:1"], original["member:1"])

    def test_one_remaining_right_branch_is_still_reachable_then_the_map_disappears(self):
        page = self.open((1,))
        expect(opener(page)).to_have_count(0)
        append(page, "dawn")
        make(page, "up")
        append(page, "sky")
        make(page, "up")
        branch(page, 2).click()
        make(page, "remove")
        make(page, "cut")
        ready(page)
        open_map(page, 1)
        expect(dialog(page).locator("button[data-map-page]")).to_have_count(2)
        expect(choice(page, 2)).to_have_count(0)
        press(page, "ArrowRight", 3)
        page.keyboard.press("Enter")
        arrive(page, 3)
        make(page, "remove")
        make(page, "cut")
        ready(page)
        check_page(page, 1, "edit")
        expect(opener(page)).to_have_count(0)
        make(page, "undo")
        open_map(page, 3)
        press(page, "ArrowLeft", 1)
        press(page, "End", 3)
        page.keyboard.press("Escape")
        arrive(page, 3)

    def test_jump_updates_only_the_selected_scene_and_keeps_its_puzzle_and_companion(self):
        page = self.open()
        original = records(page)
        open_map(page, 1)
        choice(page, 14).tap()
        arrive(page, 14)
        self.assert_no_writes(page, original)
        line = '<q>새 말풍선</q> & "별"'
        field(page, "line").fill(line)
        ready(page)
        after = records(page)
        expected = json.loads(original["member:1"])
        expected["tale"]["pages"][13]["line"] = line
        self.assertEqual(json.loads(after["member:1"]), expected)
        self.assertNotEqual(after["header"]["revision"], original["header"]["revision"])
        self.assertEqual({**after["header"], "revision": None},
                         {**original["header"], "revision": None})
        for key in original.keys() - {"header", "member:1"}:
            self.assertEqual(after[key], original[key])
        page.reload()
        ready(page)
        mine(page)
        make(page, "edit")
        open_map(page, 1)
        choice(page, 14).click()
        arrive(page, 14)
        expect(field(page, "line")).to_have_value(line)
        expect(page.locator(".my-bubble")).to_have_text(line)
        expect(page.locator(".my-spread q")).to_have_count(0)
        expect(page.locator('[data-make="solve"]')).to_be_visible()
        expect(page.locator('[data-duet="flip"]')).to_be_visible()

    def test_small_screen_rotation_keeps_every_page_reachable(self):
        page = self.open()
        original = records(page)
        page.set_viewport_size({"width": 320, "height": 480})
        opener(page).tap()
        expect(choice(page, 1)).to_be_focused()
        press(page, "End", 15)
        for width, height in ((320, 480), (568, 320), (320, 568)):
            with self.subTest(width=width, height=height):
                page.set_viewport_size({"width": width, "height": height})
                page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
                expect(choice(page, 15)).to_be_focused()
                expect(choice(page, 15)).to_be_in_viewport(ratio=0.9)
                self.assert_tree(page, FULL)
                problem = dialog(page).evaluate("""box => {
                    const overflow = [document.documentElement, box, box.querySelector('header')]
                        .filter(node => node.scrollWidth > node.clientWidth + 1);
                    const outside = [...box.querySelectorAll('button[data-map-page]')].filter(el => {
                        el.scrollIntoView({block:'center', inline:'nearest'});
                        const r = el.getBoundingClientRect();
                        const hit = document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
                        return r.x < -1 || r.right > innerWidth + 1 || !el.contains(hit);
                    });
                    return [overflow.map(node => node.tagName), outside.map(node => node.dataset.mapPage)];
                }""")
                self.assertEqual(problem, [[], []])
                press(page, "Home", 1)
                press(page, "End", 15)
        choice(page, 15).tap()
        arrive(page, 15)
        open_map(page, 15)
        dialog(page).locator("[data-map-close]").tap()
        arrive(page, 15)
        expect(opener(page)).to_be_focused()
        self.assert_no_writes(page, original)

    def test_reader_archive_and_borrower_have_no_editing_map(self):
        page = self.open(edit=False)
        original = records(page)
        expect(opener(page)).to_have_count(0)
        make(page, "archive")
        expect(page.locator('[data-make="new"]')).to_be_visible()
        archived = volumes(page)
        close_book(page)
        open_shelf(page)
        books(page).click()
        check_page(page, 1, "read")
        expect(opener(page)).to_have_count(0)
        branch(page, 3).tap()
        expect(opener(page)).to_have_count(0)
        expect(page.locator("dialog.tale-map")).to_have_count(0)
        self.assert_no_writes(page, original)
        page.reload()
        ready(page)
        tools(page)
        page.click("#lend-tale")
        check_page(page, 1, "read")
        expect(opener(page)).to_have_count(0)
        branch(page, 2).tap()
        expect(page.locator('[data-make="map"],[data-make="edit"],dialog.tale-map')).to_have_count(0)
        self.assertEqual(records(page), original)
        self.assertEqual(volumes(page), archived)


if __name__ == "__main__":
    unittest.main(verbosity=2)
