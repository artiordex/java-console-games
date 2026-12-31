"""그림을 넘길 때 손짓과 키보드가 같은 쪽으로 가고 원고는 그대로인지 확인한다."""

import math
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import LEGACY, compact, watch_writes
from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import ready, seed_local
from browser_tale import branch, check_page, close_book, field, make, mine
from browser_tale_shelf import books, open_shelf, volumes
from browser_tap_play import actor, sample, state


def family(fork):
    seed = sample(programmed=True)
    root, flip, ending = seed["friends"][1]["tale"]["pages"]
    # 4쪽은 이미 뺀 동화다. 2쪽에서 유일한 다음 쪽은 5쪽이다.
    pages = [root, flip, dict(ending, no=5, line="한 번 더!", sign="나뭇잎 배"),
             dict(ending, no=10, place="moon", line="달에 닿았다!")]
    if fork:
        pages.insert(2, dict(ending, no=3, place=flip["place"], sign=flip["sign"]))
    seed["friends"][1]["tale"]["pages"] = pages
    return seed


def picture(page):
    return page.locator(".my-spread .tale-picture")


def heading(page):
    return page.locator(".my-heading h2")


def ear(page, action):
    return page.locator(f'button.page-ear[data-leaf="{action}"]')


def threshold(page):
    return max(48, min(100, picture(page).bounding_box()["width"] * 0.23))


def center(target):
    target.scroll_into_view_if_needed()
    rect = target.bounding_box()
    return round(rect["x"] + rect["width"] / 2), round(rect["y"] + rect["height"] / 2)


def background(page, *, back=False):
    # 말풍선과 친구의 위치는 가로와 세로에서 달라진다. 실제로 닿는 배경을 고른다.
    target = picture(page)
    target.scroll_into_view_if_needed()
    return target.evaluate("""(picture, back) => {
        const box = picture.getBoundingClientRect();
        for (const ry of [0.15, 0.25, 0.4, 0.08, 0.6, 0.8]) {
            for (const rx of [0.18, 0.1, 0.28, 0.38, 0.05]) {
                const x = Math.round(box.left + box.width * (back ? rx : 1-rx));
                const y = Math.round(box.top + box.height * ry);
                const el = document.elementFromPoint(x,y);
                if (picture.contains(el) && !el.closest('button,.my-bubble,.tale-hero'))
                    return [x, y];
            }
        }
        throw new Error("손이 닿는 배경을 찾지 못했어요.");
    }""", back)


def begin_mouse(page, dx, dy=0, source=None):
    x, y = center(source) if source is not None else background(page, back=dx > 0)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=2)
    return x, y


def released(page):
    expect(page.locator("[data-pull]")).to_have_count(0)
    assert picture(page).evaluate("el => Number(el.style.getPropertyValue('--pull')) === 0")


def mouse(page, dx, dy=0, source=None):
    begin_mouse(page, dx, dy, source)
    page.mouse.up()
    released(page)


def touch(client, event, *points):
    client.send("Input.dispatchTouchEvent", {
        "type": "touch" + event,
        "touchPoints": [dict(x=x, y=y, id=index) for index, (x, y) in enumerate(points, 1)],
    })


def drag(client, page, dx, source=None, *, settle=False):
    x, y = center(source) if source is not None else background(page, back=dx > 0)
    touch(client, "Start", (x, y))
    if settle:
        # 손을 움직이다 바로 떼는 플릭과 달리, 끝점에 멈춰 다음 탭을 받는다.
        # Chromium은 플릭 직후 탭을 관성 스크롤 정지로 처리할 수 있다.
        for step in range(1, 6):
            touch(client, "Move", (x + round(dx * step / 5), y))
        page.wait_for_timeout(120)
    else:
        touch(client, "Move", (x + dx, y))
    touch(client, "End")
    released(page)


def animated(page):
    return picture(page).evaluate("""el => ['::before', '::after'].some(
        side => getComputedStyle(el, side).animationName !== 'none'
    )""")


class PageTurn(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, fork=False, reduced=True, size=(1366, 900)):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce" if reduced else "no-preference")
        page.set_viewport_size({"width": size[0], "height": size[1]})
        seed_local(page, LEGACY, compact(family(fork)))
        page.goto(page.url + "toy/")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.original = records(page)
        watch_writes(page)
        mine(page)
        check_page(page, 1, "read")
        self.client = page.context.new_cdp_session(page)
        self.addCleanup(self.client.detach)
        return page

    def unchanged(self, page):
        ready(page)
        self.assertEqual(page.evaluate("albumWrites"), [])
        self.assertEqual(records(page), self.original)

    def pull(self, page, direction, progress=1):
        drawing = picture(page)
        expect(drawing).to_have_attribute("data-pull", direction)
        value = drawing.evaluate("el => Number(getComputedStyle(el).getPropertyValue('--pull'))")
        self.assertGreater(value, 0)
        self.assertLessEqual(value, 1)
        self.assertAlmostEqual(value, progress, delta=0.03)

    def test_mouse_thresholds_both_directions_and_diagonal_boundary(self):
        page = self.open()
        for width, height in [(1366, 900), (320, 480), (480, 320)]:
            with self.subTest(size=(width, height)):
                page.set_viewport_size({"width": width, "height": height})
                needed = threshold(page)
                # 1픽셀 차이로 손을 뗄 때와 기준을 넘긴 뒤 손을 뗄 때를 구분한다.
                step = math.ceil(needed)
                partial = round(needed * 0.6)
                begin_mouse(page, -partial)
                self.pull(page, "forward", partial / needed)
                page.mouse.up()
                released(page)
                mouse(page, -step + 1)
                check_page(page, 1, "read")
                begin_mouse(page, -step)
                self.pull(page, "forward")
                check_page(page, 1, "read")
                page.mouse.up()
                check_page(page, 2, "read")
                released(page)
                begin_mouse(page, step)
                self.pull(page, "back")
                page.mouse.up()
                check_page(page, 1, "read")
                released(page)
        page.set_viewport_size({"width": 1366, "height": 900})
        mouse(page, -120, 81)
        check_page(page, 1, "read")
        mouse(page, -120, 80)
        check_page(page, 2, "read")
        self.unchanged(page)

    def test_touch_follows_the_only_route_then_stops_at_both_ends(self):
        page = self.open(size=(320, 480))
        self.assertEqual(
            set(picture(page).evaluate("el => getComputedStyle(el).touchAction").split()),
            {"pan-y", "pinch-zoom"},
        )
        state(page, 0, "hop")
        actor(page).tap()
        drag(self.client, page, 120)
        check_page(page, 1, "read")
        state(page, 1, "spin")
        for number in [2, 5, 10]:
            drag(self.client, page, -120, settle=number == 10)
            check_page(page, number, "read")
            expect(heading(page)).to_be_focused()
        expect(ear(page, "forward")).to_have_count(0)
        actor(page).tap()
        state(page, 1, "dance")
        drag(self.client, page, -120)
        check_page(page, 10, "read")
        state(page, 1, "dance")
        for number in [5, 2, 1]:
            drag(self.client, page, 120)
            check_page(page, number, "read")
        expect(ear(page, "back")).to_have_count(0)
        state(page, 0, "hop")
        self.unchanged(page)

    def test_fork_only_offers_the_first_choice_until_the_child_decides(self):
        page = self.open(fork=True, size=(320, 480))
        actor(page).tap()
        begin_mouse(page, -105)
        self.pull(page, "choose")
        page.mouse.up()
        released(page)
        check_page(page, 1, "read")
        expect(branch(page, 2)).to_be_focused()
        expect(branch(page, 2)).to_be_in_viewport(ratio=0.95)
        state(page, 1, "spin")
        page.keyboard.press("Tab")
        expect(branch(page, 3)).to_be_focused()
        page.keyboard.press("Enter")
        check_page(page, 3, "read")
        drag(self.client, page, 115)
        check_page(page, 1, "read")
        drag(self.client, page, -115)
        check_page(page, 1, "read")
        expect(branch(page, 2)).to_be_focused()
        page.keyboard.press("Enter")
        check_page(page, 2, "read")
        self.unchanged(page)

    def test_keyboard_turns_only_at_the_heading_and_leaves_the_actor_alone(self):
        page = self.open(fork=True)
        heading(page).focus()
        page.keyboard.press("ArrowLeft")
        check_page(page, 1, "read")
        page.keyboard.press("ArrowRight")
        expect(branch(page, 2)).to_be_focused()
        page.keyboard.press("Enter")
        check_page(page, 2, "read")
        expect(heading(page)).to_be_focused()
        actor(page).press("ArrowLeft")
        actor(page).press("ArrowRight")
        check_page(page, 2, "read")
        expect(actor(page)).to_be_focused()
        actor(page).press("Space")
        expect(actor(page)).to_have_attribute("aria-pressed", "true")
        state(page, 1, "hop")
        heading(page).focus()
        for key, number in [("ArrowRight", 5), ("ArrowRight", 10), ("ArrowRight", 10),
                            ("ArrowLeft", 5), ("ArrowLeft", 2), ("ArrowLeft", 1)]:
            page.keyboard.press(key)
            check_page(page, number, "read")
            expect(heading(page)).to_be_focused()
        self.unchanged(page)

    def test_excluded_targets_and_editing_never_turn_a_page(self):
        page = self.open()
        bubble = page.locator(".my-bubble")
        mouse(page, -125, source=bubble)
        check_page(page, 1, "read")
        drag(self.client, page, -125, source=actor(page))
        check_page(page, 1, "read")
        mouse(page, -125, source=page.locator("[data-make=edit]"))
        check_page(page, 1, "read")
        make(page, "edit")
        expect(page.locator(".page-ear")).to_have_count(0)
        mouse(page, -130)
        drag(self.client, page, -130)
        heading(page).press("ArrowRight")
        check_page(page, 1, "edit")
        field(page, "title").press("Home")
        field(page, "title").press("ArrowRight")
        self.assertEqual(field(page, "title").evaluate("el => el.selectionStart"), 1)
        expect(field(page, "title")).to_have_value("두 그림의 여행")
        self.unchanged(page)

    def test_corner_buttons_distinguish_a_click_a_short_drag_and_a_page_turn(self):
        page = self.open(size=(568, 320))
        forward = ear(page, "forward")
        back = ear(page, "back")
        expect(forward).to_have_accessible_name("다음 장 넘기기")
        expect(back).to_have_count(0)
        # A release over the same corner after losing focus must not turn
        # the page. A fresh press, including a keyboard press, still works.
        for event, dx in (("blur", 0), ("orientationchange", -12), ("resize", 0)):
            begin_mouse(page, dx, source=forward)
            page.evaluate("kind => window.dispatchEvent(new Event(kind))", event)
            page.mouse.up()
            released(page)
            check_page(page, 1, "read")
        forward.press("Enter")
        check_page(page, 2, "read")
        back.click()
        check_page(page, 1, "read")
        for distance in [10, 16, math.ceil(threshold(page)) - 1]:
            mouse(page, -distance, source=forward)
            check_page(page, 1, "read")
        drag(self.client, page, -15, source=forward)
        check_page(page, 1, "read")
        forward.tap()
        check_page(page, 2, "read")
        expect(back).to_have_accessible_name("한 장 되넘기기")
        mouse(page, 15, source=back)
        check_page(page, 2, "read")
        back.click()
        check_page(page, 1, "read")
        drag(self.client, page, -115, source=forward)
        check_page(page, 2, "read")
        mouse(page, 120, source=back)
        check_page(page, 1, "read")
        forward.press("Enter")
        check_page(page, 2, "read")
        self.unchanged(page)

    def test_second_finger_and_native_touch_cancel_abandon_an_active_turn(self):
        page = self.open()
        client = self.client
        x, y = background(page)
        page.evaluate("""() => {
            window.fingers = [];
            for (const kind of ["pointerdown", "pointercancel"]) {
                document.addEventListener(kind, event => {
                    if (event.isTrusted && event.pointerType === "touch")
                        fingers.push([kind, event.isPrimary]);
                }, true);
            }
        }""")
        touch(client, "Start", (x, y))
        touch(client, "Move", (x - 120, y))
        self.pull(page, "forward")
        touch(client, "Cancel")
        released(page)
        check_page(page, 1, "read")
        self.assertIn(["pointercancel", True], page.evaluate("window.fingers"))
        # 두 번째 손가락을 다른 쪽의 글 위에 얹어도 몸짓 전체를 취소해야 한다.
        outside = center(heading(page))
        touch(client, "Start", (x, y))
        touch(client, "Move", (x - 115, y))
        self.pull(page, "forward")
        touch(client, "Start", (x - 115, y), outside)
        touch(client, "Move", (x - 145, y), outside)
        touch(client, "End")
        released(page)
        self.assertIn(["pointerdown", False], page.evaluate("window.fingers"))
        check_page(page, 1, "read")
        drag(client, page, -120)
        check_page(page, 2, "read")
        self.unchanged(page)

    def test_rotation_and_changing_tabs_cancel_held_gestures(self):
        page = self.open(size=(320, 480))
        begin_mouse(page, -110)
        self.pull(page, "forward")
        page.set_viewport_size({"width": 568, "height": 320})
        released(page)
        page.mouse.up()
        check_page(page, 1, "read")
        begin_mouse(page, -110)
        self.pull(page, "forward")
        page.locator("#journey-tab-picture").press("Enter")
        expect(page.locator(".my-spread")).to_have_count(0)
        page.locator("#journey-tab-mine").press("Enter")
        page.mouse.up()
        check_page(page, 1, "read")
        released(page)
        drag(self.client, page, -110)
        check_page(page, 2, "read")
        self.unchanged(page)

    def test_repeated_turns_leave_one_listener_and_respect_reduced_motion(self):
        page = self.open(reduced=False)
        heading(page).focus()
        page.keyboard.down("ArrowRight")
        page.keyboard.down("ArrowRight")
        page.keyboard.up("ArrowRight")
        check_page(page, 2, "read")
        self.assertTrue(animated(page))
        for dx, number in [(-128, 5), (128, 2), (128, 1), (-128, 2), (-128, 5), (-128, 10)]:
            mouse(page, dx)
            check_page(page, number, "read")
        page.emulate_media(reduced_motion="reduce")
        mouse(page, 128)
        check_page(page, 5, "read")
        self.assertFalse(animated(page))
        self.assertEqual(picture(page).evaluate("el => el.getAnimations({subtree:true}).length"), 0)
        self.unchanged(page)

    def test_shelf_and_loan_turn_the_same_pages_without_editing_the_owners_book(self):
        page = self.open(fork=True)
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        close_book(page)
        stored = volumes(page)
        open_shelf(page)
        books(page).click()
        expect(ear(page, "choose")).to_have_accessible_name("두 갈림길 살펴보기")
        ear(page, "choose").click()
        expect(branch(page, 2)).to_be_focused()
        page.keyboard.press("Enter")
        actor(page).tap()
        state(page, 1, "hop")
        expect(actor(page)).to_have_attribute("aria-pressed", "true")
        drag(self.client, page, -125)
        check_page(page, 5, "read")
        mouse(page, 125)
        check_page(page, 2, "read")
        state(page, 0, "dance")
        expect(actor(page)).to_have_attribute("aria-pressed", "false")
        expect(page.locator("[data-make=edit]")).to_have_count(0)
        self.unchanged(page)
        page.reload()
        ready(page)
        tools(page)
        page.click("#lend-tale")
        expect(page.locator("#visitor")).to_be_visible()
        watch_writes(page)
        drag(self.client, page, -125, settle=True)
        check_page(page, 1, "read")
        expect(branch(page, 2)).to_be_focused()
        branch(page, 2).tap()
        check_page(page, 2, "read")
        drag(self.client, page, -125)
        check_page(page, 5, "read")
        expect(page.locator("[data-make=edit],[data-make=archive],[data-make=shelf]")).to_have_count(0)
        self.assertNotIn("숲속비밀", page.locator("body").inner_html())
        heading(page).press("ArrowLeft")
        check_page(page, 2, "read")
        self.unchanged(page)
        self.assertEqual(volumes(page), stored)


if __name__ == "__main__":
    unittest.main(verbosity=2)
