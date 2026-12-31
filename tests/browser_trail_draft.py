"""미완성 길이 같은 친구와 같은 탭에만 남고, 저장·폐기 때 정리되는지 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, remove, tools
from browser_release_review import add_friend, full_album, ready, seed_local


DRAFT_PREFIX = "ludus.toy.trail.draft.v1:"
DEFAULT = {"version": 1, "goal": 6, "rocks": [1, 3]}
DEFAULT_BOARD = {"goal": 6, "rocks": [1, 3]}


def seed_family(page):
    value = json.loads(full_album())
    value["friends"] = value["friends"][:4]
    value["active"] = 1
    seed_local(page, "ludus.toy.v2", json.dumps(value, separators=(",", ":")))
    page.goto(page.url + "toy/")
    ready(page)


def maker(page):
    return page.locator("dialog.trail-maker[open]")


def open_path(page):
    if page.locator(".journey[open]").count() == 0:
        page.click("#journey")
    page.locator("#journey-tab-path").click()
    page.locator('.journey [data-do="custom"]').click()
    expect(maker(page)).to_be_visible()
    return maker(page)


def open_rocks(dialog, *cells):
    dialog.locator('[data-tool="rock"]').click()
    for cell in cells:
        dialog.locator(f'.tm-cell[data-cell="{cell}"]').click()


def board(dialog):
    return dialog.evaluate("""dialog => {
      const cells = [...dialog.querySelectorAll('.tm-cell')];
      return {
        goal: Number(cells.find(cell => cell.classList.contains('tm-goal')).dataset.cell),
        rocks: cells.filter(cell => cell.classList.contains('tm-rock')).map(cell => Number(cell.dataset.cell)),
      };
    }""")


def drafts(page):
    return page.evaluate("""prefix => Object.fromEntries(
      Object.keys(sessionStorage).filter(key => key.startsWith(prefix)).map(key =>
        [key, JSON.parse(sessionStorage.getItem(key))]))""", DRAFT_PREFIX)


def leave_warns(page):
    return page.evaluate("""() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }""")


def keep_and_close(page, dialog):
    page.keyboard.press("Escape")
    expect(dialog.locator(".tm-confirm")).to_be_visible()
    later = dialog.locator('[data-confirm="later"]')
    expect(later).to_be_visible()
    later.click()
    expect(dialog).to_have_count(0)


def saved_trail(page, friend_id=1):
    return json.loads(records(page)[f"member:{friend_id}"]).get("trail")


class TrailDraftReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed_family(page)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.page = page

    def only_draft(self):
        found = drafts(self.page)
        self.assertEqual(len(found), 1, found)
        key, value = next(iter(found.items()))
        self.assertTrue(key.startswith(DRAFT_PREFIX + "1:"), key)
        self.assertEqual(value["version"], 1)
        self.assertEqual(value["id"], 1)
        return key, value

    def test_blocked_four_and_nine_survive_reload_resume_and_clear_after_save(self):
        page = self.page
        dialog = open_path(page)
        open_rocks(dialog, 4, 9)
        expect(dialog.locator(".tm-status")).to_contain_text("8칸 안에 별까지 갈 수 없어요")
        expect(dialog.locator('[data-tm="save"]')).to_be_disabled()
        self.assertEqual(board(dialog), {"goal": 6, "rocks": [1, 3, 4, 9]})
        key, draft = self.only_draft()
        self.assertIsNone(draft["base"])
        self.assertEqual(draft["board"], {**board(dialog), "version": 1})
        self.assertTrue(leave_warns(page))

        # The browser warning stays active, and sessionStorage lets this same tab resume after reload.
        page.reload()
        ready(page)
        dialog = open_path(page)
        choice = dialog.locator(".tm-draft-choice")
        expect(choice).to_be_visible()
        expect(choice.locator('[data-draft="resume"]')).to_be_visible()
        expect(choice.locator('[data-draft="discard"]')).to_be_visible()
        expect(choice.locator('[data-draft="close"]')).to_be_visible()
        choice.locator('[data-draft="close"]').click()
        expect(dialog).to_have_count(0)
        self.assertIn(key, drafts(page))

        dialog = open_path(page)
        dialog.locator('.tm-draft-choice [data-draft="resume"]').click()
        expect(dialog.locator(".tm-draft-choice")).to_have_count(0)
        self.assertEqual(board(dialog), {"goal": 6, "rocks": [1, 3, 4, 9]})
        expect(dialog.locator(".tm-status")).to_contain_text("8칸 안에 별까지 갈 수 없어요")
        expect(dialog.locator('[data-tm="save"]')).to_be_disabled()

        # Fixing both blocking rocks makes the layout playable; only its explicit save replaces the friend.
        open_rocks(dialog, 4, 9)
        expect(dialog.locator(".tm-status")).to_contain_text("이 길로 별까지 갈 수 있어")
        expect(dialog.locator('[data-tm="save"]')).to_be_enabled()
        dialog.locator('[data-tm="save"]').click()
        expect(dialog.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
        self.assertEqual(drafts(page), {})
        self.assertEqual(saved_trail(page), DEFAULT)
        self.assertFalse(leave_warns(page))

    def test_star_on_rock_is_kept_later_closed_and_native_discard_restores_saved_board(self):
        page = self.page
        dialog = open_path(page)
        dialog.locator('[data-tm="save"]').click()
        expect(dialog.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
        original = records(page)
        self.assertEqual(saved_trail(page), DEFAULT)

        dialog.locator('[data-tool="goal"]').click()
        dialog.locator('.tm-cell[data-cell="1"]').click()
        expect(dialog.locator('.tm-cell.tm-goal.tm-rock[data-cell="1"]')).to_be_visible()
        expect(dialog.locator(".tm-status")).to_contain_text("별과 돌은 같은 칸에 둘 수 없어요")
        expect(dialog.locator('[data-tm="save"]')).to_be_disabled()
        key, draft = self.only_draft()
        self.assertEqual(draft["base"], DEFAULT)
        self.assertEqual(draft["board"], {"version": 1, "goal": 1, "rocks": [1, 3]})
        self.assertEqual(records(page), original)
        self.assertTrue(leave_warns(page))

        keep_and_close(page, dialog)
        self.assertIn(key, drafts(page))
        dialog = open_path(page)
        choice = dialog.locator(".tm-draft-choice")
        expect(choice).to_be_visible()
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        self.assertIn(key, drafts(page))

        dialog = open_path(page)
        choice = dialog.locator(".tm-draft-choice")
        expect(choice).to_be_visible()
        page.once("dialog", lambda native: native.dismiss())
        choice.locator('[data-draft="discard"]').click()
        expect(choice).to_be_visible()
        self.assertIn(key, drafts(page))

        page.once("dialog", lambda native: native.accept())
        choice.locator('[data-draft="discard"]').click()
        expect(choice).to_have_count(0)
        expect(dialog.locator('.tm-cell.tm-goal[data-cell="6"]')).to_be_visible()
        self.assertEqual(board(dialog), DEFAULT_BOARD)
        self.assertEqual(drafts(page), {})
        self.assertEqual(records(page), original)
        self.assertFalse(leave_warns(page))

    def test_draft_does_not_follow_another_friend_reused_slot_or_read_only_puzzles(self):
        page = self.page
        dialog = open_path(page)
        dialog.locator('[data-tm="save"]').click()
        expect(dialog.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
        dialog.locator('[data-tool="goal"]').click()
        dialog.locator('.tm-cell[data-cell="1"]').click()
        key, draft = self.only_draft()
        self.assertEqual(draft["board"]["goal"], 1)
        keep_and_close(page, dialog)

        # Friend 2 sees its own default board, with no choice from friend 1's saved tab draft.
        page.keyboard.press("Escape")
        page.click("#album")
        page.locator('[data-album="select"][data-id="2"]').click()
        ready(page)
        dialog = open_path(page)
        expect(dialog.locator(".tm-draft-choice")).to_have_count(0)
        self.assertEqual(board(dialog), DEFAULT_BOARD)
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        page.keyboard.press("Escape")

        # Return to friend 1 and save a path so both read-only challenge entry points exist.
        page.click("#album")
        page.locator('[data-album="select"][data-id="1"]').click()
        ready(page)
        dialog = open_path(page)
        expect(dialog.locator(".tm-draft-choice")).to_be_visible()
        dialog.locator('.tm-draft-choice [data-draft="close"]').click()
        expect(dialog).to_have_count(0)

        # A tale page challenge is read-only and must leave the pending owner draft untouched.
        book = page.locator(".journey[open]")
        book.locator("#journey-tab-mine").click()
        attach = book.locator('[data-make="attach"]')
        expect(attach).to_be_visible()
        attach.click()
        book.locator('[data-make="read"]').click()
        book.locator('[data-make="solve"]').click()
        readonly = maker(page)
        expect(readonly).to_have_attribute("data-mode", "solve")
        expect(readonly.locator(".tm-draft-choice")).to_have_count(0)
        self.assertIn(key, drafts(page))
        self.assertEqual(saved_trail(page), DEFAULT)
        page.keyboard.press("Escape")
        expect(readonly).to_have_count(0)
        page.keyboard.press("Escape")

        # The visitor's shared puzzle is also read-only; it cannot consume the owner's session draft.
        tools(page)
        page.locator("#lend-trail").click()
        readonly = maker(page)
        expect(readonly).to_have_attribute("data-mode", "solve")
        expect(readonly.locator(".tm-draft-choice")).to_have_count(0)
        self.assertIn(key, drafts(page))
        self.assertEqual(saved_trail(page), DEFAULT)

    def test_reusing_friend_number_does_not_resume_the_old_drawing_draft(self):
        page = self.page
        dialog = open_path(page)
        dialog.locator('[data-tm="save"]').click()
        expect(dialog.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
        dialog.locator('[data-tool="goal"]').click()
        dialog.locator('.tm-cell[data-cell="1"]').click()
        self.only_draft()
        keep_and_close(page, dialog)
        page.keyboard.press("Escape")

        remove(page, 1)
        add_friend(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        dialog = open_path(page)
        expect(dialog.locator(".tm-draft-choice")).to_have_count(0)
        self.assertEqual(board(dialog), DEFAULT_BOARD)


if __name__ == "__main__":
    unittest.main(verbosity=2)
