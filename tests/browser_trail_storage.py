"""아이의 길이 친구첩에 실제로 저장된 뒤에만 공유·재생되는지 검사한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records, tools
from browser_release_review import add_friend, ready, rename


def maker(page):
    return page.locator("dialog.trail-maker[open]")


def open_path(page):
    page.click("#journey")
    page.click("#journey-tab-path")
    page.click('[data-do="custom"]')
    expect(maker(page)).to_be_visible()
    return maker(page)


def close_path(page):
    page.keyboard.press("Escape")
    expect(maker(page)).to_have_count(0)
    page.keyboard.press("Escape")
    expect(page.locator(".journey")).to_have_count(0)


def save(page):
    maker(page).locator('[data-tm="save"]').click()
    expect(maker(page).locator('[data-tm="challenge"]')).to_be_enabled()
    ready(page)


class TrailStorage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        self.page.emulate_media(reduced_motion="reduce")
        self.page.goto(self.page.url + "toy/")
        ready(self.page)
        add_friend(self.page)

    def test_saved_puzzle_can_be_lent_without_owner_data(self):
        page = self.page
        page.click("#journey")
        rename(page, "별밤")
        page.keyboard.press("Escape")
        dialog = open_path(page)
        dialog.locator('[data-cell="10"]').tap()
        save(page)
        close_path(page)
        data = records(page)
        self.assertEqual(
            json.loads(data["member:1"])["trail"],
            {"goal": 10, "rocks": [1, 3], "version": 1},
        )
        page.reload()
        ready(page)
        tools(page)
        page.tap("#lend-trail")
        expect(dialog).to_have_attribute("data-mode", "solve")
        expect(dialog).not_to_contain_text("별밤")
        expect(dialog.locator("[data-tm=save], [data-tm=edit]")).to_have_count(0)
        expect(dialog.locator(".tm-map")).to_be_visible()
        for _ in range(2):
            dialog.locator("[data-move=right]").tap()
        dialog.locator("[data-tm=run]").tap()
        expect(dialog.locator("[data-tm=run]")).to_have_attribute("data-solved", "true")
        close_path(page)
        self.assertEqual(records(page), data)

    def test_single_friend_lending_keeps_the_board_private(self):
        page = self.page
        open_path(page)
        save(page)
        close_path(page)
        data = records(page)
        tools(page)
        page.click("#lend")
        page.click("#journey")
        page.click("#journey-tab-path")
        expect(page.locator('[data-do="custom"]')).to_have_count(0)
        self.assertEqual(records(page), data)

    def test_handoff_does_not_write_the_first_arrow_for_the_guest(self):
        page = self.page
        dialog = open_path(page)
        save(page)
        close_path(page)
        owner = records(page)
        page.set_viewport_size({"width": 375, "height": 812})
        tools(page)
        lend = page.locator("#lend-trail")
        lend.scroll_into_view_if_needed()
        point = lend.evaluate("""el => {
            const r = el.getBoundingClientRect();
            return [Math.round(r.left + r.width/2), Math.round(r.top + r.height/2)];
        }""")
        page.evaluate("performance.now = () => 100")
        page.touchscreen.tap(*point)
        expect(dialog).to_have_attribute("data-mode", "solve")
        # 빌려주기 자리에 새로 나타난 위쪽 화살표는 손님이 직접 고른 뒤에만 받는다.
        up = dialog.locator("[data-move=up]")
        self.assertTrue(up.evaluate("(el,p) => el.contains(document.elementFromPoint(...p))", point))
        page.touchscreen.tap(*point)
        code = dialog.locator(".tm-code")
        expect(code).to_have_text("")
        dialog.locator("[data-move=right]").tap()
        page.touchscreen.tap(*point)
        expect(code).to_have_text("→↑")
        close_path(page)
        self.assertEqual(records(page), owner)

    def test_quota_failure_only_publishes_after_retry(self):
        page = self.page
        dialog = open_path(page)
        save(page)
        data = records(page)
        dialog.locator('[data-cell="10"]').tap()
        fail_once(page)
        dialog.locator("[data-tm=save]").click()
        expect(dialog.locator("[data-tm=save]")).to_be_enabled()
        expect(dialog.locator("[data-tm=challenge]")).to_be_disabled()
        expect(dialog.locator('[data-cell="10"]')).to_have_class("tm-cell tm-goal")
        self.assertEqual(records(page), data)
        save(page)
        close_path(page)
        page.reload()
        ready(page)
        dialog = open_path(page)
        expect(dialog.locator("[data-tm=challenge]")).to_be_enabled()
        expect(dialog.locator('[data-cell="10"]')).to_have_class("tm-cell tm-goal")
        self.assertEqual(json.loads(records(page)["member:1"])["trail"]["goal"], 10)

    def test_two_tabs_can_keep_different_maps_on_different_friends(self):
        page = self.page
        stale = page.context.new_page()
        self.addCleanup(stale.close)
        errors = []
        self.addCleanup(self.assertEqual, errors, [])
        stale.on("pageerror", lambda error: errors.append(str(error)))
        stale.goto(page.url)
        ready(stale)
        dialog = open_path(stale)
        dialog.locator('[data-cell="10"]').click()
        open_path(page)
        save(page)
        before = records(page)
        dialog.locator('[data-tm="save"]').click()
        expect(stale.locator("#rescue-changes")).to_be_visible()
        self.assertEqual(records(page), before)
        with stale.expect_navigation():
            stale.click("#rescue-changes")
        ready(stale)
        after = records(stale)
        self.assertEqual(after["member:1"], before["member:1"])
        self.assertEqual(after["ink:2"], before["ink:1"])
        self.assertEqual(json.loads(after["member:2"])["trail"]["goal"], 10)


if __name__ == "__main__":
    unittest.main(verbosity=2)
