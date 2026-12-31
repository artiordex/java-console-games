"""한 번 연 동화에서 발견한 결말을 건너뛰며 다른 갈래를 찾아 읽는다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import compact, watch_writes
from browser_confirm_tap import tap_twice
from browser_dev import local_page
from browser_editor_focus import album_with_lines
from browser_recovery import records, tools
from browser_release_review import ready, seed_local
from browser_tale import branch, close_book, field, make, mine
from browser_tale_shelf import books, open_shelf, volumes


FULL = tuple(range(1, 16))


def seed_for(numbers=FULL):
    family = json.loads(album_with_lines())
    if numbers != FULL:
        hero = family["friends"][100]
        hero["tale"]["pages"] = [page for page in hero["tale"]["pages"] if page["no"] in numbers]
    return compact(family)


def path_to(ending):
    result = [ending]
    while result[-1] > 1:
        result.append(result[-1] // 2)
    return list(reversed(result))


def arrive(page, number):
    expect(page.locator(".my-copy h2")).to_have_text(f"{number}쪽")
    expect(page.locator(".my-copy")).to_have_attribute("data-view", "read")


def choose_route(page, ending):
    route = path_to(ending)
    for number in route[1:]:
        next_page = branch(page, number)
        expect(next_page).to_be_visible()
        next_page.press("Enter")
        arrive(page, number)
    expect(page.locator(".my-end")).to_contain_text("이야기 끝")


def expect_discovery(page, count, total):
    discovery = page.locator(".my-discovery")
    expect(discovery).to_be_visible()
    expect(discovery).to_contain_text(f"{count} / {total}")


def follow_another(page, lca, first_child, ending, previous_count, total):
    again = page.locator('[data-make="another"]')
    expect(again).to_be_visible()
    again.press("Enter")
    arrive(page, lca)
    target = branch(page, first_child)
    expect(target).to_be_focused()
    if previous_count in (1, 2):
        size = page.viewport_size
        page.set_viewport_size(dict(width=size["height"], height=size["width"]))
        page.wait_for_function('''number => {
            const choice = document.activeElement;
            if (choice.dataset.to !== String(number)) return false;
            const box = choice.getBoundingClientRect();
            return choice.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2));
        }''', arg=first_child)
    # The opposite branch is offered without silently selecting it.
    expect(page.locator(".my-end")).to_have_count(0)
    expect(page.locator('[data-make="another"]')).to_have_count(0)
    target.press("Enter")
    arrive(page, first_child)
    route = path_to(ending)
    start = route.index(first_child)
    for number in route[start + 1:]:
        branch(page, number).press("Enter")
        arrive(page, number)
    expect(page.locator(".my-end")).to_contain_text("이야기 끝")
    expect_discovery(page, previous_count + 1, total)


class ReadingPath(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open_fixture(self, numbers=FULL, viewport=(320, 480)):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.set_viewport_size(dict(width=viewport[0], height=viewport[1]))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, "ludus.toy.v2", seed_for(numbers))
        page.goto(page.url + "toy/")
        ready(page)
        mine(page)
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        close_book(page)
        page.reload()
        ready(page)
        watch_writes(page)
        return page, records(page), volumes(page)

    def test_using_the_actor_allows_a_choice_where_the_return_button_was(self):
        page, owner, shelf = self.open_fixture((1, 2, 3))
        mine(page)
        page.evaluate("performance.now = () => 100")
        point = dict(detail=1, clientX=162, clientY=370)
        for back in ("another", "read"):
            branch(page, 2).press("Enter")
            arrive(page, 2)
            page.locator(f"[data-make={back}]").dispatch_event("click", point)
            branch(page, 3).dispatch_event("click", point)
            arrive(page, 1)
            page.locator(".my-actor").tap()
            branch(page, 3).dispatch_event("click", point)
            arrive(page, 3)
            page.locator("[data-make=read]").press("Enter")
            arrive(page, 1)
        self.assertEqual(page.evaluate("albumWrites"), [])
        self.assertEqual((records(page), volumes(page)), (owner, shelf))

    def test_eight_endings_skip_shared_prefix_for_owner_shelf_and_guest(self):
        for width, height in ((320, 480), (568, 320)):
            with self.subTest(width=width), local_page(self.browser, "learning", has_touch=True) as page:
                page.set_viewport_size(dict(width=width, height=height))
                page.emulate_media(reduced_motion="reduce")
                seed_local(page, "ludus.toy.v2", seed_for())
                page.goto(page.url + "toy/")
                ready(page)
                mine(page)
                make(page, "archive")
                expect(page.locator("[data-make=new]")).to_be_visible()
                close_book(page)
                page.reload()
                ready(page)
                watch_writes(page)
                baseline, shelf_baseline = records(page), volumes(page)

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
                        arrive(page, 1)

                    if reader == "owner":
                        arrive(page, 1)
                    expect(branch(page, 2)).to_have_attribute("data-state", "new")
                    expect(branch(page, 3)).to_have_attribute("data-state", "new")
                    choose_route(page, 8)
                    expect_discovery(page, 1, 8)

                    # The old restart control still opens page 1 and preserves this read's count.
                    make(page, "read")
                    arrive(page, 1)
                    expect(branch(page, 2)).to_have_attribute("data-state", "more")
                    expect(branch(page, 3)).to_have_attribute("data-state", "new")
                    choose_route(page, 8)
                    expect_discovery(page, 1, 8)

                    transitions = [
                        (9, 4, 9), (10, 2, 5), (11, 5, 11),
                        (12, 1, 3), (13, 6, 13), (14, 3, 7),
                        (15, 7, 15),
                    ]
                    for count, (ending, lca, child) in enumerate(transitions, start=1):
                        follow_another(page, lca, child, ending, count, 8)
                    expect_discovery(page, 8, 8)
                    expect(page.locator('[data-make="another"]')).to_have_count(0)
                    make(page, "read")
                    arrive(page, 1)
                    expect(branch(page, 2)).to_have_attribute("data-state", "read")
                    expect(branch(page, 3)).to_have_attribute("data-state", "read")

                    if reader == "shelf":
                        page.locator("dialog.tale-shelf[open] [data-do=close]").click()
                        if page.locator("#help[open]").count():
                            page.locator("#help .close").click()
                    elif reader == "guest":
                        close_book(page)
                        expect(page.locator("#visitor")).to_be_visible()
                    else:
                        close_book(page)
                    self.assertEqual(page.evaluate("window.albumWrites"), [])
                    self.assertEqual(records(page), baseline)
                    self.assertEqual(volumes(page), shelf_baseline)
                    page.reload()
                    ready(page)
                    watch_writes(page)

    def test_rapid_return_to_first_page_cannot_start_or_archive_a_new_story(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, "ludus.toy.v2", seed_for((1, 2, 3)))
        page.goto(page.url + "toy/")
        ready(page)
        mine(page)
        original = records(page)
        for action in ("archive", "new"):
            if action == "new":
                page.locator("[data-make=archive]").press("Enter")
                expect(page.locator("[data-make=new]")).to_be_visible()
            shelf = volumes(page) if action == "new" else None
            for button, width, height in (("another", 844, 390), ("read", 360, 640), ("up", 375, 667)):
                with self.subTest(button=button, action=action):
                    page.set_viewport_size(dict(width=width, height=height))
                    branch(page, 2).press("Enter")
                    arrive(page, 2)
                    tap_twice(page, f"[data-make={button}]", f"[data-make={action}]")
                    arrive(page, 1)
                    self.assertEqual(records(page), original)
                    if shelf is None:
                        self.assertFalse(page.evaluate("async () => (await indexedDB.databases()).some(db => db.name === 'ludus.toy.tales.v1')"))
                    else:
                        self.assertEqual(volumes(page), shelf)
        branch(page, 2).press("Enter")
        tap_twice(page, "[data-make=read]", "[data-make=solve]")
        expect(page.locator(".trail-maker[open]")).to_have_count(0)
        # A deliberate keyboard action on the same button must still work.
        page.locator("[data-make=new]").press("Enter")
        expect(field(page, "title")).to_have_value("")
        ready(page)
        self.assertEqual(volumes(page), shelf)

    def test_missing_root_child_keeps_alternate_navigation_and_counts_its_own_leaves(self):
        cases = [
            ((1, 2, 4, 5, 8, 9, 10, 11), 3, [8, 9, 10, 11],
             [(9, 4, 9), (10, 2, 5), (11, 5, 11)]),
            ((1, 3, 6, 7, 12, 13, 14, 15), 2, [12, 13, 14, 15],
             [(13, 6, 13), (14, 3, 7), (15, 7, 15)]),
        ]
        for numbers, absent, endings, transitions in cases:
            with self.subTest(absent=absent), local_page(self.browser, "learning", has_touch=True) as page:
                page.set_viewport_size({"width": 320, "height": 480})
                page.emulate_media(reduced_motion="reduce")
                seed_local(page, "ludus.toy.v2", seed_for(numbers))
                page.goto(page.url + "toy/")
                ready(page)
                mine(page)
                expect(branch(page, absent)).to_have_count(0)
                existing = 2 if absent == 3 else 3
                expect(branch(page, existing)).to_have_attribute("data-state", "new")
                choose_route(page, endings[0])
                expect_discovery(page, 1, 4)
                for count, (ending, lca, child) in enumerate(transitions, start=1):
                    follow_another(page, lca, child, ending, count, 4)
                expect_discovery(page, 4, 4)
                expect(page.locator('[data-make="another"]')).to_have_count(0)

    def test_text_edit_and_close_reopen_clear_only_the_in_memory_discovery(self):
        page, _, _ = self.open_fixture()
        mine(page)
        choose_route(page, 8)
        expect_discovery(page, 1, 8)
        follow_another(page, 4, 9, 9, 1, 8)
        expect_discovery(page, 2, 8)
        make(page, "edit")
        field(page, "line").fill("이 문장을 고치면 새로 읽어 봐.")
        ready(page)
        make(page, "read")
        arrive(page, 1)
        choose_route(page, 10)
        expect_discovery(page, 1, 8)
        close_book(page)

        # Reopening starts a fresh discovery session; the changed story remains saved.
        page.reload()
        ready(page)
        watch_writes(page)
        before = records(page)
        mine(page)
        arrive(page, 1)
        choose_route(page, 10)
        expect_discovery(page, 1, 8)
        self.assertEqual(page.evaluate("window.albumWrites"), [])
        self.assertEqual(records(page), before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
