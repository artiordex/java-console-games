"""길 저장 충돌에서 합치기, 복사, 버리기와 취소 후 재시도를 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records
from browser_release_review import full_album, ready, seed_local, rename


def member(data, slot=1):
    return json.loads(data[f"member:{slot}"])


def open_path(page):
    page.click("#journey")
    page.click("#journey-tab-path")
    page.click('.journey [data-do="custom"]')
    maker = page.locator(".trail-maker[open]")
    expect(maker).to_be_visible()
    return maker


def set_goal(maker, cell):
    maker.locator(f'.tm-cell[data-cell="{cell}"]').click()


def save_path(page, maker):
    maker.locator('[data-tm="save"]').click()
    expect(maker.locator('[data-tm="challenge"]')).to_be_enabled()
    ready(page)


def make_conflict(page, other, local_goal=2, latest_goal=7):
    local = open_path(page)
    set_goal(local, local_goal)
    latest = open_path(other)
    set_goal(latest, latest_goal)
    save_path(other, latest)
    winner = records(other)
    local.locator('[data-tm="save"]').click()
    expect(page.locator("#warning")).to_contain_text("다른 창")
    expect(page.locator("#save-dialog")).to_be_visible()
    return local, winner


def cancel_unloads(page):
    events = []

    def handle(dialog):
        events.append(dialog.type)
        if dialog.type == "beforeunload":
            dialog.dismiss()
        else:
            dialog.accept()

    page.on("dialog", handle)
    return events


class TrailConflict(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        data = json.loads(full_album())
        data["friends"] = data["friends"][:4]
        data["active"] = 1
        seed_local(page, "ludus.toy.v2", json.dumps(data, ensure_ascii=False))
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def other(self, page):
        tab = page.context.new_page()
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        tab.goto(page.url)
        ready(tab)
        return tab

    def test_cancel_returns_to_editor_with_original_warning_and_no_reopen_bypass(self):
        page = self.open()
        other = self.other(page)
        local, winner = make_conflict(page, other)
        page.click("#save-cancel")
        expect(page.locator("#save-dialog")).to_be_hidden()
        expect(local).to_be_visible()
        expect(page.locator("#warning")).to_contain_text("다른 창")
        expect(page.locator("#reopen-book")).to_be_hidden()
        self.assertEqual(records(page), winner)

        # Retrying the same edit still reports the original conflict; it does
        # not silently replace the winner or reopen the dialog over the editor.
        local.locator('[data-tm="save"]').click()
        expect(page.locator("#warning")).to_contain_text("다른 창")
        expect(page.locator("#reopen-book")).to_be_hidden()
        self.assertEqual(records(page), winner)

    def test_merge_preserves_latest_name_and_commits_the_local_path_once(self):
        page = self.open()
        other = self.other(page)
        local = open_path(page)
        set_goal(local, 2)
        other.click("#journey")
        rename(other, "먼저저장")
        winner = records(other)
        local.locator('[data-tm="save"]').click()
        expect(page.locator("#warning")).to_contain_text("다른 창")
        expect(page.locator("#merge-changes")).to_be_visible()
        events = cancel_unloads(page)
        page.evaluate("""() => {
            const button = document.querySelector('#merge-changes');
            button.click(); button.click();
        }""")
        ready(page)
        expect(page.locator("#save-dialog")).to_be_hidden()
        expect(page.locator("#warning")).to_be_hidden()
        after = records(page)
        self.assertEqual(set(after), set(winner))
        self.assertEqual(member(after)["name"], "먼저저장")
        self.assertEqual(member(after)["trail"]["goal"], 2)
        self.assertIsNone(member(winner).get("trail"))
        self.assertIn("member:1", after)
        self.assertEqual(events, [])

    def test_copy_is_single_commit_without_a_second_leave_prompt(self):
        page = self.open()
        other = self.other(page)
        local, winner = make_conflict(page, other)
        expect(page.locator("#merge-changes")).to_be_visible()
        expect(page.locator("#rescue-changes")).to_be_visible()
        events = cancel_unloads(page)
        page.evaluate("""() => {
            const button = document.querySelector('#rescue-changes');
            button.click(); button.click();
        }""")
        ready(page)
        expect(page.locator("#save-dialog")).to_be_hidden()
        after = records(page)
        self.assertEqual(after["member:1"], winner["member:1"])
        self.assertEqual(after["ink:1"], winner["ink:1"])
        added = sorted(key for key in after if key.startswith("member:") and key not in winner)
        self.assertEqual(added, ["member:4"])
        self.assertEqual(json.loads(after["member:4"])["trail"]["goal"], 2)
        self.assertEqual(after["ink:4"], winner["ink:1"])
        self.assertEqual(events, [])

    def test_explicit_discard_keeps_latest_path_and_never_adds_a_friend(self):
        page = self.open()
        other = self.other(page)
        local, winner = make_conflict(page, other)
        events = cancel_unloads(page)
        page.evaluate("""() => document.querySelector('#discard-changes').click()""")
        ready(page)
        expect(page.locator("#save-dialog")).to_be_hidden()
        after = records(page)
        self.assertEqual(after, winner)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        self.assertEqual(events, [])

    def test_identical_concurrent_path_edits_merge_idempotently_without_a_copy(self):
        page = self.open()
        other = self.other(page)
        local = open_path(page)
        set_goal(local, 2)
        latest = open_path(other)
        set_goal(latest, 2)
        save_path(other, latest)
        winner = records(other)
        local.locator('[data-tm="save"]').click()
        expect(page.locator("#warning")).to_contain_text("다른 창")
        expect(page.locator("#merge-changes")).to_be_visible()
        events = cancel_unloads(page)
        page.evaluate("""() => {
            const button = document.querySelector('#merge-changes');
            button.click(); button.click();
        }""")
        ready(page)
        expect(page.locator("#save-dialog")).to_be_hidden()
        after = records(page)
        self.assertEqual(set(after), set(winner))
        self.assertEqual(member(after)["trail"]["goal"], 2)
        self.assertEqual(events, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
