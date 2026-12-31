"""아이의 손그림으로 두 갈래 동화를 만들고 다시 읽는 과정을 임시 Chromium에서 확인한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records, tools
from browser_release_review import add_friend, ready, rename


def mine(page):
    page.click("#journey")
    page.click("#journey-tab-mine")
    expect(page.locator("#journey-tab-mine")).to_have_attribute("aria-selected", "true")


def close_book(page):
    page.keyboard.press("Escape")
    expect(page.locator(".journey")).to_have_count(0)
    ready(page)


def make(page, action):
    page.locator(f'[data-make="{action}"]').click()


def append(page, place):
    make(page, "append")
    page.locator(f'[data-place="{place}"]').click()


def field(page, name):
    return page.locator(f'.my-copy [data-field="{name}"]')


def branch(page, number):
    return page.locator(f'.my-way[data-to="{number}"]')


def check_page(page, number, view):
    expect(page.locator(".my-copy")).to_have_attribute("data-view", view)
    expect(page.locator(".my-copy h2")).to_have_text(f"{number}쪽")


def saved_member(page, slot=1):
    return json.loads(records(page)[f"member:{slot}"])


class TaleReview(unittest.TestCase):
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
        # 밑그림 없이 종이에 직접 그린 선을 친구 1번으로 만든다.
        page.click("#draw")
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "Space"):
            page.keyboard.press(key)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        ready(page)
        self.page = page

    def other_tab(self):
        errors = []
        tab = self.page.context.new_page()
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        tab.goto(self.page.url)
        ready(tab)
        return tab

    def check_width(self):
        overflow = self.page.evaluate("""() => {
            const nodes = document.querySelectorAll(
              'html,.journey,.journey-bar,.journey-buttons,.my-spread,.my-copy,' +
              '.my-heading,.my-way,.my-bubble,.my-places,.my-motions,#warning');
            return [...nodes].filter(node =>
                node.clientWidth && node.scrollWidth > node.clientWidth + 1
            ).map(node => [node.className || node.id || node.tagName,
                            node.scrollWidth, node.clientWidth]);
        }""")
        self.assertEqual(overflow, [])

    def test_same_place_without_words_has_two_numbered_endings_after_reload(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 568})
        page.tap("#journey")
        page.locator("#journey-tab-picture").press("End")
        expect(page.locator("#journey-tab-mine")).to_be_focused()
        check_page(page, 1, "edit")
        self.check_width()
        for number, motion in [(2, "spin"), (3, "rest")]:
            page.locator('[data-make="append"]').press("Enter")
            self.check_width()
            page.tap('[data-place="moon"]')
            check_page(page, number, "edit")
            action = page.locator(f'[data-motion="{motion}"]')
            action.press("Enter")
            expect(action).to_be_focused()
            expect(action).to_have_attribute("aria-pressed", "true")
            make(page, "up")
        expect(page.locator('[data-make="append"]')).to_have_count(0)
        make(page, "read")
        check_page(page, 1, "read")
        self.check_width()
        for number, motion in [(3, "가만히"), (2, "빙글")]:
            choice = page.get_by_role("button", name=re.compile(f"달빛 연못.*{number}쪽"))
            expect(choice).to_contain_text(motion)
            choice.press("Enter")
            check_page(page, number, "read")
            expect(page.locator(".my-end")).to_contain_text("이야기 끝")
            expect(page.locator(".my-action")).to_contain_text("달빛 연못")
            actor = page.get_by_role("button", name=re.compile(f"동작 다시 보기.*{motion}"))
            actor.press("Enter")
            expect(actor).to_be_focused()
            make(page, "read")
        close_book(page)
        saved = records(page)
        page.reload()
        ready(page)
        page.set_viewport_size({"width": 568, "height": 320})
        mine(page)
        check_page(page, 1, "read")
        self.check_width()
        page.tap('.my-way[data-to="3"]')
        check_page(page, 3, "read")
        make(page, "up")
        branch(page, 2).click()
        check_page(page, 2, "read")
        self.assertEqual(records(page), saved)

    def test_korean_title_bubble_and_sign_are_plain_text_even_after_restart(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 640})
        mine(page)
        title = '은하의 <b>달</b> & 🌙'
        line = '친구야, <i>반짝</i> & "같이 가자!"'
        sign = "<b>꽃길</b> &"
        field(page, "title").fill(title)
        field(page, "line").focus()
        for piece in ("친구야, ", '<i>반짝</i>\u0001 & "같이 가자!"'):
            page.keyboard.insert_text(piece)
            expect(field(page, "line")).to_be_focused()
        expect(page.locator(".my-bubble")).to_have_text(line)
        expect(page.locator(".my-bubble i")).to_have_count(0)
        append(page, "leaf")
        field(page, "sign").fill(sign)
        field(page, "line").fill("달" * 48)
        close_book(page)
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-copy h3")).to_have_text(title)
        expect(page.locator(".my-copy h3 b")).to_have_count(0)
        expect(page.locator(".my-bubble")).to_have_text(line)
        expect(branch(page, 2).locator("span")).to_have_text(sign)
        expect(branch(page, 2).locator("span b")).to_have_count(0)
        self.check_width()
        branch(page, 2).click()
        expect(page.locator(".my-bubble")).to_have_text("달" * 48)
        self.check_width()
        make(page, "edit")
        expect(field(page, "line")).to_have_value("달" * 48)
        expect(field(page, "sign")).to_have_value(sign)
        make(page, "up")
        expect(field(page, "title")).to_have_value(title)
        expect(field(page, "line")).to_have_value(line)

    def test_first_text_edit_can_be_undone_without_switching_pages(self):
        page = self.page
        original = saved_member(page)
        self.assertNotIn("tale", original)
        mine(page)
        field(page, "title").focus()
        page.keyboard.insert_text("첫")
        page.keyboard.insert_text(" 동화")
        ready(page)
        self.assertEqual(saved_member(page)["tale"]["title"], "첫 동화")
        undo = page.locator('[data-make="undo"]')
        expect(undo).to_be_visible()
        undo.press("Enter")
        expect(field(page, "title")).to_have_value("")
        ready(page)
        self.assertEqual(saved_member(page), original)
        close_book(page)
        page.reload()
        ready(page)
        tools(page)
        expect(page.locator("#lend-tale")).to_be_hidden()
        page.keyboard.press("Escape")
        mine(page)
        expect(field(page, "title")).to_have_value("")

    def test_leaf_deletion_is_reversible_without_renumbering_siblings(self):
        page = self.page
        mine(page)
        append(page, "sky")
        field(page, "sign").fill("첫째 길")
        make(page, "up")
        append(page, "home")
        field(page, "sign").fill("둘째 길")
        make(page, "up")
        ready(page)
        before = saved_member(page)["tale"]
        branch(page, 2).click()
        make(page, "remove")
        make(page, "edit")
        check_page(page, 2, "edit")
        self.assertEqual(saved_member(page)["tale"], before)
        make(page, "remove")
        make(page, "cut")
        check_page(page, 1, "edit")
        expect(branch(page, 2)).to_have_count(0)
        expect(branch(page, 3)).to_contain_text("둘째 길")
        make(page, "undo")
        check_page(page, 2, "edit")
        expect(field(page, "sign")).to_have_value("첫째 길")
        close_book(page)
        self.assertEqual(saved_member(page)["tale"], before)

    def test_reselecting_a_place_and_escaping_preview_do_not_consume_undo(self):
        page = self.page
        original = saved_member(page)
        mine(page)
        append(page, "sky")
        make(page, "change")
        page.locator("[data-place=sky]").press("Enter")
        for action in ("change", "append", "looks", "remove", "fork"):
            opener = page.locator(f"[data-make={action}]")
            opener.press("Enter")
            page.keyboard.press("Escape")
            check_page(page, 2, "edit")
            expect(opener).to_be_focused()
        make(page, "undo")
        check_page(page, 1, "edit")
        ready(page)
        self.assertEqual(saved_member(page), original)

    def test_different_tap_frees_opener_location_without_a_second_accidental_press(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        mine(page)
        # Hold the input guard open independently of the machine's speed.
        page.evaluate("performance.now = () => 150")
        opener = page.locator("[data-make=fork]")
        opener.tap()
        box = page.locator(".tale-fork[open]")
        right = box.locator('[data-fork-look="1"]')
        right.tap()
        expect(right).to_contain_text("지금 모습")
        moon = box.locator("[data-fork-place=moon]")
        moon.tap()
        moon.tap()
        expect(box.locator("[data-fork-apply]")).to_be_disabled()
        box.locator("[data-fork-place=home]").tap()
        right.tap()
        expect(right).not_to_contain_text("지금 모습")
        for _ in range(3):
            right.tap()
        box.locator("[data-fork-apply]").tap()
        ready(page)
        self.assertEqual(saved_member(page)["tale"]["pages"][2]["look"], "play")

    def test_unlabelled_same_scene_shows_the_two_drawn_looks_in_editor_shelf_and_loan(self):
        from browser_tale_shelf import archive, books, open_shelf, shelf

        page = self.page
        page.set_viewport_size({"width": 320, "height": 480})
        mine(page)
        page.locator("[data-make=fork]").press("Enter")
        for side in range(2):
            page.locator("[data-fork-place=moon]").press("Enter")
            switch = page.locator(f'[data-fork-look="{side}"]')
            for _ in range(2 + side):
                switch.press("Enter")
        page.locator("[data-fork-apply]").press("Enter")
        ready(page)

        def compare():
            self.check_width()
            for no, label in ((2, "꽃"), (3, "솜")):
                way = branch(page, no)
                expect(way).to_have_accessible_name(re.compile(f"달빛 연못.*{label}.*{no}쪽"))
                expect(way.locator(".way-look > svg")).to_be_visible()
            expect(page.locator(".way-look use")).to_have_count(1)
            self.assertTrue(page.locator(".way-look use").evaluate("""use => {
              const id = use.getAttribute('href');
              return document.querySelectorAll(id).length === 1 && use.getBBox().width > 0;
            }"""))

        compare()
        archive(page, "달에서 자라면")
        compare()
        close_book(page)
        owner = records(page)
        page.reload()
        ready(page)
        open_shelf(page)
        books(page).first.press("Enter")
        compare()
        branch(page, 2).press("Enter")
        make(page, "another")
        expect(branch(page, 2)).to_have_attribute("data-state", "read")
        compare()
        shelf(page).locator("[data-do=close]").press("Enter")
        expect(shelf(page)).to_have_count(0)
        page.locator("#lend-tale").press("Enter")
        expect(page.locator("#visitor")).to_be_visible()
        compare()
        self.assertEqual(records(page), owner)

    def check_retry_over_fork(self, width, height):
        page = self.page
        page.set_viewport_size({"width": width, "height": height})
        mine(page)
        fail_once(page)
        field(page, "title").fill("무지개 구슬")
        retry = page.locator("#retry-save")
        expect(retry).to_be_visible()
        page.locator("[data-make=fork]").press("Enter")
        panel = page.locator(".tale-fork[open]")
        for place in ("meadow", "sky"):
            panel.locator(f"[data-fork-place={place}]").press("Enter")
        apply = panel.locator("[data-fork-apply]")
        expect(apply).to_be_enabled()
        # The paper can scroll above a notice, never underneath its button.
        apply.focus()
        self.assertTrue(apply.evaluate("""b => {
          const r = b.getBoundingClientRect();
          return [r.top + 4, r.bottom - 4].every(y =>
            b.contains(document.elementFromPoint(r.left + r.width / 2, y)));
        }"""))
        page.evaluate("performance.now = () => 700")
        x, y = retry.evaluate("""b => {
          const r = b.getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2];
        }""")
        page.touchscreen.tap(x, y)
        expect(retry).to_be_hidden()
        ready(page)
        original = records(page)
        self.assertEqual(len(saved_member(page)["tale"]["pages"]), 1)
        page.touchscreen.tap(x, y)
        expect(panel).to_be_visible()
        self.assertEqual(records(page), original)
        apply.press("Enter")
        ready(page)
        self.assertEqual(len(saved_member(page)["tale"]["pages"]), 3)

    def test_retry_twice_does_not_apply_a_fork_after_portrait_warning(self):
        self.check_retry_over_fork(320, 480)

    def test_retry_twice_does_not_apply_a_fork_after_landscape_warning(self):
        self.check_retry_over_fork(568, 320)

    def test_rotation_keeps_both_paths_and_the_returning_shelf_button_in_view(self):
        from browser_tale_shelf import books, shelf

        page = self.page
        page.set_viewport_size({"width": 320, "height": 480})
        mine(page)
        field(page, "title").fill("친구랑 가는 반짝반짝 무지개 이야기")
        page.locator("[data-make=fork]").press("Enter")
        for side in range(2):
            page.locator("[data-fork-place=sky]").press("Enter")
            page.locator(f'[data-fork-look="{side}"]').press("Enter")
        page.locator('[data-fork-look="1"]').press("Enter")
        page.locator("[data-fork-apply]").press("Enter")
        expect(branch(page, 2)).to_be_focused()
        for width, height in [(480, 320), (320, 480)]:
            page.set_viewport_size({"width": width, "height": height})
            for no in [2, 3]:
                expect(branch(page, no)).to_be_in_viewport(ratio=0.99)
        make(page, "read")
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        opener = page.locator("[data-make=shelf]")
        expect(opener).to_be_in_viewport(ratio=0.99)
        opener.tap()
        expect(books(page).first).to_be_visible()
        page.set_viewport_size({"width": 480, "height": 320})
        page.keyboard.press("Escape")
        expect(shelf(page)).to_have_count(0)
        expect(opener).to_be_focused()
        expect(opener).to_be_in_viewport(ratio=0.99)

    def test_two_paths_fit_touch_and_keyboard_after_rotation(self):
        page = self.page
        page.set_viewport_size(dict(width=320, height=480))
        mine(page)
        opener = page.locator('[data-make=fork]')
        expect(opener).to_be_in_viewport(ratio=.98)
        expect(page.locator('[data-make=append]')).to_be_in_viewport(ratio=.98)
        opener.press("Enter")
        panel = page.locator(".tale-fork[open]")
        expect(panel.locator("[data-fork-apply]")).to_be_disabled()
        expect(panel.locator("[data-fork-place=meadow]")).to_be_focused()
        page.keyboard.press("ArrowDown")
        expect(panel.locator("[data-fork-place=moon]")).to_be_focused()
        page.keyboard.press("Enter")
        page.keyboard.press("ArrowRight")
        page.keyboard.press("Enter")
        expect(panel.locator("[data-fork-apply]")).to_be_enabled()
        for width, height in [(480, 320), (568, 320), (390, 844), (768, 1024), (1366, 768), (320, 480)]:
            page.set_viewport_size(dict(width=width, height=height))
            problems = panel.evaluate("""e => [...e.querySelectorAll('button')].filter(b => {
                const r = b.getBoundingClientRect();
                return r.width < 44 || r.height < 44 || r.x < 0 || r.y < 0 ||
                    r.right > innerWidth || r.bottom > innerHeight || b.scrollWidth > b.clientWidth+1;
            }).map(b => b.textContent)""")
            self.assertEqual(problems, [], (width, height, problems))
        panel.locator("[data-fork-apply]").press("Enter")
        expect(branch(page, 2)).to_be_focused()
        for n in (2, 3):
            expect(branch(page, n)).to_be_in_viewport(ratio=.98)
        check_page(page, 1, "edit")

    def test_guest_can_only_read_the_tale_when_explicitly_lent(self):
        page = self.page
        page.click("#journey")
        rename(page, "은하수")
        page.click("#journey-tab-story")
        page.click('[data-choice="7"]')
        page.click('[data-choice="15"]')
        page.click("#journey-tab-mine")
        field(page, "title").fill("우리 집 놀이터")
        append(page, "home")
        field(page, "sign").fill("우리 집으로")
        field(page, "line").fill("도착했어!")
        close_book(page)
        owner = records(page)

        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.click("#journey")
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        expect(page.locator("body")).not_to_contain_text("우리 집 놀이터")
        page.click("#journey-tab-story")
        expect(page.locator(".tale-meta [role=status]")).to_contain_text("0 / 3")
        close_book(page)
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)
        self.assertEqual(records(page), owner)

        tools(page)
        page.locator("#lend-tale").press("Enter")
        check_page(page, 1, "read")
        expect(page.locator(".my-copy h3")).to_have_text("우리 집 놀이터")
        expect(page.locator("body")).not_to_contain_text("은하수")
        expect(page.get_by_role("button", name=re.compile("은하수"))).to_have_count(0)
        expect(page.locator('[data-make="edit"], .my-copy input')).to_have_count(0)
        expect(branch(page, 2)).to_contain_text("우리 집으로")
        branch(page, 2).press("Enter")
        expect(page.locator(".my-bubble")).to_have_text("도착했어!")
        expect(page.locator('[data-make="edit"], .my-copy input')).to_have_count(0)
        make(page, "read")
        page.click("#journey-tab-story")
        expect(page.locator(".tale-meta [role=status]")).to_contain_text("0 / 3")
        page.click('[data-choice="4"]')
        page.click('[data-choice="12"]')
        close_book(page)
        self.assertEqual(records(page), owner)

        # 빌려준 창을 새로 열면 소유자의 동화와 그림이 다시 나타나지 않는다.
        page.reload()
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#friend")).to_have_attribute("data-id", "0")
        page.click("#journey")
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        close_book(page)
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)
        page.click("#journey")
        page.click("#journey-tab-story")
        expect(page.locator(".journey h2")).to_have_text("물속에 뜬 보름달")
        page.click("#journey-tab-mine")
        expect(page.locator(".my-copy h3")).to_have_text("우리 집 놀이터")
        expect(page.locator('[data-make="edit"]')).to_be_visible()
        self.assertEqual(records(page), owner)

    def test_second_friend_starts_empty_and_both_tales_reopen_independently(self):
        page = self.page
        mine(page)
        field(page, "title").fill("첫째의 연못")
        append(page, "moon")
        close_book(page)
        first = records(page)
        add_friend(page)
        mine(page)
        check_page(page, 1, "edit")
        expect(field(page, "title")).to_have_value("")
        expect(page.locator(".my-way")).to_have_count(0)
        field(page, "title").fill("둘째의 꽃밭")
        append(page, "meadow")
        close_book(page)
        self.assertEqual(records(page)["member:1"], first["member:1"])
        page.reload()
        ready(page)
        for member, title, scene in [(1, "첫째의 연못", "moon"), (2, "둘째의 꽃밭", "meadow")]:
            page.click("#album")
            page.click(f'[data-album="select"][data-id="{member}"]')
            ready(page)
            mine(page)
            expect(page.locator(".my-copy h3")).to_have_text(title)
            branch(page, 2).click()
            expect(page.locator(".my-spread .tale-picture")).to_have_attribute(
                "data-scene", scene
            )
            close_book(page)

    def test_aborted_save_can_retry_in_place_in_landscape(self):
        page = self.page
        page.set_viewport_size({"width": 568, "height": 320})
        mine(page)
        field(page, "title").fill("돌아온 그림자")
        ready(page)
        original = records(page)
        fail_once(page)
        field(page, "line").fill("그림자가 인사를 했어.")
        retry = page.locator(".journey #warning #retry-save")
        expect(retry).to_be_visible()
        expect(retry).to_be_enabled()
        self.check_width()
        self.assertEqual(records(page), original)
        expect(field(page, "line")).to_have_value("그림자가 인사를 했어.")
        self.assertTrue(page.evaluate("""() => !window.dispatchEvent(
            new Event('beforeunload', {cancelable: true}))"""))
        retry.press("Enter")
        expect(page.locator("#warning")).to_be_hidden()
        ready(page)
        selected = page.locator("#journey-tab-mine")
        expect(selected).to_have_attribute("aria-selected", "true")
        expect(selected).to_be_focused()
        close_book(page)
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-bubble")).to_have_text("그림자가 인사를 했어.")
        self.assertEqual(records(page)["ink:1"], original["ink:1"])

    def test_stale_tale_only_edit_can_be_rescued_on_another_friend(self):
        page = self.page
        mine(page)
        field(page, "title").fill("갈림길")
        append(page, "dawn")
        field(page, "line").fill("어디로 갈까?")
        close_book(page)
        stale = self.other_tab()
        stale.set_viewport_size({"width": 320, "height": 568})
        for tab in (page, stale):
            mine(tab)
            branch(tab, 2).click()
            make(tab, "edit")
        field(page, "line").fill("구름에 올라타자.")
        ready(page)
        latest = records(page)
        field(stale, "line").fill("해를 만나러 가자.")
        expect(stale.locator(".journey #warning")).to_contain_text("다른 창")
        expect(field(stale, "line")).to_have_value("해를 만나러 가자.")
        self.assertEqual(records(stale), latest)
        stale.tap("#reopen-book")
        stale.tap("#save-cancel")
        expect(field(stale, "line")).to_have_value("해를 만나러 가자.")
        stale.tap("#reopen-book")
        stale.tap("#rescue-changes")
        expect(stale.locator("#friend")).to_have_attribute("data-id", "2")
        ready(stale)
        saved = records(stale)
        self.assertEqual(saved["member:1"], latest["member:1"])
        self.assertEqual(saved["ink:1"], saved["ink:2"])
        self.assertEqual(saved["header"]["ids"], [0, 1, 2])
        mine(stale)
        branch(stale, 2).click()
        expect(stale.locator(".my-bubble")).to_have_text("해를 만나러 가자.")
        make(page, "read")
        branch(page, 2).click()
        expect(page.locator(".my-bubble")).to_have_text("구름에 올라타자.")

    def test_damaged_sibling_still_allows_reading_an_intact_story(self):
        page = self.page
        mine(page)
        field(page, "title").fill("밤하늘")
        append(page, "sky")
        field(page, "line").fill("별을 올려다봤어.")
        close_book(page)
        add_friend(page)
        damaged = records(page, "ink:2")
        page.reload()
        ready(page)
        expect(page.locator("#warning")).to_be_visible()
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        mine(page)
        check_page(page, 1, "read")
        expect(page.locator(".my-copy h3")).to_have_text("밤하늘")
        expect(page.locator('[data-make="edit"]')).to_have_count(0)
        branch(page, 2).click()
        expect(page.locator(".my-bubble")).to_have_text("별을 올려다봤어.")
        expect(page.locator('[data-make="edit"]')).to_have_count(0)
        close_book(page)
        self.assertEqual(records(page), damaged)

    def test_default_friends_conflicting_tale_can_be_kept_separately(self):
        page = self.page
        page.click("#album")
        page.click('[data-album="select"][data-id="0"]')
        ready(page)
        stale = self.other_tab()
        mine(page)
        mine(stale)
        field(page, "title").fill("먼저 저장한 귤이의 동화")
        ready(page)
        before = records(page)
        other_title = "다른 창에서 쓴 귤이의 동화"
        field(stale, "title").fill(other_title)
        field(stale, "line").fill("그림자를 찾으러 가자!")
        expect(stale.locator(".journey #warning")).to_contain_text("다른 창")
        stale.click("#reopen-book")
        expect(stale.locator("#save-cancel")).to_be_visible()
        stale.click("#save-cancel")
        expect(field(stale, "title")).to_have_value(other_title)
        self.assertEqual(records(stale), before)
        stale.click("#reopen-book")
        stale.click("#rescue-tale")
        expect(stale.locator("dialog.journey")).to_have_count(0)
        ready(stale)
        self.assertEqual(records(stale)["member:0"], before["member:0"])
        tools(stale)
        stale.click("#open-tales")
        shelf = stale.locator("dialog.tale-shelf[open]")
        saved = shelf.get_by_role("button", name=re.compile(other_title))
        saved.press("Enter")
        expect(stale.locator(".journey .my-copy h3")).to_have_text(other_title)
        expect(stale.locator(".journey .my-bubble")).to_have_text("그림자를 찾으러 가자!")
        self.assertEqual(records(stale)["member:0"], before["member:0"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
