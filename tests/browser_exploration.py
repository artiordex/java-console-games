# 파일명: browser_exploration.py
# 경로: tests/browser_exploration.py
# 목적: 직접 그린 친구의 과학·언어·게임북 왕복과 발견 동화, 원본과 손님의 분리를 검증함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import json
import os
import unittest
from urllib.parse import urljoin, urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import drawing
from browser_confirm_tap import tap_twice
from browser_dev import local_page
from browser_recovery import fail_once, records, remove, tools
from browser_release_review import add_friend, full_album, ready, rename, seed_local
from browser_tale import branch, close_book, make, mine
from browser_toy_edges import add_line


def jump_pair(page):
    page.locator("[data-stop=jump]").press("Enter")
    page.locator("[data-launch]").press("Enter")
    page.locator("[data-world=moon]").press("Enter")
    page.locator("[data-launch]").press("Enter")
    expect(page.locator(".hop-report")).to_contain_text("여섯 배")
    page.locator("[data-atlas-back]").press("Enter")


def notebook(page, count):
    expect(page.locator("[data-notes] b")).to_have_text(f"{count}/6")


def enter(page, dest, name):
    page.locator(f"[data-stop={dest}]").press("Enter")
    friend = page.locator("img[data-explorer-friend]:visible").first
    expect(friend).to_be_visible()
    if dest == "book":
        expect(page.locator(".trip-friend")).to_have_accessible_name(name + " 춤추기")
    else:
        expect(friend).to_have_attribute("alt", name)
    url = urlsplit(page.url)
    assert (url.path, url.query, url.fragment) == (f"/{dest}/", "", "explore")
    page.wait_for_function("""() => [...document.querySelectorAll('img[data-explorer-friend]')].some(
      img => img.complete && img.naturalWidth === 320 && img.naturalHeight === 320)""")
    ticket = page.evaluate("JSON.parse(sessionStorage.getItem('ludus.explorer.v1'))")
    assert set(ticket) == {"name", "id", "origin", "image", "dance", "version", "area", "stamp"}
    assert ticket["name"] == name and ticket["area"] == dest
    assert ticket["image"] == friend.get_attribute("src")
    assert ticket["image"].startswith("data:image/png;base64,")
    assert friend.evaluate("""img => {
        const c = document.createElement('canvas'); c.width = c.height = 320;
        const ctx = c.getContext('2d'); ctx.drawImage(img,0,0);
        const rgba = ctx.getImageData(0,0,320,320).data;
        let n = 0; for(let i=3;i<rgba.length;i+=4) if (rgba[i]) n++;
        return n>50 && n<320*320
    }""")
    return ticket


def come_back(page, count):
    page.locator("[data-explorer-home]").press("Enter")
    notebook(page, count)
    assert urlsplit(page.url).path == "/toy/"
    assert not page.evaluate("sessionStorage.getItem('ludus.explorer.v1')")
    ready(page)


class Exploration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def page(self, album=None):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        if album:
            seed_local(page, "ludus.toy.v2", album)
        page.emulate_media(reduced_motion="reduce")
        page.goto(urljoin(page.url, "/toy/"))
        ready(page)
        return page

    def test_draw_teach_visit_all_four_islands_turn_a_discovery_into_two_endings(self):
        page = self.page()
        page.tap("#draw")
        page.tap("[data-paint=hamster]")
        add_line(page)
        page.tap("[data-paint=save]")
        ready(page)
        page.tap("#journey")
        rename(page, "콩별이")
        close_book(page)
        for action in ("hug", "play", "snack", "hug", "play"):
            page.tap("#care")
            page.locator(f"[data-care={action}]").press("Enter")
            ready(page)
        page.tap("#steps")
        for action in ("right", "up", "repeat", "play"):
            page.locator(f"[data-step={action}]").press("Enter")
        expect(page.locator("#explore")).to_be_disabled()
        page.locator("#keep").press("Enter")
        ready(page)
        before = records(page)
        page.tap("#explore")
        expect(page.locator(".atlas-boat")).to_contain_text("콩별이")
        notebook(page, 0)
        saved = enter(page, "book", "콩별이")
        self.assertGreater(len(saved["dance"]), 4)
        for n in (2, 4, 5):
            page.locator(f'[data-book-choice="{n}"]').press("Enter")
        expect(page.locator("[data-book-ending]")).to_be_visible()
        come_back(page, 1)
        kit = enter(page, "kit", "콩별이")
        for action in ("#again", "#reverse-wings", "#show-circuit", "[data-circuit=wire]",
                       "[data-circuit=switch]", "[data-circuit=sensor]"):
            page.locator(action).press("Enter")
        come_back(page, 3)
        learn = enter(page, "learn", "콩별이")
        for direction in ("Up", "Right", "Down", "Down", "Up", "Left", "Left", "Down"):
            page.keyboard.press("Arrow" + direction)
        expect(page.locator("[data-learn-finished=english]")).to_be_visible()
        page.tap("[data-learn-mode=number]")
        for n in (2, 5, 4, 6):
            page.tap(f'[data-learn-count="{n}"]')
            page.tap("[data-learn-send]")
        expect(page.locator("[data-learn-finished=number]")).to_be_visible()
        come_back(page, 5)
        for trip in (learn, kit):
            for prop in ("id", "origin", "name", "image", "dance"):
                self.assertEqual(saved[prop], trip[prop])
            self.assertNotEqual(saved["stamp"], trip["stamp"])
        jump_pair(page)
        notebook(page, 6)
        self.assertEqual(records(page), before)
        page.tap("[data-notes]")
        expect(page.locator("[data-found=true]")).to_have_count(6)
        page.click("[data-make-story]")
        self.assertEqual(records(page), before)
        page.set_viewport_size(dict(width=568, height=320))
        tap_twice(page, "[data-start]", "[data-make=archive]")
        expect(branch(page, 2)).to_be_visible()
        after = records(page)
        self.assertNotEqual(after, before)
        self.assertEqual(before["ink:1"], after["ink:1"])
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-copy")).to_contain_text("달까지 폴짝")
        branch(page, 2).press("Enter")
        expect(page.locator(".my-copy")).to_contain_text("2쪽")
        make(page, "another")
        branch(page, 3).press("Enter")
        expect(page.locator(".my-copy")).to_contain_text("3쪽")
        close_book(page)
        page.tap("#explore")
        notebook(page, 6)
        page.tap("[data-notes]")
        page.tap("[data-note=circuit]")
        expect(page.locator("[data-make-story]")).to_have_count(0)
        page.locator(".atlas-go").press("Enter")
        expect(page.locator(".my-copy")).to_contain_text("달까지 폴짝")
        self.assertEqual(records(page), after)

    def test_big_drawing_from_slot_100_returns_without_writing_and_back_keeps_map(self):
        source = json.loads(full_album())
        source["friends"][-1]["ink"] = drawing("#7241bf", True)
        page = self.page(json.dumps(source))
        before = records(page)
        page.click("#explore")
        ticket = enter(page, "kit", "별조각")
        self.assertEqual(ticket["id"], 100)
        page.reload()
        expect(page.locator("#craft [data-explorer-friend]")).to_have_attribute("src", ticket["image"])
        page.go_back()
        notebook(page, 0)
        self.assertEqual(records(page), before)
        page.keyboard.press("Escape")
        expect(page.locator("#explore")).to_be_focused()

    def test_slot_reuse_in_second_tab_does_not_adopt_previous_discoveries(self):
        page = self.page()
        add_friend(page)
        page.click("#explore")
        jump_pair(page)
        notebook(page, 1)
        enter(page, "book", "친구 1")
        other = page.context.new_page()
        other.goto(urljoin(page.url, "/toy/"))
        ready(other)
        remove(other, 1)
        add_friend(other)
        current = records(other)
        other.close()
        page.locator("[data-explorer-home]").press("Enter")
        expect(page.locator("#words")).to_contain_text("다시 골라")
        expect(page.locator(".atlas")).to_have_count(0)
        page.click("#explore")
        notebook(page, 0)
        self.assertEqual(records(page), current)

    def test_no_borrowed_trip_and_no_owner_storage_on_expired_guest_link(self):
        page = self.page()
        add_friend(page)
        before = records(page)
        tools(page)
        page.click("#lend")
        expect(page.locator("#explore")).to_be_hidden()
        page.add_init_script("""window.opened = [];
          const open = IDBFactory.prototype.open;
          IDBFactory.prototype.open = function(key) { opened.push(key); return open.apply(this,arguments); };
          const read = Storage.prototype.getItem;
          Storage.prototype.getItem = function(key) {
            if(key !== 'ludus.toy.visit.v1' && /ludus\\.(toy|explorer|findings)/.test(key)) opened.push(key);
            return read.apply(this,arguments);
          };""")
        for dest in ("book", "learn", "kit"):
            page.goto(urljoin(page.url, f"/{dest}/#explore"))
            page.wait_for_url("**/toy/#visit")
            expect(page.locator("#visitor")).to_be_visible()
            expect(page.locator("#explore")).to_be_hidden()
            self.assertEqual(page.evaluate("opened"), [])
        self.assertEqual(records(page), before)

    def test_failed_handoff_and_cancelled_late_portrait_keep_room_usable(self):
        page = self.page()
        add_friend(page)
        before = records(page)
        page.click("#explore")
        page.evaluate("""() => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key) {
                if (key === 'ludus.explorer.v1') {
                    Storage.prototype.setItem = set;
                    throw new DOMException('합성 한도 초과','QuotaExceededError');
                }
                return set.apply(this, arguments);
            };
        }""")
        page.locator("[data-stop=learn]").press("Enter")
        expect(page.locator(".atlas-error")).to_be_visible()
        page.click("[data-notes]")
        page.evaluate("""() => {
          const decode = HTMLImageElement.prototype.decode;
          HTMLImageElement.prototype.decode = function() {
            HTMLImageElement.prototype.decode = decode;
            return new Promise(ok => window.unblock = () => decode.call(this).then(ok));
          };
        }""")
        page.locator("[data-stop=book]").press("Enter")
        expect(page.locator(".atlas")).to_have_attribute("aria-busy", "true")
        page.keyboard.press("Escape")
        page.evaluate("() => unblock()")
        expect(page.locator(".atlas-water")).to_be_visible()
        self.assertIsNone(page.evaluate("sessionStorage.getItem('ludus.explorer.v1')"))
        jump_pair(page)
        notebook(page, 1)
        self.assertEqual(records(page), before)

    def test_story_save_retry_and_reopen(self):
        page = self.page()
        add_friend(page)
        page.click("#explore")
        jump_pair(page)
        page.click("[data-notes]")
        page.click("[data-make-story]")
        before = records(page)
        fail_once(page)
        page.locator("[data-start]").press("Enter")
        expect(page.locator(".journey #warning")).to_be_visible()
        self.assertEqual(records(page), before)
        page.locator("#retry-save").press("Enter")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-copy")).to_contain_text("달까지 폴짝")
        self.assertEqual(branch(page, 2).count(), 1)


if __name__ == "__main__":
    unittest.main()
