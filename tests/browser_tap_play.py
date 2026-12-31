"""동화의 쪽을 펼친 동작과 한 번씩 누른 순서를 합성 Chromium에서 따로 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import album, compact, watch_writes
from browser_dev import local_page
from browser_duet import choose
from browser_recovery import fail_once, records, tools
from browser_release_review import ready, seed_local
from browser_tale import branch, check_page, close_book, field, make, mine
from browser_tale_draft import draft
from browser_tale_reuse import copy
from browser_tale_shelf import books, open_shelf, volumes
from browser_toy_edges import replace_record


# 같은 동작도 두 칸이면 두 번 눌러야 한다. 첫 칸은 펼친 직후 동작과 다르게 둔다.
TOGETHER = ["spin", "rest", "hop", "hop", "dance", "rest"]
SWAP = ["hop", "rest", "spin"]
SOLO = ["dance"]


def sample(*, empty=False, programmed=False):
    seed = album()
    hero = seed["friends"][1]
    # 춤의 각도를 다르게 해 두면 책장에서 가져온 동화의 실제 배우를 구별할 수 있다.
    hero["dance"] = [0, 0, 0, 1400, 3500, 1700, 0, 0, 0]
    seed["friends"][2]["dance"] = [0, 0, 0, -1800, 3000, -2400, 0, 0, 0]
    if empty:
        del hero["tale"]
    if programmed:
        for scene, taps in zip(hero["tale"]["pages"], [TOGETHER, SWAP, SOLO], strict=True):
            scene["taps"] = taps
    return seed


def actor(page):
    return page.locator("button.my-actor")


def state(page, step, motion):
    expect(actor(page)).to_have_attribute("data-step", str(step))
    expect(actor(page)).to_have_attribute("data-playing", motion)
    current = page.locator('.tap-cues [aria-current="step"]')
    expect(current).to_have_count(int(step > 0))
    if step:
        expect(current).to_be_visible()


def editor(page):
    page.locator("[data-make=taps]").press("Enter")
    panel = page.locator("dialog.tap-editor[open]")
    expect(panel).to_be_visible()
    return panel


def commit(page, *actions):
    panel = editor(page)
    for action in actions:
        panel.locator(f'[data-tap="{action}"]').press("Enter")
    panel.locator("[data-tap=save]").press("Enter")
    expect(panel).to_have_count(0)
    ready(page)


def pages(page, slot=1):
    return json.loads(records(page)[f"member:{slot}"])["tale"]["pages"]


def observe_animation(page):
    # 애니메이션을 대체하거나 늦추지 않고 실제 Web Animations의 키프레임을 수집한다.
    page.evaluate("""() => {
        const animate = Element.prototype.animate;
        window.performances = [];
        Element.prototype.animate = function (...args) {
            const animation = animate.apply(this, args);
            if (this.matches(".my-actor > span")) {
                performances.push({
                    buddy: this.classList.contains("cast-drawing"),
                    frames: animation.effect.getKeyframes().map(f => f.transform)
                });
            }
            return animation;
        };
    }""")


class TapPlay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, empty=False, programmed=False, reduce=True):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce" if reduce else "no-preference")
        seed_local(page, "ludus.toy.v2", compact(sample(empty=empty, programmed=programmed)))
        page.goto(page.url + "toy/")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        return page

    def unchanged(self, page, before):
        ready(page)
        self.assertEqual(page.evaluate("albumWrites"), [])
        self.assertEqual(records(page), before)

    def performances(self, page, actors, transform):
        events = page.evaluate("performances.splice(0)")
        self.assertEqual([event["buddy"] for event in events], actors, events)
        for event in events:
            self.assertIn(transform, " ".join(event["frames"]))

    def test_handoff_blocks_a_repeat_but_accepts_the_same_point_after_a_branch(self):
        page = self.open(programmed=True)
        page.set_viewport_size({"width": 320, "height": 480})
        owner = records(page)
        tools(page)
        # 작은 책에서 빌려주기와 다음 쪽 배우가 같은 자리에 놓인다.
        # 기기의 속도와 무관하게 모든 동작을 연속 터치 시간 안에 넣는다.
        page.evaluate("performance.now = () => 100")
        page.locator("#lend-tale").evaluate("el => el.scrollIntoView({block:'center'})")
        for target in (page.locator("#lend-tale"), actor(page)):
            self.assertTrue(target.evaluate("el => el.contains(document.elementFromPoint(160, 220))"))
            page.touchscreen.tap(160, 220)
            check_page(page, 1, "read")
        state(page, 0, "hop")
        watch_writes(page)
        branch(page, 2).press("Enter")
        check_page(page, 2, "read")
        self.assertTrue(actor(page).evaluate("el => el.contains(document.elementFromPoint(160, 220))"))
        page.touchscreen.tap(160, 220)
        state(page, 1, "hop")
        page.touchscreen.tap(160, 220)
        state(page, 2, "rest")
        self.unchanged(page, owner)

    def test_six_steps_in_a_wordless_tale_do_not_replace_the_opening_action(self):
        page = self.open(empty=True)
        page.set_viewport_size({"width": 320, "height": 480})
        mine(page)
        before = records(page)
        expect(page.locator("[data-make=borrow]")).to_be_visible()
        watch_writes(page)
        panel = editor(page)
        panel.locator("[data-tap=spin]").tap()
        page.keyboard.press("Escape")
        expect(panel).to_have_count(0)
        expect(page.locator("[data-make=taps]")).to_be_focused()
        self.unchanged(page, before)
        commit(page, *TOGETHER)
        expect(page.locator("[data-make=borrow]")).to_be_hidden()
        expect(page.locator("[data-make=taps]")).to_be_focused()
        expect(page.locator("[data-make=taps]")).to_be_in_viewport(ratio=0.95)
        self.assertEqual(pages(page), [dict(no=1, place="meadow", motion="hop", line="", sign="", taps=TOGETHER)])
        state(page, 0, "hop")
        actor(page).tap()
        state(page, 1, "spin")
        page.locator("[data-motion=rest]").click()
        ready(page)
        state(page, 0, "rest")
        self.assertEqual(pages(page)[0]["taps"], TOGETHER)
        make(page, "read")
        state(page, 0, "rest")
        watch_writes(page)
        after = records(page)
        page.set_viewport_size({"width": 568, "height": 320})
        actor(page).tap()
        state(page, 1, "spin")
        self.unchanged(page, after)
        page.reload()
        ready(page)
        mine(page)
        state(page, 0, "rest")
        actor(page).press("Space")
        state(page, 1, "spin")
        self.assertEqual(records(page), after)

    def test_no_op_save_clear_and_undo_touch_only_the_selected_page(self):
        page = self.open(programmed=True)
        mine(page)
        make(page, "edit")
        branch(page, 2).click()
        before = records(page)
        original = pages(page)
        watch_writes(page)
        commit(page)
        self.unchanged(page, before)
        expect(page.locator("[data-make=undo]")).to_be_hidden()
        commit(page, "undo", "dance")
        expected = sample(programmed=True)["friends"][1]["tale"]["pages"]
        expected[1]["taps"] = ["hop", "rest", "dance"]
        self.assertEqual(pages(page), expected)
        commit(page, "clear")
        del expected[1]["taps"]
        self.assertEqual(pages(page), expected)
        expect(page.locator(".tap-cues")).to_have_count(0)
        actor(page).tap()
        state(page, 0, "dance")
        expect(actor(page)).to_have_attribute("aria-pressed", "true")
        for expected_steps in (["hop", "rest", "dance"], SWAP):
            make(page, "undo")
            ready(page)
            check_page(page, 2, "edit")
            self.assertEqual(pages(page)[1]["taps"], expected_steps)
        self.assertEqual(pages(page), original)
        expect(page.locator("[data-make=undo]")).to_be_hidden()
        self.assertFalse([key for _, key in page.evaluate("albumWrites") if key not in ("header", "member:1")])

    def test_reduced_motion_steps_wrap_once_per_press_and_reset_when_returning(self):
        page = self.open(programmed=True)
        before = records(page)
        observe_animation(page)
        watch_writes(page)
        mine(page)
        check_page(page, 1, "read")
        state(page, 0, "hop")
        expect(actor(page).locator("span")).to_have_count(2)
        expect(page.locator(".tap-cues")).to_be_visible()
        expect(page.locator("[data-make=taps]")).to_have_count(0)
        seen = []
        for index, action in enumerate(TOGETHER + TOGETHER[:2]):
            if index % 3 == 0:
                actor(page).tap()
            else:
                actor(page).press("Enter" if index % 3 == 1 else "Space")
                expect(actor(page)).to_be_focused()
            step = index % len(TOGETHER) + 1
            state(page, step, action)
            # 표시되는 현재 칸은 연속된 같은 동작에서도 별개의 자리다.
            seen.append(page.locator('.tap-cues [aria-current="step"]').evaluate(
                "el => [...el.parentElement.children].indexOf(el)"))
        self.assertEqual(len(set(seen[:6])), 6)
        self.assertEqual(seen[:2], seen[-2:])
        branch(page, 2).click()
        state(page, 0, "dance")
        for index, action in enumerate(SWAP * 2):
            actor(page).press("Space")
            state(page, index % len(SWAP) + 1, action)
            buddy = index % 2 == 0
            expect(actor(page)).to_have_attribute("aria-pressed", str(buddy).lower())
            expect(actor(page).locator(".cast-drawing")).to_be_visible(visible=buddy)
            expect(actor(page).locator("span:first-child")).to_be_visible(visible=not buddy)
        make(page, "up")
        state(page, 0, "hop")
        branch(page, 3).click()
        state(page, 0, "rest")
        for _ in range(2):
            actor(page).tap()
            state(page, 1, "dance")
        make(page, "read")
        state(page, 0, "hop")
        branch(page, 2).click()
        state(page, 0, "dance")
        expect(actor(page)).to_have_attribute("aria-pressed", "false")
        self.performances(page, [], "")
        close_book(page)
        self.unchanged(page, before)

    def test_visible_actors_play_the_right_frames_and_rest_cancels_motion(self):
        page = self.open(programmed=True, reduce=False)
        observe_animation(page)
        mine(page)
        self.performances(page, [False, True], "translateY")
        actor(page).press("Enter")
        self.performances(page, [False, True], "360deg")
        actor(page).press("Enter")
        state(page, 2, "rest")
        self.performances(page, [], "")
        self.assertEqual(actor(page).evaluate("el => el.getAnimations({subtree:true}).length"), 0)
        for index in (3, 4):
            actor(page).press("Space")
            state(page, index, "hop")
            self.performances(page, [False, True], "translateY")
        actor(page).press("Space")
        self.performances(page, [False, True], "17deg")
        branch(page, 2).click()
        self.performances(page, [False], "17deg")
        actor(page).press("Space")
        self.performances(page, [True], "translateY")
        actor(page).press("Space")
        state(page, 2, "rest")
        self.performances(page, [], "")
        actor(page).press("Space")
        self.performances(page, [True], "360deg")

    def test_small_screens_and_return_from_a_puzzle_keep_the_turn_and_focus(self):
        page = self.open(programmed=True)
        before = records(page)
        mine(page)
        watch_writes(page)
        for index, (width, height) in enumerate([(320, 480), (568, 320), (390, 844)]):
            page.set_viewport_size({"width": width, "height": height})
            actor(page).tap()
            state(page, index + 1, TOGETHER[index])
            overflow = page.evaluate("""() => Array.from(document.querySelectorAll(
                'html,.journey,.my-copy,.tap-track,.tap-cues,.my-spread'
            )).filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
              .map(el => [el.className || el.tagName, el.clientWidth, el.scrollWidth])""")
            self.assertEqual(overflow, [], (width, height))
        branch(page, 2).click()
        actor(page).tap()
        state(page, 1, "hop")
        make(page, "solve")
        expect(page.locator(".trail-maker")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("[data-make=solve]")).to_be_focused()
        expect(actor(page)).to_have_attribute("aria-pressed", "true")
        state(page, 1, "hop")
        actor(page).press("Enter")
        state(page, 2, "rest")
        expect(actor(page)).to_have_attribute("aria-pressed", "false")
        self.unchanged(page, before)

    def test_longest_title_and_line_keep_the_current_step_in_view_on_small_screens(self):
        page = self.open(programmed=True)
        mine(page)
        make(page, "edit")
        field(page, "title").fill("별" * 20)
        field(page, "line").fill("별" * 48)
        close_book(page)
        before = records(page)
        for width, height in [(320, 480), (568, 320)]:
            with self.subTest(size=(width, height)):
                page.set_viewport_size({"width": width, "height": height})
                page.reload()
                ready(page)
                watch_writes(page)
                mine(page)
                check_page(page, 1, "read")
                state(page, 0, "hop")
                expect(page.locator(".my-copy h3")).to_have_text("별" * 20)
                expect(page.locator(".my-bubble")).to_have_text("별" * 48)
                expect(actor(page)).to_be_in_viewport(ratio=0.95)
                for index, motion in enumerate(TOGETHER, 1):
                    actor(page).tap()
                    state(page, index, motion)
                    current = page.locator('.tap-cues [aria-current="step"]')
                    expect(current).to_be_in_viewport(ratio=0.95)
                    expect(actor(page)).to_be_in_viewport(ratio=0.95)
                self.unchanged(page, before)

    def test_shelf_replays_original_after_edit_and_import_uses_the_new_heros_dance(self):
        page = self.open(programmed=True)
        original = records(page)
        mine(page)
        actor(page).press("Enter")
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        stored = volumes(page)
        self.assertEqual(len(stored), 1)
        self.assertEqual(json.loads(next(iter(stored.values())))["tale"], sample(programmed=True)["friends"][1]["tale"])
        make(page, "edit")
        commit(page, "clear", "dance")
        self.assertEqual(pages(page)[0]["taps"], ["dance"])
        close_book(page)
        owner = records(page)
        open_shelf(page)
        books(page).click()
        check_page(page, 1, "read")
        state(page, 0, "hop")
        expect(page.locator("[data-make=taps],[data-make=edit],.tap-editor")).to_have_count(0)
        actor(page).tap()
        state(page, 1, "spin")
        branch(page, 2).click()
        actor(page).press("Enter")
        state(page, 1, "hop")
        expect(actor(page)).to_have_attribute("aria-pressed", "true")
        self.assertEqual(records(page), owner)
        self.assertEqual(volumes(page), stored)
        page.reload()
        ready(page)
        page.click("#album")
        choose(page, 2)
        ready(page)
        mine(page)
        copy(page)
        after = records(page)
        self.assertEqual(after["member:1"], owner["member:1"])
        self.assertEqual(after["ink:2"], original["ink:2"])
        self.assertEqual(after["companion:2"], original["companion:1"])
        self.assertEqual(pages(page, 2), json.loads(original["member:1"])["tale"]["pages"])
        state(page, 0, "hop")
        make(page, "read")
        branch(page, 3).click()
        state(page, 0, "rest")
        page.emulate_media(reduced_motion="no-preference")
        observe_animation(page)
        actor(page).press("Enter")
        state(page, 1, "dance")
        self.performances(page, [False], "-24deg")
        self.assertEqual(volumes(page), stored)
        self.assertEqual(records(page), after)

    def test_only_lending_the_tale_allows_play_and_never_exposes_the_editor(self):
        page = self.open(programmed=True)
        original = records(page)
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#journey")
        expect(page.locator("#journey-tab-mine,.tap-cues,[data-make=taps]")).to_have_count(0)
        close_book(page)
        page.click("#return-owner")
        page.click("#owner-book")
        ready(page)
        tools(page)
        page.click("#lend-tale")
        check_page(page, 1, "read")
        expect(page.locator("#visitor")).to_be_visible()
        watch_writes(page)
        hidden = page.locator(
            "[data-make=taps],[data-make=edit],[data-make=archive],[data-make=shelf],"
            "[data-make=borrow],[data-tap],.tap-editor"
        )
        expect(hidden).to_have_count(0)
        self.assertNotIn("숲속비밀", page.locator("body").inner_html())
        actor(page).tap()
        state(page, 1, "spin")
        branch(page, 2).click()
        actor(page).press("Space")
        state(page, 1, "hop")
        expect(actor(page)).to_have_attribute("aria-pressed", "true")
        expect(hidden).to_have_count(0)
        close_book(page)
        mine(page)
        state(page, 0, "hop")
        expect(hidden).to_have_count(0)
        close_book(page)
        self.unchanged(page, original)

    def test_failed_save_keeps_the_order_with_the_story_until_retry(self):
        page = self.open()
        before = records(page)
        mine(page)
        make(page, "edit")
        branch(page, 2).click()
        fail_once(page)
        commit(page, *SWAP)
        expect(page.locator("#retry-save")).to_be_visible()
        self.assertEqual(records(page), before)
        scene = json.loads(draft(page))["tale"]["pages"][1]
        self.assertEqual(scene, sample(programmed=True)["friends"][1]["tale"]["pages"][1])
        actor(page).tap()
        state(page, 1, "hop")
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertIsNone(draft(page))
        page.reload()
        ready(page)
        after = records(page)
        self.assertEqual(after["ink:1"], before["ink:1"])
        self.assertEqual(after["companion:1"], before["companion:1"])
        self.assertEqual(after["member:2"], before["member:2"])
        expected = sample()["friends"][1]["tale"]["pages"]
        expected[1]["taps"] = SWAP
        self.assertEqual(pages(page), expected)
        mine(page)
        expect(page.locator(".tap-cues")).to_have_count(0)
        branch(page, 2).click()
        state(page, 0, "dance")
        actor(page).press("Space")
        state(page, 1, "hop")

    def test_unknown_or_broken_orders_do_not_rewrite_the_only_album(self):
        page = self.open(programmed=True)
        original = records(page)
        for taps in ([], TOGETHER + ["hop"], ["rest", "future"], [None], "hop"):
            with self.subTest(taps=taps):
                broken = json.loads(original["member:1"])
                broken["tale"]["pages"][1]["taps"] = taps
                replace_record(page, "member:1", compact(broken))
                damaged = records(page)
                page.reload()
                ready(page)
                expect(page.locator("#warning")).to_be_visible()
                expect(page.locator("#draw")).to_be_hidden()
                expect(page.locator("#friend")).to_have_attribute("data-id", "1")
                self.assertEqual(records(page), damaged)
        replace_record(page, "member:1", original["member:1"])
        page.reload()
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertEqual(records(page), original)


if __name__ == "__main__":
    unittest.main(verbosity=2)

