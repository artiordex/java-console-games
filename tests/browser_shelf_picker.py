"""다른 주인공으로 동화를 가져오는 책장 선택 모드를 검증한다."""

import os
import subprocess
import unittest

from playwright.sync_api import expect, sync_playwright

import browser_dev
from browser_dev import local_page
from browser_handoff import pause_open


DATABASE = "ludus.toy.tales.v1"


def shelf_module(page):
    bundle = subprocess.check_output(
        [
            browser_dev.build.ESBUILD,
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=shelf-picker-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=b'''export { openTaleShelf } from "./studio/toy/tale-shelf.ts";
export { archiveTales, listTales, removeVolume } from "./studio/toy/tale-store.ts";
export { readTale } from "./studio/toy/my-tale.ts";''',
    )
    url = page.url + "__test-shelf-picker.mjs"
    page.context.route(
        url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=bundle
        ),
    )
    return url


def setup_shelf(page, module_url, count):
    return page.evaluate(
        """async ({moduleUrl, count}) => {
          const api = await import(moduleUrl);
          window.shelfApi = api;
          window.shelfTakes = [];
          window.openPicker = () => api.openTaleShelf(tale => window.shelfTakes.push(tale));
          window.openRegularShelf = () => api.openTaleShelf();
          const members = Array.from({length: count}, (_, index) => {
            const id = index + 1;
            const tale = api.readTale({
              version: 1,
              title: id === 1 ? '<별의 문>' : `원본 ${id}`,
              companion: {version: 1, drawing: '[]'},
              pages: [{
                no: 1, place: 'meadow', motion: 'hop', line: `말풍선 ${id}`,
                sign: '', duet: 'meet', trail: {version: 1, goal: 9, rocks: []}
              }]
            });
            return {
              id, name: `친구 ${id}`,
              ink: [{color: '#438ec4', width: 8,
                points: [{x: 90, y: 100}, {x: 140, y: 150}]}],
              position: {x: 530, y: 445}, dance: [{x: 0, y: 0, angle: 0}],
              care: [], tale
            };
          });
          window.shelfReceipts = count ? await api.archiveTales(members) : [];
          window.shelfRawBefore = (await api.listTales(0)).items.filter(Boolean).map(v => v.raw);
          const opener = document.createElement('button');
          opener.id = 'shelf-picker-opener';
          opener.textContent = '동화 가져오기';
          document.body.append(opener);
        }""",
        {"moduleUrl": module_url, "count": count},
    )


def picker(page):
    return page.locator("dialog.tale-shelf[open]")


def open_picker(page):
    page.locator("#shelf-picker-opener").focus()
    page.evaluate("window.openPicker()")
    return picker(page)


class ShelfPickerReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def open(self, count):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        module_url = shelf_module(page)
        setup_shelf(page, module_url, count)
        return page, module_url

    def test_empty_and_visit_modes_do_not_expose_archive_management(self):
        page, _ = self.open(0)
        page.evaluate("location.hash = '#visit'")
        page.evaluate("window.openPicker()")
        expect(picker(page)).to_have_count(0)
        page.evaluate("history.replaceState({}, '', location.pathname)")
        shelf = open_picker(page)
        expect(shelf.locator(".journey-bar strong")).to_have_text("어떤 동화로 시작할까?")
        expect(shelf.locator(".shelf-list")).to_contain_text("아직 책장에 동화가 없어")
        expect(shelf.locator("[data-volume]")).to_have_count(0)
        expect(shelf.locator(".shelf-remove, .shelf-recovery, [data-restore-review]")).to_have_count(0)
        page.keyboard.press("Escape")
        expect(shelf).to_have_count(0)
        expect(page.locator("#shelf-picker-opener")).to_be_focused()

    def test_unreadable_older_volume_keeps_its_slot_without_becoming_a_choice(self):
        page, _ = self.open(6)
        page.evaluate(
            """async () => {
              const request = indexedDB.open('ludus.toy.tales.v1');
              const db = await new Promise((resolve, reject) => {
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
              });
              try {
                const tx = db.transaction('volumes', 'readwrite');
                tx.objectStore('volumes').add('{"version":0,"oldEdition":true}');
                await new Promise((resolve, reject) => {
                  tx.oncomplete = resolve;
                  tx.onabort = () => reject(tx.error);
                });
              } finally { db.close(); }
            }"""
        )
        shelf = open_picker(page)
        expect(shelf.locator(".shelf-list")).to_contain_text("이 책은 읽지 못했어")
        expect(shelf.locator("[data-volume]")).to_have_count(4)
        expect(shelf.locator(".shelf-remove, .shelf-recovery, [data-restore-review]")).to_have_count(0)
        shelf.locator(".shelf-list nav button").nth(1).click()
        expect(shelf.locator("[data-volume]")).to_have_count(2)
        expect(shelf.locator(".shelf-list")).not_to_contain_text("이 책은 읽지 못했어")
        page.keyboard.press("Escape")
        expect(shelf).to_have_count(0)

    def test_five_book_pages_are_read_only_and_cancel_and_escape_restore_focus(self):
        page, _ = self.open(7)
        shelf = open_picker(page)
        expect(shelf.locator("[data-volume]")).to_have_count(5)
        expect(shelf.locator(".shelf-list nav")).to_contain_text("1 / 2")
        expect(shelf.locator(".shelf-remove, .shelf-recovery, [data-restore-review]")).to_have_count(0)
        shelf.locator(".shelf-list nav button").nth(1).click()
        expect(shelf.locator("[data-volume]")).to_have_count(2)
        expect(shelf.locator(".shelf-list nav")).to_contain_text("2 / 2")
        shelf.locator("[data-volume]").first.click()
        expect(shelf.locator(".my-copy[data-view=read]")).to_be_visible()
        expect(shelf.locator(".my-copy h3")).to_have_text("원본 2")
        expect(shelf.locator(".my-bubble")).to_have_text("말풍선 2")
        expect(shelf.locator("[data-shelf=copy]")).to_be_visible()
        expect(shelf.locator(".shelf-remove, [data-make=edit], [data-make=cut]")).to_have_count(0)

        shelf.locator("[data-shelf=copy]").click()
        expect(shelf.locator("[data-shelf=cancel-copy]")).to_be_focused()
        expect(shelf.locator(".shelf-copy-ask h2")).to_have_text("원본 2")
        expect(shelf.locator(".shelf-copy-ask")).to_contain_text("원본 동화는 그대로 남아 있어")
        shelf.locator("[data-shelf=cancel-copy]").click()
        expect(shelf.locator(".my-copy[data-view=read]")).to_be_visible()
        expect(shelf.locator(".my-copy h2")).to_be_focused()
        self.assertEqual(page.evaluate("window.shelfTakes.length"), 0)

        shelf.locator("[data-shelf=copy]").click()
        page.keyboard.press("Escape")
        expect(shelf.locator(".my-copy[data-view=read]")).to_be_visible()
        expect(shelf.locator(".my-copy h2")).to_be_focused()
        shelf.locator('[data-shelf="list"]').click()
        expect(shelf.locator("[data-volume]")).to_have_count(2)
        expect(shelf.locator("[data-volume]").first).to_be_focused()
        page.keyboard.press("Escape")
        expect(shelf).to_have_count(0)
        expect(page.locator("#shelf-picker-opener")).to_be_focused()

    def test_copy_rechecks_latest_edition_and_keeps_deleted_tale_out_of_callback(self):
        page, module_url = self.open(1)
        shelf = open_picker(page)
        key = page.evaluate("window.shelfReceipts[0].key")
        shelf.locator(f'[data-volume="{key}"]').click()
        expect(shelf.locator(".my-copy h3")).to_have_text("<별의 문>")
        expect(shelf.locator(".my-copy h3 script")).to_have_count(0)
        shelf.locator("[data-shelf=copy]").click()
        expect(shelf.locator(".shelf-copy-ask h2")).to_have_text("<별의 문>")
        expect(shelf.locator(".shelf-copy-ask h2 script")).to_have_count(0)

        other = page.context.new_page()
        self.addCleanup(other.close)
        other.goto(page.url)
        result = other.evaluate(
            """async moduleUrl => {
              const api = await import(moduleUrl);
              const {items} = await api.listTales(0);
              return api.removeVolume(items[0]);
            }""",
            module_url,
        )
        self.assertEqual(result, "removed")
        shelf.locator("[data-shelf=confirm-copy]").click()
        expect(shelf.locator('[role=status]')).to_contain_text("다른 창")
        expect(shelf).to_be_visible()
        self.assertEqual(page.evaluate("window.shelfTakes.length"), 0)
        expect(shelf.locator("[data-shelf=confirm-copy]")).to_be_enabled()
        self.assertEqual(
            page.evaluate("window.shelfApi.listTales(0).then(r => r.total)"), 0
        )

    def test_slow_latest_check_blocks_escape_and_duplicate_confirmation_until_one_take(self):
        page, _ = self.open(1)
        shelf = open_picker(page)
        shelf.locator("[data-volume]").click()
        shelf.locator("[data-shelf=copy]").click()
        confirm = shelf.locator("[data-shelf=confirm-copy]")
        pause_open(page, DATABASE)
        confirm.click()
        page.wait_for_function("typeof window.resumeOpen === 'function'")
        expect(shelf).to_have_attribute("aria-busy", "true")
        expect(shelf.locator("[data-shelf=confirm-copy]")).to_be_disabled()
        expect(shelf.locator("[data-shelf=cancel-copy]")).to_be_disabled()
        page.keyboard.press("Escape")
        expect(shelf).to_be_visible()
        self.assertEqual(page.evaluate("window.shelfTakes.length"), 0)
        page.evaluate("window.resumeOpen()")
        expect(shelf).to_have_count(0)
        self.assertEqual(page.evaluate("window.shelfTakes.length"), 1)
        self.assertEqual(page.evaluate("window.shelfTakes[0].title"), "<별의 문>")
        self.assertEqual(
            page.evaluate("window.shelfTakes[0].pages[0].line"), "말풍선 1"
        )
        self.assertEqual(
            page.evaluate("window.shelfTakes[0].pages[0].trail.goal"), 9
        )
        self.assertEqual(
            page.evaluate("window.shelfTakes[0].companion.drawing"), "[]"
        )
        raw_after = page.evaluate(
            "window.shelfApi.listTales(0).then(result => result.items.filter(Boolean).map(v => v.raw))"
        )
        self.assertEqual(raw_after, page.evaluate("window.shelfRawBefore"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
