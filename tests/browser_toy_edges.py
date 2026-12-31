"""임시 Chromium에서 그림·판본·임시 저장본이 다른 친구에게 넘어가지 않는지 확인한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, remove, tools
from browser_release_review import add_friend, full_album, ready, rename, seed_local


def add_line(page):
    page.locator(".paint-board").focus()
    for key in ("Space", "ArrowRight", "ArrowUp", "Space"):
        page.keyboard.press(key)


def leave_edit(page, slot):
    page.click("#album")
    page.click(f'[data-album="edit"][data-id="{slot}"]')
    add_line(page)
    page.keyboard.press("Escape")
    expect(page.locator(".toy-paint")).to_have_count(0)


def end_story(page):
    page.click("#journey")
    page.click('.journey-bar [data-mode="story"]')
    page.click('[data-choice="7"]')
    page.click('[data-choice="15"]')
    ready(page)
    page.keyboard.press("Escape")
    expect(page.locator(".journey")).to_have_count(0)


def replace_record(page, key, raw):
    page.evaluate(
        """async ([key, value]) => {
            const db = await new Promise((resolve, reject) => {
                const req = indexedDB.open("ludus.toy.v2.books");
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
            try {
                const tx = db.transaction("book", "readwrite");
                tx.objectStore("book").put(value, key);
                await new Promise((resolve, reject) => {
                    tx.oncomplete = resolve;
                    tx.onabort = () => reject(tx.error);
                });
            } finally {
                db.close();
            }
        }""",
        [key, raw],
    )


class ToyEdges(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, full=False, legacy=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if full:
            seed_local(page, "ludus.toy.v2", full_album())
        if legacy:
            page.context.add_init_script(
                "Object.defineProperty(window, 'indexedDB', {value: undefined})"
            )
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def other_tab(self, page):
        errors = []
        tab = page.context.new_page()
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.goto(page.url)
        ready(tab)
        return tab

    def test_ime_enter_does_not_submit_the_partial_friend_name(self):
        page = self.open()
        add_friend(page)
        before = records(page)
        page.click("#journey")
        page.click('[data-do="rename"]')
        field = page.get_by_label("친구 이름", exact=True)
        field.fill("햇")
        cdp = page.context.new_cdp_session(page)
        for syllable in ("ㅅ", "사"):
            cdp.send("Input.imeSetComposition", {
                "text": syllable, "selectionStart": 1, "selectionEnd": 1,
            })
        page.keyboard.press("Enter")
        expect(field).to_be_focused()
        ready(page)
        self.assertEqual(records(page), before)
        cdp.send("Input.insertText", {"text": "살"})
        cdp.detach()
        expect(field).to_have_value("햇살")
        page.keyboard.press("Enter")
        expect(field).to_have_count(0)
        ready(page)
        self.assertEqual(json.loads(records(page)["member:1"])["name"], "햇살")

    def test_newer_progress_survives_an_unrelated_care_action(self):
        page = self.open()
        add_friend(page)
        end_story(page)
        member = json.loads(records(page)["member:1"])
        self.assertEqual(member["progress"]["story"]["choices"], [7, 15])
        # 새 판에서 저장한 원문을 이전 판의 브라우저가 열었다고 가정한다.
        member["progress"]["version"] += 1
        replace_record(page, "member:1", json.dumps(member, ensure_ascii=False))
        before = records(page)
        page.reload()
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        page.click("#care")
        page.click('[data-care="hug"]')
        ready(page)
        after = records(page)
        self.assertEqual(after["ink:1"], before["ink:1"])
        self.assertEqual(
            json.loads(after["member:1"]).get("progress"), member["progress"]
        )
        self.assertEqual(after["member:1"], before["member:1"])
        expect(page.locator("#warning")).to_be_visible()

    def test_restore_cannot_consume_a_newer_deleted_friends_record(self):
        page = self.open()
        add_friend(page)
        end_story(page)
        remove(page, 1)
        saved = records(page)["last-removed"]
        member = json.loads(saved[1:])
        member["progress"]["version"] += 1
        raw = saved[0] + json.dumps(member, ensure_ascii=False)
        replace_record(page, "last-removed", raw)
        page.reload()
        ready(page)
        tools(page)
        button = page.locator("#restore-last")
        if button.is_visible() and button.is_enabled():
            button.click()
            page.click("#restore-confirm")
            ready(page)
        after = records(page)
        self.assertIn("last-removed", after)
        self.assertEqual(after["last-removed"], raw)
        self.assertNotIn("member:1", after)

    def test_old_writer_cannot_save_over_a_database_migration_in_another_tab(self):
        old = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        old.add_init_script("Object.defineProperty(window, 'indexedDB', {value: undefined})")
        old.emulate_media(reduced_motion="reduce")
        old.goto(old.url + "toy/")
        ready(old)
        add_friend(old)
        before = old.evaluate("localStorage.getItem('ludus.toy.v2')")
        self.assertIsNotNone(before)
        errors = []
        new = old.context.new_page()
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(new.close)
        new.on("pageerror", lambda error: errors.append(str(error)))
        # Hold the migration lock. The earlier tab tries to save a change
        # between the legacy read and the first IndexedDB transaction.
        new.add_init_script("""(() => {
            const locks = navigator.locks;
            const request = locks.request.bind(locks);
            Object.defineProperty(locks, "request", {
                value(name, options, run) {
                    return request(name, options, async lock => {
                        if (name === 'ludus.toy.v2') {
                            await new Promise(resolve => { window.allowMigration = resolve });
                        }
                        return run(lock);
                    });
                }
            });
        })()""")
        new.goto(old.url)
        new.wait_for_function("typeof window.allowMigration === 'function'")
        old.click("#care")
        old.click('[data-care="snack"]')
        expect(old.locator("#album")).to_have_attribute("aria-busy", "true")
        self.assertEqual(old.evaluate("localStorage.getItem('ludus.toy.v2')"), before)
        new.evaluate("window.allowMigration()")
        ready(new)
        ready(old)
        expect(old.locator("#warning")).to_contain_text("다른 창")
        self.assertEqual(old.evaluate("localStorage.getItem('ludus.toy.v2')"), before)
        self.assertEqual(json.loads(records(new)["member:1"])["care"], [])

    def test_fallback_draft_follows_its_owner_during_database_migration(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, "ludus.toy.v2", full_album())
        # Disable IndexedDB for the first page only. A later visit may gain access.
        page.add_init_script("""if (!sessionStorage.getItem('db-allowed')) {
            Object.defineProperty(window, 'indexedDB', {value: undefined});
        }""")
        page.goto(page.url + "toy/")
        ready(page)
        leave_edit(page, 100)
        first = page.evaluate("localStorage.getItem('ludus.toy.v2')")
        page.evaluate("sessionStorage.setItem('db-allowed','yes')")
        page.reload()
        ready(page)
        page.click("#album")
        page.click('[data-album="edit"][data-id="100"]')
        resume = page.locator('[data-paint="resume"]')
        expect(resume).to_be_visible()
        self.assertTrue(resume.is_enabled(), resume.inner_text())
        resume.click()
        page.click('[data-paint="save"]')
        ready(page)
        self.assertEqual(page.evaluate("localStorage.getItem('ludus.toy.v2')"), first)
        after = records(page)
        self.assertEqual(len(json.loads(after["ink:100"])), 2)
        self.assertEqual(after["header"]["ids"], list(range(101)))

    def test_local_storage_reused_slot_keeps_previous_tabs_draft_separate(self):
        page = self.open(legacy=True)
        add_friend(page)
        leave_edit(page, 1)
        other = self.other_tab(page)
        remove(other, 1)
        add_friend(other)
        other.click("#journey")
        rename(other, "둘째")
        other.keyboard.press("Escape")
        stored = "JSON.parse(localStorage.getItem('ludus.toy.v2'))"
        second = other.evaluate(stored)["friends"][1]
        page.reload()
        ready(page)
        page.click("#album")
        page.click('[data-album="edit"][data-id="1"]')
        resume = page.locator('[data-paint="resume"]')
        expect(resume).to_be_visible()
        label = resume.inner_text()
        resume.click()
        page.click('[data-paint="save"]')
        ready(page)
        saved = page.evaluate(stored)
        self.assertEqual(saved["friends"][1]["ink"], second["ink"], label)
        self.assertIn("새 친구", label)
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        self.assertEqual(saved["friends"][1]["name"], "둘째")
        self.assertNotEqual(saved["friends"][1]["ink"], saved["friends"][2]["ink"])

    def test_full_album_undo_keeps_its_own_pending_lines_editable(self):
        page = self.open(full=True)
        leave_edit(page, 100)
        original = records(page)
        remove(page, 100)
        page.click("#undo-remove")
        ready(page)
        self.assertEqual(records(page)["member:100"], original["member:100"])
        page.reload()
        ready(page)
        page.click("#album")
        page.click('[data-album="edit"][data-id="100"]')
        resume = page.locator('[data-paint="resume"]')
        expect(resume).to_be_visible()
        self.assertTrue(resume.is_enabled(), resume.inner_text())
        resume.click()
        page.click('[data-paint="save"]')
        ready(page)
        saved = records(page)
        self.assertEqual(saved["header"]["ids"], original["header"]["ids"])
        self.assertEqual(saved["member:100"], original["member:100"])
        self.assertNotEqual(saved["ink:100"], original["ink:100"])

    def test_creating_a_friend_does_not_replace_a_draft_from_a_later_edition(self):
        page = self.open()
        key = "ludus.toy.paint.draft.v1:new"
        future = json.dumps({"version": 2, "target": None, "layers": ["그리던 별"]})
        page.evaluate("([key, raw]) => sessionStorage.setItem(key, raw)", [key, future])
        page.click("#draw")
        expect(page.locator(".toy-paint")).to_contain_text("다른 판의 임시 그림")
        add_line(page)
        self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", key), future)
        page.click('[data-paint="save"]')
        ready(page)
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", key), future)
        self.assertEqual(len(json.loads(records(page)["ink:1"])), 1)

    def test_guest_keyboard_play_does_not_expose_or_clear_an_owners_draft(self):
        page = self.open()
        page.click("#draw")
        add_line(page)
        page.click('[data-paint="save"]')
        ready(page)
        page.click("#journey")
        rename(page, "은하수")
        page.keyboard.press("Escape")
        end_story(page)
        leave_edit(page, 1)
        saved = records(page)
        key = "ludus.toy.paint.draft.v1:friend:1"
        draft = page.evaluate("key => sessionStorage.getItem(key)", key)
        self.assertIsNotNone(draft)
        tools(page)
        page.locator("#lend").press("Enter")
        expect(page.locator("#friend")).to_be_focused()
        expect(page.get_by_role("button", name=re.compile("은하수"))).to_have_count(0)
        page.locator("#guide").press("Enter")
        expect(page.locator("#help")).to_be_visible()
        expect(page.locator("#owner-tools")).to_be_hidden()
        page.keyboard.press("Escape")
        page.locator("#journey").press("Enter")
        page.locator("#journey-tab-picture").press("ArrowRight")
        expect(page.locator("#journey-tab-story")).to_be_focused()
        expect(page.locator(".tale-meta [role=status]")).to_contain_text("0 / 3")
        page.locator('[data-choice="4"]').press("Enter")
        page.locator('[data-choice="12"]').press("Enter")
        page.keyboard.press("Escape")
        page.locator("#return-owner").press("Enter")
        page.locator("#owner-book").press("Enter")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)
        self.assertEqual(records(page), saved)
        returned = page.evaluate("key => sessionStorage.getItem(key)", key)
        self.assertEqual(returned, draft)
        page.click("#journey")
        page.click("#journey-tab-story")
        expect(page.locator(".journey h2")).to_have_text("물속에 뜬 보름달")
        page.keyboard.press("Escape")
        page.click("#album")
        page.click('[data-album="edit"][data-id="1"]')
        page.locator('[data-paint="resume"]').press("Enter")
        expect(page.locator(".paint-board")).to_be_focused()
        expect(page.locator('[data-paint="strokes"] path')).to_have_count(2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
