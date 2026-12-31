"""격리한 Chromium 서재에서 각색과 판본 변경, 두 창 편집 중 저장 자료를 보호한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page


PREFIX = "ludus:books:2:"
TITLE = "달팽이의 우편함"


def records(page):
    # JSON 재직렬화로 손상이나 덮어쓰기가 가려지지 않도록 원문을 비교한다.
    return page.evaluate(
        """prefix => Object.fromEntries(Object.keys(localStorage)
            .filter(key => key.startsWith(prefix))
            .map(key => [key, localStorage.getItem(key)]))""",
        PREFIX,
    )


def cover(page, title=TITLE):
    return page.get_by_role("button", name=f"{title} 읽기", exact=True)


def edit(page, title=TITLE):
    volume = page.locator(".volume").filter(has=cover(page, title))
    volume.locator("[data-edit]").click()
    expect(page.locator("#chapter")).to_be_visible()


def new_book(page):
    page.click("#new")
    page.fill('#new-form [name="title"]', TITLE)
    page.click("#new-form button.primary")
    page.fill("#chapter", "빨간 우편함")
    page.fill("#body", "달팽이가 편지를 한 통 발견했어.")


def publish(page):
    new_book(page)
    page.click("#connect")
    page.fill(".branch .line", "편지를 열어 본다")
    page.click(".branch .jump")
    page.fill("#chapter", "초대장")
    page.fill("#body", "친구가 생일잔치에 초대했어.")
    page.fill("#ending", "어떤 답장을 보낼까?")
    page.click("#save")
    expect(cover(page)).to_be_visible()
    (key,) = (key for key in records(page) if key.startswith(PREFIX + "work:user-"))
    return key.removeprefix(PREFIX + "work:")


def note(page, text):
    page.click("#write")
    page.fill("#note", text)
    page.click("#keep")
    expect(page.locator("blockquote")).to_have_text(text)
    expect(page.locator("#reading-save-state")).to_have_text("저장됨")


class BookStorageReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.enterContext(local_page(self.browser, "learning"))
        self.page.goto(self.page.url + "book/")

    def other_tab(self):
        errors = []
        tab = self.page.context.new_page()
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.goto(self.page.url)
        return tab

    def confirm(self, page, selector, fragment, *, accept=True):
        prompts = []

        def answer(dialog):
            prompts.append((dialog.type, dialog.message))
            if accept:
                dialog.accept()
            else:
                dialog.dismiss()

        page.once("dialog", answer)
        page.click(selector)
        self.assertEqual(len(prompts), 1)
        self.assertEqual(prompts[0][0], "confirm")
        self.assertIn(fragment, prompts[0][1])

    def test_new_edition_preserves_the_entire_previous_reading_log(self):
        page = self.page
        book_id = publish(page)
        work = PREFIX + "work:" + book_id
        log = PREFIX + "reading:" + book_id + ":"
        cover(page).click()
        page.click('[data-to="2"]')
        page.click("#mark")
        note(page, "첫 판의 답장")
        page.click("#exit")
        expect(cover(page)).to_be_visible()
        before = records(page)
        old_key = log + json.loads(before[work])["book"]["version"]
        old = json.loads(before[old_key])
        self.assertEqual(old["route"], [2])
        self.assertEqual(old["bookmarks"], [[2]])
        self.assertEqual(old["endings"], [[2]])
        self.assertEqual(old["notes"], {"2": "첫 판의 답장"})

        edit(page)
        page.fill("#chapter", "파란 우편함")
        self.confirm(page, "#save", "이전 판", accept=False)
        expect(page.locator("#chapter")).to_have_value("파란 우편함")
        self.assertEqual(records(page)[work], before[work])
        self.confirm(page, "#save", "이전 판")
        expect(cover(page)).to_be_visible()
        revised = json.loads(records(page)[work])["book"]
        self.assertEqual(revised["id"], book_id)
        new_key = log + revised["version"]
        self.assertNotEqual(new_key, old_key)

        page.reload()
        cover(page).click()
        expect(page.locator(".folio")).to_have_text("1쪽")
        expect(page.locator("#title")).to_have_text("파란 우편함")
        page.click('[data-to="2"]')
        expect(page.locator("#mark")).to_have_attribute("aria-pressed", "false")
        expect(page.locator("blockquote")).to_have_count(0)
        note(page, "새 판의 답장")
        after = records(page)
        self.assertEqual(after[old_key], before[old_key])
        self.assertEqual(json.loads(after[new_key])["notes"], {"2": "새 판의 답장"})

    def test_stale_adaptation_cannot_replace_a_draft_or_revive_it_after_save(self):
        page = self.page
        edit(page, "0시 17분의 승강장")
        page.fill("#book-name", TITLE)
        page.click("#save")
        expect(cover(page)).to_be_visible()
        stale = self.other_tab()
        edit(page)
        edit(stale)
        page.fill("#chapter", "첫 창의 승강장")
        expect(page.locator("#draft-state")).to_have_text("초안 저장됨")
        draft = records(page)
        self.assertTrue(any(k.startswith(PREFIX + "draft:user-") for k in draft))
        stale.click("#save")
        expect(stale.locator("#problem")).to_contain_text("다른 창")
        self.assertEqual(records(stale), draft)

        # 처음과 똑같이 초안 키가 없어졌어도 원고는 이미 새 판으로 바뀌었다.
        page.click("#save")
        expect(cover(page)).to_be_visible()
        saved = records(page)
        self.assertFalse(any(k.startswith(PREFIX + "draft:") for k in saved))
        stale.fill("#chapter", "두 번째 창의 승강장")
        expect(stale.locator("#draft-state")).to_contain_text("다른 창")
        self.assertEqual(records(stale), saved)
        stale.click("#save")
        expect(stale.locator("#problem")).to_contain_text("다른 창")
        stale.click("#source")
        source = json.loads(stale.locator("#inside textarea").input_value())
        start = source["book"]["start"]
        pages = {p["page"]: p["title"] for p in source["book"]["pages"]}
        self.assertEqual(pages[start], "두 번째 창의 승강장")
        self.assertEqual(records(stale), saved)
        page.reload()
        edit(page)
        expect(page.locator("#chapter")).to_have_value("첫 창의 승강장")

    def test_damaged_draft_survives_autosave_and_explicit_publication(self):
        page = self.page
        book_id = publish(page)
        key = PREFIX + "draft:" + book_id
        damaged = '{"title":"끝까지 남길 초안","book":'
        page.evaluate(
            "([key, raw]) => localStorage.setItem(key, raw)", [key, damaged]
        )
        page.reload()
        expect(page.locator('#drafts [role="status"]')).to_contain_text(
            "읽을 수 없는 초안 1개"
        )
        expect(page.locator("[data-resume]")).to_have_count(0)
        original = records(page)
        edit(page)
        expect(page.locator("#chapter")).to_have_value("빨간 우편함")
        page.fill("#chapter", "분홍 우편함")
        expect(page.locator("#draft-state")).to_contain_text("손상")
        self.assertEqual(records(page), original)
        page.click("#save")
        expect(cover(page)).to_be_visible()
        page.reload()
        cover(page).click()
        expect(page.locator("#title")).to_have_text("분홍 우편함")
        self.assertEqual(records(page)[key], damaged)

    def test_stale_shelf_cannot_delete_work_after_new_reading_activity(self):
        page = self.page
        book_id = publish(page)
        edit(page)
        page.fill("#body", "아직 출판하지 않은 문장")
        page.click("#exit")
        expect(page.locator("[data-resume]")).to_be_visible()
        stale = self.other_tab()
        expect(cover(stale)).to_be_visible()
        cover(page).click()
        page.click('[data-to="2"]')
        note(page, "다른 창에서 쓴 답장")
        latest = records(page)
        self.assertIn(PREFIX + "work:" + book_id, latest)
        self.assertIn(PREFIX + "draft:" + book_id, latest)
        log = PREFIX + "reading:" + book_id + ":"
        self.assertTrue(any(k.startswith(log) for k in latest))
        self.confirm(stale, "[data-delete]", TITLE)
        expect(stale.locator("#notice")).to_contain_text("아무것도 지우지 않았어")
        self.assertEqual(records(stale), latest)
        stale.reload()
        cover(stale).click()
        expect(stale.locator("blockquote")).to_have_text("다른 창에서 쓴 답장")

    def test_stale_shelf_cannot_discard_a_newer_unpublished_draft(self):
        page = self.page
        new_book(page)
        page.click("#exit")
        stale = self.other_tab()
        expect(stale.locator("[data-discard]")).to_be_visible()
        page.click("[data-resume]")
        page.fill("#body", "방금 추가한 문장")
        page.click("#exit")
        expect(page.locator("[data-resume]")).to_be_visible()
        latest = records(page)
        self.confirm(stale, "[data-discard]", "초안")
        expect(stale.locator("#notice")).to_contain_text("다른 창")
        self.assertEqual(records(stale), latest)
        stale.reload()
        stale.click("[data-resume]")
        expect(stale.locator("#body")).to_have_value("방금 추가한 문장")


if __name__ == "__main__":
    unittest.main(verbosity=2)
