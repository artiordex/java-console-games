# 파일명: browser_field_notes.py
# 경로: tests/browser_field_notes.py
# 목적: 탐험 수첩으로 실험을 찾아가고 두 그림을 엮는 과정과 원본 보존을 확인함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import json
import os
import unittest
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

from browser_creative_cycle import sketch
from browser_dev import local_page
from browser_exploration import come_back, jump_pair, notebook
from browser_reading_path import arrive, choose_route
from browser_recovery import records
from browser_release_review import add_friend, full_album, ready, seed_local
from browser_tale import branch, close_book, make, mine, saved_member
from browser_tale_puzzle import change_map, FIRST, puzzles
from browser_trail_storage import maker


class FieldNotes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def page(self, full=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if full:
            data = json.loads(full_album())
            data["friends"][-1]["name"] = "우리집반짝이친구"
            seed_local(page, "ludus.toy.v2", json.dumps(data))
        page.goto(urljoin(page.url, "/toy/"))
        ready(page)
        return page

    def test_open_matching_activity_from_empty_stamp_and_mix_discoveries(self):
        p = self.page()
        add_friend(p)
        raw = records(p)
        p.click("#explore")
        p.click("[data-notes]")
        p.click("[data-note=number]")
        p.locator("[data-stop=learn]").press("Enter")
        expect(p.locator("[data-learn-mode=number]")).to_have_attribute("aria-pressed", "true")
        for n in (2, 5, 4, 6):
            p.locator(f'[data-learn-count="{n}"]').press("Enter")
            p.locator("[data-learn-send]").press("Enter")
        come_back(p, 1)
        expect(p.locator("[data-stop=learn]")).to_be_focused()
        p.click("[data-notes]")
        p.click("[data-note=circuit]")
        p.locator("[data-stop=kit]").press("Enter")
        expect(p.locator("#show-circuit")).to_have_attribute("aria-pressed", "true")
        for action in ("wire", "switch", "sensor"):
            p.locator(f"[data-circuit={action}]").press("Enter")
        come_back(p, 2)
        expect(p.locator("[data-stop=kit] i svg")).to_have_count(1)
        jump_pair(p)
        notebook(p, 3)
        p.locator("[data-notes]").press("Enter")
        p.locator("[data-make-story]").press("Enter")
        expect(p.locator("[data-pair]")).to_have_count(2)
        p.locator("[data-pair=circuit]").press("Enter")
        expect(p.locator(".note-ways")).to_contain_text("잠이 깬 별등")
        p.locator("[data-pair=circuit]").press("Enter")
        expect(p.locator(".note-words h3")).to_have_text("달까지 폴짝")
        p.locator("[data-pair=number]").press("Enter")
        expect(p.locator(".note-hint")).to_contain_text("결말은 네 가지")
        p.keyboard.press("Escape")
        expect(p.locator("[data-make-story]")).to_be_focused()
        self.assertEqual(records(p), raw)
        p.locator("[data-make-story]").press("Enter")
        p.locator("[data-pair=number]").press("Enter")
        p.locator("[data-start]").press("Enter")
        ready(p)
        expect(branch(p, 2)).to_contain_text("달까지 폴짝")
        expect(branch(p, 3)).to_contain_text("도토리 한 줌")
        choose_route(p, 7)
        close_book(p)
        p.reload()
        ready(p)
        mine(p)
        choose_route(p, 4)
        close_book(p)
        self.assertEqual(records(p)["ink:1"], raw["ink:1"])

    def test_double_tap_does_not_turn_a_page_or_store_a_copy(self):
        p = self.page()
        p.set_viewport_size(dict(width=480, height=320))
        p.evaluate("""sessionStorage.setItem('ludus.findings.v1:0:', '["book"]')""")
        p.click("#explore")
        p.click("[data-notes]")
        p.click("[data-make-story]")
        p.evaluate("""() => {
            window.archives = 0;
            for (const key of ['add', 'put']) {
                const write = IDBObjectStore.prototype[key];
                IDBObjectStore.prototype[key] = function() {
                    if (this.name === 'volumes') archives++;
                    return write.apply(this, arguments);
                };
            }
        }""")
        box = p.locator("[data-start]").bounding_box()
        for _ in range(3):
            p.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] - 4)
        ready(p)
        arrive(p, 1)
        expect(p.locator("[data-make=archive]")).to_be_enabled()
        self.assertEqual(p.evaluate("archives"), 0)

    def test_draw_and_change_friend_on_map_without_mixing_their_stamps(self):
        p = self.page()
        p.set_viewport_size(dict(width=375, height=720))
        p.tap("#explore")
        jump_pair(p)
        notebook(p, 1)
        p.tap(".atlas-switch")
        p.tap("[data-paint=hamster]")
        p.locator("[data-paint=save]").press("Enter")
        expect(p.locator(".atlas-boat")).to_contain_text("친구 1")
        notebook(p, 0)
        p.tap(".atlas-switch")
        p.locator('[data-album=select][data-id="0"]').press("Enter")
        expect(p.locator(".atlas-boat")).to_contain_text("귤이")
        notebook(p, 1)
        p.keyboard.press("Escape")
        p.click("#album")
        p.locator('[data-album=select][data-id="1"]').press("Enter")
        ready(p)
        expect(p.locator(".atlas")).to_have_count(0)

    def test_freehand_friend_carries_a_custom_algorithm_puzzle_into_a_discovery_story(self):
        p = self.page()
        original = sketch(p, 1)
        p.set_viewport_size(dict(width=390, height=844))
        p.tap("#explore")
        jump_pair(p)
        p.tap("[data-notes]")
        p.tap("[data-make-story]")
        p.locator("[data-start]").press("Enter")
        close_book(p)
        p.tap("#explore")
        p.tap("[data-tool=path]")
        p.tap("[data-move=left]")
        p.tap("[data-do=run]")
        expect(p.locator(".blocked")).to_have_count(1)
        p.tap("[data-do=undo]")
        for i, steps in enumerate((("right", "right", "up"), ("right", "right", "up", "up", "right"),
                                   ("right", "up"))):
            for step in steps:
                p.tap(f"[data-move={step}]")
            if i == 2:
                p.tap("[data-do=twice]")
            p.tap("[data-do=run]")
            expect(p.locator("[data-solved=true]")).to_be_visible()
            if i < 2:
                p.tap("[data-do=run]")
        expect(p.locator(".trail-status")).to_contain_text("모든 길")
        change_map(p)
        branch(p, 2).press("Enter")
        make(p, "edit")
        make(p, "attach")
        close_book(p)
        p.reload()
        ready(p)
        stored = records(p)
        self.assertEqual(puzzles(saved_member(p)), {2: FIRST})
        self.assertEqual(original["ink:1"], stored["ink:1"])
        p.tap("#explore")
        p.tap("[data-tool=mine]")
        branch(p, 2).press("Enter")
        make(p, "solve")
        puzzle = maker(p)
        for _ in range(2):
            puzzle.locator("[data-move=right]").tap()
        puzzle.locator("[data-tm=run]").tap()
        expect(puzzle.locator("[data-tm=run]")).to_have_attribute("data-solved", "true")
        p.keyboard.press("Escape")
        close_book(p)
        self.assertEqual(stored, records(p))

    def test_reduced_motion_keeps_tick_slider_and_only_matched_launches_register(self):
        p = self.page()
        p.click("#explore")
        p.click("[data-stop=jump]")
        p.locator("[data-launch]").press("Enter")
        p.locator("[data-world=moon]").press("Enter")
        p.locator('[data-power="2"]').press("Enter")
        p.locator("[data-launch]").press("Enter")
        expect(p.locator(".hop-report")).not_to_contain_text("여섯 배")
        p.locator("[data-atlas-back]").press("Enter")
        notebook(p, 0)
        p.locator("[data-stop=jump]").press("Enter")
        p.locator("[data-launch]").press("Enter")
        p.locator("[data-world=moon]").press("Enter")
        p.locator("[data-launch]").press("Enter")
        slider = p.locator(".hop-time input")
        expect(slider).to_have_value("384")
        landing = p.locator(".hop-actor").get_attribute("style")
        slider.press("Home")
        expect(slider).to_have_attribute("aria-valuetext", "1번째 모습, 출발")
        slider.press("ArrowRight")
        expect(slider).to_have_value("1")
        self.assertNotEqual(landing, p.locator(".hop-actor").get_attribute("style"))
        p.locator("[data-repeat]").press("Space")
        expect(slider).to_have_value("384")
        self.assertEqual(landing, p.locator(".hop-actor").get_attribute("style"))
        p.keyboard.press("Escape")
        expect(p.locator("[data-stop=jump]")).to_be_focused()
        notebook(p, 1)

    def test_unreadable_notebook_never_overwritten(self):
        p = self.page()
        invalid = '["jump","jump"]'
        p.evaluate("v=>sessionStorage.setItem('ludus.findings.v1:0:',v)", invalid)
        p.click("#explore")
        p.click("[data-stop=jump]")
        p.locator("[data-launch]").press("Enter")
        p.locator("[data-world=moon]").press("Enter")
        p.locator("[data-launch]").press("Enter")
        expect(p.locator(".hop-report")).to_contain_text("붙일 수 없어")
        p.keyboard.press("Escape")
        p.click("[data-notes]")
        expect(p.locator(".note-hint")).to_contain_text("기억할 수 없어")
        self.assertEqual(p.evaluate("sessionStorage.getItem('ludus.findings.v1:0:')"), invalid)

    def test_damaged_image_is_rebuilt_from_untouched_friend_after_return(self):
        p = self.page()
        add_friend(p)
        before = records(p)
        p.add_init_script("""(() => {
          if (location.pathname !== '/book/' || sessionStorage.getItem('damaged')) return;
          const key = 'ludus.explorer.v1';
          const t = JSON.parse(sessionStorage.getItem(key));
          const bytes = atob(t.image.split(',')[1]);
          const i = bytes.indexOf('IDAT') + 4;
          t.image = 'data:image/png;base64,' + btoa(bytes.slice(0,i) + '\\x00' + bytes.slice(i+1));
          sessionStorage.setItem(key, JSON.stringify(t));
          sessionStorage.setItem('damaged','1');
        })()""")
        p.evaluate("location.hash = 'explore'")
        p.locator("[data-stop=book]").press("Enter")
        p.wait_for_function("location.pathname === '/toy/' && sessionStorage.getItem('damaged') === '1'")
        notebook(p, 0)
        p.locator("[data-stop=book]").press("Enter")
        p.wait_for_function("document.querySelector('[data-explorer-friend]')?.naturalWidth === 320")
        come_back(p, 0)
        self.assertEqual(records(p), before)

    def test_atlas_maintains_access_to_friend_and_all_islands(self):
        p = self.page(full=True)
        p.tap("#explore")
        for w, h in ((320, 480), (360, 640), (390, 844), (480, 320), (568, 320),
                     (640, 600), (768, 1024), (812, 375), (1200, 820)):
            p.set_viewport_size(dict(width=w,height=h))
            broken = p.locator(".atlas").evaluate("""d => {
                const blocks = [...d.querySelectorAll('button:not([hidden]), .atlas-boat i, .atlas-boat span')];
                const name = d.querySelector('.atlas-boat span').getBoundingClientRect();
                const collisions = [...d.querySelectorAll('[data-stop] b')].filter(b => {
                    const r = b.getBoundingClientRect();
                    return r.left < name.right && r.right > name.left &&
                        r.top < name.bottom && r.bottom > name.top;
                });
                return collisions.concat(blocks.filter(el => {
                    const r = el.getBoundingClientRect();
                    const hit = document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
                    return (el.matches('button') && (r.width < 44 || r.height < 44)) ||
                        r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight ||
                        !el.closest('button').contains(hit);
                })).map(el => el.getAttribute('aria-label') || el.textContent);
            }""")
            self.assertFalse(broken, (w,h,broken))
        p.emulate_media(forced_colors="active")
        p.locator("[data-tool=path]").press("Enter")
        expect(p.locator("#journey-tab-path")).to_have_attribute("aria-selected", "true")


if __name__ == "__main__":
    unittest.main()
