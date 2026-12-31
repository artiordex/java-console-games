"""짝꿍의 말이 동작 순서·보관·명시적 나눔에서 보존되는지 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_duet import choose
from browser_recovery import records, tools
from browser_release_review import add_friend, ready, rename
from browser_tale import append, branch, close_book, field, make, mine
from browser_tale_shelf import books, open_shelf, volumes


def pair(page, slot, mode="meet"):
    make(page, "cast")
    choose(page, slot)
    expect(page.locator(".my-copy")).to_have_attribute("data-view", "duet")
    make(page, mode)
    expect(page.locator("[data-make=cast]")).to_be_focused()


def set_by_composition(page, locator, value):
    locator.evaluate("""(input, value) => {
        input.focus();
        input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
        input.value = value;
        input.dispatchEvent(new InputEvent('input', {
            bubbles: true, inputType: 'insertCompositionText', data: value, isComposing: true
        }));
        input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: value }));
    }""", value)


def bubble(page, speaker, text):
    expect(page.locator(".my-bubble")).to_have_attribute("data-speaker", speaker)
    expect(page.locator(".my-bubble")).to_have_text(text)


class CompanionReply(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)

        # Friend 1 is the source drawing; friend 2 becomes the story hero.
        add_friend(page)
        page.click("#journey")
        rename(page, "햇살친구")
        close_book(page)
        page.click("#draw")
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Shift+ArrowLeft", "Space"):
            page.keyboard.press(key)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        ready(page)
        self.page = page

    def test_reply_ime_replay_archive_and_explicit_lend(self):
        page = self.page
        mine(page)
        source = records(page)
        source_drawing = source["ink:1"]
        pair(page, 1, "meet")

        hero_line = "주인공이 먼저 말해!"
        reply = "짝꿍이 말해요!" * 6  # exactly 48 Korean UTF-16 characters
        field(page, "line").fill(hero_line)
        reply_input = field(page, "reply")
        expect(reply_input).to_be_visible()
        self.assertTrue(reply_input.evaluate("el => el.maxLength === 48"))
        self.assertTrue(page.evaluate("""() => {
            const fields = [...document.querySelectorAll('.my-copy [data-field]')];
            return fields.indexOf(document.querySelector('[data-field=reply]')) ===
              fields.indexOf(document.querySelector('[data-field=line]')) + 1;
        }"""))
        set_by_composition(page, reply_input, reply)
        expect(reply_input).to_have_value(reply)
        ready(page)
        expect(page.locator(".my-bubble")).to_have_attribute("data-speaker", "companion")
        expect(page.locator(".my-bubble")).to_have_text(reply)
        set_by_composition(page, reply_input, reply + "! ")
        expect(reply_input).to_have_value(reply)
        ready(page)

        # Three movement slots loop independently from the two-speaker dialogue.
        trigger = page.locator("[data-make=taps]")
        trigger.press("Enter")
        editor = page.locator("dialog.tap-editor[open]")
        for action in ("spin", "rest", "dance"):
            editor.locator(f'[data-tap="{action}"]').press("Enter")
        editor.locator("[data-tap=save]").press("Enter")
        expect(editor).to_have_count(0)
        ready(page)

        append(page, "moon")
        second_line = "여긴 대답 없는 쪽!"
        field(page, "line").fill(second_line)
        expect(field(page, "reply")).to_have_count(0)
        make(page, "up")
        make(page, "read")
        actor = page.locator(".my-actor[data-make=act]")
        bubble(page, "hero", hero_line)
        self.assertEqual(actor.get_attribute("data-step"), "0")

        expected = [
            ("companion", reply, "1", "spin"),
            ("hero", hero_line, "2", "rest"),
            ("companion", reply, "3", "dance"),
            ("hero", hero_line, "1", "spin"),
        ]
        for speaker, text, step, motion in expected:
            actor.tap()
            bubble(page, speaker, text)
            expect(actor).to_have_attribute("data-step", step)
            expect(actor).to_have_attribute("data-playing", motion)

        branch(page, 2).click()
        check = page.locator(".my-copy")
        expect(check).to_have_attribute("data-view", "read")
        bubble(page, "hero", second_line)
        page.locator(".my-actor").tap()
        bubble(page, "hero", second_line)
        page.locator(".my-actor").tap()
        bubble(page, "hero", second_line)
        make(page, "up")
        bubble(page, "hero", hero_line)  # entering a page resets the speaking turn
        page.locator(".my-actor").tap()
        bubble(page, "companion", reply)

        # The same stored dialogue works in flip mode and starts from the hero again.
        make(page, "edit")
        make(page, "cast")
        make(page, "flip")
        make(page, "read")
        actor = page.locator(".my-actor[data-duet=flip]")
        bubble(page, "hero", hero_line)
        actor.tap()
        bubble(page, "companion", reply)
        expect(actor).to_have_attribute("aria-pressed", "true")
        actor.tap()
        bubble(page, "hero", hero_line)
        expect(actor).to_have_attribute("aria-pressed", "false")

        # Detaching the only paired page removes its reply. Undo restores both.
        make(page, "edit")
        make(page, "cast")
        expect(page.locator('[data-make=solo]')).to_contain_text("대답")
        make(page, "solo")
        expect(field(page, "reply")).to_have_count(0)
        saved = json.loads(records(page)["member:2"])
        self.assertNotIn("companion", saved["tale"])
        self.assertNotIn("reply", saved["tale"]["pages"][0])
        make(page, "undo")
        expect(field(page, "reply")).to_have_value(reply)
        restored = json.loads(records(page)["member:2"])
        self.assertEqual(restored["tale"]["pages"][0]["reply"], reply)
        self.assertIn("companion", restored["tale"])
        self.assertEqual(records(page)["ink:1"], source_drawing)
        self.assertEqual(records(page)["companion:2"], source_drawing)

        # The archived snapshot keeps the reply and companion drawing on reopen.
        field(page, "title").fill("짝꿍의 대답")
        make(page, "read")
        ready(page)
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        shelf_snapshot = volumes(page)
        self.assertIn(reply, json.dumps(shelf_snapshot, ensure_ascii=False))
        close_book(page)
        open_shelf(page)
        books(page).first.click()
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "read")
        bubble(page, "hero", hero_line)
        page.locator(".my-actor").tap()
        bubble(page, "companion", reply)
        self.assertEqual(records(page)["ink:1"], source_drawing)

        # Ordinary play hides the private tale. Only the explicit tale handoff exposes it.
        page.locator("dialog.tale-shelf[open] [data-do=close]").click()
        expect(page.locator("dialog.tale-shelf[open]")).to_have_count(0)
        if page.locator("#help[open]").count():
            page.locator("#help .close").click()
        ready(page)
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#journey")
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        expect(page.locator("body")).not_to_contain_text("짝꿍의 대답")
        expect(page.locator("body")).not_to_contain_text(reply)
        page.keyboard.press("Escape")
        page.click("#return-owner")
        page.click("#owner-book")
        ready(page)

        tools(page)
        page.locator("#lend-tale").press("Enter")
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "read")
        expect(field(page, "reply")).to_have_count(0)
        expect(page.locator("[data-make=edit], [data-make=cast]")).to_have_count(0)
        bubble(page, "hero", hero_line)
        page.locator(".my-actor").tap()
        bubble(page, "companion", reply)
        page.locator(".my-actor").tap()
        bubble(page, "hero", hero_line)
        page.keyboard.press("Escape")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#return-owner")
        page.click("#owner-book")
        ready(page)
        self.assertEqual(records(page)["ink:1"], source_drawing)


if __name__ == "__main__":
    unittest.main(verbosity=2)
