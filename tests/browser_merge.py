"""임시 Chromium에서 두세 창의 명시적 합치기와 원본 보호를 확인한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_handoff import guarded
from browser_recovery import fail_once, records, remove, tools
from browser_release_review import add_friend, full_album, ready, rename, seed_local
from browser_tale import close_book, field, make, mine
from browser_toy_edges import add_line


def member(data, slot=1):
    return json.loads(data[f"member:{slot}"])


def name_friend(page, name):
    page.click("#journey")
    rename(page, name)
    close_book(page)


def write_tale(page, title):
    mine(page)
    field(page, "title").fill(title)
    ready(page)


def conflict(page, *, available=True):
    ready(page)
    expect(page.locator("#warning")).to_contain_text("다른 창")
    page.click("#reopen-book")
    expect(page.locator("#save-dialog")).to_be_visible()
    action = page.locator("#merge-changes")
    if available:
        expect(action).to_be_visible()
        expect(action).to_be_enabled()
    else:
        expect(action).to_be_hidden()


def merge(page):
    with page.expect_navigation():
        page.click("#merge-changes")
    ready(page)
    expect(page.locator("#warning")).to_be_hidden()
    expect(page.locator("#save-dialog")).to_be_hidden()
    return records(page)


def pause_merge_write(page):
    # 합치기의 첫 연결은 최신판 읽기, 두 번째 연결은 저장이다.
    # 다른 탭에서 새 판본을 확정할 수 있게 쓰기 트랜잭션 직전에만 잠깐 멈춘다.
    page.evaluate("""() => {
        const open = IDBFactory.prototype.open;
        let count = 0;
        IDBFactory.prototype.open = function (name, ...args) {
            const request = open.call(this, name, ...args);
            if (name === "ludus.toy.v2.books" && ++count === 2) {
                IDBFactory.prototype.open = open;
                request.addEventListener("success", event => {
                    event.stopImmediatePropagation();
                    window.resumeMerge = () => {
                        delete window.resumeMerge;
                        request.onsuccess.call(request, event);
                    };
                }, {once: true});
            }
            return request;
        };
    }""")


class MergeReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, full=False, via_ui=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if not via_ui:
            data = json.loads(full_album())
            if not full:
                data["friends"] = data["friends"][:3]
                data["active"] = 1
            seed_local(page, "ludus.toy.v2", json.dumps(data, ensure_ascii=False))
        page.goto(page.url + "toy/")
        ready(page)
        if via_ui:
            add_friend(page)
        return page, self.tab(page)

    def tab(self, page):
        errors = []
        tab = page.context.new_page()
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        tab.goto(page.url)
        ready(tab)
        return tab

    def assert_rejected(self, stale, latest):
        expect(stale.locator("#save-dialog")).to_be_visible()
        expect(stale.locator("#merge-changes")).to_be_enabled()
        expect(stale.locator("#save-feedback")).to_have_text(re.compile(r"\S"))
        expect(stale.locator("#merge-changes")).to_be_focused()
        self.assertEqual(records(stale), latest)
        self.assertTrue(guarded(stale))

    def assert_only_field_changed(self, latest, saved, slot, field):
        before, after = member(latest, slot), member(saved, slot)
        self.assertNotEqual(before.pop(field, None), after.pop(field, None))
        self.assertEqual(after, before)
        skip = {"header", f"member:{slot}"}
        self.assertEqual({k: v for k, v in saved.items() if k not in skip},
                         {k: v for k, v in latest.items() if k not in skip})
        self.assertNotEqual(saved["header"]["revision"], latest["header"]["revision"])
        self.assertEqual({**saved["header"], "revision": None},
                         {**latest["header"], "revision": None})

    def test_full_album_keeps_the_other_drawing_room_positions_and_active_friend(self):
        page, stale = self.open(full=True)
        before = records(page)
        page.click("#album")
        page.click('[data-album="edit"][data-id="99"]')
        add_line(page)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "99")
        ready(page)
        page.locator("#friend").press("ArrowRight")
        page.click("#turn")
        expect(page.locator("#stage")).to_have_attribute("data-room", "garden")
        ready(page)
        latest = records(page)
        self.assertNotEqual(before["ink:99"], latest["ink:99"])
        self.assertEqual(latest["header"]["active"], 99)
        self.assertNotEqual(member(before, 100)["position"], member(latest, 100)["position"])
        name_friend(stale, "마지막별")
        conflict(stale)
        stale.click("#save-cancel")
        self.assertEqual(records(stale), latest)
        conflict(stale)
        saved = merge(stale)
        self.assert_only_field_changed(latest, saved, 100, "name")
        self.assertEqual(member(saved, 100)["name"], "마지막별")
        self.assertEqual(saved["header"]["ids"], list(range(101)))
        expect(stale.locator("#friend")).to_have_attribute("data-id", "99")
        expect(stale.locator("#stage")).to_have_attribute("data-room", "garden")

    def test_name_and_tale_with_companion_are_combined_on_the_same_friend(self):
        page, stale = self.open()
        name_friend(page, "달조각")
        latest = records(page)
        write_tale(stale, "구름 산책")
        field(stale, "line").fill("달빛 아래 같이 걷자.")
        make(stale, "cast")
        stale.click('.companion-picker [data-album="select"][data-id="2"]')
        make(stale, "meet")
        conflict(stale)
        self.assertEqual(records(page), latest)
        saved = merge(stale)
        self.assertEqual(member(saved)["name"], "달조각")
        self.assertEqual(member(saved)["tale"]["title"], "구름 산책")
        self.assertEqual(saved["companion:1"], latest["ink:2"])
        self.assertEqual(saved["header"]["companionIds"], [1])
        for key in ("ink:1", "ink:2", "member:2"):
            self.assertEqual(saved[key], latest[key])
        mine(stale)
        expect(stale.locator(".my-bubble")).to_have_text("달빛 아래 같이 걷자.")
        expect(stale.locator('[data-duet="meet"] .cast-drawing')).to_be_visible()

    def test_two_illustrators_keep_both_drawings_and_clear_only_the_saved_draft(self):
        page, stale = self.open()
        before = records(page)
        page.click("#album")
        page.click('[data-album="edit"][data-id="2"]')
        add_line(page)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        ready(page)
        latest = records(page)
        self.assertNotEqual(latest["ink:2"], before["ink:2"])
        stale.click("#album")
        stale.click('[data-album="edit"][data-id="1"]')
        add_line(stale)
        stale.click('[data-paint="save"]')
        expect(stale.locator("#merge-changes")).to_be_visible()
        draft = "sessionStorage.getItem('ludus.toy.paint.draft.v1:friend:1')"
        self.assertIsNotNone(stale.evaluate(draft))
        self.assertEqual(records(stale), latest)
        saved = merge(stale)
        self.assertIsNone(stale.evaluate(draft))
        self.assertNotEqual(saved["ink:1"], before["ink:1"])
        self.assertEqual(json.loads(saved["ink:1"])[0], json.loads(before["ink:1"])[0])
        self.assertEqual(len(json.loads(saved["ink:1"])), 2)
        self.assertEqual(saved["ink:2"], latest["ink:2"])
        self.assertEqual(saved["header"]["active"], 2)
        self.assertEqual(saved["header"]["ids"], [0, 1, 2])
        self.assertEqual(saved["header"]["origins"], latest["header"]["origins"])

    def test_keyboard_dance_joins_the_new_name_without_moving_the_friend(self):
        page, stale = self.open()
        name_friend(page, "단풍이")
        latest = records(page)
        stale.locator("#friend").press("Shift+Enter")
        stale.keyboard.press("ArrowRight")
        stale.keyboard.press("ArrowUp")
        stale.click('[data-step="repeat"]')
        stale.click('[data-step="play"]')
        stale.click("#keep")
        conflict(stale)
        saved = merge(stale)
        self.assert_only_field_changed(latest, saved, 1, "dance")
        self.assertEqual(member(saved)["dance"][-3:-1], [16000, -16000])
        self.assertEqual(member(saved)["name"], "단풍이")

    def test_a_conflicting_name_does_not_partly_merge_an_unrelated_tale(self):
        page, stale = self.open()
        name_friend(page, "첫째창")
        latest = records(page)
        stale.click("#journey")
        rename(stale, "둘째창")
        stale.click("#journey-tab-mine")
        field(stale, "title").fill("이 창에 남은 이야기")
        conflict(stale)
        stale.click("#merge-changes")
        self.assert_rejected(stale, latest)
        stale.click("#save-cancel")
        expect(field(stale, "title")).to_have_value("이 창에 남은 이야기")
        stale.click("#journey-tab-picture")
        expect(stale.locator(".journey h2")).to_contain_text("둘째창")
        self.assertEqual(records(page), latest)

    def test_same_drawing_and_number_still_do_not_identify_a_reused_slot(self):
        page, stale = self.open(via_ui=True)
        original = records(page)
        remove(page, 1)
        add_friend(page)
        latest = records(page)
        self.assertEqual(latest["ink:1"], original["ink:1"])
        self.assertNotEqual(latest["header"]["origins"][1], original["header"]["origins"][1])
        self.assertIn("last-removed", latest)
        name_friend(stale, "예전친구")
        conflict(stale)
        stale.click("#merge-changes")
        self.assert_rejected(stale, latest)

    def test_a_changed_hero_drawing_blocks_stale_tale_even_in_the_same_slot(self):
        page, stale = self.open()
        original = records(page)
        page.click("#album")
        page.click('[data-album="edit"][data-id="1"]')
        add_line(page)
        page.click('[data-paint="save"]')
        expect(page.locator(".toy-paint")).to_have_count(0)
        ready(page)
        latest = records(page)
        self.assertNotEqual(latest["ink:1"], original["ink:1"])
        self.assertEqual(latest["header"]["origins"], original["header"]["origins"])
        write_tale(stale, "주인공을 지켜 줘")
        conflict(stale)
        stale.click("#merge-changes")
        self.assert_rejected(stale, latest)

    def test_aborted_merge_keeps_the_deleted_friend_and_retries_without_a_copy(self):
        page, stale = self.open()
        original = records(page)
        remove(page, 2)
        latest = records(page)
        self.assertIn("last-removed", latest)
        write_tale(stale, "별이 되돌아온 날")
        conflict(stale)
        fail_once(stale)
        stale.click("#merge-changes")
        self.assert_rejected(stale, latest)
        saved = merge(stale)
        self.assert_only_field_changed(latest, saved, 1, "tale")
        self.assertEqual(member(saved)["tale"]["title"], "별이 되돌아온 날")
        self.assertEqual(saved["last-removed"], latest["last-removed"])
        tools(stale)
        stale.click("#restore-last")
        expect(stale.locator("#merge-changes")).to_be_hidden()
        stale.click("#restore-confirm")
        expect(stale.locator("#friend")).to_have_attribute("data-id", "2")
        ready(stale)
        restored = records(stale)
        self.assertEqual(restored["ink:2"], original["ink:2"])
        self.assertEqual(restored["member:1"], saved["member:1"])
        self.assertNotIn("last-removed", restored)

    def test_third_writer_between_read_and_commit_is_not_overwritten(self):
        page, stale = self.open()
        name_friend(page, "새벽별")
        third = self.tab(page)
        write_tale(stale, "세 창의 노래")
        conflict(stale)
        pause_merge_write(stale)
        stale.click("#merge-changes")
        stale.wait_for_function("typeof resumeMerge === 'function'")
        expect(stale.locator("#merge-changes")).to_be_disabled()
        expect(stale.locator("#discard-changes")).to_be_disabled()
        stale.keyboard.press("Escape")
        expect(stale.locator("#save-dialog")).to_be_visible()
        third.click("#care")
        third.click('[data-care="play"]')
        ready(third)
        latest = records(third)
        self.assertEqual(member(latest)["care"], ["snack", "hug", "play"])
        stale.evaluate("resumeMerge()")
        self.assert_rejected(stale, latest)
        saved = merge(stale)
        self.assert_only_field_changed(latest, saved, 1, "tale")
        self.assertEqual(member(saved)["name"], "새벽별")
        self.assertEqual(member(saved)["tale"]["title"], "세 창의 노래")

    def test_local_move_with_a_tale_does_not_offer_a_partial_merge(self):
        page, stale = self.open()
        name_friend(page, "새이름")
        latest = records(page)
        write_tale(stale, "저기까지 가자")
        close_book(stale)
        stale.locator("#friend").press("ArrowRight")
        conflict(stale, available=False)
        expect(stale.locator("#rescue-tale")).to_be_visible()
        self.assertEqual(records(page), latest)

    def test_adding_a_new_friend_does_not_offer_merge_into_an_occupied_slot(self):
        page, stale = self.open()
        add_friend(page)
        latest = records(page)
        stale.click("#draw")
        add_line(stale)
        stale.click('[data-paint="save"]')
        expect(stale.locator("#save-dialog")).to_be_visible()
        expect(stale.locator("#merge-changes")).to_be_hidden()
        expect(stale.locator("#rescue-changes")).to_be_visible()
        self.assertEqual(records(stale), latest)

    def test_room_turn_and_failed_removal_do_not_offer_merge(self):
        page, moving = self.open()
        removing = self.tab(page)
        name_friend(page, "달빛")
        latest = records(page)
        write_tale(moving, "정원으로")
        close_book(moving)
        moving.click("#turn")
        expect(moving.locator("#stage")).to_have_attribute("data-room", "garden")
        conflict(moving, available=False)
        remove(removing, 2)
        expect(removing.locator('[data-album="confirm"]')).to_have_text("다시 지우기")
        conflict(removing, available=False)
        self.assertEqual(records(page), latest)

    def test_guest_never_sees_merge_even_when_the_owner_continues_in_another_tab(self):
        page, guest = self.open()
        tools(guest)
        guest.click("#lend")
        expect(guest.locator("#visitor")).to_be_visible()
        name_friend(page, "주인창")
        latest = records(page)
        guest.click("#care")
        guest.click('[data-care="snack"]')
        guest.click("#guide")
        expect(guest.locator("#merge-changes")).to_be_hidden()
        expect(guest.locator("#reopen-book")).to_be_hidden()
        expect(guest.locator("#warning")).to_be_hidden()
        self.assertFalse(guarded(guest))
        self.assertEqual(records(guest), latest)


if __name__ == "__main__":
    unittest.main(verbosity=2)
