"""같은 친구의 판본을 번호와 첫 장면으로 구별하는 책장 회귀 시험."""

import copy
import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import LEGACY, album, compact
from browser_dev import local_page
from browser_release_review import ready, seed_local
from browser_shelf_scale import manuscript
from browser_tale import mine
from browser_tale_shelf import books, open_shelf, shelf, volumes
from browser_tale_undo import removed


COUNT = 35
PLACES = ("meadow", "dawn", "leaf", "moon", "sky", "home")
PLACE_NAMES = {
    "meadow": "꽃밭",
    "dawn": "아침 언덕",
    "leaf": "나뭇잎 배",
    "moon": "달빛 연못",
    "sky": "구름 위",
    "home": "우리 집",
}
TITLE = "같은 별 이야기"
TARGET = 34


def same_friend_volumes():
    base = manuscript(1)
    hero = json.loads(base)
    hero["id"] = 1
    hero["name"] = "별이"
    hero["position"] = [53000, 44500]
    hero["tale"]["title"] = TITLE
    raw = []
    for key in range(1, COUNT + 1):
        edition = copy.deepcopy(hero)
        edition["tale"]["pages"][0]["place"] = PLACES[(key - 1) % len(PLACES)]
        raw.append(compact(edition))
    return raw


class TaleCoverReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed = album()
        seed["active"] = 2
        seed_local(page, LEGACY, compact(seed))
        page.goto(page.url + "toy/")
        ready(page)
        page.set_viewport_size({"width": 320, "height": 480})
        open_shelf(page)
        self.assertEqual(volumes(page), {})
        self.original = volumes(page, add_raw=same_friend_volumes())
        self.assertEqual(len(self.original), COUNT)
        page.reload()
        ready(page)
        self.page = page

    def assert_cover(self, key):
        place = PLACES[(key - 1) % len(PLACES)]
        name = PLACE_NAMES[place]
        card = shelf(self.page).locator(f'[data-volume="{key}"]')
        expect(card.locator(".shelf-cover [data-place]")).to_have_attribute("data-place", place)
        expect(card.locator(".volume-number")).to_have_text(f"{key}번")
        expect(card).to_have_accessible_name(re.compile(rf"{key}번.*{re.escape(name)}"))

    def test_book_stays_in_focus_after_another_reader_adds_a_book_and_the_screen_rotates(self):
        page = self.page
        other = page.context.new_page()
        other.goto(page.url)
        ready(other)
        page.set_viewport_size({"width": 768, "height": 1024})
        open_shelf(page)
        box = shelf(page)
        for key in (31, 32):
            if key == 32:
                box.locator('[data-shelf=find]').click()
                box.locator('[data-search-input]').fill(TITLE)
                box.locator('[data-search=submit]').click()
                expect(box.locator('[data-shelf=clear-filter]')).to_be_visible()
            card = box.locator(f'[data-volume="{key}"]')
            card.press('Enter')
            expect(box.locator('.journey-bar .volume-number')).to_have_text(f'{key}번')
            volumes(other, add_raw=[self.original[str(key)]])
            page.keyboard.press('Escape')
            expect(card).to_be_focused()
            expect(box.locator('.shelf-list nav span')).to_have_text('2 / 8')
        nav = box.locator('[data-shelf-page=next]')
        nav.focus()
        for width, height in [(568, 320), (320, 480)]:
            page.set_viewport_size(dict(width=width, height=height))
            expect(nav).to_be_focused()
            expect(nav).to_be_in_viewport(ratio=0.98)

    def test_thirty_five_same_friend_editions_keep_their_scene_and_number_through_read_remove_restore_and_borrow(self):
        page = self.page
        open_shelf(page)
        box = shelf(page)
        expect(books(page)).to_have_count(5)
        expect(books(page).first).to_have_attribute("data-volume", "35")

        # The small-screen next-page control must be reachable without scrolling the book dialog.
        next_button = box.locator('.shelf-list nav [data-shelf-page="next"]')
        expect(next_button).to_be_visible()
        edge = next_button.evaluate("el => el.getBoundingClientRect().bottom")
        height = page.evaluate("window.innerHeight")
        self.assertLessEqual(edge, height, (edge, height))

        # The same title, friend, and page count still give every edition a distinct cover cue.
        for page_no in range(7):
            keys = list(range(COUNT - page_no * 5, COUNT - page_no * 5 - 5, -1))
            self.assertEqual(
                books(page).evaluate_all("buttons => buttons.map(b => Number(b.dataset.volume))"),
                keys,
            )
            for key in keys:
                self.assert_cover(key)
            if page_no < 6:
                box.locator('[data-shelf-page="next"]').click()
                expect(box.locator(".shelf-list nav span")).to_have_text(f"{page_no + 2} / 7")

        # Search cancellation restores the find control; a submitted scene search focuses its first result.
        box.locator('[data-shelf="find"]').click()
        expect(box.locator("[data-search-input]")).to_be_focused()
        box.locator('[data-search="cancel"]').click()
        expect(box.locator('[data-shelf="find"]')).to_be_focused()
        box.locator('[data-shelf="find"]').click()
        box.locator('[data-search-place="moon"]').click()
        box.locator('[data-search="submit"]').click()
        expect(books(page).first).to_have_attribute("data-volume", str(TARGET))
        expect(books(page).first).to_be_focused()
        self.assert_cover(TARGET)

        # Returning from a read returns focus to the exact edition, not another identical title.
        books(page).first.click()
        expect(box.locator(".journey-bar .volume-number")).to_have_text(f"{TARGET}번")
        box.locator('[data-shelf="list"]').click()
        expect(box.locator(f'[data-volume="{TARGET}"]')).to_be_focused()

        # Removal, the recovery card, and restoration all display and preserve the same key and raw record.
        box.locator(f'[data-volume="{TARGET}"]').click()
        box.locator(".shelf-remove").click()
        expect(box.locator(".shelf-ask .volume-number")).to_have_text(f"{TARGET}번")
        description = re.compile(rf"{TITLE}.*{TARGET}번.*별이.*달빛 연못")
        for button in box.locator(".shelf-ask button").all():
            expect(button).to_have_accessible_description(description)
        box.locator('[data-shelf="remove"]').click()
        active = dict(self.original)
        removed_raw = active.pop(str(TARGET))
        self.assertEqual(volumes(page), active)
        receipt = removed(page)
        self.assertEqual(len(receipt), 1)
        self.assertEqual(next(iter(receipt.values())), {"key": TARGET, "raw": removed_raw})
        box.locator("[data-restore-review]").click()
        expect(box.locator(".shelf-restore-ask .volume-number")).to_have_text(f"{TARGET}번")
        expect(box.locator('[data-restore="confirm"]')).to_have_accessible_description(description)
        box.locator('[data-restore="confirm"]').click()
        expect(box.locator(f'[data-volume="{TARGET}"]')).to_be_visible()
        expect(box.locator(f'[data-volume="{TARGET}"]')).to_be_focused()
        self.assertEqual(volumes(page), self.original)
        self.assertEqual(removed(page), {})

        # The same shelf's picker says “펼치기” and names the edition before copying it to a new hero.
        box.locator('[data-do="close"]').click()
        expect(box).to_have_count(0)
        if page.locator("#help[open]").count():
            page.keyboard.press("Escape")
            expect(page.locator("#help[open]")).to_have_count(0)
        mine(page)
        borrow = page.locator('[data-make="borrow"]')
        expect(borrow).to_be_visible()
        borrow.click()
        expect(shelf(page)).to_be_visible()
        chooser = shelf(page)
        chooser.locator('[data-shelf="find"]').click()
        chooser.locator('[data-search-place="moon"]').click()
        chooser.locator('[data-search="submit"]').click()
        selected = chooser.locator(f'[data-volume="{TARGET}"]')
        expect(selected).to_contain_text("펼치기")
        expect(selected).to_have_accessible_name(re.compile(rf"{TARGET}번.*달빛 연못.*펼치기"))
        selected.click()
        expect(chooser.locator(".journey-bar .volume-number")).to_have_text(f"{TARGET}번")
        chooser.locator('[data-shelf="copy"]').click()
        expect(chooser.locator(".shelf-copy-ask .volume-number")).to_have_text(f"{TARGET}번")
        expect(chooser.locator('[data-shelf="confirm-copy"]')).to_have_accessible_description(description)
        expect(chooser.locator(".shelf-copy-ask")).to_contain_text("원본 동화는 그대로 남아 있어")
        chooser.locator('[data-shelf="confirm-copy"]').click()
        expect(chooser).to_have_count(0)
        expect(page.locator('.my-copy [data-field="title"]')).to_have_value(TITLE)
        self.assertEqual(volumes(page), self.original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
