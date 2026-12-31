"""책장 관리의 명시적 대여는 선택한 판본만 임시 방에 가져온다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_duet import pair
from browser_recovery import records, remove, tools
from browser_release_review import add_friend, ready, rename
from browser_tale import append, branch, close_book, field, make
from browser_tale_puzzle import change_map
from browser_tale_shelf import archive, books, shelf, volumes
from browser_toy_edges import add_line


ORIGINAL_TITLE = "원본 판본"
OTHER_TITLE = "선택하지 않은 판본"
CURRENT_TITLE = "현재 원고"
OLD_NAME = "예전 친구 이름"
CURRENT_NAME = "새 친구 이름"
HERO_WORDS = "원본 주인공의 말"
REPLY_WORDS = "원본 짝꿍의 대답"
CHILD_WORDS = "원본 다음 쪽의 말"


def add_original_friend(page):
    page.click("#draw")
    add_line(page)
    page.locator('[data-paint="save"]').click()
    expect(page.locator("#friend")).to_have_attribute("data-id", "1")
    ready(page)


def path_signature(locator):
    return locator.evaluate(
        "el => { const svg = el.querySelector(':scope > svg') || el.querySelector(':scope > span > svg'); "
        "return [...svg.querySelectorAll('path')].map(path => path.getAttribute('d')); }"
    )


def turn_to(page, room):
    page.locator("#turn").click()
    expect(page.locator("#stage")).to_have_attribute("data-room", room)


class VolumeLoan(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def test_management_loan_is_the_selected_frozen_edition_and_returns_owner(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        add_original_friend(page)

        # Archive a paired story with a connected custom trail and a second page.
        page.click("#journey")
        rename(page, OLD_NAME)
        change_map(page)
        pair(page, 0)
        field(page, "title").fill(ORIGINAL_TITLE)
        field(page, "line").fill(HERO_WORDS)
        field(page, "reply").fill(REPLY_WORDS)
        make(page, "attach")
        append(page, "moon")
        field(page, "line").fill(CHILD_WORDS)
        make(page, "up")
        archive(page, ORIGINAL_TITLE)
        expect(page.locator('[data-make="new"]')).to_be_visible()

        # Make a second book from the same friend; the later edition must not
        # get mixed into a loan of volume 1.
        make(page, "new")
        field(page, "title").fill(OTHER_TITLE)
        field(page, "line").fill("다른 판본의 말")
        archive(page, OTHER_TITLE)
        expect(page.locator('[data-make="new"]')).to_be_visible()

        # Keep private reading progress in the live album. A volume contains the
        # tale, not the owner's gamebook discoveries.
        page.locator("#journey-tab-story").click()
        page.locator('[data-choice="7"]').click()
        page.locator('[data-choice="15"]').click()
        ready(page)
        prior = records(page)
        old_member = json.loads(prior["member:1"])
        self.assertTrue(old_member["progress"]["story"]["endings"])
        stored = volumes(page)
        self.assertEqual(set(stored), {"1", "2"})
        first_volume = json.loads(stored["1"])
        self.assertEqual(first_volume["name"], OLD_NAME)
        self.assertNotIn("progress", first_volume)
        self.assertEqual(first_volume["tale"]["title"], ORIGINAL_TITLE)
        self.assertEqual(first_volume["tale"]["pages"][0]["line"], HERO_WORDS)
        self.assertEqual(first_volume["tale"]["pages"][0]["reply"], REPLY_WORDS)
        self.assertIn("trail", first_volume["tale"]["pages"][0])

        close_book(page)
        page.click("#journey")
        rename(page, "바뀐 이름")
        close_book(page)

        # Change the live picture, then delete and reuse the same friend number.
        page.click("#album")
        page.locator('[data-album="edit"][data-id="1"]').click()
        page.locator(".paint-board").focus()
        for key in ("Space", "ArrowDown", "Space"):
            page.keyboard.press(key)
        page.locator('[data-paint="save"]').click()
        ready(page)
        changed_old = records(page)
        self.assertNotEqual(changed_old["ink:1"], prior["ink:1"])
        remove(page, 1)
        add_friend(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        self.assertNotEqual(records(page)["ink:1"], prior["ink:1"])

        page.click("#journey")
        rename(page, CURRENT_NAME)
        page.click("#journey-tab-mine")

        # Import-only access to the same shelf cannot start a guest loan.
        expect(page.locator('[data-make="borrow"]')).to_be_visible()
        make(page, "borrow")
        chooser = shelf(page)
        expect(chooser).to_be_visible()
        books(page).first.click()
        expect(chooser.locator('[data-shelf="copy"]')).to_be_visible()
        expect(chooser.locator('[data-shelf="lend"]')).to_have_count(0)
        chooser.locator('[data-do="close"]').click()
        expect(chooser).to_have_count(0)
        expect(page.locator('.my-copy[data-view="edit"]')).to_be_visible()

        field(page, "title").fill(CURRENT_TITLE)
        make(page, "read")
        ready(page)
        expect(page.locator('[data-make="shelf"]:visible')).to_have_count(1)
        page.locator('[data-make="shelf"]:visible').click()
        own_shelf = shelf(page)
        expect(own_shelf).to_be_visible()
        books(page).first.click()
        expect(own_shelf.locator('[data-shelf="lend"]')).to_have_count(0)
        own_shelf.locator('[data-do="close"]').click()
        close_book(page)

        # The shortcut in the growth book is read-only too.
        turn_to(page, "garden")
        page.click("#journey")
        reader_opener = page.locator('[data-do="read-shelf"]')
        expect(reader_opener).to_be_visible()
        reader_opener.click()
        reader = shelf(page)
        expect(reader).to_be_visible()
        books(page).first.click()
        expect(reader.locator('[data-shelf="lend"]')).to_have_count(0)
        reader.locator('[data-do="close"]').click()
        close_book(page)

        owner = records(page)
        shelf_before = volumes(page)
        live_member = json.loads(owner["member:1"])
        self.assertEqual(live_member["name"], CURRENT_NAME)
        self.assertEqual(live_member["tale"]["title"], CURRENT_TITLE)
        self.assertNotEqual(owner["ink:1"], prior["ink:1"])
        self.assertEqual(owner["header"]["room"], "garden")

        # Only the management route opened from #open-tales is allowed to lend.
        tools(page)
        page.locator("#open-tales").click()
        manager = shelf(page)
        expect(manager).to_be_visible()
        expect(books(page)).to_have_count(2)
        selected_card = manager.locator('[data-volume="1"]')
        # Keep the actual frozen cover paths while the list is still present;
        # opening a volume replaces the list DOM with the reader.
        selected_signature = path_signature(selected_card.locator(".shelf-cover"))
        selected_card.click()
        lend = manager.locator('[data-shelf="lend"]')
        expect(lend).to_be_visible()
        self.assertTrue(selected_signature)

        lend.click()
        confirmation = manager.locator(".shelf-copy-ask")
        expect(confirmation).to_be_visible()
        expect(confirmation.locator('[data-shelf="cancel-lend"]')).to_be_visible()
        expect(confirmation.locator('[data-shelf="confirm-lend"]')).to_be_visible()
        expect(confirmation.locator("h2")).to_have_text(ORIGINAL_TITLE)
        expect(confirmation).to_contain_text("친구첩과 다른 책은 보이지 않아")
        confirmation.locator('[data-shelf="cancel-lend"]').click()
        expect(manager.locator('[data-shelf="lend"]')).to_be_visible()
        expect(page.locator("#visitor")).to_be_hidden()
        expect(page.locator("#stage")).to_have_attribute("data-room", "garden")

        manager.locator('[data-shelf="lend"]').click()
        manager.locator('[data-shelf="confirm-lend"]').click()
        expect(manager).to_have_count(0)
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#stage")).to_have_attribute("data-room", "bedroom")
        close_book(page)
        turn_to(page, "garden")
        expect(page.locator("#room")).to_have_text("마당")

        # The guest gets the selected archived drawing and tale only. It must
        # not resolve id 1 back to the replacement friend in the owner's album.
        self.assertEqual(path_signature(page.locator("#friend")), selected_signature)
        page.click("#journey")
        page.locator("#journey-tab-mine").click()
        expect(page.locator(".my-copy[data-view=read]")).to_be_visible()
        expect(page.locator("#open-tales")).to_be_hidden()
        expect(page.locator('[data-make="borrow"]')).to_have_count(0)
        expect(page.locator(".my-copy h3")).to_have_text(ORIGINAL_TITLE)
        expect(page.locator(".my-bubble")).to_have_text(HERO_WORDS)
        expect(page.locator(".my-bubble")).to_have_attribute("data-speaker", "hero")
        for private_text in (OLD_NAME, "바뀐 이름", CURRENT_NAME, CURRENT_TITLE, OTHER_TITLE):
            self.assertNotIn(private_text, page.locator("body").inner_text())
        self.assertNotIn(CURRENT_NAME, page.locator("#friend").get_attribute("aria-label") or "")

        actor = page.locator(".my-actor")
        actor.tap()
        expect(page.locator(".my-bubble")).to_have_attribute("data-speaker", "companion")
        expect(page.locator(".my-bubble")).to_have_text(REPLY_WORDS)
        expect(page.locator("[data-make=solve]")).to_be_visible()
        solve = page.locator("[data-make=solve]")
        solve.click()
        trail = page.locator("dialog.trail-maker[open]")
        expect(trail).to_have_attribute("data-mode", "solve")
        expect(trail.locator('[data-tm="save"], [data-tm="edit"]')).to_have_count(0)
        for _ in range(2):
            trail.locator('[data-move="right"]').click()
        trail.locator('[data-tm="run"]').click()
        expect(trail.locator('[data-tm="run"]')).to_have_attribute("data-solved", "true")
        trail.locator('[data-tm="close"]').click()
        expect(trail).to_have_count(0)

        branch(page, 2).click()
        expect(page.locator(".my-copy h2")).to_have_text("2쪽")
        expect(page.locator(".my-bubble")).to_have_text(CHILD_WORDS)
        page.locator("#journey-tab-story").click()
        expect(page.locator(".tale-meta [role=status]")).to_contain_text("0 / 3")
        self.assertNotIn(OTHER_TITLE, page.locator("body").inner_text())

        close_book(page)
        page.click("#return-owner")
        page.click("#owner-book")
        ready(page)
        expect(page.locator("#visitor")).to_be_hidden()
        expect(page.locator("#stage")).to_have_attribute("data-room", "garden")
        self.assertEqual(records(page), owner)
        self.assertEqual(volumes(page), shelf_before)
        expect(page.locator("#friend")).to_have_attribute("aria-label", "새 친구 이름, 아기")


if __name__ == "__main__":
    unittest.main(verbosity=2)
