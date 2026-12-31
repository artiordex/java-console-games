"""합성 동화 72권에서 검색 결과와 원문, 읽기 요청, 다른 창의 삭제·교체를 대조한다."""

import json
import os
import unicodedata
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import LEGACY, album, compact, watch_writes
from browser_dev import local_page
from browser_handoff import pause_open
from browser_recovery import records
from browser_release_review import read_local, ready, seed_local
from browser_tale import make, mine
from browser_tale_map import scene
from browser_tale_shelf import (
    books,
    confirm_remove,
    open_shelf,
    request_remove,
    shelf,
    volumes,
)
from browser_tale_undo import removed


DATABASE = "ludus.toy.tales.v1"
COUNT = 72
SAME_TITLE = "별빛 여행"
SAME_KEYS = [44, 36, 32, 28, 26, 18, 15, 12, 9, 5, 2]
BROKEN = (17, 37, 55, 71)
SKY = (64, 47, 44, 28, 22)


def manuscript(key, *, large=False):
    hero = album(large=large)["friends"][1]
    hero["id"] = 1 + key % 100
    hero["position"] = [53000, 44500]
    hero["name"] = f"구름{key}"
    hero["ink"][0][2][0] += key
    tale = hero["tale"]
    tale["title"] = SAME_TITLE if key in SAME_KEYS or key in BROKEN else f"아침 {key}호"
    if large:
        tale["pages"] = [scene(n) for n in range(1, 16)]
    opening = tale["pages"][0]
    opening["place"] = "sky" if key in SKY or key in BROKEN else "leaf"
    opening["line"] = f"첫 말풍선 {key}번 · 본문만 보이는 단어"
    opening["taps"] = ["spin", "dance", "rest", "hop", "hop", "dance"]
    tale["pages"][1]["place"] = "sky"
    if key == 64:
        tale["title"] = "ＳｋＹ　　ＢＯＯＫ"
    if key == 58:
        tale["title"] = "Sky Book"
    if key == 47:
        hero["name"] = "Ｓｋｙ Book"
    if key == 28:
        hero["name"] = "해윰 별"
    if key == 17:
        return "{"
    if key == 37:
        opening["taps"] = ["future"]
    if key == 55:
        tale["version"] = 2
    if key == 71:
        tale["companion"]["version"] = 2
    return compact(hero)


def replace_in_store(page, store, key, raw):
    # 다른 탭이 같은 번호를 두고 원고를 교체하는 상황과 별도 복구 기록을 합성한다.
    page.evaluate("""async ([database, store, key, raw]) => {
        const db = await new Promise((ok, fail) => {
            const req = indexedDB.open(database);
            req.onsuccess = () => ok(req.result);
            req.onerror = () => fail(req.error);
        });
        try {
            const tx = db.transaction(store, 'readwrite');
            tx.objectStore(store).put(raw, key);
            await new Promise((ok, fail) => {
                tx.oncomplete = ok;
                tx.onabort = () => fail(tx.error);
            });
        } finally { db.close(); }
    }""", [DATABASE, store, key, raw])


def observe(page):
    # 거래와 실제 돌려받은 행 수를 따로 기록한다. 커서 한 번으로도 여러 원문을 읽는다.
    page.evaluate("""dbName => {
        if (window.startReading) return startReading();
        let stats;
        window.startReading = () => {
            stats = {opens:0, transactions:[], calls:{}, rows:0, writes:[]};
        };
        window.endReading = () => { const data = stats; stats = null; return data; };
        const factory = IDBFactory.prototype;
        const open = factory.open;
        factory.open = function(name, ...args) {
            if (stats && name === dbName) stats.opens++;
            return open.call(this, name, ...args);
        };
        const db = IDBDatabase.prototype;
        const transaction = db.transaction;
        db.transaction = function(stores, mode, ...args) {
            if (stats && this.name === dbName) stats.transactions.push([stores, mode || 'readonly']);
            return transaction.call(this, stores, mode, ...args);
        };
        const methods = ['add','put','delete','clear','count','get','getAll','getAllKeys',
                         'getAllRecords','openCursor','openKeyCursor'];
        const store = IDBObjectStore.prototype;
        for (const name of methods) {
            const op = store[name];
            if (!op) continue;
            store[name] = function(...args) {
                const req = op.apply(this, args);
                const sample = stats;
                if (sample && this.transaction.db.name === dbName) {
                    if (['add','put','delete','clear'].includes(name)) sample.writes.push([this.name, name]);
                    if (this.name === 'volumes') {
                        sample.calls[name] = (sample.calls[name] || 0) + 1;
                        if (name === 'openCursor' || name === 'get') {
                            req.addEventListener('success', () => { if (req.result != null) sample.rows++; });
                        }
                        if (name === 'getAll' || name === 'getAllRecords') {
                            req.addEventListener('success', () => { sample.rows += req.result.length; });
                        }
                    }
                }
                return req;
            };
        }
        startReading();
    }""", DATABASE)


def resume_cancelled_search(page):
    # 이미 닫은 책장의 연결이 뒤늦게 열리면 거래는 읽기를 시작하지 않고 취소된다.
    page.evaluate("""() => {
        const proto = IDBDatabase.prototype;
        const transaction = proto.transaction;
        window.lateSearchResult = null;
        proto.transaction = function(stores, mode, ...args) {
            const tx = transaction.call(this, stores, mode, ...args);
            if (this.name === 'ludus.toy.tales.v1' && tx.objectStoreNames.contains('volumes')) {
                proto.transaction = transaction;
                for (const type of ['complete', 'abort']) {
                    tx.addEventListener(type, () => { window.lateSearchResult = [type, tx.mode]; });
                }
            }
            return tx;
        };
        resumeOpen();
    }""")
    page.wait_for_function("window.lateSearchResult !== null")
    return page.evaluate("window.lateSearchResult")


def find(page, text="", *, place=None):
    box = shelf(page)
    box.locator("[data-shelf=find]").click()
    box.locator("[data-search-input]").fill(text)
    if place:
        box.locator(f'[data-search-place="{place}"]').click()
    box.locator("[data-search=submit]").press("Enter")


def matches(page, keys):
    expect(shelf(page).locator('.shelf-list[data-filtered="true"]')).to_be_visible()
    expect(books(page)).to_have_count(len(keys))
    actual = books(page).evaluate_all("buttons => buttons.map(b => Number(b.dataset.volume))")
    assert actual == list(keys), (actual, keys)


def clear(page):
    shelf(page).locator("[data-shelf=clear-filter]").press("Enter")
    expect(shelf(page).locator('.shelf-list[data-filtered="true"]')).to_have_count(0)
    expect(books(page).first).to_have_attribute("data-volume", str(COUNT))


def next_page(page, number, total):
    nav = shelf(page).locator(".shelf-list nav")
    nav.locator("button").last.click()
    expect(nav.locator("span")).to_have_text(f"{number} / {total}")


class ShelfScale(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, *, large=False, choosing=False):
        page = self.enterContext(local_page(self.browser, "learning", has_touch=True))
        page.emulate_media(reduced_motion="reduce")
        seed = album()
        seed["active"] = 2 if choosing else 1
        self.local = compact(seed)
        seed_local(page, LEGACY, self.local)
        page.goto(page.url + "toy/")
        ready(page)
        self.friends = records(page)
        # 앱이 먼저 빈 책장의 실제 스키마를 만든 후 합성 원고만 추가한다.
        open_shelf(page)
        expect(shelf(page).locator(".shelf-list p")).to_be_visible()
        data = [manuscript(k, large=large and k == 44) for k in range(1, COUNT + 1)]
        self.original = volumes(page, add_raw=data)
        self.assertEqual(len(self.original), COUNT)
        self.assertEqual(self.original, {str(i): raw for i, raw in enumerate(data, 1)})
        # 읽을 수 있는 12번째 같은 제목은 복구 전용 원고로만 존재한다.
        replace_in_store(page, "removed", 8, {"key": 93, "raw": manuscript(5)})
        self.recovery = removed(page)
        page.reload()
        ready(page)
        watch_writes(page)
        observe(page)
        if choosing:
            mine(page)
            make(page, "borrow")
        else:
            open_shelf(page)
            expect(shelf(page).locator("[data-restore-review]")).to_be_visible()
        expect(books(page).first).to_have_attribute("data-volume", str(COUNT))
        self.baseline = page.evaluate("endReading()")
        return page

    def peer(self, page):
        tab = page.context.new_page()
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.on("download", lambda _: errors.append("예상하지 않은 다운로드"))
        self.addCleanup(self.assertEqual, errors, [])
        self.addCleanup(tab.close)
        tab.emulate_media(reduced_motion="reduce")
        tab.goto(page.url)
        ready(tab)
        return tab

    def read_only(self, page, *, label, limit):
        stats = page.evaluate("endReading()")
        self.assertEqual(stats["writes"], [])
        self.assertTrue(all(mode == "readonly" for _, mode in stats["transactions"]), stats)
        self.assertLessEqual(stats["rows"], limit, stats)
        if os.environ.get("LUDUS_SHELF_METRICS"):
            print(label, stats, flush=True)
        return stats

    def unchanged(self, page, *, expected=None, recovery=None):
        self.assertEqual(page.evaluate("albumWrites"), [])
        self.assertEqual(records(page), self.friends)
        self.assertEqual(read_local(page, LEGACY), self.local)
        self.assertEqual(volumes(page), self.original if expected is None else expected)
        self.assertEqual(removed(page), self.recovery if recovery is None else recovery)

    def test_combined_conditions_are_normalized_and_only_search_the_first_place(self):
        page = self.open()
        for query, place, keys in [
            ("   SkY　   bOoK ", None, [64, 58, 47]),
            ("ｓＫＹ book", "sky", [64, 47]),
            (unicodedata.normalize("NFD", "해윰") + "   별", None, [28]),
            ("", "sky", SKY),
            (SAME_TITLE, "sky", [44, 28]),
            ("본문만 보이는 단어", None, []),
        ]:
            with self.subTest(query=query, place=place):
                observe(page)
                find(page, query, place=place)
                matches(page, keys)
                self.read_only(page, label="조건 검색", limit=COUNT + 5)
                clear(page)
        self.unchanged(page)

    def test_typing_and_changing_places_do_not_read_the_shelf_before_submit(self):
        page = self.open()
        box = shelf(page)
        observe(page)
        box.locator("[data-shelf=find]").click()
        for query in ("별", "별빛", SAME_TITLE):
            box.locator("[data-search-input]").fill(query)
        for place in ("leaf", "sky"):
            box.locator(f'[data-search-place="{place}"]').click()
        box.locator("[data-search=reset]").click()
        box.locator("[data-search-input]").fill(SAME_TITLE)
        stats = self.read_only(page, label="검색어 편집 중", limit=0)
        self.assertEqual(stats["opens"], 0)
        self.assertEqual(stats["transactions"], [])
        box.locator("[data-search=submit]").press("Enter")
        matches(page, SAME_KEYS[:5])
        self.unchanged(page)

    def test_only_books_that_can_open_count_at_the_position_limits(self):
        page = self.open()
        latest = self.original.copy()
        # 좌표의 정수 저장 단위는 방 좌표의 1/100이다. 경계값은 허용하고 한 칸 밖은 제외한다.
        positions = {
            66: [8800, 9000], 67: [111200, 55200],
            68: [8799, 44500], 69: [111201, 44500],
            70: [53000, 8999], 72: [53000, 55201],
        }
        for key, point in positions.items():
            hero = json.loads(manuscript(key))
            hero["position"] = point
            hero["tale"]["title"] = "너머별"
            latest[str(key)] = compact(hero)
            replace_in_store(page, "volumes", key, latest[str(key)])
        observe(page)
        find(page, "너머별")
        matches(page, [67, 66])
        expect(shelf(page).locator(".shelf-filter-summary")).to_contain_text("2권")
        self.read_only(page, label="위치 손상본 제외", limit=COUNT + 2)
        self.unchanged(page, expected=latest)

    def test_large_book_and_duplicate_titles_page_in_reverse_key_order_without_writes(self):
        page = self.open(large=True)
        self.assertGreater(len(self.original["44"]), 450_000)
        self.assertLessEqual(self.baseline["rows"], 5)
        self.assertEqual(self.baseline["writes"], [])
        observe(page)
        find(page, SAME_TITLE)
        matches(page, SAME_KEYS[:5])
        stats = self.read_only(page, label="72권에서 첫 5권", limit=COUNT + 5)
        self.assertLessEqual(stats["opens"], 3, stats)
        self.assertNotIn("getAll", stats["calls"])
        for start in (0, 5, 10):
            if start:
                observe(page)
                next_page(page, start // 5 + 1, 3)
                matches(page, SAME_KEYS[start:start + 5])
                self.read_only(page, label=f"{start + 1}번째부터", limit=COUNT + 5)
            key = SAME_KEYS[start]
            chosen = json.loads(self.original[str(key)])
            books(page).first.click()
            expect(shelf(page).locator(".my-copy h3")).to_have_text(SAME_TITLE)
            expect(shelf(page).locator(".my-bubble")).to_have_text(chosen["tale"]["pages"][0]["line"])
            expect(shelf(page).locator(".tap-cues li")).to_have_count(6)
            shelf(page).locator("[data-shelf=list]").click()
            matches(page, SAME_KEYS[start:start + 5])
        expect(shelf(page).locator(".shelf-list nav button").last).to_be_disabled()
        self.unchanged(page)

    def test_removing_the_only_match_on_the_last_page_returns_to_a_full_previous_page(self):
        page = self.open()
        find(page, SAME_TITLE)
        matches(page, SAME_KEYS[:5])
        next_page(page, 2, 3)
        next_page(page, 3, 3)
        matches(page, [2])
        books(page).click()
        request_remove(page)
        confirm_remove(page)
        matches(page, SAME_KEYS[5:10])
        expect(shelf(page).locator(".shelf-list nav span")).to_have_text("2 / 2")
        expect(shelf(page).locator(".shelf-list nav button").last).to_be_disabled()
        active = self.original.copy()
        raw = active.pop("2")
        recovery = removed(page)
        self.assertEqual(list(recovery.values()), [{"key": 2, "raw": raw}])
        self.unchanged(page, expected=active, recovery=recovery)
        clear(page)
        shelf(page).locator("[data-restore-review]").press("Enter")
        shelf(page).locator("[data-restore=confirm]").press("Enter")
        expect(shelf(page).locator('[data-volume="2"]')).to_be_visible()
        self.unchanged(page, recovery={})

    def test_other_tab_removes_the_exact_selected_edition_while_confirmation_is_open(self):
        page = self.open()
        peer = self.peer(page)
        open_shelf(peer)
        for tab in (page, peer):
            find(tab, SAME_TITLE, place="sky")
            matches(tab, [44, 28])
            books(tab).last.click()
            expect(shelf(tab).locator(".my-bubble")).to_contain_text("28번")
            request_remove(tab)
        confirm_remove(peer)
        matches(peer, [44])
        active = self.original.copy()
        raw = active.pop("28")
        recovery = removed(peer)
        self.assertEqual(list(recovery.values()), [{"key": 28, "raw": raw}])
        confirm_remove(page)
        expect(shelf(page).locator(".shelf-ask [role=alert]")).to_contain_text("다른 창")
        expect(shelf(page).locator("[data-shelf=cancel]")).to_be_focused()
        self.unchanged(page, expected=active, recovery=recovery)
        page.keyboard.press("Escape")
        shelf(page).locator("[data-shelf=list]").click()
        matches(page, [44])
        self.unchanged(page, expected=active, recovery=recovery)

    def test_borrow_rechecks_bytes_if_another_tab_changes_a_same_title_book(self):
        page = self.open(choosing=True)
        peer = self.peer(page)
        find(page, SAME_TITLE)
        matches(page, SAME_KEYS[:5])
        books(page).first.click()
        shelf(page).locator("[data-shelf=copy]").press("Enter")
        latest = self.original.copy()
        hero = json.loads(latest["44"])
        hero["tale"]["pages"][0]["line"] = "같은 제목이지만 새 원고야."
        latest["44"] = compact(hero)
        replace_in_store(peer, "volumes", 44, latest["44"])
        observe(page)
        shelf(page).locator("[data-shelf=confirm-copy]").press("Enter")
        expect(shelf(page).locator(".shelf-copy-ask [role=status]")).to_contain_text("다른 창")
        self.read_only(page, label="가져오기 직전 재확인", limit=1)
        self.assertNotIn("tale", json.loads(records(page)["member:2"]))
        self.unchanged(page, expected=latest)

    def test_a_late_search_cannot_replace_a_newer_shelf_or_restore_an_old_filter(self):
        page = self.open()
        pause_open(page, DATABASE)
        find(page, SAME_TITLE)
        page.wait_for_function("typeof resumeOpen === 'function'")
        page.keyboard.press("Escape")
        expect(shelf(page)).to_have_count(0)
        page.click("#open-tales")
        expect(shelf(page).locator("[data-restore-review]")).to_be_visible()
        find(page, "Sky Book", place="sky")
        matches(page, [64, 47])
        observe(page)
        self.assertEqual(resume_cancelled_search(page), ["abort", "readonly"])
        stats = self.read_only(page, label="닫힌 책장", limit=0)
        self.assertEqual(stats["calls"], {})
        matches(page, [64, 47])
        expect(page.locator("dialog.tale-shelf")).to_have_count(1)
        self.unchanged(page)


if __name__ == "__main__":
    unittest.main(verbosity=2)
