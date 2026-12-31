"""내 책의 책장 바로가기가 원문을 읽기만 하는지 합성 Chromium으로 확인한다."""

import os
import subprocess
import unittest

from playwright.sync_api import expect, sync_playwright

import browser_dev
from browser_dev import local_page
from browser_recovery import tools
from browser_release_review import ready


def shelf(page):
    return page.locator("dialog.tale-shelf[open]")


def picture(page):
    page.locator("#journey").click()
    page.locator("#journey-tab-picture").click()
    expect(page.locator("#journey-tab-picture")).to_have_attribute("aria-selected", "true")


def make_library_module(page):
    bundle = subprocess.check_output(
        [
            browser_dev.build.ESBUILD,
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=readonly-shelf-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=b'''export { archiveTales, listTales, removeVolume } from "./studio/toy/tale-store.ts";
export { readTale } from "./studio/toy/my-tale.ts";''',
    )
    url = page.url + "__readonly-shelf-fixture.mjs"
    page.context.route(
        url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=bundle
        ),
    )
    return url


def seed_library(page, module_url, count=13, *, remove_one=True):
    return page.evaluate(
        """async ({moduleUrl, count, removeOne}) => {
          const api = await import(moduleUrl);
          const places = ['moon', 'sky', 'leaf', 'dawn', 'meadow', 'home'];
          const members = Array.from({length: count}, (_, index) => {
            const number = index + 1;
            const tale = api.readTale({
              version: 1,
              title: '같은 달 여행',
              companion: {version: 1, drawing: '[]'},
              pages: [{
                no: 1,
                place: places[index % places.length],
                motion: 'hop',
                line: `친구의 말 ${number}`,
                sign: '',
                duet: 'meet',
                trail: {version: 1, goal: 9, rocks: []}
              }]
            });
            return {
              id: 1,
              name: '밤구름',
              ink: [{color: '#438ec4', width: 8,
                points: [{x: 90, y: 100}, {x: 140, y: 150}]}],
              position: {x: 530, y: 445},
              dance: [{x: 0, y: 0, angle: 0}],
              care: [],
              tale
            };
          });
          const receipts = members.length ? await api.archiveTales(members) : [];
          if (removeOne && receipts.length) await api.removeVolume(receipts[0]);
          const readAll = async () => {
            const first = await api.listTales(0);
            const raw = [];
            for (let offset = 0; offset < first.total; offset += 5) {
              const result = offset ? await api.listTales(offset) : first;
              raw.push(...result.items.filter(Boolean).map(item => item.raw));
            }
            return raw;
          };
          window.readOnlyShelfApi = api;
          window.readOnlyShelfBefore = await readAll();
          return {total: window.readOnlyShelfBefore.length, removed: removeOne};
        }""",
        {"moduleUrl": module_url, "count": count, "removeOne": remove_one},
    )


def watch_database_access(page):
    page.evaluate(
        """() => {
          window.readOnlyShelfWrites = [];
          window.readOnlyShelfRemovedReads = [];
          const proto = IDBObjectStore.prototype;
          for (const method of ['put', 'add', 'delete', 'clear']) {
            const original = proto[method];
            proto[method] = function (...args) {
              const db = this.transaction.db.name;
              if (db === 'ludus.toy.tales.v1' || db === 'ludus.toy.v2.books') {
                const key = method === 'delete' ? args[0] : method === 'clear' ? '*' : args[1];
                readOnlyShelfWrites.push([db, this.name, method, key ?? '*']);
              }
              return original.apply(this, args);
            };
          }
          for (const method of ['get', 'getAll', 'getAllKeys', 'openCursor', 'openKeyCursor', 'count']) {
            const original = proto[method];
            proto[method] = function (...args) {
              if (this.transaction.db.name === 'ludus.toy.tales.v1' && this.name === 'removed') {
                readOnlyShelfRemovedReads.push(method);
              }
              return original.apply(this, args);
            };
          }
        }"""
    )


def assert_read_only_controls(test, dialog):
    for selector in (
        ".shelf-remove",
        ".shelf-recovery",
        ".shelf-restore-ask",
        ".shelf-copy",
        "[data-shelf=remove]",
        "[data-shelf=copy]",
        "[data-restore-review]",
    ):
        test.assertEqual(dialog.locator(selector).count(), 0, selector)


class ReadOnlyShelfShortcut(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def open(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def test_search_read_pagination_and_return_do_not_touch_books_or_removed_record(self):
        page = self.open()
        module_url = make_library_module(page)
        seeded = seed_library(page, module_url)
        self.assertEqual(seeded["total"], 12)
        watch_database_access(page)

        page.set_viewport_size({"width": 320, "height": 480})
        picture(page)
        opener = page.locator('[data-do="read-shelf"]')
        expect(opener).to_be_visible()
        opener.click()
        dialog = shelf(page)
        expect(dialog).to_be_visible()
        expect(dialog.locator("[data-volume]")).to_have_count(5)
        expect(dialog.locator(".shelf-list nav")).to_contain_text("1 / 3")
        expect(dialog.locator("[data-shelf=find]")).to_be_visible()
        assert_read_only_controls(self, dialog)
        self.assertFalse(page.evaluate("readOnlyShelfRemovedReads.length"))

        next_page = dialog.locator('[data-shelf-page="next"]')
        next_page.click()
        expect(dialog.locator("[data-volume]")).to_have_count(5)
        expect(dialog.locator(".shelf-list nav")).to_contain_text("2 / 3")
        chosen = dialog.locator("[data-volume]").nth(2)
        chosen_key = chosen.get_attribute("data-volume")
        expect(chosen).to_contain_text("같은 달 여행")
        self.assertRegex(chosen.get_attribute("aria-label"), r" · \d+번 · ")
        chosen.click()
        expect(dialog.locator(".my-copy[data-view=read]")).to_be_visible()
        expect(dialog.locator(".my-copy h3")).to_have_text("같은 달 여행")
        expect(dialog.locator(".shelf-remove, [data-shelf=copy]")).to_have_count(0)
        dialog.locator('[data-shelf="list"]').click()
        expect(dialog.locator(".shelf-list nav")).to_contain_text("2 / 3")
        expect(dialog.locator(f'[data-volume="{chosen_key}"]')).to_be_focused()

        dialog.locator('[data-shelf-page="next"]').click()
        expect(dialog.locator("[data-volume]")).to_have_count(2)
        expect(dialog.locator(".shelf-list nav")).to_contain_text("3 / 3")
        expect(dialog.locator('[data-shelf-page="next"]')).to_be_disabled()

        dialog.locator('[data-shelf="find"]').click()
        query = dialog.locator("[data-search-input]")
        query.fill("같은 달 여행")
        dialog.locator('[data-search="submit"]').click()
        expect(dialog.locator("[data-volume]")).to_have_count(5)
        expect(dialog.locator(".shelf-filter-summary")).to_contain_text("12권 찾았어")
        expect(dialog.locator(".shelf-list nav")).to_contain_text("1 / 3")
        dialog.locator('[data-shelf-page="next"]').click()
        expect(dialog.locator("[data-volume]")).to_have_count(5)
        expect(dialog.locator(".shelf-list nav")).to_contain_text("2 / 3")
        chosen = dialog.locator("[data-volume]").first
        chosen_key = chosen.get_attribute("data-volume")
        chosen.click()
        expect(dialog.locator(".my-copy[data-view=read]")).to_be_visible()
        dialog.locator('[data-shelf="list"]').click()
        expect(dialog.locator(".shelf-list nav")).to_contain_text("2 / 3")
        expect(dialog.locator(f'[data-volume="{chosen_key}"]')).to_be_focused()
        assert_read_only_controls(self, dialog)
        dialog.locator('[data-shelf="clear-filter"]').click()
        expect(dialog.locator("[data-volume]")).to_have_count(5)
        expect(dialog.locator(".shelf-list nav")).to_contain_text("1 / 3")

        dialog.locator('[data-do="close"]').click()
        expect(dialog).to_have_count(0)
        expect(opener).to_be_focused()
        self.assertEqual(page.evaluate("readOnlyShelfWrites"), [])
        self.assertEqual(page.evaluate("readOnlyShelfRemovedReads"), [])
        self.assertEqual(
            page.evaluate("readOnlyShelfApi.listTales(0).then(async first => { const raw=[]; for(let offset=0; offset<first.total; offset+=5){ const result=offset?await readOnlyShelfApi.listTales(offset):first; raw.push(...result.items.filter(Boolean).map(item=>item.raw)); } return raw; })"),
            page.evaluate("readOnlyShelfBefore"),
        )

    def test_empty_shortcut_and_existing_management_path(self):
        page = self.open()
        module_url = make_library_module(page)
        seed_library(page, module_url, count=0, remove_one=False)
        watch_database_access(page)
        picture(page)
        opener = page.locator('[data-do="read-shelf"]')
        expect(opener).to_be_visible()
        opener.click()
        dialog = shelf(page)
        expect(dialog.locator("[data-volume]")).to_have_count(0)
        expect(dialog.locator(".shelf-list")).to_contain_text("‘내 책 → 내 동화’에서 새 이야기를 쓴 다음 책장에 꽂아 봐.")
        assert_read_only_controls(self, dialog)
        dialog.locator('[data-do="close"]').click()
        expect(opener).to_be_focused()
        self.assertEqual(page.evaluate("readOnlyShelfWrites"), [])
        self.assertEqual(page.evaluate("readOnlyShelfRemovedReads"), [])

        page.reload()
        ready(page)
        module_url = make_library_module(page)
        seed_library(page, module_url, count=2, remove_one=False)
        tools(page)
        page.locator("#open-tales").click()
        dialog = shelf(page)
        expect(dialog.locator("[data-volume]")).to_have_count(2)
        dialog.locator("[data-volume]").first.click()
        expect(dialog.locator(".shelf-remove")).to_be_visible()
        expect(dialog.locator('[data-shelf="copy"]')).to_have_count(0)

    def test_guest_does_not_see_or_open_the_shortcut(self):
        page = self.open()
        tools(page)
        page.locator("#lend").click()
        expect(page.locator("#visitor")).to_be_visible()
        page.locator("#journey").click()
        expect(page.locator('[data-do="read-shelf"]')).to_have_count(0)
        expect(page.locator("dialog.tale-shelf[open]")).to_have_count(0)
        expect(page.locator("#open-tales")).to_be_hidden()


if __name__ == "__main__":
    unittest.main(verbosity=2)
