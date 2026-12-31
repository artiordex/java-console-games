# 파일명: browser_explorer_book.py
# 경로: tests/browser_explorer_book.py
# 목적: 친구와 함께 읽는 탐험 동화와 개인 서재의 분리를 실제 브라우저에서 확인함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import json
import os
import unittest
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

from browser_book_storage import TITLE, cover, publish, records
from browser_dev import local_page
from explorer_fixture import launch_explorer


def choice(page, no):
    return page.locator(f'[data-book-choice="{no}"]')


def turn(page, no):
    choice(page, no).press("Enter")
    expect(page.locator("main")).to_have_attribute("data-page", str(no))
    expect(page.locator("#title")).to_be_focused()


def findings(page, ticket):
    key = f"ludus.findings.v1:{ticket['id']}:{ticket['origin']}"
    return json.loads(page.evaluate("key => sessionStorage.getItem(key)", key))


def watch_storage(page):
    page.add_init_script("""(() => {
        if (location.pathname !== '/book/' || location.hash !== '#explore') return;
        const books = localStorage;
        window.personalReads = 0;
        window.changes = [];
        Object.defineProperty(window, 'localStorage', {get() { personalReads++; return books; }});
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
            changes.push(key);
            return set.apply(this, arguments);
        };
    })()""")


class ExplorerBook(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def page(self, width=320, height=480):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.set_viewport_size(dict(width=width, height=height))
        page.emulate_media(reduced_motion="reduce")
        watch_storage(page)
        return page

    def test_gifts_endings_touch_and_keyboard(self):
        page = self.page()
        ticket = launch_explorer(page, "book", "밤하늘의작은별빛", ["number"])
        friend = page.locator("img[data-explorer-friend]")
        expect(friend).to_have_attribute("src", ticket["image"])
        expect(page.locator(".trip-name")).to_have_text(ticket["name"])
        expect(friend).to_be_in_viewport(ratio=1)
        page.locator(".trip-friend").tap()
        expect(page.locator(".trip-reaction")).to_have_text("같이 가자!")
        self.assertEqual(page.evaluate("document.getAnimations().length"), 0)
        choice(page, 2).focus()
        page.keyboard.press("ArrowRight")
        expect(choice(page, 3)).to_be_focused()
        turn(page, 3)
        turn(page, 4)
        expect(choice(page, 5)).to_have_count(0)
        expect(page.locator("[data-book-prop='6'] .kite")).to_be_visible()
        self.assertEqual(findings(page, ticket), ["number"])
        choice(page, 6).tap()
        expect(page.locator("[data-book-ending]")).to_contain_text("꼬리별")
        self.assertEqual(findings(page, ticket), ["number", "book"])
        page.locator("[data-book-back]").press("Enter")
        turn(page, 7)
        expect(page.locator("[data-book-ending]")).to_contain_text("등대별")
        page.set_viewport_size(dict(width=568, height=320))
        page.emulate_media(reduced_motion="reduce", forced_colors="active")
        page.locator("[data-book-restart]").tap()
        turn(page, 2)
        turn(page, 4)
        expect(page.locator("[data-book-prop='5'] .bubble")).to_be_visible()
        expect(choice(page, 6)).to_have_count(0)
        expect(choice(page, 5)).to_be_in_viewport(ratio=1)
        turn(page, 5)
        expect(page.locator("footer")).to_contain_text("3 / 3")
        expect(friend).to_be_in_viewport(ratio=1)
        self.assertEqual(page.evaluate("personalReads"), 0)
        self.assertEqual(page.evaluate("changes"), ["ludus.findings.v1:1:" + ticket["origin"]])
        page.locator("[data-explorer-home]").tap()
        page.wait_for_url("**/toy/*")

    def test_compare_illustrated_routes_and_return_to_the_chosen_gift(self):
        page = self.page()
        launch_explorer(page, "book")
        for first, gift in ((2, "bubble"), (3, "kite")):
            choice(page, first).tap()
            present = page.locator("[data-book-prop='4']")
            expect(present.locator("." + gift)).to_be_visible()
            present.tap()
            expect(page.locator(f"[data-book-prop='{first + 3}'] .{gift}")).to_be_visible()
            page.locator("[data-book-prop='7']").tap()
            expect(page.locator(".trip-path .beacon")).to_be_visible()
            expect(page.locator("[data-book-paths]")).to_contain_text("1 / 3")
            page.locator("[data-book-restart]").tap()
            page.set_viewport_size(dict(width=568, height=320))
        page.locator("[data-book-paths]").press("Enter")
        paths = page.locator("dialog [data-book-path]")
        expect(paths).to_have_count(2)
        expect(paths.first).to_have_accessible_name("고래, 등대, 등대별")
        expect(paths.last).to_have_accessible_name("구름, 등대, 등대별")
        paths.first.press("Enter")
        page.locator("[data-book-back]").tap()
        expect(choice(page, 6)).to_have_count(0)
        page.locator("[data-book-prop='5']").tap()
        expect(page.locator("[data-book-paths]")).to_contain_text("2 / 3")
        page.locator("[data-book-paths]").tap()
        expect(paths).to_have_count(3)
        expect(paths.last).to_be_focused()
        expect(paths.last).to_have_accessible_name("고래, 물방울, 물방울별")
        expect(paths.first.locator(".trip-result .beacon")).to_be_visible()
        expect(paths.last.locator(".trip-result .bubble")).to_be_visible()
        page.set_viewport_size(dict(width=320, height=480))
        expect(paths.last.locator(".trip-result .star")).to_be_in_viewport(ratio=1)
        page.keyboard.press("Escape")
        expect(page.locator("[data-book-paths]")).to_be_focused()
        page.locator("[data-book-restart]").tap()
        for n in (3, 4, 6):
            turn(page, n)
        page.locator("[data-book-paths]").tap()
        expect(paths).to_have_count(4)
        expect(paths.last.locator(".trip-result .kite")).to_be_visible()
        page.set_viewport_size(dict(width=568, height=320))
        expect(paths.first).to_be_in_viewport(ratio=1)
        expect(paths.last).to_be_in_viewport(ratio=1)
        expect(paths.last).to_be_focused()
        self.assertEqual(len(page.evaluate("changes")), 1)

    def test_existing_public_books_follow_private_shelf_free_paths(self):
        page = self.page(568, 320)
        page.goto(page.url + "book/")
        publish(page)
        baseline = records(page)
        page.goto(urljoin(page.url, "/"))
        ticket = launch_explorer(page, "book")
        turn(page, 2)
        opener = page.locator("[data-book-shelf]")
        opener.press("Enter")
        expect(page.locator("[data-book-open]")).to_have_count(4)
        expect(page.locator("dialog [aria-current]")).to_be_focused()
        self.assertNotIn(TITLE, page.content())
        page.keyboard.press("Escape")
        expect(opener).to_be_focused()
        for slug, path in (("whale-song", [18, 26, 49]), ("midnight", [9, 23, 58]), ("wind-post", [27, 36, 51, 72])):
            opener.press("Enter")
            page.locator(f"[data-book-open='{slug}']").tap()
            expect(page.locator("main")).to_have_attribute("data-book", slug)
            for i, n in enumerate(path):
                expect(page.locator("[data-explorer-friend]")).to_be_in_viewport(ratio=1)
                expect(choice(page, n).locator(".trip-place > svg")).to_be_visible()
                shortcut = page.locator(f"[data-book-prop='{n}']")
                expect(shortcut).to_be_in_viewport(ratio=1)
                if i % 2:
                    turn(page, n)
                else:
                    shortcut.tap()
                    expect(page.locator("main")).to_have_attribute("data-page", str(n))
            expect(page.locator(".trip-keepsakes")).to_be_visible()
            expect(page.locator("[data-book-ending]")).to_be_visible()
            expect(page.locator("[data-book-again]")).to_be_in_viewport(ratio=1)
            self.assertEqual(findings(page, ticket), ["book"])
        page.locator("[data-book-again]").tap()
        expect(page.locator("main")).to_have_attribute("data-page", "1")
        opener.press("Enter")
        page.locator("[data-book-open='star-trip']").tap()
        expect(page.locator("main")).to_have_attribute("data-page", "2")
        self.assertEqual(page.evaluate("personalReads"), 0)
        self.assertEqual(len(page.evaluate("changes")), 1)
        page.locator("[data-explorer-home]").press("Enter")
        page.wait_for_url("**/toy/*")
        page.goto(urljoin(page.url, "/book/"))
        expect(cover(page)).to_be_visible()
        expect(page.locator("[data-explorer-friend]")).to_have_count(0)
        self.assertEqual(records(page), baseline)

    def test_dance_and_failed_record_keep_navigation_available(self):
        page = self.page(390, 844)
        page.emulate_media(reduced_motion="no-preference")
        ticket = launch_explorer(page, "book")
        frames = page.locator(".trip-friend").evaluate("""button => {
          button.click();
          const [dance] = button.querySelector('img').getAnimations();
          return dance.effect.getKeyframes().map(frame => frame.transform);
        }""")
        self.assertEqual(len(frames), len(ticket["dance"]))
        self.assertIn("rotate(25deg)", frames[1])
        page.evaluate("""() => {
            const previous = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key) {
                if (key.startsWith('ludus.findings.v1:')) throw new DOMException('시험', 'QuotaExceededError');
                return previous.apply(this, arguments);
            };
        }""")
        for no in (2, 4, 5):
            turn(page, no)
        expect(page.locator("[data-book-ending] p")).to_contain_text("남기지 못했어")
        self.assertEqual(findings(page, ticket), [])
        page.locator("[data-book-restart]").press("Enter")
        expect(choice(page, 2)).to_be_visible()
        self.assertEqual(page.evaluate("personalReads"), 0)

    def test_missing_ticket_returns_to_room(self):
        page = self.page()
        page.goto(page.url + "book/#explore")
        page.wait_for_url("**/toy/*")
        expect(page.locator("[data-book-choice], #books")).to_have_count(0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
