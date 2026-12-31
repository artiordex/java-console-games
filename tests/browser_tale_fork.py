"""두 갈래 만들기로 모든 쪽을 채운 동화를 편집·지도·읽기에서 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import ready
from browser_tale import branch, check_page, close_book, make, mine


PLACE_NAMES = {
    "meadow": "꽃밭", "dawn": "아침 언덕", "leaf": "나뭇잎 배",
    "moon": "달빛 연못", "sky": "구름 위", "home": "우리 집",
}
RIGHT_PLACES = ("dawn", "leaf", "moon", "sky", "home", "meadow", "home")


def move_place_focus(page, current, target):
    names = tuple(PLACE_NAMES)
    position = names.index(current)
    goal = names.index(target)
    while position != goal:
        difference = goal - position
        if difference >= 3:
            key, position = "ArrowDown", position + 3
        elif difference <= -3:
            key, position = "ArrowUp", position - 3
        elif difference > 0:
            key, position = "ArrowRight", position + 1
        else:
            key, position = "ArrowLeft", position - 1
        page.keyboard.press(key)
    expect(page.locator(f'dialog.tale-fork [data-fork-place="{target}"]')).to_be_focused()


def fork(page, parent, right_place):
    opener = page.locator('[data-make="fork"]')
    expect(opener).to_be_visible()
    opener.press("Enter")
    dialog = page.locator("dialog.tale-fork[open]")
    expect(dialog).to_be_visible()
    first_place = dialog.locator('[data-fork-place="meadow"]')
    expect(first_place).to_be_focused()
    page.keyboard.press("Enter")
    expect(dialog.locator("[data-fork-apply]")).to_be_disabled()
    move_place_focus(page, "meadow", right_place)
    page.keyboard.press("Enter")
    expect(dialog.locator("[data-fork-apply]")).to_be_enabled()

    # Each side's look button changes its own preview; the right side cycles once
    # farther so the applied looks are visibly different.
    art = dialog.locator(".fork-art")
    first_before = art.nth(0).inner_html()
    dialog.locator('[data-fork-look="0"]').press("Enter")
    first_after = art.nth(0).inner_html()
    assert first_after != first_before, f"{parent}쪽 0번 모습 미리보기가 바뀌지 않음"
    second_before = art.nth(1).inner_html()
    right_look = dialog.locator('[data-fork-look="1"]')
    right_look.press("Enter")
    right_look.press("Enter")
    second_after = art.nth(1).inner_html()
    assert second_after != second_before, f"{parent}쪽 1번 모습 미리보기가 바뀌지 않음"

    dialog.locator("[data-fork-apply]").press("Enter")
    expect(dialog).to_have_count(0)
    expect(branch(page, parent * 2)).to_be_focused()
    expect(branch(page, parent * 2 + 1)).to_be_visible()
    check_page(page, parent, "edit")
    ready(page)


def go_edit(page, current, target):
    while current > 1:
        make(page, "up")
        current //= 2
    route = []
    cursor = target
    while cursor > 1:
        route.append(cursor)
        cursor //= 2
    for child in reversed(route):
        branch(page, child).press("Enter")
        current = child
        check_page(page, current, "edit")
    return current


class TaleFork(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def test_keyboard_forks_make_fifteen_pages_and_eight_readable_endings(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        page.click("#draw")
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Space"):
            page.keyboard.press(key)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        ready(page)
        mine(page)
        check_page(page, 1, "edit")

        # A single existing child keeps the two-way action unavailable. Undo it
        # to start the full tree from the untouched root.
        make(page, "append")
        page.locator('[data-place="dawn"]').press("Enter")
        check_page(page, 2, "edit")
        make(page, "up")
        expect(page.locator('[data-make="fork"]')).to_have_count(0)
        make(page, "undo")
        check_page(page, 1, "edit")

        current = 1
        for parent in range(1, 8):
            current = go_edit(page, current, parent)
            fork(page, parent, RIGHT_PLACES[parent - 1])
            current = parent

        saved = records(page)
        member = json.loads(saved["member:1"])
        tale = member["tale"]
        self.assertEqual(len(tale["pages"]), 15)
        self.assertEqual([scene["no"] for scene in tale["pages"]], list(range(1, 16)))
        self.assertEqual(tale["title"], "")
        for parent in range(1, 8):
            left, right = tale["pages"][2 * parent - 1:2 * parent + 1]
            self.assertEqual((left["no"], right["no"]), (2 * parent, 2 * parent + 1))
            self.assertEqual((left["place"], right["place"]), ("meadow", RIGHT_PLACES[parent - 1]))
            self.assertEqual((left.get("look"), right.get("look")), ("bud", "snack"))
            for scene in (left, right):
                self.assertEqual((scene["motion"], scene["line"], scene["sign"]), ("hop", "", ""))
                self.assertEqual(set(scene), {"no", "place", "motion", "line", "sign", "look"})
        endings = [scene["no"] for scene in tale["pages"]
                   if not any(child["no"] // 2 == scene["no"] for child in tale["pages"])]
        self.assertEqual(endings, list(range(8, 16)))

        make(page, "map")
        map_dialog = page.locator("dialog.tale-map[open]")
        expect(map_dialog.locator("header")).to_contain_text("15쪽 · 결말 8개")
        expect(map_dialog.locator("button[data-map-page]")).to_have_count(15)
        page.keyboard.press("End")
        expect(map_dialog.locator('[data-map-page="15"]')).to_be_focused()
        page.keyboard.press("Enter")
        check_page(page, 15, "edit")

        make(page, "read")
        check_page(page, 1, "read")
        for ending in range(8, 16):
            route = (ending // 4, ending // 2, ending)
            for depth, no in enumerate((1, *route)):
                scene = tale["pages"][no - 1]
                expect(page.locator(".my-actor")).to_have_attribute("data-look", scene.get("look", "now"))
                expect(page.locator(".my-action")).to_contain_text(PLACE_NAMES[scene["place"]] + "에서 폴짝폴짝!")
                if depth < len(route):
                    branch(page, route[depth]).press("Enter")
                    check_page(page, route[depth], "read")
            check_page(page, ending, "read")
            expect(page.locator(".my-end")).to_contain_text("이야기 끝")
            make(page, "read")
            check_page(page, 1, "read")

        close_book(page)
        owner_records = records(page)
        tools(page)
        page.locator("#lend-tale").press("Enter")
        check_page(page, 1, "read")
        expect(page.locator('[data-make="fork"], [data-make="edit"], .my-copy input')).to_have_count(0)
        branch(page, 3).press("Enter")
        check_page(page, 3, "read")
        expect(page.locator(".my-actor")).to_have_attribute("data-look", "snack")
        close_book(page)
        self.assertEqual(records(page), owner_records)


if __name__ == "__main__":
    unittest.main(verbosity=2)
