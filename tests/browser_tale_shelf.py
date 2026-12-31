"""임시 Chromium에서 동화 책장과 친구첩 사이의 보관·복구 경계를 확인한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_handoff import guarded, pause_open
from browser_recovery import records, tools
from browser_release_review import ready, rename
from browser_tale import append, close_book, field, make, mine


def volumes(page, *, add_raw=()):
    # 앱이 이 임시 주소에서 책장을 만든 뒤에만 조회하거나 손상 시료를 추가한다.
    return page.evaluate(
        """async raw => {
            const db = await new Promise((resolve, reject) => {
                const request = indexedDB.open("ludus.toy.tales.v1");
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            try {
                const tx = db.transaction("volumes", raw.length ? "readwrite" : "readonly");
                const store = tx.objectStore("volumes");
                for (const record of raw) store.add(record);
                const keys = store.getAllKeys(), values = store.getAll();
                await new Promise((resolve, reject) => {
                    tx.oncomplete = resolve;
                    tx.onabort = () => reject(tx.error);
                });
                return Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]]));
            } finally {
                db.close();
            }
        }""",
        list(add_raw),
    )


def abort_next_write(page, operation):
    # 요청 성공과 트랜잭션 확정 사이에 한 번 취소한다. 친구첩 DB는 건드리지 않는다.
    page.evaluate(
        """operation => {
            const proto = IDBObjectStore.prototype;
            const original = proto[operation];
            proto[operation] = function (...args) {
                const request = original.apply(this, args);
                if (this.transaction.db.name === "ludus.toy.tales.v1") {
                    proto[operation] = original;
                    request.addEventListener("success", () => this.transaction.abort());
                }
                return request;
            };
        }""",
        operation,
    )


def shelf(page):
    return page.locator("dialog.tale-shelf[open]")


def books(page):
    return shelf(page).locator("[data-volume]")


def open_shelf(page):
    tools(page)
    page.click("#open-tales")
    expect(shelf(page)).to_be_visible()


def archive(page, title):
    field(page, "title").fill(title)
    make(page, "read")
    ready(page)
    expect(page.locator('[data-make="new"]')).to_have_count(0)
    make(page, "archive")
    expect(page.locator('[data-make="new"]')).to_be_visible()


def request_remove(page):
    shelf(page).locator(".shelf-remove").click()
    expect(shelf(page).locator('[data-shelf="cancel"]')).to_be_focused()


def confirm_remove(page):
    shelf(page).locator('[data-shelf="remove"]').click()


class ShelfReview(unittest.TestCase):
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
        page.click("#draw")
        page.locator(".paint-board").focus()
        for key in ("Space", "Shift+ArrowUp", "Shift+ArrowRight", "Space"):
            page.keyboard.press(key)
        page.click('[data-paint="save"]')
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        ready(page)
        self.page = page

    def other_tab(self):
        tab = self.page.context.new_page()
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        tab.goto(self.page.url)
        ready(tab)
        return tab

    def test_archive_in_flight_warns_and_failed_close_keeps_a_retry_button(self):
        page = self.page
        mine(page)
        field(page, "title").fill("조금 느린 달빛")
        make(page, "read")
        ready(page)
        before = records(page)
        pause_open(page, "ludus.toy.tales.v1")
        abort_next_write(page, "add")
        make(page, "archive")
        page.wait_for_function("typeof window.resumeOpen === 'function'")
        self.assertTrue(guarded(page))
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_attribute("aria-busy", "true")
        page.evaluate("window.resumeOpen()")
        expect(page.locator(".my-storage [role=status]")).to_contain_text("못했어")
        expect(page.locator("[data-make=archive]")).to_be_focused()
        self.assertEqual(records(page), before)
        self.assertEqual(volumes(page), {})
        self.assertFalse(guarded(page))
        page.keyboard.press("Enter")
        expect(page.locator("[data-make=new]")).to_be_visible()
        self.assertEqual(len(volumes(page)), 1)
        close_book(page)

    def test_another_tap_on_the_archive_position_does_not_clear_the_story(self):
        page = self.page
        for width, height in ((390, 844), (1366, 900), (320, 480), (568, 320)):
            with self.subTest(width=width):
                page.set_viewport_size(dict(width=width, height=height))
                page.reload()
                ready(page)
                mine(page)
                if page.locator("[data-make=edit]").is_visible():
                    make(page, "edit")
                title = f"남겨 둬 {width}"
                field(page, "title").fill(title)
                make(page, "read")
                ready(page)
                before = records(page)
                button = page.locator("[data-make=archive]")
                button.scroll_into_view_if_needed()
                bounds = button.bounding_box()
                x = bounds["x"] + bounds["width"] / 2
                y = bounds["y"] + bounds["height"] / 2
                page.touchscreen.tap(x, y)
                expect(page.locator("[data-make=new]")).to_be_visible()
                page.touchscreen.tap(x, y)
                expect(page.locator(".my-copy h3")).to_have_text(title)
                expect(page.locator("[data-make=new]")).to_be_visible()
                expect(shelf(page)).to_have_count(0)
                ready(page)
                self.assertEqual(records(page), before)
                close_book(page)
        self.assertEqual(len(volumes(page)), 4)

    def test_retry_in_another_tab_or_after_reload_keeps_one_latest_copy(self):
        page = self.page
        mine(page)
        field(page, "line").fill("다시 돌아온 햇님")
        make(page, "read")
        ready(page)
        before = records(page)
        other = self.other_tab()
        mine(other)
        pause_open(page, "ludus.toy.tales.v1")
        make(page, "archive")
        page.wait_for_function("typeof window.resumeOpen === 'function'")
        make(other, "archive")
        expect(other.locator("[data-make=new]")).to_be_visible()
        original = volumes(other)
        self.assertEqual(len(original), 1)
        page.evaluate("window.resumeOpen()")
        expect(page.locator(".my-storage small")).to_contain_text("한 권")
        self.assertEqual(volumes(page), original)
        page.reload()
        ready(page)
        mine(page)
        make(page, "archive")
        expect(page.locator(".my-storage small")).to_contain_text("한 권")
        self.assertEqual(volumes(page), original)
        self.assertEqual(records(page), before)
        make(page, "new")
        expect(field(page, "line")).to_have_value("")
        ready(page)
        self.assertEqual(volumes(page), original)

    def test_renaming_the_hero_requires_a_new_snapshot_even_with_the_same_text(self):
        page = self.page
        page.click("#journey")
        rename(page, "달빛")
        page.click("#journey-tab-mine")
        archive(page, "구름 타기")
        page.click("#journey-tab-picture")
        rename(page, "빗방울")
        page.click("#journey-tab-mine")
        expect(page.locator("[data-make=new]")).to_have_count(0)
        make(page, "archive")
        expect(page.locator("[data-make=new]")).to_be_visible()
        self.assertEqual([json.loads(value)["name"] for value in volumes(page).values()],
                         ["달빛", "빗방울"])

    def test_removed_archive_no_longer_allows_resetting_the_last_copy(self):
        page = self.page
        mine(page)
        field(page, "line").fill("남겨 둘 유일한 원고")
        archive(page, "한 권뿐인 책")
        before = records(page)
        other = self.other_tab()
        open_shelf(other)
        books(other).click()
        request_remove(other)
        confirm_remove(other)
        expect(shelf(other).locator(".shelf-list")).to_contain_text("책장에 꽂기")
        self.assertEqual(volumes(other), {})
        new = page.locator('[data-make="new"]')
        if new.is_visible():
            new.click()
        # 보관본이 사라진 뒤에는 다시 보관하거나 기존 원고를 이어서 편집해야 한다.
        expect(page.locator('[data-make="archive"]')).to_be_visible()
        ready(page)
        self.assertEqual(records(page)["member:1"], before["member:1"])
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-bubble")).to_have_text("남겨 둘 유일한 원고")

    def test_damage_in_the_album_does_not_hide_intact_archives(self):
        page = self.page
        mine(page)
        archive(page, "나비의 꿈")
        closed = volumes(page)
        close_book(page)
        damaged = records(page, "ink:1")
        page.reload()
        ready(page)
        expect(page.locator("#warning")).to_be_visible()
        page.click("#guide")
        summary = page.locator("#owner-tools summary")
        if summary.is_visible():
            summary.click()
        page.click("#open-tales")
        books(page).click()
        expect(shelf(page).locator(".my-copy h3")).to_have_text("나비의 꿈")
        self.assertEqual(volumes(page), closed)
        self.assertEqual(records(page), damaged)

    def test_saved_edition_keeps_its_own_growth_ink_and_branches_after_restart(self):
        page = self.page
        for care in ("snack", "hug"):
            page.click("#care")
            page.click(f'[data-care="{care}"]')
            ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-stage", "1")
        page.click("#journey")
        rename(page, "반달")
        page.click("#journey-tab-story")
        page.click('[data-choice="4"]')
        page.click('[data-choice="12"]')
        page.click("#journey-tab-mine")
        field(page, "line").fill("우리 둘의 첫 여행")
        for place, ending in (("leaf", "배에 탔어"), ("sky", "구름 위야")):
            append(page, place)
            field(page, "line").fill(ending)
            make(page, "up")
        archive(page, "반달의 <배> 여행")
        original = records(page)
        portrait = page.locator("#journey-panel .my-actor span").inner_html()
        snapshot = volumes(page)
        (raw,) = snapshot.values()
        edition = json.loads(raw)
        member = json.loads(original["member:1"])
        self.assertEqual(member["progress"]["story"]["choices"], [4, 12])
        self.assertNotIn("progress", edition)
        self.assertEqual(edition["ink"], json.loads(original["ink:1"]))
        for key in ["name", "dance", "care", "tale"]:
            self.assertEqual(edition[key], member[key])

        make(page, "new")
        expect(field(page, "title")).to_have_value("")
        expect(page.locator(".my-way")).to_have_count(0)
        field(page, "title").fill("두 번째 여행")
        page.click("#journey-tab-picture")
        rename(page, "보름달")
        close_book(page)
        for care in ("play", "hug", "snack"):
            page.click("#care")
            page.click(f'[data-care="{care}"]')
            ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-stage", "2")
        page.click("#album")
        page.click('[data-album="edit"][data-id="1"]')
        page.locator(".paint-board").press("Enter")
        page.click('[data-paint="save"]')
        ready(page)
        changed = records(page)
        self.assertNotEqual(changed["ink:1"], original["ink:1"])
        self.assertEqual(json.loads(changed["member:1"])["tale"]["title"], "두 번째 여행")
        page.reload()
        ready(page)
        open_shelf(page)
        expect(books(page)).to_contain_text("반달의 <배> 여행")
        expect(books(page).locator("small")).to_contain_text("반달")
        books(page).click()
        box = shelf(page)
        expect(box.locator('.my-copy [data-make="edit"]')).to_have_count(0)
        expect(box.locator(".my-bubble")).to_have_text("우리 둘의 첫 여행")
        self.assertEqual(box.locator(".my-actor span").inner_html(), portrait)
        box.locator('[data-to="3"]').click()
        expect(box.locator(".my-bubble")).to_have_text("구름 위야")
        box.locator('[data-make="up"]').click()
        box.locator('[data-to="2"]').click()
        expect(box.locator(".my-bubble")).to_have_text("배에 탔어")
        self.assertEqual(volumes(page), snapshot)
        self.assertEqual(records(page), changed)

    def test_five_per_page_keyboard_navigation_and_last_page_removal(self):
        page = self.page
        mine(page)
        for number in range(1, 7):
            if number > 1:
                make(page, "new")
            archive(page, f"{number}번째 여행")
        page.set_viewport_size({"width": 320, "height": 568})
        make(page, "shelf")
        box = shelf(page)
        titles = books(page).locator("b")
        newest = [f"{i}번째 여행" for i in [6, 5, 4, 3, 2]]
        expect(titles).to_have_text(newest)
        expect(books(page).first).to_be_focused()
        self.assertTrue(box.evaluate("d => d.scrollWidth <= d.clientWidth + 1"))
        forward = box.get_by_role("button", name=re.compile("다음 장"))
        back = box.get_by_role("button", name=re.compile("앞 장"))
        expect(back).to_be_disabled()
        forward.press("Enter")
        expect(titles).to_have_text(["1번째 여행"])
        expect(forward).to_be_disabled()
        back.press("Enter")
        expect(titles).to_have_text(newest)
        books(page).last.press("Enter")
        expect(box.locator(".my-copy h3")).to_have_text("2번째 여행")
        page.keyboard.press("Escape")
        expect(books(page).last).to_be_focused()
        page.set_viewport_size({"width": 568, "height": 320})
        forward.tap()
        expect(titles).to_have_text(["1번째 여행"])
        books(page).tap()
        request_remove(page)
        confirm_remove(page)
        expect(titles).to_have_text(newest)
        expect(box.locator("nav")).to_have_count(0)
        self.assertEqual(len(volumes(page)), 5)
        page.keyboard.press("Escape")
        expect(box).to_have_count(0)
        expect(page.locator("#journey-panel .my-copy h3")).to_have_text("6번째 여행")

    def test_aborted_archive_and_removal_can_retry_without_duplicates(self):
        page = self.page
        mine(page)
        field(page, "title").fill("지켜 줄 책")
        make(page, "read")
        ready(page)
        original = records(page)
        abort_next_write(page, "add")
        make(page, "archive")
        expect(page.locator(".my-storage [role=status]")).to_contain_text("못했어")
        expect(page.locator('[data-make="new"]')).to_have_count(0)
        self.assertEqual(volumes(page), {})
        self.assertEqual(records(page), original)
        make(page, "archive")
        expect(page.locator('[data-make="new"]')).to_be_visible()
        saved = volumes(page)
        self.assertEqual(len(saved), 1)
        make(page, "shelf")
        books(page).click()
        request_remove(page)
        abort_next_write(page, "delete")
        confirm_remove(page)
        expect(shelf(page).locator('[role="alert"]')).to_contain_text("못했어")
        self.assertEqual(volumes(page), saved)
        confirm_remove(page)
        expect(shelf(page).locator(".shelf-list")).to_contain_text("책장에 꽂기")
        self.assertEqual(volumes(page), {})
        self.assertEqual(records(page), original)

    def test_cancelling_and_repeating_a_deletion_cannot_remove_the_next_book(self):
        page = self.page
        mine(page)
        archive(page, "남겨 둘 책")
        kept = volumes(page)
        make(page, "new")
        archive(page, "뺄 책")
        close_book(page)
        both = volumes(page)
        original = records(page)
        stale = self.other_tab()
        for tab in (page, stale):
            open_shelf(tab)
            books(tab).first.click()
            expect(shelf(tab).locator(".my-copy h3")).to_have_text("뺄 책")
            request_remove(tab)
        page.keyboard.press("Escape")
        expect(shelf(page).locator(".my-copy h3")).to_have_text("뺄 책")
        self.assertEqual(volumes(page), both)
        request_remove(page)
        shelf(page).locator('[data-shelf="cancel"]').click()
        self.assertEqual(volumes(page), both)
        request_remove(page)
        confirm_remove(page)
        expect(books(page)).to_have_count(1)
        self.assertEqual(volumes(page), kept)
        confirm_remove(stale)
        expect(shelf(stale).locator('[role="alert"]')).to_contain_text("다른 창")
        self.assertEqual(volumes(stale), kept)
        self.assertEqual(records(stale), original)
        shelf(stale).locator('[data-shelf="list"]').click()
        expect(books(stale)).to_have_count(1)
        expect(books(stale)).to_contain_text("남겨 둘 책")

    def test_damaged_and_unknown_editions_remain_untouched(self):
        page = self.page
        mine(page)
        archive(page, "지금 읽을 수 있는 책")
        close_book(page)
        (raw,) = volumes(page).values()
        future = json.loads(raw)
        future["tale"]["version"] = 2
        future["tale"]["title"] = "아직 읽을 수 없는 책"
        extra = ['{"tale":', json.dumps(future, ensure_ascii=False)]
        all_records = volumes(page, add_raw=extra)
        open_shelf(page)
        box = shelf(page)
        expect(books(page)).to_have_count(1)
        expect(box.locator(".shelf-list p")).to_have_count(2)
        expect(books(page)).to_contain_text("지금 읽을 수 있는 책")
        self.assertEqual(volumes(page), all_records)
        books(page).click()
        request_remove(page)
        confirm_remove(page)
        expect(box.locator(".shelf-list p")).to_have_count(2)
        expect(books(page)).to_have_count(0)
        self.assertEqual(list(volumes(page).values()), extra)

    def test_neither_kind_of_guest_can_access_the_owners_archived_books(self):
        page = self.page
        mine(page)
        archive(page, "나만 볼 예전 동화")
        make(page, "new")
        field(page, "title").fill("함께 볼 새 동화")
        close_book(page)
        owner = records(page)
        saved = volumes(page)
        for lending in ("#lend", "#lend-tale"):
            tools(page)
            page.click(lending)
            if lending == "#lend-tale":
                expect(page.locator(".my-copy h3")).to_have_text("함께 볼 새 동화")
            else:
                page.click("#journey")
                expect(page.locator("#journey-tab-mine")).to_have_count(0)
            expect(page.locator(".my-storage")).to_have_count(0)
            expect(page.locator("body")).not_to_contain_text("나만 볼 예전 동화")
            close_book(page)
            page.click("#guide")
            expect(page.locator("#open-tales")).to_be_hidden()
            expect(page.locator("#owner-tools")).to_be_hidden()
            page.keyboard.press("Escape")
            page.click("#return-owner")
            page.click("#owner-book")
            expect(page.locator("#visitor")).to_be_hidden()
            ready(page)
            self.assertEqual(records(page), owner)
            self.assertEqual(volumes(page), saved)


if __name__ == "__main__":
    unittest.main(verbosity=2)
