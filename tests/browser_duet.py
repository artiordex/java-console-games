"""같이 움직이고, 변신하고, 다시 읽는 쪽에서 짝꿍 그림의 범위를 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, remove, tools
from browser_release_review import add_friend, ready, rename
from browser_tale import append, branch, check_page, close_book, make, mine
from browser_tale_shelf import archive, books, open_shelf, volumes


def choose(page, slot):
    page.locator(f'[data-album="select"][data-id="{slot}"]').press("Enter")
    expect(page.locator(".toy-album")).to_have_count(0)


def pair(page, slot):
    make(page, "cast")
    choose(page, slot)
    expect(page.locator(".my-copy")).to_have_attribute("data-view", "duet")
    make(page, "meet")
    expect(page.locator("[data-make=cast]")).to_be_focused()


def two_routes(page):
    pair(page, 1)
    append(page, "moon")
    make(page, "cast")
    make(page, "flip")
    make(page, "up")
    append(page, "home")
    make(page, "up")


class DuetReview(unittest.TestCase):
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
        add_friend(page)
        page.click("#journey")
        rename(page, "햇살친구")
        close_book(page)
        page.click("#draw")
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowLeft", "Space"):
            page.keyboard.press(key)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        ready(page)
        self.page = page

    def assert_flip(self):
        page = self.page
        actor = page.locator(".my-actor")
        hero = actor.locator("span:first-child")
        buddy = actor.locator(".cast-drawing")
        expect(actor).to_have_attribute("aria-pressed", "false")
        expect(hero).to_be_visible()
        expect(buddy).to_be_hidden()
        actor.press("Space")
        expect(actor).to_be_focused()
        expect(actor).to_have_attribute("aria-pressed", "true")
        expect(hero).to_be_hidden()
        expect(buddy).to_be_visible()
        actor.tap()
        expect(hero).to_be_visible()
        expect(buddy).to_be_hidden()
        self.assertFalse(actor.evaluate("el => el.getAnimations({subtree:true}).length"))

    def test_page_cast_flip_archive_and_restore_without_original(self):
        page = self.page
        mine(page)
        two_routes(page)
        original = page.locator(".cast-drawing").inner_html()
        for w, h in ((1366, 900), (568, 320), (320, 480), (390, 844)):
            page.set_viewport_size({"width": w, "height": h})
            self.assertTrue(page.evaluate("""() => {
                const bounds = el => el.getBoundingClientRect();
                const [a,b] = Array.from(document.querySelectorAll('.my-actor span'), bounds);
                const box = bounds(document.querySelector('.tale-picture'));
                return a.width > 40 && b.width > 40 && a.right < b.left &&
                  box.left <= a.left && box.right >= b.right &&
                  [...document.querySelectorAll('.journey,.my-spread,.my-copy,.scene-tools')]
                    .every(el => el.scrollWidth <= el.clientWidth + 1);
            }"""), (w, h))
        archive(page, "들꽃을 만난 날")
        branch(page, 2).click()
        self.assert_flip()
        make(page, "read")
        branch(page, 3).click()
        expect(page.locator(".cast-drawing")).to_have_count(0)
        close_book(page)
        snapshot = volumes(page)
        self.assertNotIn("햇살친구", json.dumps(snapshot, ensure_ascii=False))
        remove(page, 1)
        page.reload()
        ready(page)
        mine(page)
        check_page(page, 1, "read")
        self.assertEqual(page.locator(".cast-drawing").inner_html(), original)
        close_book(page)
        open_shelf(page)
        books(page).click()
        self.assertEqual(page.locator(".cast-drawing").inner_html(), original)
        branch(page, 2).click()
        self.assert_flip()
        self.assertEqual(volumes(page), snapshot)

    def test_replace_requires_confirmation_then_detach_and_undo(self):
        page = self.page
        mine(page)
        two_routes(page)
        ready(page)
        original = records(page)
        for decision in ("keep-pair", "replace-pair"):
            make(page, "cast")
            make(page, "pick-pair")
            choose(page, 0)
            expect(page.locator(".my-copy")).to_contain_text("2곳")
            self.assertEqual(records(page), original)
            make(page, decision)
            make(page, "edit")
            ready(page)
            if decision == "keep-pair":
                self.assertEqual(records(page), original)
        self.assertEqual(records(page)["companion:2"], "[]")
        make(page, "cast")
        make(page, "solo")
        ready(page)
        expect(page.locator(".cast-drawing")).to_have_count(0)
        self.assertEqual(records(page)["companion:2"], "[]")
        branch(page, 2).click()
        self.assert_flip()
        make(page, "cast")
        make(page, "solo")
        ready(page)
        self.assertNotIn("companion:2", records(page))
        make(page, "undo")
        ready(page)
        self.assertEqual(records(page)["companion:2"], "[]")
        self.assert_flip()

    def test_visitor_receives_only_the_requested_story(self):
        page = self.page
        mine(page)
        two_routes(page)
        close_book(page)
        owner = records(page)
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#journey")
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        close_book(page)
        page.click("#return-owner")
        page.click("#owner-book")
        ready(page)
        tools(page)
        page.click("#lend-tale")
        check_page(page, 1, "read")
        expect(page.locator(".cast-drawing")).to_be_visible()
        expect(page.locator("body")).not_to_contain_text("햇살친구")
        expect(page.locator("[data-make=cast],[data-make=edit],[data-make=shelf]")).to_have_count(0)
        branch(page, 2).click()
        self.assert_flip()
        close_book(page)
        self.assertEqual(records(page), owner)

    def test_last_drawing_removed_but_existing_picture_can_be_detached(self):
        page = self.page
        remove(page, 2)
        page.click("#album")
        choose(page, 0)
        ready(page)
        mine(page)
        pair(page, 1)
        close_book(page)
        remove(page, 1)
        mine(page)
        make(page, "edit")
        make(page, "cast")
        expect(page.locator("[data-make=pick-pair]")).to_have_count(0)
        make(page, "solo")
        ready(page)
        self.assertNotIn("companion:0", records(page))
        expect(page.locator(".cast-drawing,[data-make=cast]")).to_have_count(0)
        make(page, "undo")
        expect(page.locator(".cast-drawing")).to_be_visible()
        close_book(page)
        self.assertIn("companion:0", records(page))


if __name__ == "__main__":
    unittest.main()
