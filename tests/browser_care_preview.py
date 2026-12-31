"""실험용 돌봄은 친구첩을 바꾸지 않고 동화에는 고른 모습만 남긴다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import ready
from browser_tale import close_book, field, make, mine
from browser_tale_shelf import archive, books, open_shelf, shelf


def add_drawn_friend(page):
    page.click("#draw")
    page.locator(".paint-board").focus()
    for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Space"):
        page.keyboard.press(key)
    page.click('[data-paint="save"]')
    expect(page.locator("#friend")).to_have_attribute("data-id", "1")
    ready(page)


def real_care(page, kind):
    page.click("#care")
    page.locator(f'[data-care="{kind}"]').click()
    ready(page)


def trial(page):
    return page.locator("dialog.care-preview[open]")


def stage(dialog):
    return dialog.locator(".care-face").get_attribute("data-try-stage")


def trial_order(dialog):
    return [item.get_attribute("aria-label") for item in dialog.locator(".care-trial ol li").all()]


def watch_writes(page):
    page.evaluate(
        """() => {
          window.carePreviewWrites = [];
          const proto = IDBObjectStore.prototype;
          for (const method of ['put', 'add', 'delete', 'clear']) {
            const original = proto[method];
            proto[method] = function (...args) {
              if (this.transaction.db.name === 'ludus.toy.v2.books' ||
                  this.transaction.db.name === 'ludus.toy.tales.v1') {
                carePreviewWrites.push([this.transaction.db.name, this.name, method]);
              }
              return original.apply(this, args);
            };
          }
        }"""
    )


def make_trial(dialog, kinds):
    for kind in kinds:
        dialog.locator(f'[data-try="{kind}"]').click()


def saved_member(page):
    return json.loads(records(page)["member:1"])


class CarePreview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)
        add_drawn_friend(page)
        real_care(page, "snack")
        real_care(page, "hug")
        self.page = page

    def test_growth_picture_trial_starts_at_real_look_limits_repeats_and_resets(self):
        page = self.page
        baseline = records(page)
        member_before = saved_member(page)
        self.assertEqual(member_before["care"], ["snack", "hug"])
        watch_writes(page)

        page.click("#journey")
        page.locator('[data-picture="2"]').click()
        opener = page.locator('[data-do="try-care"]')
        expect(opener).to_be_visible()
        opener.click()
        dialog = trial(page)
        expect(dialog).to_be_visible()
        self.assertEqual(stage(dialog), "bud")
        self.assertEqual(len(trial_order(dialog)), 5)
        expect(dialog.locator('[data-try="apply"]')).to_have_count(0)
        self.assertEqual(
            trial_order(dialog)[:2],
            ["1번째, 간식 주기", "2번째, 안아 주기"],
        )

        # Existing real care is present in the preview. A consecutive duplicate
        # is rejected while the modal stays open and the simulated order stays put.
        original_order = trial_order(dialog)
        dialog.locator('[data-try="hug"]').click()
        self.assertEqual(trial_order(dialog), original_order)
        self.assertEqual(stage(dialog), "bud")

        # Two snack and two hug trials tie; the first recorded winner is snack.
        make_trial(dialog, ("snack", "play", "hug"))
        self.assertEqual(stage(dialog), "snack")
        filled_order = trial_order(dialog)
        self.assertEqual(filled_order[:5], [
            "1번째, 간식 주기", "2번째, 안아 주기", "3번째, 간식 주기",
            "4번째, 놀아 주기", "5번째, 안아 주기",
        ])
        status = dialog.locator('[role=status]')
        reason = status.text_content()
        self.assertIn("모습", reason)
        self.assertIn("간식이 먼저야", reason)
        self.assertIn("안기", reason)
        for kind in ("hug", "play"):
            dialog.locator(f'[data-try="{kind}"]').click()
            expect(status).to_have_text(reason)
            expect(dialog.locator("#care-note")).to_contain_text("한 칸 전")
        self.assertEqual(trial_order(dialog), filled_order)
        self.assertEqual(stage(dialog), "snack")

        dialog.locator('[data-try="undo"]').click()
        self.assertEqual(stage(dialog), "bud")
        self.assertEqual(trial_order(dialog)[-1], "5번째, 빈칸")
        dialog.locator('[data-try="reset"]').click()
        self.assertEqual(stage(dialog), "baby")
        self.assertEqual(trial_order(dialog), [
            "1번째, 빈칸", "2번째, 빈칸", "3번째, 빈칸", "4번째, 빈칸", "5번째, 빈칸"
        ])
        dialog.locator('[data-try="close"]').click()
        expect(dialog).to_have_count(0)
        expect(opener).to_be_focused()
        self.assertEqual(records(page), baseline)
        self.assertEqual(page.evaluate("carePreviewWrites"), [])

        opener.click()
        dialog = trial(page)
        self.assertEqual(stage(dialog), "bud")
        self.assertEqual(trial_order(dialog)[:2], original_order[:2])
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        self.assertEqual(records(page), baseline)
        self.assertEqual(page.evaluate("carePreviewWrites"), [])

    def test_story_applies_only_preview_look_and_undo_reread_keeps_real_care(self):
        page = self.page
        mine(page)
        field(page, "title").fill("다르게 키워 본 동화")
        ready(page)
        baseline = records(page)
        care_before = saved_member(page)["care"]
        self.assertEqual(care_before, ["snack", "hug"])

        make(page, "looks")
        page.locator('[data-make="try-care"]').click()
        dialog = trial(page)
        expect(dialog).to_be_visible()
        self.assertEqual(stage(dialog), "bud")
        expect(dialog.locator('[data-try="apply"]')).to_be_visible()

        # Escape cancels the experiment and leaves the edited page untouched.
        dialog.locator('[data-try="reset"]').click()
        dialog.locator('[data-try="play"]').click()
        self.assertEqual(stage(dialog), "baby")
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "looks")
        self.assertEqual(records(page), baseline)
        self.assertIsNone(saved_member(page)["tale"]["pages"][0].get("look"))

        page.locator('[data-make="try-care"]').click()
        dialog = trial(page)
        self.assertEqual(stage(dialog), "bud")
        make_trial(dialog, ("snack", "play", "hug"))
        expected_look = stage(dialog)
        self.assertEqual(expected_look, "snack")
        dialog.locator('[data-try="apply"]').click()
        expect(dialog).to_have_count(0)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")
        expect(page.locator(".my-actor")).to_have_attribute("data-look", expected_look)
        expect(page.locator('[data-make="looks"]')).to_be_focused()
        ready(page)

        applied = saved_member(page)
        self.assertEqual(applied["care"], care_before)
        self.assertEqual(applied["tale"]["pages"][0]["look"], expected_look)
        self.assertEqual(applied["tale"]["title"], "다르게 키워 본 동화")
        make(page, "undo")
        ready(page)
        undone = saved_member(page)
        self.assertEqual(undone["care"], care_before)
        self.assertIsNone(undone["tale"]["pages"][0].get("look"))

        make(page, "looks")
        page.locator('[data-make="try-care"]').click()
        dialog = trial(page)
        make_trial(dialog, ("snack", "play", "hug"))
        dialog.locator('[data-try="apply"]').click()
        ready(page)
        make(page, "read")
        expect(page.locator(".my-actor")).to_have_attribute("data-look", expected_look)
        close_book(page)
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "read")
        expect(page.locator(".my-actor")).to_have_attribute("data-look", expected_look)
        self.assertEqual(saved_member(page)["care"], care_before)

    def test_guest_and_shelf_reading_do_not_offer_preview_edit_controls(self):
        page = self.page
        mine(page)
        field(page, "title").fill("책장 속 동화")
        make(page, "read")
        ready(page)
        make(page, "archive")
        close_book(page)

        open_shelf(page)
        books(page).first.click()
        expect(shelf(page).locator(".my-copy[data-view=read]")).to_be_visible()
        expect(shelf(page).locator('[data-make="looks"], [data-make="try-care"]')).to_have_count(0)
        expect(shelf(page).locator('[data-try="apply"]')).to_have_count(0)
        shelf(page).locator('[data-do="close"]').click()
        if page.locator("#help[open]").count():
            page.locator("#help .close").click()
        close_book(page)

        tools(page)
        page.locator("#lend").click()
        expect(page.locator("#visitor")).to_be_visible()
        page.locator("#journey").click()
        expect(page.locator('[data-do="try-care"]')).to_have_count(0)
        expect(page.locator("dialog.care-preview[open]")).to_have_count(0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
