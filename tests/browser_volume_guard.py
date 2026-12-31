"""동화 대여 직전 원본 판본과 같은 탭의 방문 권한을 다시 확인한다."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records
from browser_release_review import ready
from browser_shelf_scale import manuscript
from browser_tale_shelf import books, shelf, volumes


DATABASE = "ludus.toy.tales.v1"
MARKER = "ludus.toy.visit.v1"


def mutate_volume(page, key, *, raw=None, remove=False):
    """별도 탭에서 같은 키를 지우거나 다른 원고로 바꾼다."""
    page.evaluate(
        """async ([database, key, raw, remove]) => {
            const db = await new Promise((resolve, reject) => {
                const request = indexedDB.open(database);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            try {
                const tx = db.transaction("volumes", "readwrite");
                const store = tx.objectStore("volumes");
                if (remove) store.delete(key);
                else store.put(raw, key);
                await new Promise((resolve, reject) => {
                    tx.oncomplete = resolve;
                    tx.onabort = () => reject(tx.error);
                });
            } finally {
                db.close();
            }
        }""",
        [DATABASE, key, raw, remove],
    )


def open_shelf_from_help(page):
    # 책장을 닫으면 안내 창은 남아 있으므로 바로가기를 다시 누른다.
    page.click("#open-tales")
    expect(shelf(page)).to_be_visible()


def ask_to_lend(page):
    expect(books(page)).to_have_count(1)
    books(page).first.click()
    shelf(page).locator('[data-shelf="lend"]').click()
    expect(shelf(page).locator('[data-shelf="confirm-lend"]')).to_be_visible()


def confirm_lend(page):
    shelf(page).locator('[data-shelf="confirm-lend"]').click()


def close_shelf(page):
    shelf(page).locator('[data-do="close"]').click()
    expect(shelf(page)).to_have_count(0)


class VolumeGuard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def test_lend_rechecks_volume_and_retries_after_session_permission_failure(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        page.goto(page.url + "toy/")
        ready(page)

        # 책장 DB를 앱 경로로 연 뒤, 검증 가능한 합성 판본 하나를 추가한다.
        page.click("#guide")
        if not page.locator("#owner-tools[open]").count():
            page.click("#owner-tools summary")
        page.click("#open-tales")
        expect(shelf(page)).to_be_visible()
        close_shelf(page)
        original_raw = manuscript(13)
        volumes(page, add_raw=[original_raw])
        initial_volumes = volumes(page)
        self.assertEqual(len(initial_volumes), 1)
        key = int(next(iter(initial_volumes)))
        original_raw = initial_volumes[str(key)]
        original_records = records(page)

        other = page.context.new_page()
        errors = []
        other.on("pageerror", lambda error: errors.append(str(error)))
        other.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        other.goto(page.url)
        ready(other)

        # 다른 창에서 원본을 제거한 경우, 확인 버튼은 그 판본을 빌려주지 않는다.
        open_shelf_from_help(page)
        ask_to_lend(page)
        mutate_volume(other, key, remove=True)
        confirm_lend(page)
        expect(shelf(page).locator("[role=status]")).to_contain_text("다른 창")
        expect(page.locator("#visitor")).to_be_hidden()
        self.assertFalse(page.url.endswith("#visit"))
        self.assertEqual(records(page), original_records)
        self.assertEqual(volumes(page), {})
        close_shelf(page)

        # 같은 번호에 다른 원문이 들어온 경우도 원래 확인 화면의 판본과 충돌한다.
        mutate_volume(other, key, raw=original_raw)
        open_shelf_from_help(page)
        ask_to_lend(page)
        replacement = manuscript(14)
        mutate_volume(other, key, raw=replacement)
        confirm_lend(page)
        expect(shelf(page).locator("[role=status]")).to_contain_text("다른 창")
        expect(page.locator("#visitor")).to_be_hidden()
        self.assertEqual(records(page), original_records)
        self.assertEqual(volumes(page), {str(key): replacement})
        close_shelf(page)

        # 권한 오류는 방문 상태를 만들지 않는다. 권한을 되돌리면 같은 확인을 재시도한다.
        mutate_volume(other, key, raw=original_raw)
        open_shelf_from_help(page)
        ask_to_lend(page)
        page.evaluate(
            """() => {
                const proto = Storage.prototype;
                const original = proto.setItem;
                window.allowVisitMarker = false;
                proto.setItem = function (key, value) {
                    if (this === sessionStorage && key === "ludus.toy.visit.v1" &&
                        !window.allowVisitMarker) {
                        throw new DOMException("합성 저장 권한 오류", "QuotaExceededError");
                    }
                    return original.apply(this, arguments);
                };
            }"""
        )
        confirm_lend(page)
        expect(page.locator("#lend-error")).to_be_visible()
        expect(shelf(page).locator("[role=status]")).to_contain_text("저장 상태")
        expect(page.locator("#visitor")).to_be_hidden()
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", MARKER))
        self.assertFalse(page.url.endswith("#visit"))
        self.assertEqual(records(page), original_records)
        self.assertEqual(volumes(page), {str(key): original_raw})

        page.evaluate("() => { window.allowVisitMarker = true; }")
        confirm_lend(page)
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#lend-error")).to_be_hidden()
        expect(page.locator("#open-tales")).to_be_hidden()
        expect(page.locator("#album")).to_be_hidden()
        expect(page.locator(".journey .my-copy")).to_have_attribute("data-view", "read")
        self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", MARKER), "1")
        self.assertEqual(records(page), original_records)
        self.assertEqual(volumes(page), {str(key): original_raw})
        self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
