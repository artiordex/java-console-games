"""저장 충돌 경고가 편집·퍼즐·친구첩의 키보드 초점을 덮지 않는지 확인한다."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_editor_focus import album_with_lines
from browser_recovery import records
from browser_release_review import ready, seed_local
from browser_tale import field, make, mine
from browser_tale_map import choice


def focus_info(page):
    return page.evaluate("""() => {
        const element = document.activeElement;
        if (!(element instanceof HTMLElement)) return null;
        const bounds = element.getBoundingClientRect();
        const x = bounds.left + bounds.width / 2;
        const y = bounds.top + bounds.height / 2;
        const hit = document.elementFromPoint(x, y);
        const data = element.dataset;
        let key = element.id;
        if (!key && data.album) key = `album:${data.album}:${data.id ?? ''}`;
        if (!key && data.tap) key = `tap:${data.tap}`;
        if (!key && data.tm) key = `tm:${data.tm}`;
        if (!key && data.move) key = `move:${data.move}`;
        if (!key && data.make) key = `make:${data.make}`;
        if (!key && data.motion) key = `motion:${data.motion}`;
        if (!key && data.field) key = `field:${data.field}`;
        if (!key && data.id) key = `id:${data.id}`;
        if (!key) key = element.getAttribute('aria-label') || element.tagName.toLowerCase();
        window.__ludusFocusIds ??= new WeakMap();
        window.__ludusFocusNext ??= 0;
        if (!window.__ludusFocusIds.has(element)) window.__ludusFocusIds.set(element, ++window.__ludusFocusNext);
        return {
            key, uid: window.__ludusFocusIds.get(element), tag: element.tagName,
            hit: !!hit && element.contains(hit),
            warningHit: !!hit?.closest('#warning'),
            inViewport: x >= 0 && y >= 0 && x < innerWidth && y < innerHeight,
            bounds: [bounds.left, bounds.top, bounds.width, bounds.height],
            tabbable: element.tabIndex >= 0 && !element.matches(':disabled,[hidden]'),
            dialog: element.closest('dialog[open]')?.className || ''
        };
    }""")


def assert_center_hit(testcase, page, note):
    info = focus_info(page)
    testcase.assertIsNotNone(info, note)
    testcase.assertTrue(info["inViewport"], (note, info))
    testcase.assertTrue(info["hit"], (note, info))
    return info


def scan_dialog(testcase, page, note, limit=48):
    """Tab around one modal, checking the real center hit for each focus stop."""
    first = assert_center_hit(testcase, page, note + " 시작")
    seen = [first["key"]]
    if first["tabbable"]:
        first_uid = first["uid"]
    else:
        page.keyboard.press("Tab")
        first = assert_center_hit(testcase, page, note + " 첫 Tab")
        first_uid = first["uid"]
        seen.append(first["key"])
    for _ in range(limit):
        page.keyboard.press("Tab")
        info = assert_center_hit(testcase, page, note + " Tab")
        if info["uid"] == first_uid:
            return seen
        seen.append(info["key"])
    testcase.fail(f"{note}: Tab 초점이 첫 항목으로 돌아오지 않았어: {seen}")


def tab_until_warning(testcase, page, limit=48):
    seen = []
    for _ in range(limit):
        info = assert_center_hit(testcase, page, "동화 편집")
        seen.append(info["key"])
        if info["key"] == "reopen-book":
            testcase.assertTrue(info["warningHit"], info)
            return seen
        page.keyboard.press("Tab")
    testcase.fail(f"경고의 다시 열기 버튼까지 Tab 이동하지 못했어: {seen}")


class WarningFocus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def test_conflict_keeps_every_focus_center_clear_on_small_screens(self):
        for width, height in ((320, 480), (568, 320)):
            with self.subTest(width=width), local_page(self.browser, "learning", has_touch=True) as page:
                page.set_viewport_size(dict(width=width, height=height))
                page.emulate_media(reduced_motion="reduce")
                seed_local(page, "ludus.toy.v2", album_with_lines())
                page.goto(page.url + "toy/")
                ready(page)
                mine(page)
                make(page, "edit")
                make(page, "map")
                choice(page, 15).press("Enter")
                expect(page.locator("dialog.tale-map[open]")).to_have_count(0)
                expect(page.locator(".my-copy h2")).to_have_text("15쪽")

                other = page.context.new_page()
                other.set_viewport_size(dict(width=width, height=height))
                other.emulate_media(reduced_motion="reduce")
                other.goto(page.url)
                ready(other)
                mine(other)
                make(other, "edit")
                make(other, "map")
                choice(other, 15).press("Enter")
                field(other, "reply").fill("다른 창에서 먼저 저장!")
                ready(other)
                latest = records(other)
                other.close()

                field(page, "reply").fill("이 창의 대답은 남아 있어!")
                expect(page.locator(".journey #warning")).to_contain_text("다른 창")
                page.wait_for_timeout(60)
                seen = tab_until_warning(self, page)
                self.assertTrue({
                    "make:change", "make:looks", "make:cast", "make:taps", "make:solve",
                    "make:map", "make:remove", "make:undo", "reopen-book",
                } <= set(seen), seen)

                taps = page.locator('[data-make="taps"]')
                taps.press("Enter")
                tap_dialog = page.locator("dialog.tap-editor[open]")
                expect(tap_dialog).to_be_visible()
                tap_seen = scan_dialog(self, page, "동작 순서 편집")
                self.assertTrue({"tap:actor", "tap:undo", "tap:clear", "tap:try", "tap:save", "tap:close"}
                                <= set(tap_seen), tap_seen)
                undo = tap_dialog.locator('[data-tap="undo"]')
                undo.focus()
                assert_center_hit(self, page, "동작 한 칸 지우기")
                page.keyboard.press("Enter")
                for _ in range(18):
                    page.keyboard.press("Tab")
                    info = assert_center_hit(self, page, "동작 한 칸 더 고르기")
                    if info["key"] == "tap:spin":
                        break
                self.assertEqual(info["key"], "tap:spin", tap_seen)
                page.keyboard.press("Enter")
                assert_center_hit(self, page, "동작 순서 저장")
                tap_dialog.locator('[data-tap="save"]').press("Enter")
                expect(tap_dialog).to_have_count(0)
                expect(page.locator(".journey #warning")).to_be_visible()
                # close() removes [open] before onclose restores focus to the new button.
                expect(taps).to_be_focused()
                tab_until_warning(self, page)

                solve = page.locator('[data-make="solve"]')
                solve.press("Enter")
                trail_dialog = page.locator("dialog.trail-maker[open]")
                expect(trail_dialog).to_be_visible()
                trail_seen = scan_dialog(self, page, "쉬운 길 풀이")
                self.assertIn("tm:hint", trail_seen)
                self.assertTrue(any(key.startswith("move:") for key in trail_seen), trail_seen)
                solved = False
                for _ in range(8):
                    trail_dialog.locator('[data-tm="hint"]').click()
                    suggested = trail_dialog.locator('.tm-hint-arrow[data-move]')
                    if suggested.count():
                        move = suggested.first.get_attribute("data-move")
                        button = trail_dialog.locator(f'[data-move="{move}"]')
                        button.focus()
                        assert_center_hit(self, page, "길 화살표 풀이")
                        page.keyboard.press("Enter")
                        continue
                    run = trail_dialog.locator('[data-tm="run"]')
                    if "tm-hint-arrow" in (run.get_attribute("class") or ""):
                        run.focus()
                        assert_center_hit(self, page, "길 풀이 출발")
                        page.keyboard.press("Enter")
                        expect(trail_dialog.locator(".tm-play-status")).to_contain_text("별을 찾았어")
                        solved = True
                        break
                self.assertTrue(solved, trail_seen)
                trail_dialog.locator('[data-tm="close"]').press("Enter")
                expect(trail_dialog).to_have_count(0)
                expect(page.locator(".journey #warning")).to_be_visible()
                expect(solve).to_be_focused()
                tab_until_warning(self, page)

                page.keyboard.press("Escape")
                expect(page.locator(".journey")).to_have_count(0)
                expect(page.locator("#warning")).to_be_visible()
                page.locator("#album").press("Enter")
                album = page.locator("dialog.toy-album[open]")
                expect(album).to_be_visible()
                expect(album).to_have_attribute("data-group", "19")
                self.assertEqual(page.locator("#album").get_attribute("aria-busy"), "false")
                expect(album.locator(".album-page-counter")).to_contain_text("20 / 20장")
                expect(album.locator("#warning")).to_be_visible()
                album_seen = scan_dialog(self, page, "친구첩 마지막 장", limit=40)
                expected = {"album:prev:", "album:page:", "album:close:", "album:find:"}
                for slot in range(96, 101):
                    expected.update({f"album:select:{slot}", f"album:edit:{slot}", f"album:remove:{slot}"})
                expected.add("reopen-book")
                self.assertTrue(expected <= set(album_seen), album_seen)
                warning = page.locator("#warning")
                reopen = page.locator("#reopen-book")
                reopen.focus()
                info = assert_center_hit(self, page, "경고 다시 열기")
                self.assertTrue(info["warningHit"], info)
                warning_box = warning.bounding_box()
                reopen_box = reopen.bounding_box()
                self.assertIsNotNone(warning_box)
                self.assertIsNotNone(reopen_box)
                self.assertGreaterEqual(reopen_box["y"], warning_box["y"])
                self.assertLessEqual(reopen_box["y"] + reopen_box["height"],
                                     warning_box["y"] + warning_box["height"] + 1)
                album.locator('[data-album="close"]').click()
                self.assertEqual(records(page), latest)


if __name__ == "__main__":
    unittest.main(verbosity=2)
