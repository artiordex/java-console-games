"""친구 그림을 밑그림으로 쓸 때 검색·수정·저장·실패 후에도 원본을 보존한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import album, compact, watch_writes
from browser_dev import local_page
from browser_recovery import fail_once, records, remove, tools
from browser_release_review import full_album, ready, seed_local


PATTERN = '[data-paint="pattern"]'
LINES = '[data-paint="strokes"] path'
PICK = '.toy-album[data-mode="pattern"]'


def draw(page, slot):
    page.click("#draw")
    page.click(PATTERN)
    page.locator(f'{PICK} [data-album="select"][data-id="{slot}"]').click()
    expect(page.locator(PICK)).to_have_count(0)
    expect(page.locator(".paint-board")).to_be_focused()


def save(page, new_id):
    page.click('[data-paint="save"]')
    expect(page.locator(".toy-paint")).to_have_count(0)
    ready(page)
    expect(page.locator("#friend")).to_have_attribute("data-id", str(new_id))


class PatternAlbum(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, data=None):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if data:
            seed_local(page, "ludus.toy.v2", compact(data))
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def test_original_character_is_preserved_when_a_copy_is_changed(self):
        page = self.open(album())
        before = records(page)
        watch_writes(page)
        draw(page, 1)
        expect(page.locator(LINES)).to_have_count(1)
        page.keyboard.press("Space")
        page.keyboard.press("ArrowDown")
        page.keyboard.press("Space")
        expect(page.locator(LINES)).to_have_count(2)
        self.assertEqual(page.evaluate("albumWrites"), [])
        save(page, 3)
        self.assertEqual([key for op, key in page.evaluate("albumWrites") if key.startswith("ink:")], ["ink:3"])
        page.reload()
        ready(page)
        after = records(page)
        for key, value in before.items():
            if key != "header":
                self.assertEqual(after[key], value, key)
        self.assertEqual(json.loads(after["ink:3"])[:1], json.loads(before["ink:1"]))
        self.assertEqual(len(json.loads(after["ink:3"])), 2)
        member = json.loads(after["member:3"])
        self.assertNotIn("name", member)
        self.assertNotIn("tale", member)
        self.assertEqual(member["care"], [])
        self.assertNotIn("companion:3", after)

    def test_second_tap_on_search_result_cannot_add_ink_to_the_copy(self):
        data = json.loads(full_album())
        del data["friends"][3]
        page = self.open(data)
        page.set_viewport_size({"width": 768, "height": 1024})
        before = records(page)
        page.tap("#draw")
        page.tap(PATTERN)
        page.tap('[data-album="find"]')
        card = page.locator('[data-match="2"]')
        x, y = card.evaluate("""el => {
            const r = el.getBoundingClientRect();
            return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
        }""")
        page.touchscreen.tap(x, y)
        expect(page.locator(PICK)).to_have_count(0)
        board = page.locator(".paint-board")
        expect(board).to_be_focused()
        self.assertTrue(board.evaluate("(el, [x,y]) => el.contains(document.elementFromPoint(x,y))", [x, y]))
        page.touchscreen.tap(x, y)
        expect(page.locator(LINES)).to_have_count(1)
        save(page, 3)
        page.reload()
        ready(page)
        after = records(page)
        self.assertEqual(after["ink:3"], before["ink:2"])
        self.assertEqual(after["ink:2"], before["ink:2"])

    def test_paint_tools_and_done_remain_reachable_without_moving_the_page(self):
        page = self.open(album())
        page.click("#draw")
        for width, height in [(320, 480), (375, 812), (568, 320), (681, 651),
                              (740, 360), (844, 390), (768, 1024)]:
            with self.subTest(width=width):
                page.set_viewport_size({"width": width, "height": height})
                expect(page.locator(PATTERN)).to_be_in_viewport()
                for selector in (PATTERN, '[data-paint="hamster"]'):
                    expect(page.locator(selector)).to_be_visible()
                self.assertEqual(page.locator(".toy-paint").evaluate("""paper => {
                    const box = paper.getBoundingClientRect();
                    const controls = [...paper.querySelectorAll('button,.paint-board')];
                    return controls.filter(control => {
                        const b = control.getBoundingClientRect();
                        return b.width > 0 && (b.width < 44 || b.height < 44 ||
                          b.left < box.left || b.top < box.top ||
                          b.bottom > box.bottom || b.right > box.right);
                    }).map(el => el.getAttribute('aria-label') || el.textContent);
                }"""), [])

    def test_full_last_slot_search_number_ime_and_resume_in_another_page(self):
        data = json.loads(full_album())
        del data["friends"][3]
        page = self.open(data)
        before = records(page)
        page.set_viewport_size({"width": 320, "height": 480})
        page.tap("#draw")
        page.tap(PATTERN)
        picker = page.locator(PICK)
        expect(picker).to_have_attribute("data-page", "20")
        expect(picker.locator("[data-slot]")).to_have_count(5)
        expect(picker.locator('[data-slot="0"],.album-actions,[data-album="add"]')).to_have_count(0)
        expect(picker.locator('[data-id="100"]')).to_be_enabled()
        page.set_viewport_size({"width": 568, "height": 320})
        picker.locator('[data-album="find"]').tap()
        search = picker.locator(".album-search input")
        search.fill("별조각")
        search.dispatch_event("keydown", {"key":"Enter","isComposing":True})
        expect(search).to_be_visible()
        search.fill("7번")
        search.press("Enter")
        expect(picker).to_have_count(0)
        expect(page.locator(LINES)).to_have_count(1)
        page.click('[data-paint="close"]')
        self.assertEqual(records(page), before)
        page.reload()
        ready(page)
        page.click("#draw")
        expect(page.locator(PATTERN)).to_be_hidden()
        page.click('[data-paint="resume"]')
        save(page, 3)
        after = records(page)
        self.assertEqual(after["ink:3"], before["ink:7"])
        self.assertEqual(len(after["header"]["ids"]), 101)
        page.click("#draw")
        expect(page.locator('.toy-album[data-mode="manage"]')).to_be_visible()
        expect(page.locator(".toy-paint")).to_have_count(0)
        self.assertEqual(after, records(page))

    def test_maximum_size_pencil_reflection_recovers_on_retry(self):
        page = self.open(album(large=True))
        before = records(page)
        draw(page, 1)
        page.click('[data-paint="mirror"]')
        fail_once(page)
        page.click('[data-paint="save"]')
        expect(page.locator(".toy-paint #warning")).to_be_visible()
        self.assertEqual(records(page), before)
        page.keyboard.press("Escape")
        page.click("#retry-save")
        page.click('[data-paint="resume"]')
        save(page, 2)
        after = records(page)
        reflected = json.loads(before["ink:1"])
        for _, _, points in reflected:
            points[::2] = [40000 - x for x in points[::2]]
        self.assertEqual(json.loads(after["ink:2"]), reflected)
        for key in ("ink:1", "member:1", "companion:1"):
            self.assertEqual(after[key], before[key])

    def test_direct_save_shows_the_reflected_pencil_and_new_lines_in_their_screen_direction(self):
        page = self.open(album())
        before = records(page)
        draw(page, 1)
        page.tap('[data-paint="mirror"]')
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowRight", "Space"):
            page.keyboard.press(key)
        expect(page.locator(LINES)).to_have_count(2)
        save(page, 3)
        page.reload()
        ready(page)
        after = records(page)
        original, new = json.loads(after["ink:3"])
        self.assertEqual(original[2], [34400, 17000, 27600, 24800, 15000, 5200])
        self.assertEqual(new[2][-2] - new[2][0], 2400)
        self.assertEqual(after["ink:1"], before["ink:1"])
        self.assertEqual(after["member:1"], before["member:1"])

    def test_cancel_keeps_paper_empty_and_picker_is_for_new_drawings_only(self):
        page = self.open(album())
        before = records(page)
        page.click("#draw")
        page.press(PATTERN, "Enter")
        page.keyboard.press("Escape")
        expect(page.locator(PATTERN)).to_be_focused()
        expect(page.locator(LINES)).to_have_count(0)
        expect(page.locator('[data-paint="save"]')).to_be_disabled()
        page.keyboard.press("Escape")
        page.click("#album")
        page.click('[data-album="edit"][data-id="1"]')
        page.on("dialog", lambda dialog: dialog.accept())
        page.click('[data-paint="clear"]')
        expect(page.locator(PATTERN)).to_be_hidden()
        self.assertEqual(records(page), before)
        page.click('[data-paint="undo"]')
        page.click('[data-paint="close"]')
        tools(page)
        page.click("#lend")
        expect(page.locator("#draw")).to_be_hidden()
        expect(page.locator(PICK)).to_have_count(0)
        self.assertEqual(records(page), before)
        empty = self.open()
        empty.click("#draw")
        expect(empty.locator(PATTERN)).to_be_hidden()

    def test_discarded_source_is_not_resurrected_after_reload(self):
        page = self.open(album())
        draw(page, 2)
        page.click('[data-paint="close"]')
        copied = records(page)["ink:2"]
        remove(page, 2)
        deleted = records(page)
        page.reload()
        ready(page)
        page.click("#draw")
        page.click('[data-paint="resume"]')
        save(page, 2)
        after = records(page)
        self.assertEqual(after["ink:2"], copied)
        self.assertEqual(after["last-removed"], deleted["last-removed"])
        self.assertNotIn("숲속비밀", after["member:2"])
        self.assertEqual(json.loads(after["member:2"])["care"], [])


if __name__ == "__main__":
    unittest.main()
