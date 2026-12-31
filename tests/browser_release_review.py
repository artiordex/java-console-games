"""독립된 임시 Chromium에서 저장 실패와 동시 편집 시 원본 보존을 확인한다.

학습 화면 검증을 마친 작업공간에서 python3 tests/browser_release_review.py 로 실행한다.
"""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page


def read_local(page, key):
    return page.evaluate("key => localStorage.getItem(key)", key)


def seed_local(page, key, value):
    page.evaluate("([key, value]) => localStorage.setItem(key, value)", [key, value])


def full_album():
    # v2의 정수 좌표와 고정 틱을 직접 만들어 실제 이전 저장본 복원 경로를 거친다.
    friends = []
    for slot in range(101):
        friend = {
            "id": slot,
            "ink": [["#4372b8", 500, [8200 + slot, 9600, 21400, 28000]]] if slot else [],
            "position": [18000 + slot % 5 * 19000, 33300],
            "dance": [0, 0, 0, slot * 10, 0, 0],
            "care": ["snack", "hug"] if slot else [],
        }
        if slot == 100:
            friend["name"] = "별조각"
        friends.append(friend)
    return json.dumps(
        {"version": 2, "room": "bedroom", "active": 100, "friends": friends},
        separators=(",", ":"),
    )


def ready(page):
    expect(page.locator("#album")).to_have_attribute("aria-busy", "false")


def add_friend(page):
    page.click("#draw")
    page.click('[data-paint="hamster"]')
    page.click('[data-paint="save"]')
    ready(page)


def rename(page, name):
    book = page.locator("dialog.journey[open]")
    book.locator('[data-do="rename"]').click()
    book.get_by_role("textbox", name="친구 이름").fill(name)
    book.locator('form [type="submit"]').click()
    ready(page)
    expect(book.locator("h2")).to_contain_text(name)


def read_midnight(page):
    page.get_by_role("button", name="0시 17분의 승강장 읽기").click()


class ReleaseReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def extra_tab(self, page):
        # 같은 임시 저장소만 공유한다. 보조 탭의 오류도 별도로 모은다.
        errors = []
        tab = page.context.new_page()
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.goto(page.url)
        return tab

    def test_retry_name_inside_modal_after_transaction_aborts(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.goto(page.url + "toy/")
        ready(page)
        add_friend(page)
        page.set_viewport_size({"width": 375, "height": 812})
        page.click("#journey")
        # 친구 정보 요청을 먼저 넣은 뒤 마지막 헤더 기록에서 한 번만 실패시킨다.
        # 모의 오류 직후 원래 함수를 복구하므로 재시도는 실제 앱의 정상 경로를 탄다.
        page.evaluate("""() => {
            const put = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function (value, key) {
                if (this.transaction.db.name === 'ludus.toy.v2.books' && key === 'header') {
                    IDBObjectStore.prototype.put = put;
                    throw new DOMException('합성 저장 한도', 'QuotaExceededError');
                }
                return put.apply(this, arguments);
            };
        }""")
        rename(page, "파란콩")
        warning = page.locator("dialog.journey[open] #warning")
        expect(warning).to_be_visible()
        expect(warning.locator("span")).to_contain_text("저장")
        retry = warning.get_by_role("button", name="다시 저장")
        expect(retry).to_be_enabled()
        observer = self.extra_tab(page)
        ready(observer)
        expect(observer.locator("#friend")).to_have_attribute("aria-label", "친구 1, 아기")
        retry.click()
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        page.keyboard.press("Escape")
        page.reload()
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("aria-label", "파란콩, 아기")

    def test_repeated_care_preserves_undo_and_other_tab(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.goto(page.url + "toy/")
        ready(page)
        add_friend(page)
        page.click("#care")
        page.click('[data-care="snack"]')
        ready(page)
        add_friend(page)
        page.click("#album")
        page.click('[data-album="remove"][data-id="2"]')
        page.click('[data-album="confirm"]')
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        expect(page.locator("#undo-remove")).to_be_visible()
        # 상태가 같은 돌봄을 해도 지운 친구를 되살릴 수 있어야 한다.
        page.click("#care")
        page.click('[data-care="snack"]')
        ready(page)
        expect(page.locator("#undo-remove")).to_be_visible()
        page.click("#undo-remove")
        ready(page)
        page.reload()
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        expect(page.locator('#pals [data-id="1"]')).to_be_visible()
        # 다른 창에서 현재 친구를 다시 선택해도 먼저 연 창의 실제 편집은 유효하다.
        other = self.extra_tab(page)
        ready(other)
        other.click("#album")
        other.click('[data-album="select"][data-id="2"]')
        ready(other)
        page.click("#journey")
        rename(page, "두번째")
        expect(page.locator("#warning")).to_be_hidden()
        other.reload()
        ready(other)
        expect(other.locator("#friend")).to_have_attribute("aria-label", "두번째, 아기")

    def test_last_slot_conflict_keeps_both_views_until_explicit_reopen(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        original = full_album()
        seed_local(page, "ludus.toy.v2", original)
        page.goto(page.url + "toy/")
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("aria-label", "별조각, 방울귀")
        expect(page.locator("#album")).to_contain_text("100/100")
        stale = self.extra_tab(page)
        ready(stale)
        stale.click("#journey")
        page.click("#journey")
        rename(page, "먼저")
        expect(page.locator("#warning")).to_be_hidden()
        rename(stale, "나중")
        warning = stale.locator("dialog.journey[open] #warning")
        expect(warning).to_be_visible()
        expect(warning).to_contain_text(re.compile("다른 (창|탭)"))
        expect(warning.locator("#retry-save")).to_be_hidden()
        expect(stale.locator(".journey h2")).to_contain_text("나중")
        page.reload()
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("aria-label", "먼저, 방울귀")
        stale.keyboard.press("Escape")
        expect(stale.locator("#friend")).to_have_attribute("aria-label", "나중, 방울귀")
        expect(stale.locator("#warning")).to_be_visible()
        stale.click("#warning #reopen-book")
        expect(stale.locator("dialog[open] #discard-changes")).to_be_visible()
        stale.keyboard.press("Escape")
        expect(stale.locator("#friend")).to_have_attribute("aria-label", "나중, 방울귀")
        expect(stale.locator("#warning")).to_be_visible()
        stale.click("#warning #reopen-book")
        stale.click("dialog[open] #discard-changes")
        expect(stale.locator("#friend")).to_have_attribute("aria-label", "먼저, 방울귀")
        ready(stale)
        expect(stale.locator("#warning")).to_be_hidden()
        expect(stale.locator("#album")).to_contain_text("100/100")
        self.assertEqual(read_local(stale, "ludus.toy.v2"), original)

    def test_author_never_overwrites_unrestorable_copy(self):
        key = "ludus:learning-v1:learning:edit:data"
        for case in ("손상된 자료", "기본 자료 변경"):
            with self.subTest(case=case), local_page(self.browser, "learning") as page:
                page.click('[data-act="choose"][data-i="2"]')
                expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
                saved = json.loads(read_local(page, key))
                saved["base"]["title"] = "이전 수업"
                saved["course"]["title"] = "직접 만든 수업"
                raw = json.dumps(saved) if case == "기본 자료 변경" else '{"course":'
                seed_local(page, key, raw)
                page.reload()
                page.click('[data-act="choose"][data-i="1"]')
                self.assertEqual(read_local(page, key), raw)
                expect(page.locator("#save-label")).not_to_contain_text("이 기기에 저장됨")
                page.click('[data-mode="learn"]')
                page.click('[data-act="answer"][data-i="0"]')
                expect(page.locator(".good")).to_contain_text("100점")
                self.assertEqual(read_local(page, key), raw)

    def test_book_keeps_original_legacy_log_even_after_bookmark(self):
        key = "ludus:books:2:reading:midnight"
        older = json.dumps({
            "version": "older",
            "route": [9, 23, 40],
            "bookmarks": [[9]],
            "endings": [[9, 23, 40]],
            "notes": {"40": "지난 판본의 뒷이야기"},
        })
        for raw in ('{"route":', older):
            with self.subTest(raw=raw), local_page(self.browser, "learning") as page:
                seed_local(page, key, raw)
                page.goto(page.url + "book/")
                read_midnight(page)
                expect(page.locator(".folio")).to_have_text("1쪽")
                self.assertEqual(read_local(page, key), raw)
                page.click('[data-to="9"]')
                page.click("#mark")
                page.click('[data-to="23"]')
                page.click('[data-to="40"]')
                expect(page.locator("blockquote")).to_have_count(0)
                self.assertEqual(read_local(page, key), raw)

    def test_stale_reader_cannot_erase_new_ending_note(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.goto(page.url + "book/")
        read_midnight(page)
        stale = self.extra_tab(page)
        read_midnight(stale)
        for number in (9, 23, 40):
            page.click(f'[data-to="{number}"]')
        page.click("#write")
        page.fill("#note", "다음 기차에서 다시 만나자")
        page.click("#keep")
        page.click("#mark")
        stale.click('[data-to="14"]')
        expect(stale.locator(".folio")).to_have_text("14쪽")
        page.reload()
        read_midnight(page)
        page.click("#trail")
        expect(page.locator(".paths h3").last).to_contain_text("1 / 4")
        page.locator(".paths [data-route]").filter(has_text="40쪽").last.click()
        expect(page.locator("blockquote")).to_have_text("다음 기차에서 다시 만나자")
        expect(page.locator("#mark")).to_have_attribute("aria-pressed", "true")


if __name__ == "__main__":
    unittest.main(verbosity=2)
