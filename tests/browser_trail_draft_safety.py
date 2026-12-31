"""내 길 편집의 임시 보관 실패, 저장 재시도와 알 수 없는 판본 보존을 확인한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records
from browser_release_review import full_album, ready, seed_local


DRAFT_PREFIX = "ludus.toy.trail.draft.v1:1:"


def open_path(page):
    page.click("#journey")
    page.click("#journey-tab-path")
    page.click('.journey [data-do="custom"]')
    maker = page.locator(".trail-maker[open]")
    expect(maker).to_be_visible()
    return maker


def set_goal(maker, cell=2):
    maker.locator(f'.tm-cell[data-cell="{cell}"]').click()


def edit_dialog(page, maker):
    maker.locator('[data-tm="close"]').click()
    expect(maker.locator(".tm-confirm")).to_be_visible()


class TrailDraftSafety(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        data = json.loads(full_album())
        data["friends"] = data["friends"][:4]
        data["active"] = 1
        seed_local(page, "ludus.toy.v2", json.dumps(data, ensure_ascii=False))
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def test_database_failure_keeps_a_tab_draft_then_explicit_retry_clears_it(self):
        page = self.open()
        maker = open_path(page)
        set_goal(maker)
        fail_once(page)
        maker.locator('[data-tm="save"]').click()
        expect(maker.locator(".tm-save-error")).to_be_visible()
        expect(maker.locator('[data-tm="save"]')).to_be_enabled()
        expect(maker.locator('[data-tm="challenge"]')).to_be_disabled()
        ready(page)

        edit_dialog(page, maker)
        later = maker.locator('[data-confirm="later"]')
        expect(later).to_be_visible()
        later.click()
        expect(maker).to_have_count(0)
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_count(0)

        maker = open_path(page)
        expect(maker.locator(".tm-draft-choice")).to_be_visible()
        maker.locator('[data-draft="resume"]').click()
        expect(maker.locator(".tm-draft-choice")).to_have_count(0)
        expect(maker.locator('.tm-cell[data-cell="2"]')).to_have_class(re.compile(r"\btm-goal\b"))
        maker.locator('[data-tm="save"]').click()
        expect(maker.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
        expect(maker.locator(".tm-draft-status")).to_have_text("")
        expect(maker.locator('[data-tm="challenge"]')).to_be_enabled()
        ready(page)
        self.assertEqual(json.loads(records(page)["member:1"])["trail"]["goal"], 2)
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", DRAFT_PREFIX))

    def test_blocked_session_storage_hides_later_until_a_successful_retry(self):
        page = self.open()
        maker = open_path(page)
        page.evaluate("""() => {
            window.__sessionSetItem = Storage.prototype.setItem;
            const original = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (this === window.sessionStorage) throw new DOMException('quota', 'QuotaExceededError');
                return original.call(this, key, value);
            };
        }""")
        set_goal(maker)
        expect(maker.locator(".tm-draft-status")).to_contain_text("이 탭에 길을 남기지 못했어")
        edit_dialog(page, maker)
        expect(maker.locator('[data-confirm="later"]')).to_be_hidden()
        expect(maker.locator(".tm-confirm-card p").first).to_contain_text("사라져")
        maker.locator('[data-confirm="stay"]').click()

        page.evaluate("""() => {
            Storage.prototype.setItem = window.__sessionSetItem;
            delete window.__sessionSetItem;
        }""")
        fail_once(page)
        maker.locator('[data-tm="save"]').click()
        expect(maker.locator(".tm-save-error")).to_be_visible()
        expect(maker.locator('[data-tm="save"]')).to_be_enabled()
        expect(maker.locator(".tm-draft-status")).to_have_text("")
        maker.locator('[data-tm="save"]').click()
        expect(maker.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
        expect(maker.locator(".tm-save-error")).to_be_hidden()
        expect(maker.locator(".tm-draft-status")).to_have_text("")
        expect(maker.locator('[data-tm="challenge"]')).to_be_enabled()
        ready(page)
        data = records(page)
        self.assertEqual(json.loads(data["member:1"])["trail"]["goal"], 2)
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", DRAFT_PREFIX))

    def test_damaged_and_future_drafts_are_kept_byte_for_byte_through_save(self):
        future = json.dumps({
            "version": 2, "id": 1, "origin": "", "base": None,
            "board": {"version": 1, "goal": 2, "rocks": [1, 3]},
        }, separators=(",", ":"))
        for raw in ("{broken", future):
            with self.subTest(raw=raw):
                page = self.open()
                page.evaluate("([key, value]) => sessionStorage.setItem(key, value)", [DRAFT_PREFIX, raw])
                maker = open_path(page)
                expect(maker.locator(".tm-draft-status")).to_contain_text("읽지 못해 임시 저장을 멈췄어")
                set_goal(maker)
                expect(maker.locator(".tm-draft-status")).to_contain_text("읽지 못해 임시 저장을 멈췄어")
                self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", DRAFT_PREFIX), raw)

                edit_dialog(page, maker)
                expect(maker.locator('[data-confirm="later"]')).to_be_hidden()
                maker.locator('[data-confirm="stay"]').click()
                maker.locator('[data-tm="save"]').click()
                expect(maker.locator('.tm-save-status[data-saved="true"]')).to_be_visible()
                expect(maker.locator(".tm-draft-status")).to_contain_text("읽지 못해 임시 저장을 멈췄어")
                ready(page)
                data = records(page)
                self.assertEqual(json.loads(data["member:1"])["trail"]["goal"], 2)
                self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", DRAFT_PREFIX), raw)


if __name__ == "__main__":
    unittest.main(verbosity=2)
