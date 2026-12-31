"""막힌 길 제안은 한 칸만 가리키고, 아이가 돌을 직접 뺄 때만 바뀌는지 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records
from browser_release_review import full_album, ready, seed_local


DEFAULT_BOARD = {"goal": 6, "rocks": [1, 3]}
DRAFT_PREFIX = "ludus.toy.trail.draft.v1:"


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
    page.click("#journey")
    page.click("#journey-tab-path")
    page.locator('.journey [data-do="custom"]').click()
    expect(maker(page)).to_be_visible()
    return maker(page)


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
        [key, sessionStorage.getItem(key)]))""", DRAFT_PREFIX)


def place_goal(dialog, cell):
    dialog.locator('[data-tool="goal"]').click()
    dialog.locator(f'.tm-cell[data-cell="{cell}"]').click()


def save(dialog):
    dialog.locator('[data-tm="save"]').click()
    expect(dialog.locator('.tm-save-status[data-saved="true"]')).to_be_visible()


class TrailRepairReview(unittest.TestCase):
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

    def check_suggestion_is_observation_only(self, dialog, original_board, original_drafts, original_records):
        hint = dialog.locator('[data-tm="rock-hint"]')
        was_saved = dialog.locator(".tm-save-status").get_attribute("data-saved")
        save_label = dialog.locator(".tm-save-status").inner_text()
        undo_enabled = dialog.locator('[data-tm="undo-place"]').is_enabled()
        expect(hint).to_be_visible()
        hint.click()
        suggested = dialog.locator(".tm-cell.tm-suggested")
        expect(suggested).to_have_count(1)
        expect(suggested).to_be_focused()
        expect(suggested).to_be_in_viewport(ratio=0.9)
        expect(suggested).to_have_attribute("aria-selected", "true")
        expect(dialog.locator('[data-tool="rock"]')).to_have_attribute("aria-pressed", "true")
        self.assertEqual(board(dialog), original_board)
        self.assertEqual(drafts(self.page), original_drafts)
        self.assertEqual(records(self.page), original_records)
        self.assertEqual(dialog.locator(".tm-save-status").get_attribute("data-saved"), was_saved)
        self.assertEqual(dialog.locator(".tm-save-status").inner_text(), save_label)
        self.assertEqual(dialog.locator('[data-tm="undo-place"]').is_enabled(), undo_enabled)
        expect(dialog.locator('[data-tm="save"]')).to_be_disabled()
        return suggested.get_attribute("data-cell")

    def test_valid_board_hides_hint_and_star_on_rock_requires_direct_cell_action(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 480})
        dialog = open_path(page)
        hint = dialog.locator('[data-tm="rock-hint"]')
        expect(hint).to_be_hidden()
        expect(dialog.locator('[data-tm="save"]')).to_be_enabled()

        before_records = records(page)
        place_goal(dialog, 1)  # Cell 1 already has a rock.
        expect(dialog.locator('.tm-cell.tm-goal.tm-rock[data-cell="1"]')).to_be_visible()
        expect(dialog.locator(".tm-status")).to_contain_text("별과 돌은 같은 칸에 둘 수 없어요")
        expect(dialog.locator('[data-tm="save"]')).to_be_disabled()
        expect(dialog.locator('[data-tm="challenge"]')).to_be_hidden()
        original_board = board(dialog)
        original_drafts = drafts(page)
        self.assertEqual(original_board, {"goal": 1, "rocks": [1, 3]})
        self.assertEqual(len(original_drafts), 1)

        suggested_cell = self.check_suggestion_is_observation_only(
            dialog, original_board, original_drafts, before_records
        )
        self.assertEqual(suggested_cell, "1")
        # Repeated Enter on the hint button may show the same advice, but cannot remove its focused rock.
        hint.focus()
        page.keyboard.down("Enter")
        page.wait_for_timeout(650)
        page.keyboard.up("Enter")
        expect(dialog.locator(".tm-cell.tm-suggested[data-cell='1']")).to_be_focused()
        self.assertEqual(board(dialog), original_board)
        self.assertEqual(drafts(page), original_drafts)
        self.assertEqual(records(page), before_records)

        # One deliberate tap removes exactly the highlighted rock; one undo restores the overlap.
        dialog.locator(".tm-cell.tm-suggested").tap()
        self.assertEqual(board(dialog), {"goal": 1, "rocks": [3]})
        expect(dialog.locator(".tm-status")).to_contain_text("이 길로 별까지 갈 수 있어")
        expect(hint).to_be_hidden()
        expect(dialog.locator('[data-tm="save"]')).to_be_enabled()
        dialog.locator('[data-tm="undo-place"]').click()
        self.assertEqual(board(dialog), original_board)
        expect(hint).to_be_visible()
        # The hint itself added no undo entry: the next undo returns to the original layout.
        dialog.locator('[data-tm="undo-place"]').click()
        self.assertEqual(board(dialog), DEFAULT_BOARD)
        expect(dialog.locator('[data-tm="undo-place"]')).to_be_disabled()

        # Repeat the repair and save, then the same solved board no longer offers repair advice.
        place_goal(dialog, 1)
        dialog.locator('[data-tm="rock-hint"]').click()
        dialog.locator(".tm-cell.tm-suggested").tap()
        self.assertEqual(board(dialog), {"goal": 1, "rocks": [3]})
        save(dialog)
        self.assertEqual(drafts(page), {})
        self.assertEqual(json.loads(records(page)["member:1"])["trail"],
                         {"version": 1, "goal": 1, "rocks": [3]})
        expect(dialog.locator('[data-tm="rock-hint"]')).to_be_hidden()
        dialog.locator('[data-tm="challenge"]').click()
        expect(dialog).to_have_attribute("data-mode", "solve")
        expect(dialog.locator('[data-tm="rock-hint"]')).to_be_hidden()
        expect(dialog.locator(".tm-suggested")).to_have_count(0)

    def test_multiple_blocking_rocks_get_a_deterministic_one_at_a_time_suggestion(self):
        page = self.page
        dialog = open_path(page)
        expect(dialog.locator('[data-tm="rock-hint"]')).to_be_hidden()
        dialog.locator('[data-tool="rock"]').click()
        for cell in (4, 5, 9, 10):
            dialog.locator(f'.tm-cell[data-cell="{cell}"]').click()
        expect(dialog.locator(".tm-status")).to_contain_text("8칸 안에 별까지 갈 수 없어요")
        hint = dialog.locator('[data-tm="rock-hint"]')
        expect(hint).to_be_visible()
        expect(hint).to_contain_text("어떤 돌을 뺄까?")
        original_board = board(dialog)
        original_drafts = drafts(page)
        original_records = records(page)

        first = self.check_suggestion_is_observation_only(
            dialog, original_board, original_drafts, original_records
        )
        expect(dialog.locator(".tm-edit-status")).to_contain_text("돌 2개를 빼면")
        # Asking again for the unchanged board yields the same cell and does not add an undo step.
        hint.click()
        expect(dialog.locator(".tm-cell.tm-suggested")).to_have_attribute("data-cell", first)
        self.assertEqual(board(dialog), original_board)
        self.assertEqual(drafts(page), original_drafts)
        self.assertEqual(records(page), original_records)

        dialog.locator(".tm-cell.tm-suggested").tap()
        after_first = board(dialog)
        self.assertEqual(len(after_first["rocks"]), len(original_board["rocks"]) - 1)
        expect(dialog.locator(".tm-status")).to_contain_text("8칸 안에 별까지 갈 수 없어요")
        expect(hint).to_be_visible()
        hint.click()
        expect(dialog.locator(".tm-edit-status")).to_contain_text("돌 하나를 빼 볼까")
        second = dialog.locator(".tm-cell.tm-suggested")
        expect(second).to_have_count(1)
        self.assertNotEqual(second.get_attribute("data-cell"), first)
        second.tap()
        self.assertEqual(dialog.locator(".tm-status").inner_text().startswith("이 길로 별까지 갈 수 있어"), True)
        expect(dialog.locator('[data-tm="save"]')).to_be_enabled()
        self.assertEqual(len(board(dialog)["rocks"]), len(original_board["rocks"]) - 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
