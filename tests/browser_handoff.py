"""낙서책에서 창을 바꾸거나 기기를 건네는 동안 남는 그림과 동화를 확인한다."""

import json
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records, remove, tools
from browser_release_review import add_friend, full_album, ready, rename, seed_local
from browser_tale import close_book, field, mine


ALBUM = "ludus.toy.v2.books"


def pause_open(page, database=ALBUM):
    # 실제 연결을 연 뒤 성공 알림 한 번만 보류한다. 뒤의 트랜잭션은 그대로 실행한다.
    page.evaluate("""database => {
        const proto = IDBFactory.prototype;
        const open = proto.open;
        proto.open = function (name, ...args) {
            const request = open.call(this, name, ...args);
            if (name === database) {
                proto.open = open;
                request.addEventListener("success", event => {
                    event.stopImmediatePropagation();
                    window.resumeOpen = () => {
                        delete window.resumeOpen;
                        request.onsuccess.call(request, event);
                    };
                }, { once: true });
            }
            return request;
        };
    }""", database)


def guarded(page):
    return page.evaluate("""() => !window.dispatchEvent(
        new Event("beforeunload", { cancelable: true }))""")


def unfinished_line(page):
    page.click("#draw")
    page.locator(".paint-board").focus()
    for key in ("Space", "Shift+ArrowRight", "Shift+ArrowUp", "ArrowLeft"):
        page.keyboard.press(key)
    line = page.locator('[data-paint="strokes"] path')
    expect(line).to_have_count(1)
    return line.get_attribute("d")


class Handoff(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, seed=None):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        if seed:
            seed_local(page, "ludus.toy.v2", seed)
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def other(self, page, script=None):
        tab = page.context.new_page()
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        if script:
            tab.add_init_script(script)
        tab.goto(page.url)
        ready(tab)
        return tab

    def test_repeated_tap_hands_over_the_book_without_making_the_first_choice(self):
        from browser_tale import branch, check_page
        from browser_tale_shelf import books, open_shelf, shelf, volumes

        page = self.open()
        mine(page)
        field(page, "title").fill("동화책의 첫 갈림길")
        for control in ("data-make=fork", "data-fork-place=sky", "data-fork-place=dawn",
                        "data-fork-apply", "data-make=read", "data-make=archive"):
            page.locator(f"[{control}]").press("Enter")
        expect(page.locator("[data-make=new]")).to_be_visible()
        close_book(page)
        owner, archived = records(page), volumes(page)
        page.set_viewport_size({"width": 320, "height": 480})
        open_shelf(page)
        books(page).first.press("Enter")
        page.evaluate("performance.now = () => 100")

        def tap_button(action):
            button = shelf(page).locator(f"[data-shelf={action}]")
            button.scroll_into_view_if_needed()
            box = button.bounding_box()
            point = (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            page.touchscreen.tap(*point)
            return point

        point = tap_button("lend")
        expect(shelf(page).locator("[data-shelf=cancel-lend]")).to_be_focused()
        for button in shelf(page).locator(".shelf-ask button").all():
            expect(button).to_have_accessible_description(re.compile("동화책의 첫 갈림길.*1번.*글에 이름"))
        page.touchscreen.tap(*point)
        expect(shelf(page).locator("[data-shelf=cancel-lend]")).to_be_visible()
        expect(page.locator("#visitor")).to_be_hidden()
        point = tap_button("confirm-lend")
        expect(page.locator("#visitor")).to_be_visible()
        page.touchscreen.tap(*point)
        check_page(page, 1, "read")
        branch(page, 2).press("Enter")
        check_page(page, 2, "read")
        self.assertEqual(records(page), owner)
        self.assertEqual(volumes(page), archived)

    def test_return_tap_does_not_reopen_the_owner_album_under_a_guest_finger(self):
        page = self.open()
        tools(page)
        page.locator("#lend").press("Enter")
        expect(page.locator("#visitor")).to_be_visible()
        page.set_viewport_size({"width": 320, "height": 280})
        page.evaluate("performance.now = () => 100")
        box = page.locator("#return-owner").bounding_box()
        # 이 높이에선 왼쪽 글자 아래에 다음 단추의 오른쪽 끝이 겹친다.
        point = (box["x"] + 14, box["y"] + box["height"] / 2)
        page.touchscreen.tap(*point)
        expect(page.locator("#return-dialog")).to_be_visible()
        page.touchscreen.tap(*point)
        self.assertTrue(page.url.endswith("#visit"))
        expect(page.locator("#return-dialog")).to_be_visible()
        page.locator("#owner-book").press("Enter")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)

    def test_lending_a_past_edition_clears_the_current_care_marks_and_private_controls(self):
        from browser_tale import make
        from browser_tale_puzzle import change_map
        from browser_tale_shelf import archive, books, open_shelf, shelf, volumes

        page = self.open()
        add_friend(page)
        page.click("#journey")
        change_map(page)
        field(page, "line").fill("아기 때의 나야.")
        archive(page, "첫 동화")
        make(page, "new")
        field(page, "title").fill("지금 쓰는 비밀 원고")
        close_book(page)
        for kind in ("hug", "snack", "play", "hug", "play"):
            page.click("#care")
            page.locator(f"[data-care={kind}]").tap()
            ready(page)
        page.click("#care")
        expect(page.locator("#words .seeds svg")).to_have_count(5)
        page.click("#cancel-care")
        owner, archived = records(page), volumes(page)
        open_shelf(page)
        books(page).first.press("Enter")
        shelf(page).locator("[data-shelf=lend]").press("Enter")
        shelf(page).locator("[data-shelf=confirm-lend]").press("Enter")
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#friend")).to_have_attribute("data-stage", "0")
        expect(page.locator(".my-bubble")).to_have_text("아기 때의 나야.")
        expect(page.locator(".tale-shelf, #words .seeds, #effects > *")).to_have_count(0)
        self.assertEqual(page.locator("#words").text_content(), "")
        for selector in ("#share-tale", "#lend-trail", "#owner-tools"):
            self.assertTrue(page.locator(selector).evaluate("element => element.hidden"))
        self.assertNotIn("지금 쓰는 비밀 원고", page.locator("body").text_content())
        close_book(page)
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)
        self.assertEqual(records(page), owner)
        self.assertEqual(volumes(page), archived)

    def test_last_three_edits_survive_closing_the_book_during_the_first_save(self):
        page = self.open()
        add_friend(page)
        mine(page)
        pause_open(page)
        field(page, "title").fill("달")
        page.wait_for_function("typeof resumeOpen === 'function'")
        field(page, "title").fill("달 위의 다리")
        field(page, "line").fill("저기 반짝이는 발자국이 있어!")
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_attribute("aria-busy", "true")
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_count(0)
        tools(page)
        self.assertTrue(guarded(page))
        for selector in ("#lend", "#lend-tale"):
            expect(page.locator(selector)).to_be_disabled()
        page.evaluate("resumeOpen()")
        ready(page)
        expect(page.locator("#lend-tale")).to_be_enabled()
        self.assertFalse(guarded(page))
        page.reload()
        ready(page)
        mine(page)
        expect(page.locator(".my-copy h3")).to_have_text("달 위의 다리")
        expect(page.locator(".my-bubble")).to_have_text("저기 반짝이는 발자국이 있어!")

    def test_newer_tab_wins_while_older_tab_is_closing_its_book(self):
        page = self.open()
        add_friend(page)
        other = self.other(page)
        page.bring_to_front()
        mine(page)
        pause_open(page)
        field(page, "title").fill("아직 쓰는 중")
        page.wait_for_function("typeof resumeOpen === 'function'")
        field(page, "line").fill("나도 같이 가자.")
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_attribute("aria-busy", "true")
        other.bring_to_front()
        other.click("#journey")
        rename(other, "두번째창")
        latest = records(other)
        page.bring_to_front()
        page.evaluate("resumeOpen()")
        expect(page.locator(".journey")).to_have_count(0)
        ready(page)
        expect(page.locator("main #warning")).to_contain_text("다른 창")
        self.assertTrue(guarded(page))
        self.assertEqual(records(page), latest)
        tools(page)
        expect(page.locator("#lend")).to_be_disabled()
        page.click("#reopen-book")
        page.click("#rescue-changes")
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        ready(page)
        saved = records(page)
        self.assertEqual(saved["member:1"], latest["member:1"])
        self.assertEqual(saved["ink:2"], latest["ink:1"])
        mine(page)
        expect(page.locator(".my-copy h3")).to_have_text("아직 쓰는 중")
        expect(page.locator(".my-bubble")).to_have_text("나도 같이 가자.")

    def test_guest_cannot_find_deleted_illustration_or_owner_edits_in_the_dom(self):
        data = json.loads(full_album())
        data["friends"] = data["friends"][:3]
        data["active"] = 1
        data["friends"][1]["ink"][0][0] = "#013fbe"
        data["friends"][1]["name"] = "비밀단풍"
        data["friends"][2]["name"] = "비밀솔방울"
        page = self.open(json.dumps(data))
        remove(page, 1)
        page.click("#album")
        page.click('[data-album="select"][data-id="2"]')
        ready(page)
        mine(page)
        field(page, "title").fill("겨울 숲의 편지")
        field(page, "line").fill("내일 해가 지면 만나자.")
        close_book(page)
        other = self.other(page)
        tools(page)
        page.click("#restore-last")
        expect(page.locator("#save-detail")).to_contain_text("비밀단풍")
        expect(page.locator('#save-portrait [stroke="#013fbe"]')).to_have_count(1)
        page.click("#save-cancel")
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        page.click("#guide")
        expect(page.locator("#owner-tools")).to_be_hidden()
        page.keyboard.press("Escape")
        page.click("#journey")
        expect(page.locator("#journey-tab-mine")).to_have_count(0)
        # 숨은 대화상자, aria-label, 검색 입력값에도 이전 친구가 남아 있으면 안 된다.
        needles = ["비밀단풍", "#013fbe", "비밀솔방울", "겨울 숲의 편지", "내일 해가 지면 만나자."]
        remaining = page.evaluate("""needles => {
            const text = [document.body.outerHTML,
                ...Array.from(document.querySelectorAll('input,textarea'), node => node.value)
            ].join('\\n');
            return needles.filter(value => text.includes(value));
        }""", needles)
        self.assertEqual(remaining, [])
        close_book(page)
        other.click("#journey")
        rename(other, "푸른솔잎")
        latest = records(other)
        page.click("#care")
        page.click('[data-care="snack"]')
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#visitor")).to_be_hidden()
        ready(page)
        self.assertEqual(records(page), latest)
        self.assertIn("푸른솔잎", page.locator("#friend").get_attribute("aria-label"))

    def test_unfinished_keyboard_line_survives_reloading_this_tab_only(self):
        page = self.open()
        line = unfinished_line(page)
        page.reload()
        ready(page)
        other = self.other(page)
        other.click("#draw")
        expect(other.locator('[data-paint="draft-choice"]')).to_be_hidden()
        page.click("#draw")
        page.click('[data-paint="resume"]')
        expect(page.locator('[data-paint="strokes"] path')).to_have_attribute("d", line)

    def test_no_tab_storage_warns_on_reload_even_before_lifting_the_pencil(self):
        page = self.open()
        page.evaluate("""() => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (...args) {
                if (this === sessionStorage) throw new DOMException("합성 한도", "QuotaExceededError");
                return set.apply(this, args);
            };
        }""")
        unfinished_line(page)
        warnings = []
        def accept(dialog):
            warnings.append(dialog.type)
            dialog.accept()

        page.on("dialog", accept)
        page.reload()
        ready(page)
        self.assertEqual(warnings, ["beforeunload"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
