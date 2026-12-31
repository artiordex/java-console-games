"""합성 친구첩에서 화면에 보이는 그림과 밑그림·짝꿍 선택 결과를 대조한다."""

import json
import os
import subprocess
import unicodedata
import unittest

import browser_dev
from browser_dev import local_page
from playwright.sync_api import expect, sync_playwright



def fixture(missing=None, active=25):
    friends = []
    grown = {5, 10, 15, 20, 25}
    tales = {12, 34}
    trails = {21, 22, 23}
    for friend_id in reversed(range(101)):
        if friend_id == missing:
            continue
        if friend_id == 0:
            name = None
            ink = []
        else:
            name = "별조각" if friend_id in (7, 34) else "별조각 빛" if friend_id == 100 else f"친구 {friend_id}"
            color = f"#{friend_id:02x}{friend_id * 3 % 256:02x}{friend_id * 7 % 256:02x}"
            ink = [{
                "color": color,
                "width": 5,
                "points": [
                    {"x": 50 + friend_id % 10, "y": 70},
                    {"x": 300, "y": 110 + friend_id % 40},
                    {"x": 240, "y": 320},
                    {"x": 50 + friend_id % 10, "y": 70},
                ],
            }]
        care = ["snack", "hug", "play", "snack", "hug"] if friend_id in grown else []
        if friend_id == 6:
            care = ["snack", "hug"]
        member = {
            "id": friend_id,
            "name": name,
            "ink": ink,
            "position": {"x": 530, "y": 445},
            "dance": [{"x": 0, "y": 0, "angle": 0}],
            "care": care,
        }
        if friend_id in tales:
            member["tale"] = {
                "version": 1,
                "title": "별조각 이야기",
                "pages": [{"no": 1, "place": "meadow", "motion": "hop", "line": "가자", "sign": ""}],
            }
        if friend_id in trails:
            member["trail"] = {"version": 1, "goal": 6, "rocks": [1, 3]}
        friends.append(member)
    return {"version": 2, "room": "bedroom", "active": active, "friends": friends}


def album_module(page):
    source = str(browser_dev.build.TS_OUT / "studio/toy/album.js")
    bundle = subprocess.check_output(
        [
            browser_dev.build.ESBUILD,
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=friend-search-fixture.mjs",
        ],
        cwd=browser_dev.build.ROOT,
        input=f"export {{ openAlbum, chooseCompanion, choosePattern }} from {json.dumps(source)};".encode(),
    )
    url = page.url + "__test-friend-search.mjs"
    page.context.route(
        url,
        lambda route: route.fulfill(status=200, content_type="text/javascript", body=bundle),
    )
    return url


def install(page, data, module_url):
    page.evaluate("""async ({data, moduleUrl}) => {
      window.friendSearchFamily = data;
      window.friendSearchBefore = JSON.stringify(data);
      window.friendSearchCalls = [];
      let opener = document.querySelector('#friend-search-opener');
      if (!opener) {
        opener = document.createElement('button');
        opener.id = 'friend-search-opener';
        opener.type = 'button';
        opener.textContent = '친구 찾기 시험 열기';
        document.body.append(opener);
      }
      opener.focus();
      const api = await import(moduleUrl);
      window.openFriendSearch = mode => {
        opener.focus();
        if (mode === 'companion') {
          api.chooseCompanion(window.friendSearchFamily, member =>
            friendSearchCalls.push({mode, id: member.id, ink: JSON.stringify(member.ink)}));
        } else if (mode === 'pattern') {
          api.choosePattern(window.friendSearchFamily, ink =>
            friendSearchCalls.push({mode, ink: JSON.stringify(ink)}));
        } else {
          api.openAlbum(window.friendSearchFamily, intent =>
            friendSearchCalls.push({mode, intent}), async () => true);
        }
      };
    }""", {"data": data, "moduleUrl": module_url})


def open_album(page, mode):
    page.evaluate("mode => window.openFriendSearch(mode)", mode)
    return page.locator("dialog.toy-album[open]")


def close_search(search):
    search.locator("[data-album-search-close]").click()
    expect(search).to_have_count(0)


class FriendSearchBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def test_all_five_filters_name_number_pages_gap_and_reopen_are_read_only(self):
        with local_page(self.browser, "learning", has_touch=True) as page:
            page.set_viewport_size({"width": 320, "height": 568})
            page.goto(page.url + "toy/")
            module_url = album_module(page)
            data = fixture()
            install(page, data, module_url)
            album = open_album(page, "manage")
            album.locator('[data-album="find"]').tap()
            search = album.locator(".album-search[open]")
            expect(search.locator(".album-filters [data-filter]")).to_have_count(5)
            expect(search.locator(".album-filters [data-filter=all]")).to_have_attribute("aria-pressed", "true")
            expect(search.locator("[data-match]")).to_have_count(6)
            self.assertEqual(
                search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [0, 1, 2, 3, 4, 5],
            )
            # The synthetic hand drawing is an SVG stroke, not only a name/count fixture.
            drawing = search.locator('[data-match="1"] svg path')
            expect(drawing).not_to_have_count(0)
            self.assertTrue(drawing.evaluate_all('nodes => nodes.some(node => node.getAttribute("stroke") === "#010307")'))
            expect(search.locator("[role=status]")).to_contain_text("귤이")
            self.assertTrue(search.evaluate("dialog => dialog.scrollWidth <= dialog.clientWidth"))

            search.locator('[data-results="next"]').tap()
            self.assertEqual(
                search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [6, 7, 8, 9, 10],
            )
            expect(search.locator('[data-match="0"]')).to_have_count(0)

            search.locator('[data-filter="grown"]').click()
            self.assertEqual(
                search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [5, 10, 15, 20, 25],
            )
            search.locator('[data-filter="growing"]').click()
            expect(search.locator("[role=status]")).to_contain_text("귤이")
            expect(search.locator('[data-match="5"]')).to_have_count(0)
            search.locator('[data-filter="tale"]').click()
            self.assertEqual(
                search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [12, 34],
            )
            search.locator('[data-filter="trail"]').click()
            self.assertEqual(
                search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [21, 22, 23],
            )

            # Closing and opening the mini-search starts at an empty all-friends query.
            close_search(search)
            expect(album.locator('[data-album="find"]')).to_be_focused()
            album.locator('[data-album="find"]').tap()
            search = album.locator(".album-search[open]")
            expect(search.locator("input")).to_have_value("")
            expect(search.locator('[data-filter="all"]')).to_have_attribute("aria-pressed", "true")
            query = search.locator("input")
            query.fill(unicodedata.normalize("NFD", "별조각"))
            self.assertEqual(
                search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [7, 34, 100],
            )
            # Exact names outrank the longer matching name; Enter picks the first match.
            page.keyboard.press("Enter")
            expect(search).to_have_count(0)
            expect(album).to_be_visible()
            expect(album.locator('[data-album="select"][data-id="7"]')).to_be_focused()
            self.assertEqual(page.evaluate("friendSearchCalls"), [])
            self.assertEqual(page.evaluate("JSON.stringify(friendSearchFamily)"), page.evaluate("friendSearchBefore"))

            # The real empty slot in the middle does not shift later IDs in search paging.
            album.locator('[data-album="close"]').click()
            expect(album).to_have_count(0)
            gap_data = fixture(missing=53, active=52)
            install(page, gap_data, module_url)
            gap_album = open_album(page, "manage")
            expect(gap_album).to_have_attribute("data-page", "11")
            expect(gap_album.locator('[data-slot="53"] .album-new')).to_be_visible()
            gap_album.locator('[data-album="find"]').click()
            gap_search = gap_album.locator(".album-search[open]")
            for _ in range(10):
                gap_search.locator('[data-results="next"]').click()
            self.assertEqual(
                gap_search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [51, 52, 54, 55, 56],
            )
            close_search(gap_search)
            gap_album.locator('[data-album="close"]').click()
            expect(gap_album).to_have_count(0)
            self.assertEqual(page.evaluate("friendSearchCalls"), [])
            self.assertEqual(page.evaluate("JSON.stringify(friendSearchFamily)"), page.evaluate("friendSearchBefore"))

    def test_repeated_turns_do_not_change_category_or_start_a_new_drawing(self):
        with local_page(self.browser, "learning", has_touch=True) as page:
            page.goto(page.url + "toy/")
            data = fixture()
            for member in data["friends"]:
                if member["id"] in (24, 25, 26):
                    member["trail"] = {"version": 1, "goal": 6, "rocks": [1, 3]}
            install(page, data, album_module(page))
            album = open_album(page, "pattern")
            album.locator('[data-album="find"]').press("Enter")
            search = album.locator(".album-search[open]")
            search.locator("[data-filter=trail]").press("Enter")
            for w, h in ((390, 844), (568, 320), (768, 1024)):
                page.set_viewport_size(dict(width=w, height=h))
                for direction, ids in (("next", [26]), ("prev", [21, 22, 23, 24, 25])):
                    button = search.locator(f"[data-results={direction}]")
                    x, y = button.evaluate("""el => {
                        const r = el.getBoundingClientRect();
                        return [Math.round(r.x+r.width/2), Math.round(r.y+r.height/2)];
                    }""")
                    for _ in range(2):
                        page.touchscreen.tap(x, y)
                    expect(search.locator("[data-filter=trail]")).to_have_attribute("aria-pressed", "true")
                    self.assertEqual(
                        search.locator("[data-match]").evaluate_all("cards => cards.map(c => +c.dataset.match)"),
                        ids,
                    )
            self.assertEqual(page.evaluate("friendSearchCalls"), [])
            self.assertEqual(page.evaluate("JSON.stringify(friendSearchFamily)"), page.evaluate("friendSearchBefore"))

    def test_pattern_and_companion_permissions_actual_ink_ime_and_exact_number(self):
        with local_page(self.browser, "learning", has_touch=True) as page:
            page.set_viewport_size({"width": 568, "height": 320})
            page.goto(page.url + "toy/")
            module_url = album_module(page)
            data = fixture()
            install(page, data, module_url)

            pattern = open_album(page, "pattern")
            expect(pattern.locator('[data-slot="0"]')).to_have_count(0)
            pattern.locator('[data-album="find"]').tap()
            search = pattern.locator(".album-search[open]")
            expect(search.locator("[data-match]")).to_have_count(5)
            search.locator("input").fill("귤이")
            expect(search.locator("[data-match]")).to_have_count(0)
            search.locator("input").fill("100")
            expect(search.locator('[data-match="100"]')).to_be_visible()
            expect(search.locator("[data-match]")).to_have_count(1)
            pattern_ink = data["friends"][[member["id"] for member in data["friends"]].index(100)]["ink"]
            page.keyboard.press("Enter")
            expect(pattern).to_have_count(0)
            self.assertEqual(page.evaluate("friendSearchCalls"), [{"mode": "pattern", "ink": json.dumps(pattern_ink, separators=(",", ":"))}])
            self.assertEqual(page.evaluate("JSON.stringify(friendSearchFamily)"), page.evaluate("friendSearchBefore"))

            # The protagonist is excluded even when an exact numbered query matches it.
            page.evaluate("friendSearchCalls = []")
            companion = open_album(page, "companion")
            companion.locator('[data-album="find"]').click()
            search = companion.locator(".album-search[open]")
            query = search.locator("input")
            query.fill("25번")
            expect(search.locator('[data-match="25"]')).to_be_disabled()
            expect(search.locator('[data-match="25"]')).to_contain_text("주인공")
            page.keyboard.press("Enter")
            expect(search).to_be_visible()
            self.assertEqual(page.evaluate("friendSearchCalls"), [])

            # A composing Korean Enter must not select the first live candidate.
            query.fill("")
            query.focus()
            cdp = page.context.new_cdp_session(page)
            cdp.send("Input.imeSetComposition", {"text": "별조각", "selectionStart": 3, "selectionEnd": 3})
            page.keyboard.press("Enter")
            expect(search).to_be_visible()
            self.assertEqual(page.evaluate("friendSearchCalls"), [])
            expect(search.locator("[data-match]")).to_have_count(3)

            # Committed Enter chooses the deterministic first eligible exact-name match.
            query.fill("별조각")
            self.assertEqual(
                search.locator("[data-match]").evaluate_all("nodes => nodes.map(node => Number(node.dataset.match))"),
                [7, 34, 100],
            )
            page.keyboard.press("Enter")
            expect(companion).to_have_count(0)
            expected_ink = data["friends"][[member["id"] for member in data["friends"]].index(7)]["ink"]
            self.assertEqual(page.evaluate("friendSearchCalls"), [{
                "mode": "companion", "id": 7, "ink": json.dumps(expected_ink, separators=(",", ":")),
            }])
            self.assertEqual(page.evaluate("JSON.stringify(friendSearchFamily)"), page.evaluate("friendSearchBefore"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
