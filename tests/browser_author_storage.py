"""제작실 저장 성공, 저장 실패 재시도와 두 탭 충돌에서 원문을 지키는지 확인한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page


KEY = "ludus:learning-v1:learning:edit:data"


def stored(page):
    return page.evaluate("key => localStorage.getItem(key)", KEY)


class AuthorStorageReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open_tab(self, page):
        errors = []
        tab = page.context.new_page()
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.goto(page.url)
        expect(tab.locator(".item.active")).to_be_visible()
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        return tab

    def test_normal_learning_saves_and_restores_attempts(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.click('[data-mode="learn"]')
        page.click('[data-act="choose"][data-i="1"]')
        page.click('[data-act="answer"][data-i="1"]')
        expect(page.locator(".bad")).to_contain_text("0점")
        page.click('[data-act="restart"]')
        page.click('[data-act="answer"][data-i="0"]')
        expect(page.locator(".good")).to_contain_text("100점")
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        data = json.loads(stored(page))
        self.assertEqual(len(data["progress"]["attempts"]), 2)
        page.reload()
        page.click('[data-mode="progress"]')
        expect(page.locator(".recent")).to_have_count(2)

    def test_stale_tab_cannot_replace_the_other_tabs_edit(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.click('[data-act="choose"][data-i="2"]')
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        initial = stored(page)
        stale = self.open_tab(page)
        stale.click('[data-act="choose"][data-i="1"]')
        expect(stale.locator("#save-label")).to_have_text("이 기기에 저장됨")
        winner = stored(page)
        self.assertNotEqual(winner, initial)
        expect(page.locator("#save-label")).to_contain_text("다른 탭에서 변경됨")

        page.on("dialog", lambda dialog: dialog.accept())
        page.click('[data-act="choose"][data-i="0"]')
        self.assertEqual(stored(page), winner)
        expect(page.locator("#save-label")).to_contain_text("새로고침해 최신본 열기")
        page.reload()
        expect(page.locator(".item.active")).to_have_attribute("data-i", "1")
        self.assertEqual(stored(page), winner)

    def test_write_failure_keeps_previous_copy_then_retries(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.click('[data-act="choose"][data-i="2"]')
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        original = stored(page)
        self.assertEqual(json.loads(original)["selected"], 2)
        page.evaluate(
            """key => {
                const set = Storage.prototype.setItem;
                let fail = true;
                Storage.prototype.setItem = function (name, value) {
                    if (name === key && fail) {
                        fail = false;
                        throw new DOMException('합성 저장 실패', 'QuotaExceededError');
                    }
                    return set.apply(this, arguments);
                };
            }""",
            KEY,
        )
        page.click('[data-act="choose"][data-i="1"]')
        expect(page.locator("#save-label")).to_contain_text("저장 불가")
        self.assertEqual(stored(page), original)
        expect(page.get_by_role("button", name="다시 저장")).to_be_visible()
        page.click("#save-action")
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        expected = json.loads(original)
        expected["selected"] = 1
        self.assertEqual(json.loads(stored(page)), expected)
        page.reload()
        expect(page.locator(".item.active")).to_have_attribute("data-i", "1")

    def test_read_failure_preserves_the_existing_source_until_explicit_reload(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.goto(page.url + "learn/")
        page.click('[data-act="choose"][data-i="2"]')
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        learner_key = KEY.replace(":edit:", ":learn:")
        original = page.evaluate("key => localStorage.getItem(key)", learner_key)
        page.add_init_script(
            """(key => {
                const get = Storage.prototype.getItem;
                Storage.prototype.getItem = function (name) {
                    if (name === key && sessionStorage.getItem('author-read-fault') !== 'used') {
                        sessionStorage.setItem('author-read-fault', 'used');
                        throw new DOMException('합성 읽기 실패', 'SecurityError');
                    }
                    return get.apply(this, arguments);
                };
            })(""" + json.dumps(learner_key) + ");"
        )
        page.reload()
        expect(page.locator("#save-label")).to_contain_text("저장소 읽기 실패")
        expect(page.get_by_role("button", name="다시 읽기")).to_be_visible()
        page.click('[data-act="choose"][data-i="1"]')
        self.assertEqual(page.evaluate("key => localStorage.getItem(key)", learner_key), original)
        prompts = []
        def accept_once(dialog):
            prompts.append(dialog.type)
            dialog.accept()
        page.on("dialog", accept_once)
        page.click("#save-action")
        expect(page.locator(".item.active")).to_have_attribute("data-i", "2")
        self.assertEqual(prompts, ["confirm"])
        self.assertEqual(page.evaluate("key => localStorage.getItem(key)", learner_key), original)

    def test_rapid_changes_in_one_tab_finish_with_the_latest_saved_state(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.evaluate(
            """() => {
                const locks = navigator.locks;
                const request = locks.request.bind(locks);
                let release;
                const gate = new Promise(resolve => { release = resolve; });
                Object.defineProperty(locks, 'request', {
                    configurable: true,
                    value: (name, options, callback) => request(name, options, async lock => {
                        await gate;
                        return callback(lock);
                    }),
                });
                window.releaseAuthorSave = release;
            }"""
        )
        page.click('[data-act="choose"][data-i="1"]')
        expect(page.locator("#save-label")).to_have_text("저장 중")
        page.click('[data-act="choose"][data-i="2"]')
        expect(page.locator("#save-label")).to_have_text("저장 중")
        self.assertIsNone(stored(page))
        page.evaluate("() => window.releaseAuthorSave()")
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        self.assertEqual(json.loads(stored(page))["selected"], 2)

    def test_damaged_source_is_never_replaced_by_default_data(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        damaged = '{"course":'
        page.evaluate("([key, value]) => localStorage.setItem(key, value)", [KEY, damaged])
        page.reload()
        page.click('[data-act="choose"][data-i="1"]')
        self.assertEqual(stored(page), damaged)
        expect(page.locator("#save-label")).to_contain_text("저장 자료 오류")
        page.on("dialog", lambda dialog: dialog.accept())
        page.reload()
        self.assertEqual(stored(page), damaged)

    def test_learner_preview_preserves_the_editor_and_its_progress(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.click('[data-act="choose"][data-i="2"]')
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        editor = stored(page)
        page.click('[data-act="export"]')
        expect(page.locator(".open-learner")).to_have_attribute("href", "/learn/")
        page.goto(page.url + "learn/")
        expect(page.locator("main.learn")).to_be_visible()
        expect(page.locator('[data-mode="edit"],[data-act="rename"],[data-act="preview"]')).to_have_count(0)
        page.click('[data-act="choose"][data-i="1"]')
        page.click('[data-act="answer"][data-i="0"]')
        expect(page.locator(".good")).to_contain_text("100점")
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        page.click('[data-act="export"]')
        expect(page.locator('[data-act="progress-file"]')).to_be_visible()
        expect(page.locator('[data-act="html"],[data-act="json"]')).to_have_count(0)
        page.keyboard.press("Escape")
        page.reload()
        page.click('[data-mode="progress"]')
        expect(page.locator(".recent")).to_have_count(1)
        self.assertEqual(stored(page), editor)
        # A valid course with the wrong contents must not replace this
        # learner's assigned course even when its original base matches.
        learner = KEY.replace(":edit:", ":learn:")
        draft = json.loads(page.evaluate("key => localStorage.getItem(key)", learner))
        draft["course"]["title"] = "다른 수업"
        changed = json.dumps(draft)
        page.evaluate("([k,v]) => localStorage.setItem(k,v)", [learner, changed])
        page.reload()
        expect(page.locator("#save-label")).to_contain_text("원문 보존")
        expect(page.locator(".course-name")).not_to_contain_text("다른 수업")
        page.click('[data-act="choose"][data-i="1"]')
        self.assertEqual(page.evaluate("k=>localStorage.getItem(k)", learner), changed)
        self.assertEqual(stored(page), editor)


if __name__ == "__main__":
    unittest.main(verbosity=2)

