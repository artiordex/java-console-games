"""연속 터치가 다른 단추의 확인으로 넘어가도 손그림과 동화가 보존되어야 한다."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records, remove
from browser_release_review import add_friend, ready, rename
from browser_tale import append, check_page, close_book, make, mine
from browser_tale_shelf import archive, books, shelf, volumes


def tap_twice(page, opener, confirm):
    # 새 화면의 단추가 이전 자리에 나타나는 경우를 재현한다. 단추가 실제
    # 겹치지 않는 화면에서도 동일 좌표로 전달된 두 번째 click까지 검사한다.
    first = page.locator(opener)
    first.evaluate("el=>el.scrollIntoView({block:'center', inline:'center'})")
    first.scroll_into_view_if_needed()
    x, y = first.evaluate("""el => {
        const r=el.getBoundingClientRect();
        return [Math.round(r.left+r.width/2), Math.round(r.top+r.height/2)];
    }""")
    page.touchscreen.tap(x, y)
    second = page.locator(confirm)
    expect(second).to_be_visible()
    overlaps = second.evaluate("""(el,[x,y])=> el.contains(document.elementFromPoint(x,y))""", [x, y])
    if overlaps:
        page.touchscreen.tap(x, y)
    else:
        second.dispatch_event("click", {"clientX": x, "clientY": y, "detail": 1})
    expect(second).to_be_enabled()
    ready(page)
    expect(second).to_be_visible()
    return second


class ConfirmTap(unittest.TestCase):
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
        add_friend(page)
        self.page = page

    def test_ending_does_not_disappear_under_the_same_finger(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 480})
        mine(page)
        append(page, "moon")
        ready(page)
        before = records(page)
        yes = tap_twice(page, "[data-make=remove]", "[data-make=cut]")
        self.assertEqual(records(page), before)
        yes.press("Enter")
        check_page(page, 1, "edit")
        make(page, "undo")
        check_page(page, 2, "edit")

    def test_double_tap_on_preview_cannot_also_change_the_program_underneath(self):
        page = self.page
        page.set_viewport_size({"width": 568, "height": 320})
        page.click("#journey")
        page.click("#journey-tab-path")
        for custom in (False, True):
            if custom:
                page.click("[data-do=custom]")
                page.click("[data-tm=save]")
                page.click("[data-tm=challenge]")
            panel = ".trail-maker" if custom else ".journey"
            code = page.locator(".tm-code" if custom else ".trail-code")
            for move in ("right", "down", "up"):
                page.locator(f"{panel} [data-move={move}]").press("Enter")
            ready(page)
            old = records(page)
            for action, expected in (("cancel", "→↓↑"), ("apply", "→→↑")):
                with self.subTest(custom=custom, action=action):
                    step = page.locator(f'{panel} [data-review-step="1"]')
                    step.press("Enter")
                    page.locator("[data-preview=right]").press("Enter")
                    tap_twice(page, f".trail-review [data-{action}]", f"{panel} [data-move=right]")
                    expect(step).to_be_focused()
                    expect(code).to_have_text(expected)
                    if action == "cancel" or custom:
                        self.assertEqual(records(page), old)
        page.reload()
        ready(page)
        page.click("#journey")
        page.click("#journey-tab-path")
        expect(page.locator(".trail-code")).to_have_text("→→↑")

    def test_save_notice_leaves_both_step_choices_reachable(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 440})
        page.click("#journey")
        page.click("#journey-tab-path")
        page.click("[data-move=right]")
        ready(page)
        fail_once(page)
        page.click("[data-move=down]")
        ready(page)
        page.locator('[data-review-step="1"]').press("Enter")
        box = page.locator(".trail-review")
        expect(box.locator("#warning")).to_be_visible()
        box.locator("[data-preview=right]").tap()
        for action in ("cancel", "apply"):
            button = box.locator(f"[data-{action}]")
            self.assertTrue(button.evaluate("""el => {
                const r = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            }"""))
        box.locator("[data-apply]").tap()
        expect(page.locator(".trail-code")).to_have_text("→→")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()

    def test_press_that_started_inside_the_guard_cannot_confirm_on_late_release(self):
        page = self.page
        mine(page)
        append(page, "moon")
        ready(page)
        before = records(page)
        # 실제 화면에 따라 확인 버튼의 위치가 달라지므로 같은 위치 이벤트를 보낸다.
        remove_button = page.locator('[data-make=remove]')
        cut = page.locator('[data-make=cut]')
        point = dict(pointerId=7, pointerType="touch", clientX=140, clientY=217)
        remove_button.dispatch_event("click", dict(point, detail=1))
        cut.dispatch_event("pointerdown", point)
        page.wait_for_timeout(740)
        cut.dispatch_event("click", dict(point, detail=1))
        expect(cut).to_be_visible()
        self.assertEqual(records(page), before)
        cut.dispatch_event("pointerdown", point)
        cut.dispatch_event("click", dict(point, detail=1))
        check_page(page, 1, "edit")
        ready(page)
        self.assertNotEqual(records(page), before)

    def test_double_tap_then_rotation_keeps_the_last_deleted_friend(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        for _ in range(5):
            add_friend(page)
        remove(page, 6)
        before = records(page)
        self.assertIn("last-removed", before)
        page.tap("#album")
        target = page.locator('[data-album=remove][data-id="3"]')
        x, y = target.evaluate("""el => {
            const r=el.getBoundingClientRect();
            return [Math.round(r.left+r.width/2), Math.round(r.top+r.height/2)];
        }""")
        page.touchscreen.tap(x, y)
        page.wait_for_timeout(165)
        page.touchscreen.tap(x, y)
        yes = page.locator("[data-album=confirm]")
        expect(yes).to_be_enabled()
        page.set_viewport_size({"width": 844, "height": 390})
        expect(yes).to_be_in_viewport(ratio=0.95)
        page.locator("[data-album=cancel]").tap()
        expect(yes).to_have_count(0)
        self.assertEqual(records(page), before)

    def test_removing_a_book_requires_a_separate_choice(self):
        page = self.page
        page.set_viewport_size({"width": 480, "height": 320})
        mine(page)
        archive(page, "별빛을 찾는 친구들")
        before = volumes(page)
        make(page, "shelf")
        books(page).click()
        yes = tap_twice(page, ".shelf-remove", "[data-shelf=remove]")
        self.assertEqual(volumes(page), before)
        yes.press("Space")
        expect(shelf(page).locator("[data-restore-review]")).to_be_visible()
        self.assertEqual(volumes(page), {})

    def test_reopening_a_conflict_does_not_discard_the_unsaved_name(self):
        page = self.page
        page.set_viewport_size({"width": 480, "height": 320})
        other = page.context.new_page()
        self.addCleanup(other.close)
        other.goto(page.url)
        ready(other)
        for tab, name in [(other, "먼저"), (page, "둘째")]:
            tab.click("#journey")
            rename(tab, name)
            close_book(tab)
        original = records(page)
        tap_twice(page, "#reopen-book", "#discard-changes")
        page.keyboard.press("Escape")
        expect(page.locator("#friend")).to_have_attribute("aria-label", "둘째, 아기")
        self.assertEqual(records(page), original)
        page.click("#reopen-book")
        with page.expect_navigation():
            page.locator("#discard-changes").press("Enter")
        ready(page)
        self.assertEqual(records(page), original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
