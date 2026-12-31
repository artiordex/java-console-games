"""빈 원고에서 보관한 동화를 다른 주인공의 새 이야기로 바꿔 쓴다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_duet import choose, pair
from browser_recovery import fail_once, records, tools
from browser_release_review import add_friend, full_album, ready, rename, seed_local
from browser_tale import append, branch, check_page, close_book, field, make, mine
from browser_tale_puzzle import change_map
from browser_tale_shelf import archive, books, shelf, volumes
from browser_toy_edges import add_line


def copy(page):
    make(page, "borrow")
    books(page).first.click()
    shelf(page).locator("[data-shelf=copy]").press("Enter")
    shelf(page).locator("[data-shelf=confirm-copy]").press("Enter")
    expect(shelf(page)).to_have_count(0)
    check_page(page, 1, "edit")
    ready(page)


class ReuseTale(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, full=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if full:
            seed_local(page, "ludus.toy.v2", full_album())
        page.goto(page.url + "toy/")
        ready(page)
        if not full:
            add_friend(page)
        return page

    def create_original(self, page):
        page.click("#journey")
        rename(page, "구름이")
        change_map(page)
        pair(page, 0)
        append(page, "leaf")
        field(page, "line").fill("같이 배를 타자.")
        make(page, "attach")
        make(page, "cast")
        make(page, "flip")
        make(page, "up")
        archive(page, "노란 배의 여행")
        close_book(page)

    def test_second_hero_writes_another_ending_without_changing_the_first(self):
        page = self.open()
        self.create_original(page)
        original = volumes(page)
        page.click("#draw")
        add_line(page)
        page.click("[data-paint=save]")
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        ready(page)
        page.click("#journey")
        rename(page, "물방울")
        page.click("#journey-tab-mine")
        before = records(page)
        page.set_viewport_size({"width": 390, "height": 844})
        copy(page)
        after = records(page)
        self.assertEqual(after["companion:2"], before["companion:1"])
        self.assertEqual(after["ink:2"], before["ink:2"])
        self.assertNotEqual(after["ink:2"], before["ink:1"])
        hero = json.loads(after["member:2"])
        self.assertEqual(hero.pop("tale"), json.loads(before["member:1"])["tale"])
        self.assertEqual(hero, json.loads(before["member:2"]))
        self.assertNotIn("trail", hero)
        self.assertEqual(volumes(page), original)
        expect(page.locator("[data-make=borrow]")).to_be_hidden()
        make(page, "undo")
        ready(page)
        expect(field(page, "title")).to_have_value("")
        expect(page.locator("[data-make=borrow]")).to_be_visible()
        self.assertNotIn("companion:2", records(page))
        copy(page)
        append(page, "home")
        field(page, "line").fill("내 친구가 집을 찾아왔어.")
        make(page, "up")
        archive(page, "물방울의 새 결말")
        close_book(page)
        page.reload()
        ready(page)
        self.assertEqual(records(page)["member:1"], before["member:1"])
        self.assertEqual(records(page)["ink:1"], before["ink:1"])
        self.assertEqual(len(volumes(page)), 2)
        self.assertEqual({key:volumes(page)[key] for key in original}, original)
        mine(page)
        branch(page, 2).click()
        expect(page.locator("[data-make=solve]")).to_be_visible()
        make(page, "act")
        expect(page.locator(".cast-drawing")).to_be_visible()
        make(page, "read")
        branch(page, 3).click()
        expect(page.locator(".my-bubble")).to_have_text("내 친구가 집을 찾아왔어.")
        close_book(page)
        tools(page)
        page.click("#lend-tale")
        expect(page.locator("[data-make=borrow],[data-make=map],[data-shelf=copy]")).to_have_count(0)

    def test_non_blank_draft_never_offers_to_import_over_it(self):
        page = self.open()
        mine(page)
        button = page.locator("[data-make=borrow]")
        expect(button).to_be_visible()
        field(page, "line").fill("나는")
        expect(button).to_be_hidden()
        field(page, "line").fill("")
        expect(button).to_be_visible()
        page.click("[data-motion=dance]")
        expect(button).to_be_hidden()
        page.click("[data-motion=hop]")
        expect(button).to_be_visible()
        make(page, "change")
        page.click("[data-place=moon]")
        expect(button).to_be_hidden()
        make(page, "undo")
        expect(button).to_be_visible()
        pair(page, 0)
        expect(button).to_be_hidden()
        make(page, "undo")
        change_map(page)
        make(page, "attach")
        expect(button).to_be_hidden()
        close_book(page)
        page.reload()
        ready(page)
        mine(page)
        make(page, "edit")
        expect(button).to_be_hidden()

    def test_full_album_and_write_failure_leave_the_only_copy_on_the_shelf(self):
        page = self.open(full=True)
        mine(page)
        append(page, "moon")
        make(page, "up")
        archive(page, "달빛 이야기")
        close_book(page)
        original = volumes(page)
        page.click("#album")
        choose(page, 99)
        ready(page)
        before = records(page)
        mine(page)
        fail_once(page)
        copy(page)
        expect(page.locator("#warning")).to_be_visible()
        expect(field(page, "title")).to_have_value("달빛 이야기")
        self.assertEqual(volumes(page), original)
        self.assertEqual(records(page), before)
        page.click("#retry-save")
        expect(page.locator("#warning")).to_be_hidden()
        close_book(page)
        after = records(page)
        self.assertEqual(after["header"]["ids"], list(range(101)))
        self.assertEqual(after["header"]["active"], 99)
        self.assertEqual(after["member:100"], before["member:100"])
        self.assertEqual(json.loads(after["member:99"])["tale"], json.loads(before["member:100"])["tale"])
        for key in before:
            if key not in ("header", "member:99"):
                self.assertEqual(after[key], before[key], key)
        self.assertEqual(volumes(page), original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
