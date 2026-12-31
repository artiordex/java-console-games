"""두 갈래 동화가 미리보기·저장 실패·복구·Undo에서 한 번에 바뀌는지 확인한다."""

import copy
import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import LEGACY, album, compact
from browser_dev import local_page
from browser_recovery import fail_once, records, tools
from browser_release_review import ready, seed_local
from browser_tale import field, make, mine, saved_member
from browser_tale_shelf import volumes


TITLE = "별이와 짝꿍의 길"
BASE_TRAIL = {"version": 1, "goal": 6, "rocks": [1, 3]}
PREFIX = "ludus.toy.tale.draft.v1:"


def seed(existing=True):
    family = album()
    family["active"] = 1
    hero = family["friends"][1]
    if existing:
        tale = copy.deepcopy(hero["tale"])
        tale["title"] = TITLE
        root = tale["pages"][0]
        root["trail"] = copy.deepcopy(BASE_TRAIL)
        tale["pages"] = [root]
        hero["tale"] = tale
    else:
        hero.pop("tale", None)
    return family


def start_page(test, *, existing=True):
    page = test.enterContext(local_page(test.browser, "learning", has_touch=True))
    page.emulate_media(reduced_motion="reduce")
    seed_local(page, LEGACY, compact(seed(existing)))
    page.goto(page.url + "toy/")
    ready(page)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
    test.addCleanup(test.assertEqual, errors, [])
    return page


def book(page):
    return page.locator("dialog.journey[open]")


def fork_picker(page):
    return page.locator("dialog.tale-fork[open]")


def edit_story(page, *, existing=True):
    mine(page)
    if existing:
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "read")
        make(page, "edit")
    expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")
    expect(page.locator(".my-copy h2")).to_have_text("1쪽")


def open_fork(page):
    make(page, "fork")
    dialog = fork_picker(page)
    expect(dialog).to_be_visible()
    return dialog


def choose_moon_sky(dialog):
    # Same place clicks are throttled; keyboard selection also covers the
    # intended accessible path and remains deterministic across quick reopen.
    dialog.locator('[data-fork-place="moon"]').focus()
    dialog.page.keyboard.press("Enter")
    expect(dialog.locator('[data-fork-side="0"]')).to_have_attribute(
        "aria-label", "2쪽 · 달빛 연못, 지금 모습, 장소 고르기"
    )
    expect(dialog.locator('[data-fork-side="1"]')).to_have_attribute(
        "aria-label", "3쪽 · 어디로?, 지금 모습, 장소 고르기"
    )
    expect(dialog.locator("[data-fork-apply]")).to_be_disabled()
    dialog.locator('[data-fork-place="sky"]').click()
    expect(dialog.locator('[data-fork-side="1"]')).to_have_attribute(
        "aria-label", "3쪽 · 구름 위, 지금 모습, 장소 고르기"
    )
    expect(dialog.locator("[data-fork-apply]")).to_be_enabled()


def watch_member_writes(page):
    page.evaluate("""() => {
      const proto = IDBObjectStore.prototype;
      window.forkBookWrites = [];
      for (const method of ['put', 'add', 'delete', 'clear']) {
        const original = proto[method];
        proto[method] = function(...args) {
          if (this.transaction.db.name === 'ludus.toy.v2.books' && this.name === 'book') {
            const key = method === 'delete' ? args[0] : method === 'clear' ? '*' : args[1];
            forkBookWrites.push([method, key ?? '*']);
          }
          return original.apply(this, args);
        };
      }
    }""")


def member_writes(page):
    return [entry for entry in page.evaluate("forkBookWrites") if entry[1] == "member:1"]


def book_writes(page):
    return page.evaluate("forkBookWrites")


def reload_owner(page):
    def accept(dialog):
        if dialog.type != "beforeunload":
            dialog.dismiss()
            raise AssertionError(f"예상과 다른 대화상자 {dialog.type}")
        dialog.accept()

    page.on("dialog", accept)
    try:
        page.reload()
    finally:
        page.remove_listener("dialog", accept)
    ready(page)


def assert_fork(
    member, expected_companion, *, expected_title=TITLE,
    expected_trail=BASE_TRAIL, expected_duet="meet",
    expected_companion_drawing=None,
):
    tale = member["tale"]
    pages = {page["no"]: page for page in tale["pages"]}
    assert sorted(pages) == [1, 2, 3], sorted(pages)
    assert tale["title"] == expected_title
    if expected_companion_drawing is None:
        assert tale.get("companion") == expected_companion
    else:
        assert tale.get("companion", {}).get("drawing") == expected_companion_drawing
    assert pages[1].get("trail") == expected_trail
    assert pages[1].get("duet") == expected_duet
    assert pages[2]["place"] == "moon"
    assert pages[3]["place"] == "sky"


class TaleForkStorage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def test_preview_cancel_apply_and_one_undo_preserve_parent_and_commit_once(self):
        page = start_page(self, existing=True)
        before = records(page)
        before_member = saved_member(page)
        expected_companion = before_member["tale"]["companion"]
        watch_member_writes(page)
        edit_story(page)

        dialog = open_fork(page)
        choose_moon_sky(dialog)
        self.assertEqual(records(page), before)
        self.assertEqual(book_writes(page), [])
        self.assertEqual(member_writes(page), [])
        dialog.locator("[data-fork-cancel]").click()
        expect(dialog).to_have_count(0)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")
        expect(page.locator(".my-copy h2")).to_have_text("1쪽")
        expect(page.locator(".my-way")).to_have_count(0)
        self.assertEqual(records(page), before)
        self.assertEqual(book_writes(page), [])
        self.assertEqual(member_writes(page), [])

        dialog = open_fork(page)
        choose_moon_sky(dialog)
        self.assertEqual(records(page), before)
        dialog.locator("[data-fork-apply]").click()
        expect(dialog).to_have_count(0)
        ready(page)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")
        expect(page.locator(".my-copy h2")).to_have_text("1쪽")
        expect(page.locator('.my-way[data-to="2"]')).to_be_focused()
        expect(page.locator('.my-way[data-to="2"]')).to_be_visible()
        expect(page.locator('.my-way[data-to="3"]')).to_be_visible()
        self.assertEqual(member_writes(page), [["put", "member:1"]])

        applied = saved_member(page)
        assert_fork(applied, expected_companion)
        root_before = before_member["tale"]["pages"][0]
        root_after = {p["no"]: p for p in applied["tale"]["pages"]}[1]
        for key in ("place", "motion", "line", "sign", "duet", "trail"):
            self.assertEqual(root_after.get(key), root_before.get(key), key)

        page.locator('.my-way[data-to="2"]').click()
        expect(page.locator(".my-place")).to_have_attribute("aria-label", "장소 바꾸기, 달빛 연못")
        make(page, "up")
        page.locator('.my-way[data-to="3"]').click()
        expect(page.locator(".my-place")).to_have_attribute("aria-label", "장소 바꾸기, 구름 위")
        make(page, "up")

        page.evaluate("forkBookWrites.length = 0")
        make(page, "undo")
        ready(page)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")
        expect(page.locator(".my-copy h2")).to_have_text("1쪽")
        expect(page.locator(".my-way")).to_have_count(0)
        expect(page.locator('[data-field="title"]')).to_have_value(TITLE)
        after_undo = records(page)
        self.assertEqual(
            {key: value for key, value in after_undo.items() if key != "header"},
            {key: value for key, value in before.items() if key != "header"},
        )
        for key in ("version", "room", "active", "ids", "origins", "companionIds"):
            self.assertEqual(after_undo["header"].get(key), before["header"].get(key), key)
        self.assertNotEqual(after_undo["header"]["revision"], before["header"]["revision"])
        self.assertEqual(saved_member(page), before_member)
        self.assertEqual(member_writes(page), [["put", "member:1"]])

    def test_failed_commit_keeps_original_until_retry_commits_both_children(self):
        page = start_page(self, existing=True)
        before = records(page)
        expected_companion = saved_member(page)["tale"]["companion"]
        edit_story(page)
        dialog = open_fork(page)
        choose_moon_sky(dialog)
        fail_once(page)
        dialog.locator("[data-fork-apply]").click()
        expect(dialog).to_have_count(0)
        expect(page.locator(".journey #warning")).to_be_visible()
        expect(page.locator("#retry-save")).to_be_visible()
        self.assertEqual(records(page), before)
        self.assertEqual(saved_member(page), saved_member_from(before))

        page.locator("#retry-save").click()
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        assert_fork(saved_member(page), expected_companion)
        self.assertNotEqual(records(page), before)

    def test_reload_after_failed_fork_recovers_the_complete_draft_without_half_saving(self):
        page = start_page(self, existing=True)
        before = records(page)
        before_member = saved_member(page)
        expected_companion = before_member["tale"]["companion"]
        edit_story(page)
        dialog = open_fork(page)
        choose_moon_sky(dialog)
        fail_once(page)
        dialog.locator("[data-fork-apply]").click()
        expect(page.locator(".journey #warning")).to_be_visible()
        self.assertEqual(records(page), before)

        reload_owner(page)
        expect(page.locator("#pending-tales")).to_have_attribute("data-count", "1")
        expect(page.locator("#review-drafts")).to_be_visible()
        raw = page.evaluate("key => sessionStorage.getItem(key)", PREFIX + "1")
        self.assertIsNotNone(raw)
        draft = json.loads(raw)
        assert_fork(
            draft, expected_companion,
            expected_companion_drawing=before["companion:1"],
        )
        self.assertEqual(records(page), before)
        self.assertEqual(saved_member(page), before_member)

        page.locator("#review-drafts").click()
        recovery = page.locator("dialog.tale-recovery[open]")
        expect(recovery).to_be_visible()
        recovery.locator('[data-draft-id="1"]').click()
        expect(recovery.locator("h2")).to_have_text(TITLE)
        recovery.locator('[data-draft="archive"]').click()
        expect(recovery.locator('[data-draft="shelf"]')).to_be_visible()
        archived = volumes(page)
        self.assertEqual(len(archived), 1)
        assert_fork(
            json.loads(archived["1"]), expected_companion,
            expected_companion_drawing=before["companion:1"],
        )
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", PREFIX + "1"))
        self.assertEqual(records(page), before)

    def test_undo_without_an_original_tale_returns_to_an_empty_edit_page(self):
        page = start_page(self, existing=False)
        before_member = saved_member(page)
        edit_story(page, existing=False)
        self.assertEqual(page.locator('[data-field="title"]').input_value(), "")
        dialog = open_fork(page)
        choose_moon_sky(dialog)
        dialog.locator("[data-fork-apply]").click()
        ready(page)
        assert_fork(
            saved_member(page), None, expected_title="", expected_trail=None,
            expected_duet=None
        )

        make(page, "undo")
        ready(page)
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "edit")
        expect(page.locator(".my-copy h2")).to_have_text("1쪽")
        expect(page.locator('[data-field="title"]')).to_have_value("")
        expect(page.locator(".my-way")).to_have_count(0)
        expect(page.locator('[data-make="undo"]')).to_be_hidden()
        self.assertNotIn("tale", saved_member(page))
        self.assertEqual(saved_member(page)["id"], before_member["id"])

    def test_read_only_guest_does_not_see_fork_controls(self):
        page = start_page(self, existing=True)
        before = records(page)
        mine(page)
        self.assertEqual(page.locator('[data-make="fork"]').count(), 0)
        page.keyboard.press("Escape")
        expect(page.locator("dialog.journey[open]")).to_have_count(0)
        tools(page)
        page.locator("#lend-tale").click()
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator(".my-copy")).to_have_attribute("data-view", "read")
        expect(page.locator('[data-make="fork"]')).to_have_count(0)
        self.assertEqual(records(page), before)


def saved_member_from(raw_records):
    return json.loads(raw_records["member:1"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
