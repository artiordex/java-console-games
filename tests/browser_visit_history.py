"""빌린 탭의 지난 방문·새로고침과 독립 탭의 친구첩을 합성 입력으로 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import album
from browser_dev import local_page
from browser_handoff import pause_open
from browser_recovery import records, tools
from browser_release_review import full_album, ready, seed_local
from browser_tale_draft import draft, edit, field, older_copy, put_draft


def lend(page):
    tools(page)
    page.click("#lend")
    expect(page.locator("#visitor")).to_be_visible()
    expect(page.locator("#friend")).to_have_attribute("data-id", "1")


def give_back(page):
    page.click("#return-owner")
    page.click("#owner-book")
    expect(page.locator("#friend")).to_have_attribute("data-id", "100")
    ready(page)
    expect(page.locator("#visitor")).to_be_hidden()


def track_reads(page):
    page.add_init_script("""if (location.pathname === '/toy/') {
        window.toyReads = [];
        const open = IDBFactory.prototype.open, get = Storage.prototype.getItem;
        IDBFactory.prototype.open = function(name, ...args) {
            toyReads.push(name);
            return open.call(this, name, ...args);
        };
        Storage.prototype.getItem = function(key) {
            if (key.startsWith('ludus.toy.') && !key.startsWith('ludus.toy.visit.')) toyReads.push(key);
            return get.call(this,key);
        };
    }""")


class VisitHistory(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = cls.enterClassContext(sync_playwright())
        cls.browser = cls.engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def start(self, browser=None):
        page = self.enterContext(local_page(browser or self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        self.home = page.url
        self.url = page.url + "toy/"
        data = json.loads(full_album())
        data["friends"][-1]["tale"] = album()["friends"][1]["tale"]
        seed_local(page, "ludus.toy.v2", json.dumps(data))
        self.copy = older_copy(1, "구름모자 속의 쪽지")
        put_draft(page, 1, self.copy)
        page.goto(self.url)
        ready(page)
        self.raw = records(page)
        return page

    def check_guest(self, page):
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#friend")).to_have_attribute("data-id", "0")
        expect(page.locator("#album")).to_be_hidden()
        expect(page.locator("#pending-tales")).to_be_hidden()
        expect(page.locator("dialog[open]")).to_have_count(0)
        self.assertNotIn("별조각", page.locator("body").inner_html())
        self.assertEqual(page.evaluate("window.toyReads"), [])
        self.assertTrue(page.url.endswith("#visit"), page.url)

    def check_return(self, page):
        give_back(page)
        self.assertEqual(records(page), self.raw)
        self.assertEqual(draft(page), self.copy)
        expect(page.locator("#pending-tales")).to_be_visible()

    def travel_back(self, page, pending=False):
        if pending:
            page.on("dialog", lambda prompt: prompt.accept())
            edit(page)
            pause_open(page)
            field(page, "title").fill("접어 둔 동화")
            page.wait_for_function("typeof window.resumeOpen === 'function'")
        else:
            page.click("#journey")
            expect(page.locator(".journey")).to_contain_text("별조각")
        page.evaluate("""addEventListener('pageshow', event => {
            if (event.persisted) sessionStorage.setItem('test.hidden', String(document.documentElement.hidden));
        })""")
        page.goto(self.home + "kit/")
        if pending:
            saved = draft(page, 100)
            self.assertEqual(json.loads(saved)["tale"]["title"], "접어 둔 동화")
        page.goto(self.url)
        ready(page)
        lend(page)
        track_reads(page)
        page.go_back(wait_until="commit")
        page.wait_for_function("location.pathname === '/kit/'")
        page.go_back(wait_until="commit")
        self.check_guest(page)
        hidden = page.evaluate("sessionStorage.getItem('test.hidden')")
        self.assertIn(hidden, [None, 'true'])
        self.check_return(page)
        if pending:
            self.assertEqual(draft(page, 100), saved)

    def test_previous_owner_entry_without_cache(self):
        self.travel_back(self.start())

    def test_previous_owner_entry_with_page_cache(self):
        browser = self.engine.chromium.launch(channel="chromium",
            ignore_default_args=["--disable-back-forward-cache"])
        self.addCleanup(browser.close)
        # The browser may evict a cached page. Both restore paths must keep the tab borrowed.
        self.travel_back(self.start(browser), pending=True)

    def test_same_tab_without_fragment_and_an_independent_owner(self):
        page = self.start()
        other = page.context.new_page()
        self.addCleanup(other.close)
        lend(page)
        other.goto(self.url)
        ready(other)
        expect(other.locator("#friend")).to_have_attribute("data-id", "100")
        self.assertEqual(records(other), self.raw)
        track_reads(page)
        page.goto(self.home + "kit/")
        page.goto(self.url + "?from=other")
        self.check_guest(page)
        page.evaluate("history.replaceState(null,'','./?from=other')")
        page.reload()
        self.check_guest(page)
        page.click("#return-owner")
        page.keyboard.press("Escape")
        expect(page.locator("#visitor")).to_be_visible()
        self.check_return(page)
        self.assertEqual(page.url, self.url + "?from=other")

    def test_permission_failure_does_not_claim_a_protected_tab(self):
        page = self.start()
        tools(page)
        page.evaluate("""() => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function(...args) {
                if (this === sessionStorage) {
                    Storage.prototype.setItem = set;
                    throw new DOMException("test","QuotaExceededError");
                }
                return set.apply(this,args);
            };
        }""")
        page.click("#lend")
        expect(page.locator("#lend-error")).to_be_visible()
        expect(page.locator("#visitor")).to_be_hidden()
        self.assertEqual(page.url, self.url)
        self.assertEqual(records(page), self.raw)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.evaluate("""() => {
            const remove = Storage.prototype.removeItem;
            Storage.prototype.removeItem = function(...args) {
                Storage.prototype.removeItem = remove;
                throw new DOMException("test","SecurityError");
            };
        }""")
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#return-error")).to_be_visible()
        self.assertTrue(page.url.endswith("#visit"))
        page.keyboard.press("Escape")
        self.check_return(page)

    def test_direct_legacy_url_remains_temporary(self):
        page = self.start()
        track_reads(page)
        page.goto(self.home)
        page.goto(self.url + "#visit")
        self.check_guest(page)
        page.reload()
        self.check_guest(page)
        self.check_return(page)


if __name__ == "__main__":
    unittest.main()
