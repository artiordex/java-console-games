"""실제 Chromium 조합 입력과 작은 화면에서 동화 원고·커서·버튼 초점을 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records
from browser_release_review import ready
from browser_tale import append, close_book, field, make, mine
from browser_toy_edges import add_line


def units(text):
    return len(text.encode("utf-16-le")) // 2


def settled(page):
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")


def offsets(page):
    return page.evaluate("""() => ['.journey', '.my-copy'].map(
        selector => document.querySelector(selector).scrollTop)""")


class TaleInput(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        page.click("#draw")
        add_line(page)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        ready(page)
        self.cdp = page.context.new_cdp_session(page)
        self.addCleanup(self.cdp.detach)
        mine(page)

    def compose(self, text):
        # 문자열을 대입하거나 이벤트를 흉내 내지 않고 Chromium의 조합 버퍼를 바꾼다.
        cursor = units(text)
        self.cdp.send("Input.imeSetComposition", {
            "text": text, "selectionStart": cursor, "selectionEnd": cursor,
        })

    def commit(self, text):
        self.cdp.send("Input.insertText", {"text": text})
        ready(self.page)

    def snapshot(self):
        ready(self.page)
        return records(self.page)

    def story(self):
        return json.loads(self.snapshot()["member:1"])["tale"]

    def test_cancel_on_blank_paper_leaves_no_story_or_undo(self):
        page = self.page
        title = field(page, "title")
        title.focus()
        initial = self.snapshot()
        self.assertNotIn("tale", json.loads(initial["member:1"]))
        self.compose("ㅂ")
        expect(title).to_have_value("ㅂ")
        self.compose("밤")
        expect(title).to_have_value("밤")
        self.compose("")
        expect(title).to_have_value("")
        self.assertEqual(self.snapshot(), initial)
        expect(page.locator('[data-make="undo"]')).to_be_hidden()
        close_book(page)
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")

    def test_korean_preedit_preserves_the_saved_title_until_commit_and_undo(self):
        page = self.page
        field(page, "title").fill("늘 공원")
        close_book(page)
        page.reload()
        ready(page)
        mine(page)
        make(page, "edit")
        title = field(page, "title")
        title.press("Home")
        initial = self.snapshot()
        for prefix in ("ㅎ", "하"):
            self.compose(prefix)
            expect(title).to_have_value(prefix + "늘 공원")
            expect(title).to_be_focused()
            self.assertEqual(self.snapshot(), initial)
        self.commit("하")
        expect(title).to_have_value("하늘 공원")
        self.assertEqual(self.story()["title"], "하늘 공원")
        self.assertEqual(title.evaluate("input => input.selectionStart"), 1)
        make(page, "undo")
        expect(title).to_have_value("늘 공원")
        self.assertEqual(self.story()["title"], "늘 공원")

    def test_cancel_while_replacing_selected_text_keeps_the_original_and_selection(self):
        page = self.page
        title = field(page, "title")
        title.fill("별🌙빛 우체국")
        title.press("Home")
        title.press("Shift+ArrowRight")
        title.press("Shift+ArrowRight")
        selected = "input => [input.selectionStart, input.selectionEnd]"
        self.assertEqual(title.evaluate(selected), [0, 3])
        original = self.snapshot()
        self.compose("ㄷ")
        self.compose("달")
        expect(title).to_have_value("달빛 우체국")
        self.assertEqual(self.snapshot(), original)
        self.compose("")
        expect(title).to_have_value("별🌙빛 우체국")
        self.assertEqual(title.evaluate(selected), [0, 3])
        self.assertEqual(self.snapshot(), original)

    def test_rotating_during_korean_composition_keeps_the_active_field_and_saved_text(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 480})
        title = field(page, "title")
        title.fill("하늘 ")
        title.press("End")
        initial = self.snapshot()
        self.compose("ㅅ")
        page.set_viewport_size({"width": 568, "height": 320})
        settled(page)
        expect(title).to_be_focused()
        expect(title).to_have_value("하늘 ㅅ")
        self.assertEqual(self.snapshot(), initial)
        self.compose("소")
        self.compose("속")
        self.commit("속")
        self.assertEqual(self.story()["title"], "하늘 속")
        close_book(page)
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-copy h3")).to_have_text("하늘 속")

    def test_full_title_bubble_and_sign_keep_their_last_character(self):
        page = self.page
        for name, limit in (("title", 20), ("line", 48), ("sign", 14)):
            with self.subTest(field=name):
                if name == "sign":
                    append(page, "sky")
                box = field(page, name)
                original = "가" * (limit - 2) + "끝점"
                box.fill(original)
                box.press("Home")
                initial = self.snapshot()
                for text in ("ㅎ", "하", "한"):
                    self.compose(text)
                self.commit("한")
                # Chromium의 maxlength는 조합 도중 넘친 입력을 확정할 때 거부한다.
                self.assertEqual(box.input_value(), original)
                self.assertEqual(self.snapshot(), initial)
                expect(box).to_be_focused()

    def test_composition_near_the_limit_keeps_fullwidth_and_non_bmp_characters(self):
        page = self.page
        for name, limit, prefix in (("title", 20, "한"), ("line", 48, "🌙"), ("sign", 14, "Ａ")):
            with self.subTest(field=name):
                if name == "sign":
                    append(page, "leaf")
                box = field(page, name)
                end = "Ｂ⭐🌷끝"
                original = "가" * (limit - units(end) - units(prefix)) + end
                box.fill(original)
                box.press("Home")
                self.compose(prefix)
                self.commit(prefix)
                actual = prefix + original
                self.assertEqual(units(actual), limit)
                self.assertEqual(box.input_value(), actual)
                story = self.story()
                saved = story["title"] if name == "title" else story["pages"][-1][name]
                self.assertEqual(saved, actual)
                self.assertEqual(box.evaluate("input => input.selectionStart"), units(prefix))

    def test_a_two_unit_emoji_cannot_displace_the_tail_with_one_unit_left(self):
        page = self.page
        title = field(page, "title")
        original = "달" * 17 + "끝점"
        title.fill(original)
        title.press("Home")
        initial = self.snapshot()
        self.compose("🌙")
        self.commit("🌙")
        self.assertEqual(title.input_value(), original)
        self.assertEqual(self.snapshot(), initial)

    def test_motion_stays_under_the_finger_or_keyboard_focus_in_both_orientations(self):
        page = self.page
        field(page, "line").fill("달" * 48)
        for width, height, motion in ((320, 480, "spin"), (568, 320, "rest"), (375, 667, "dance")):
            with self.subTest(width=width, height=height):
                page.set_viewport_size({"width": width, "height": height})
                settled(page)
                control = page.locator(f'[data-motion="{motion}"]')
                control.evaluate("button => button.scrollIntoView({block:'center'})")
                expect(control).to_be_in_viewport(ratio=0.95)
                before = offsets(page)
                self.assertGreater(max(before), 0)
                rect = control.bounding_box()
                x, y = rect["x"] + rect["width"]/2, rect["y"] + rect["height"]/2
                if width > height:
                    control.press("Enter")
                else:
                    page.touchscreen.tap(x, y)
                settled(page)
                expect(control).to_have_attribute("aria-pressed", "true")
                expect(control).to_be_focused()
                self.assertEqual(offsets(page), before)
                self.assertTrue(control.evaluate("""(button, [x, y]) =>
                    button.contains(document.elementFromPoint(x, y))""", [x, y]))
                expect(control).to_be_in_viewport(ratio=0.95)
                self.assertEqual(self.story()["pages"][0]["motion"], motion)
                expect(field(page, "line")).to_have_value("달" * 48)

    def test_escape_from_care_returns_to_the_visible_keyboard_trigger(self):
        page = self.page
        page.locator("#journey-tab-picture").press("Enter")
        page.locator('[data-do="care"]').press("Enter")
        expect(page.locator('[data-care="snack"]')).to_be_focused()
        page.keyboard.press("Escape")
        expect(page.locator("#nurture")).to_be_hidden()
        expect(page.locator("#care")).to_be_focused()
        page.keyboard.press("Tab")
        expect(page.locator("#dance")).to_be_focused()


if __name__ == "__main__":
    unittest.main(verbosity=2)
