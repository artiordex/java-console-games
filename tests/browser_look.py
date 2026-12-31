"""쪽마다 고른 상상 모습이 친구첩·책장·나눔·다른 주인공에게 안전하게 이어진다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_duet import pair
from browser_recovery import records, tools
from browser_release_review import ready
from browser_tale import append, branch, close_book, field, make, mine
from browser_tale_shelf import books, open_shelf, shelf, volumes


def add_drawn_friend(page, keys):
    page.click("#draw")
    page.locator(".paint-board").focus()
    for key in keys:
        page.keyboard.press(key)
    page.click('[data-paint="save"]')
    ready(page)


def choose_look(page, look):
    make(page, "looks")
    option = page.locator(f'.my-looks [data-look="{look}"]')
    expect(option).to_be_visible()
    option.click()
    expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")
    actor = page.locator(".my-actor")
    expect(actor).to_have_attribute("data-look", look)
    return actor.locator(":scope > span:first-child svg").evaluate("svg => svg.outerHTML")


def actor_art(page):
    return page.locator(".my-actor:visible").locator(":scope > span:first-child svg").evaluate(
        "svg => svg.outerHTML"
    )


def page_state(page, number, look):
    expect(page.locator(".my-copy h2")).to_have_text(f"{number}쪽")
    expect(page.locator(".my-actor")).to_have_attribute("data-look", look)


def page_record(page, slot, number):
    member = json.loads(records(page)[f"member:{slot}"])
    return next(item for item in member["tale"]["pages"] if item["no"] == number)


class TaleLook(unittest.TestCase):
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
        add_drawn_friend(page, ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Space"))
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        for kind in ("snack", "hug"):
            page.click("#care")
            page.click(f'[data-care="{kind}"]')
            ready(page)
        self.page = page

    def test_each_page_look_survives_undo_reload_shelf_share_and_copy(self):
        page = self.page
        mine(page)
        field(page, "title").fill("상상한 모습의 동화")
        field(page, "line").fill("여러 모습으로 자라요!")
        pair(page, 0)

        baseline = records(page)
        baseline_member = json.loads(baseline["member:1"])
        companion_record = baseline["companion:1"]
        self.assertEqual(baseline_member["care"], ["snack", "hug"])

        actor = page.locator(".my-actor")
        expect(actor).to_have_attribute("data-look", "now")
        current_art = actor_art(page)
        make(page, "looks")
        expect(page.locator('.my-looks [data-look="now"]')).to_have_attribute("aria-pressed", "true")
        page.locator('[data-make="edit"]').click()
        expect(page.locator(".my-actor")).to_have_attribute("data-look", "now")
        self.assertEqual(actor_art(page), current_art)

        art = {}
        for look in ("baby", "bud", "snack", "hug", "play", "now"):
            art[look] = choose_look(page, look)
        self.assertEqual(art["now"], art["bud"])  # the hero's real care currently means a bud
        self.assertEqual(len({art[key] for key in ("baby", "bud", "snack", "hug", "play")}), 5)
        self.assertEqual(page_record(page, 1, 1).get("look"), None)
        make(page, "undo")
        expect(page.locator(".my-actor")).to_have_attribute("data-look", "play")
        self.assertEqual(page_record(page, 1, 1)["look"], "play")
        choose_look(page, "snack")
        expect(page.locator(".my-actor")).to_have_attribute("data-look", "snack")

        append(page, "moon")
        field(page, "line").fill("달빛 아래서는 새싹!")
        choose_look(page, "bud")
        make(page, "up")
        append(page, "sky")
        field(page, "line").fill("구름 위에선 나비!")
        choose_look(page, "play")
        make(page, "up")

        after_looks = records(page)
        selected_member = json.loads(after_looks["member:1"])
        for key in ("name", "care", "dance", "progress"):
            self.assertEqual(selected_member.get(key), baseline_member.get(key), key)
        self.assertEqual(after_looks["ink:1"], baseline["ink:1"])
        self.assertEqual(after_looks["companion:1"], companion_record)
        self.assertEqual(selected_member["tale"]["companion"], baseline_member["tale"]["companion"])
        self.assertEqual([page["look"] for page in selected_member["tale"]["pages"]],
                         ["snack", "bud", "play"])

        make(page, "read")
        page_state(page, 1, "snack")
        source_snack_art = actor_art(page)
        branch(page, 2).click()
        page_state(page, 2, "bud")
        make(page, "up")
        branch(page, 3).click()
        page_state(page, 3, "play")
        make(page, "up")
        make(page, "edit")

        # Archiving records the page look values independently of album care.
        page.locator(".my-copy [data-field=title]").fill("상상한 모습의 동화")
        make(page, "read")
        ready(page)
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        archived = volumes(page)
        self.assertEqual(len(archived), 1)
        archived_book = json.loads(next(iter(archived.values())))
        self.assertEqual([item["look"] for item in archived_book["tale"]["pages"]],
                         ["snack", "bud", "play"])
        close_book(page)

        page.reload()
        ready(page)
        mine(page)
        page_state(page, 1, "snack")
        branch(page, 2).click()
        page_state(page, 2, "bud")
        make(page, "up")
        branch(page, 3).click()
        page_state(page, 3, "play")
        make(page, "up")
        close_book(page)

        open_shelf(page)
        books(page).first.click()
        page_state(page, 1, "snack")
        branch(page, 2).click()
        page_state(page, 2, "bud")
        make(page, "up")
        branch(page, 3).click()
        page_state(page, 3, "play")
        page.locator("dialog.tale-shelf[open] [data-do=close]").click()
        if page.locator("#help[open]").count():
            page.locator("#help .close").click()
        close_book(page)

        # Ordinary handoff doesn't expose the owner's tale. Explicit tale lending does.
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#journey")
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        expect(page.locator("body")).not_to_contain_text("상상한 모습의 동화")
        page.keyboard.press("Escape")
        page.click("#return-owner")
        page.click("#owner-book")
        ready(page)
        tools(page)
        page.locator("#lend-tale").press("Enter")
        page_state(page, 1, "snack")
        branch(page, 2).click()
        page_state(page, 2, "bud")
        page.keyboard.press("Escape")
        page.click("#return-owner")
        page.click("#owner-book")
        ready(page)

        # A look-only blank draft is no longer considered empty for import.
        add_drawn_friend(page, ("Space", "Shift+ArrowLeft", "Shift+ArrowDown", "Space"))
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        target_before = records(page)
        target_member = json.loads(target_before["member:2"])
        mine(page)
        expect(page.locator("[data-make=borrow]")).to_be_visible()
        choose_look(page, "bud")
        expect(page.locator("[data-make=borrow]")).to_be_hidden()
        make(page, "undo")
        expect(page.locator("[data-make=borrow]")).to_be_visible()

        make(page, "borrow")
        books(page).first.click()
        shelf(page).locator("[data-shelf=copy]").press("Enter")
        shelf(page).locator("[data-shelf=confirm-copy]").press("Enter")
        expect(shelf(page)).to_have_count(0)
        ready(page)
        page_state(page, 1, "snack")
        target_art = actor_art(page)
        self.assertNotEqual(target_art, source_snack_art)
        copied = records(page)
        copied_member = json.loads(copied["member:2"])
        for key in ("name", "care", "dance", "progress"):
            self.assertEqual(copied_member.get(key), target_member.get(key), key)
        self.assertEqual(copied["ink:2"], target_before["ink:2"])
        self.assertEqual(copied["companion:2"], companion_record)
        self.assertEqual([item["look"] for item in copied_member["tale"]["pages"]],
                         ["snack", "bud", "play"])
        self.assertEqual(records(page)["member:1"], after_looks["member:1"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
