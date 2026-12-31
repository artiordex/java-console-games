"""책장 검색은 제출할 때만 적용되고 원본 동화를 건드리지 않는지 확인한다."""

import os
import subprocess
import unittest

from playwright.sync_api import expect, sync_playwright

import browser_dev
from browser_dev import local_page


def shelf_module(page):
    bundle = subprocess.check_output(
        [
            browser_dev.build.ESBUILD,
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=shelf-filter-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=b'''export { openTaleShelf } from "./studio/toy/tale-shelf.ts";
export { archiveTales, listTales, removeVolume } from "./studio/toy/tale-store.ts";
export { readTale } from "./studio/toy/my-tale.ts";''',
    )
    url = page.url + "__test-shelf-filter.mjs"
    page.context.route(
        url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=bundle
        ),
    )
    return url


def setup_shelf(page, module_url, count=12, *, removed=0):
    page.evaluate(
        """async ({moduleUrl, count, removed}) => {
          const api = await import(moduleUrl);
          window.shelfApi = api;
          window.openPicker = () => api.openTaleShelf(tale => window.takenTale = tale);
          window.openRegularShelf = () => api.openTaleShelf();
          const places = ['meadow', 'dawn', 'leaf', 'moon', 'sky', 'home'];
          const members = Array.from({length: count}, (_, index) => {
            const number = index + 1;
            const id = number;
            const tale = api.readTale({
              version: 1, title: `이야기 ${String(number).padStart(2, '0')}`,
              companion: {version: 1, drawing: '[]'},
              pages: [{
                no: 1, place: places[index % places.length], motion: 'hop',
                line: `말풍선 ${number}`, sign: '', duet: 'meet',
                trail: {version: 1, goal: 9, rocks: []}
              }]
            });
            return {
              id, name: `친구 ${String(number).padStart(2, '0')}`,
              ink: [{color: '#438ec4', width: 8,
                points: [{x: 90, y: 100}, {x: 140, y: 150}]}],
              position: {x: 530, y: 445}, dance: [{x: 0, y: 0, angle: 0}],
              care: [], tale
            };
          });
          const receipts = await api.archiveTales(members);
          if (removed) {
            for (let index = 0; index < removed; index++) {
              const item = receipts[index];
              await api.removeVolume(item);
            }
          }
          window.shelfReceipts = receipts;
          window.readShelfRaws = async () => {
            const first = await api.listTales(0);
            const records = [];
            for (let offset = 0; offset < first.total; offset += 5) {
              const page = offset ? await api.listTales(offset) : first;
              records.push(...page.items.filter(Boolean).map(v => v.raw));
            }
            return records;
          };
          window.shelfRawBefore = await window.readShelfRaws();
          const opener = document.createElement('button');
          opener.id = 'shelf-filter-opener';
          opener.textContent = '책장 열기';
          document.body.append(opener);
        }""",
        {"moduleUrl": module_url, "count": count, "removed": removed},
    )


def shelf(page):
    return page.locator("dialog.tale-shelf[open]")


def open_shelf(page, *, picker=False):
    page.locator("#shelf-filter-opener").focus()
    page.evaluate("window.openPicker()" if picker else "window.openRegularShelf()")
    return shelf(page)


class ShelfFilterReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def open(self, count=12, *, removed=0):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        module_url = shelf_module(page)
        setup_shelf(page, module_url, count, removed=removed)
        return page, module_url

    def test_touch_search_keeps_the_keyboard_closed_until_the_text_field_is_chosen(self):
        for width, height in ((320, 480), (568, 320), (390, 844)):
            with self.subTest(width=width):
                page, _ = self.open()
                page.set_viewport_size({"width": width, "height": height})
                dialog = open_shelf(page)
                dialog.locator("[data-shelf=find]").tap()
                expect(dialog.locator("[data-search-title]")).to_be_focused()
                for target in ("[data-search-input]", "[data-search=submit]", "[data-search-place=home]"):
                    expect(dialog.locator(target)).to_be_in_viewport(ratio=0.96)
                dialog.locator("[data-search-place=home]").tap()
                expect(dialog.locator("[data-search-place=home]")).to_have_attribute("aria-pressed", "true")
                dialog.locator("[data-search-input]").tap()
                expect(dialog.locator("[data-search-input]")).to_be_focused()

    def test_text_search_submits_once_keeps_five_book_pages_and_clears(self):
        page, _ = self.open()
        shelf_dialog = open_shelf(page)
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(5)
        find = shelf_dialog.locator('[data-shelf="find"]')
        expect(find).to_be_visible()
        find.click()
        search = shelf_dialog.locator(".shelf-search")
        query = search.locator("[data-search-input]")
        expect(query).to_have_attribute("maxlength", "32")
        query.fill("친구 07")
        # Typing does not change the currently displayed list or apply a query.
        expect(search).to_be_visible()
        expect(search.locator("[data-search-status]")).to_be_empty()
        search.locator('[data-search="submit"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(1)
        expect(shelf_dialog.locator("[data-volume]").first).to_contain_text("이야기 07")
        shelf_dialog.locator('[data-shelf="find"]').click()
        search = shelf_dialog.locator(".shelf-search")
        query = search.locator("[data-search-input]")
        query.fill("이야기")
        search.locator('[data-search="submit"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(5)
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_contain_text("12권 찾았어")
        expect(shelf_dialog.locator(".shelf-list nav")).to_contain_text("1 / 3")
        shelf_dialog.locator('[data-shelf-page="next"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(5)
        expect(shelf_dialog.locator(".shelf-list nav")).to_contain_text("2 / 3")
        expect(shelf_dialog.locator('[data-shelf-page="next"]')).to_be_focused()
        shelf_dialog.locator("[data-volume]").first.click()
        expect(shelf_dialog.locator(".my-copy[data-view=read]")).to_be_visible()
        shelf_dialog.locator('[data-shelf="list"]').click()
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_contain_text("12권 찾았어")
        expect(shelf_dialog.locator(".shelf-list nav")).to_contain_text("2 / 3")
        expect(shelf_dialog.locator("[data-volume]").first).to_be_focused()
        shelf_dialog.locator('[data-shelf="clear-filter"]').click()
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_have_count(0)
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(5)
        expect(shelf_dialog.locator(".shelf-list nav")).to_contain_text("1 / 3")
        expect(find).to_be_focused()
        self.assertEqual(
            page.evaluate("window.readShelfRaws()"),
            page.evaluate("window.shelfRawBefore"),
        )

    def test_place_and_zero_results_are_filters_only_and_escape_returns_focus(self):
        page, _ = self.open()
        shelf_dialog = open_shelf(page, picker=True)
        find = shelf_dialog.locator('[data-shelf="find"]')
        find.click()
        search = shelf_dialog.locator(".shelf-search")
        expect(search.locator("[data-search-place]")).to_have_count(6)
        search.locator("[data-search-input]").fill("아직 고르지 않은 검색")
        search.locator('[data-search-place="sky"]').click()
        search.locator('[data-search="reset"]').click()
        expect(search.locator("[data-search-input]")).to_have_value("")
        expect(search.locator('[data-search-place="sky"]')).to_have_attribute("aria-pressed", "false")
        search.locator('[data-search-place="sky"]').click()
        expect(search.locator('[data-search-place="sky"]')).to_have_attribute("aria-pressed", "true")
        search.locator('[data-search="submit"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(2)
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_contain_text("구름 위")
        expect(shelf_dialog.locator(".shelf-remove, .shelf-recovery, [data-restore-review]")).to_have_count(0)

        shelf_dialog.locator('[data-shelf="find"]').click()
        search = shelf_dialog.locator(".shelf-search")
        search.locator("[data-search-input]").fill("아무도 모르는 제목")
        search.locator('[data-search="submit"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(0)
        expect(shelf_dialog.locator(".shelf-list")).to_contain_text("책은 그대로 책장에 있어")
        expect(shelf_dialog.locator('[data-shelf="clear-filter"]')).to_be_visible()
        shelf_dialog.locator('[data-shelf="find"]').click()
        search = shelf_dialog.locator(".shelf-search")
        search.locator("[data-search-input]").fill("아직 적용하지 않았어")
        page.keyboard.press("Escape")
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(0)
        expect(shelf_dialog.locator('[data-shelf="find"]')).to_be_focused()
        shelf_dialog.locator('[data-shelf="clear-filter"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(5)
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_have_count(0)
        self.assertEqual(
            page.evaluate("window.shelfApi.listTales(0).then(r => r.total)"), 12
        )
        self.assertEqual(page.evaluate("window.readShelfRaws()"), page.evaluate("window.shelfRawBefore"))

    def test_restore_switches_back_to_full_shelf(self):
        page, _ = self.open(8, removed=1)
        shelf_dialog = open_shelf(page)
        shelf_dialog.locator('[data-shelf="find"]').click()
        search = shelf_dialog.locator(".shelf-search")
        search.locator("[data-search-input]").fill("이야기 08")
        search.locator('[data-search="submit"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(1)
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_contain_text("1권 찾았어")
        shelf_dialog.locator("[data-restore-review]").click()
        shelf_dialog.locator('[data-restore="confirm"]').click()
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_have_count(0)
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(3)
        expect(shelf_dialog.locator(".shelf-list nav")).to_contain_text("2 / 2")
        expect(shelf_dialog.locator("[data-volume]").last).to_contain_text("이야기 01")
        self.assertEqual(page.evaluate("window.shelfApi.listTales(0).then(r => r.total)"), 8)

    def test_composition_enter_does_not_submit_or_close_the_search_screen(self):
        page, _ = self.open(6)
        shelf_dialog = open_shelf(page)
        shelf_dialog.locator('[data-shelf="find"]').click()
        query = shelf_dialog.locator("[data-search-input]")
        cdp = page.context.new_cdp_session(page)
        cdp.send(
            "Input.imeSetComposition",
            {"text": "이야기", "selectionStart": 3, "selectionEnd": 3},
        )
        page.keyboard.press("Enter")
        expect(shelf_dialog.locator(".shelf-search")).to_be_visible()
        expect(query).to_be_focused()
        # The child confirms the search explicitly after the IME composition.
        shelf_dialog.locator('[data-search="submit"]').click()
        expect(shelf_dialog.locator("[data-volume]")).to_have_count(5)
        expect(shelf_dialog.locator(".shelf-filter-summary")).to_contain_text("6권 찾았어")

    def test_escape_waits_for_ime_composition_to_end_before_leaving_search(self):
        page, _ = self.open(6)
        shelf_dialog = open_shelf(page)
        find = shelf_dialog.locator('[data-shelf="find"]')
        search = shelf_dialog.locator(".shelf-search")
        query = search.locator("[data-search-input]")

        def close_after_end():
            expect(query).to_be_focused()
            page.keyboard.press("Escape")
            expect(search).to_have_count(0)
            expect(find).to_be_focused()

        find.click()
        expect(query).to_be_focused()
        key = query.evaluate("""input => {
          input.dispatchEvent(new CompositionEvent('compositionstart', {bubbles:true, data:'한'}));
          const event = new KeyboardEvent('keydown', {
            key:'Escape', code:'Escape', keyCode:229, which:229,
            isComposing:true, bubbles:true, cancelable:true
          });
          input.dispatchEvent(event);
          return [event.keyCode, event.isComposing];
        }""")
        self.assertEqual(key, [229, True])
        expect(search).to_be_visible()
        query.evaluate("input => input.dispatchEvent(new CompositionEvent('compositionend', {bubbles:true, data:'한'}))")
        close_after_end()

        find.click()
        expect(query).to_be_focused()
        query.evaluate("""input => {
          window.shelfImeEvents = [];
          for (const kind of ['compositionstart', 'compositionend']) {
            input.addEventListener(kind, () => shelfImeEvents.push(kind));
          }
        }""")
        cdp = page.context.new_cdp_session(page)
        cdp.send("Input.imeSetComposition", {"text": "한글", "selectionStart": 2, "selectionEnd": 2})
        self.assertEqual(page.evaluate("shelfImeEvents"), ["compositionstart"])
        page.keyboard.press("Escape")
        expect(search).to_be_visible()
        # Chromium 빌드에 따라 Escape 뒤에도 한글 조합이 진행 중일 수 있다.
        if "compositionend" not in page.evaluate("shelfImeEvents"):
            cdp.send("Input.imeSetComposition", {"text": "", "selectionStart": 0, "selectionEnd": 0})
        self.assertIn("compositionend", page.evaluate("shelfImeEvents"))
        close_after_end()

    def test_search_button_is_hidden_below_six_volumes(self):
        page, _ = self.open(5)
        shelf_dialog = open_shelf(page)
        expect(shelf_dialog.locator('[data-shelf="find"]')).to_be_hidden()

    def test_page_navigation_focus_stays_visible_on_a_small_screen(self):
        page, _ = self.open(12)
        page.set_viewport_size({"width": 320, "height": 480})
        shelf_dialog = open_shelf(page)
        shelf_dialog.locator('[data-shelf="find"]').click()
        search = shelf_dialog.locator(".shelf-search")
        search.locator("[data-search-input]").fill("이야기")
        search.locator('[data-search="submit"]').click()
        next_page = shelf_dialog.locator('[data-shelf-page="next"]')
        next_page.click()
        expect(next_page).to_be_focused()
        bounds = next_page.evaluate(
            "el => { const r = el.getBoundingClientRect(); return {top:r.top,bottom:r.bottom,height:innerHeight}; }"
        )
        self.assertGreaterEqual(bounds["top"], 0)
        self.assertLessEqual(bounds["bottom"], bounds["height"])


if __name__ == "__main__":
    unittest.main()
