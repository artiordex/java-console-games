"""임시 Chromium의 합성 낙서책에서 주인공·짝꿍 그림과 복구 판본을 대조한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records, remove, tools
from browser_release_review import add_friend, read_local, ready, rename, seed_local
from browser_tale import branch, close_book, field, make, mine
from browser_tale_shelf import books, open_shelf, volumes
from browser_toy_edges import replace_record


LEGACY = "ludus.toy.v2"
MARKER = "ludus.toy.v2.store"
PARTNER = "companion:1"


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def reference(raw):
    # 좌표, 붓 굵기, 색 번호만 들어가는 ASCII 문자열이라 UTF-16 단위 수도 같다.
    first, second = 0x811C9DC5, 0x9E3779B9
    for unit in raw.encode("ascii"):
        first = ((first ^ unit) * 0x01000193) & 0xFFFFFFFF
        second = ((second ^ unit) * 0x85EBCA6B) & 0xFFFFFFFF
    return {"version": 1, "length": len(raw), "checksum": f"{first:08x}{second:08x}"}


def drawing(color, large):
    if not large:
        return [[color, 700, [5600, 17000, 12400, 24800, 25000, 5200]]]
    # 최대 2만 점을 한 획의 상한보다 작은 다섯 묶음으로 나눈다.
    return [
        [color, 700, [v for x in range(4000) for v in (10000 + x, 20000 + y)]]
        for y in range(5)
    ]


def album(*, orange=False, large=False):
    first = drawing("#7241bf", large)
    second = [] if orange else drawing("#396cab", large)
    pages = [
        dict(no=1, place="home", motion="hop", line="반가워!", sign="", duet="meet"),
        dict(no=2, place="sky", motion="dance", line="구름 위", sign="같이 가자", duet="flip",
             trail={"version": 1, "goal": 10, "rocks": [1, 3, 4]}),
        dict(no=3, place="leaf", motion="rest", line="혼자 쉴래.", sign="배 위에서"),
    ]
    tale = dict(version=1, title="두 그림의 여행", pages=pages,
                companion={"version": 1, "drawing": compact(second)})
    friends = [
        dict(id=0, ink=[], position=[53000, 44500], dance=[0, 0, 0], care=[]),
        dict(id=1, ink=first, position=[30000, 33300], dance=[0, 0, 0], care=[],
             name="밤구름", tale=tale),
    ]
    # 책에 찍힌 짝꿍은 이미 원래 번호의 친구를 지운 경우에도 남아 있다.
    if not orange and not large:
        friends.append(dict(id=2, ink=second, position=[72000, 33300], dance=[0, 0, 0],
                            care=["play", "hug"], name="숲속비밀"))
    return dict(version=2, room="bedroom", active=1, friends=friends)


def watch_writes(page):
    # 최종 값만 같아도 원본이 다시 기록된 경우를 잡는다. 실제 요청은 취소하지 않는다.
    page.evaluate("""() => {
        window.albumWrites = [];
        const proto = IDBObjectStore.prototype;
        for (const method of ["put", "add", "delete", "clear"]) {
            const original = proto[method];
            proto[method] = function (...args) {
                if (this.transaction.db.name === "ludus.toy.v2.books" && this.name === "book") {
                    const key = method === "delete" ? args[0] : args[1];
                    albumWrites.push([method, key ?? "*"]);
                }
                return original.apply(this, args);
            };
        }
    }""")


def delete_record(page, key):
    page.evaluate("""async key => {
        const db = await new Promise((resolve, reject) => {
            const req = indexedDB.open("ludus.toy.v2.books");
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        try {
            const tx = db.transaction("book", "readwrite");
            tx.objectStore("book").delete(key);
            await new Promise((resolve, reject) => {
                tx.oncomplete = resolve;
                tx.onabort = () => reject(tx.error);
            });
        } finally {
            db.close();
        }
    }""", key)


class CompanionStorage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def open(self, seed, init=None):
        page = self.enterContext(local_page(self.browser, "learning"))
        page.emulate_media(reduced_motion="reduce")
        seed_local(page, LEGACY, compact(seed))
        if init:
            page.add_init_script(init)
        page.goto(page.url + "toy/")
        ready(page)
        return page

    def assert_split(self, saved, owner, slot=1):
        self.assertEqual(saved["header"]["companionIds"], [slot])
        self.assertTrue(saved[f"ink:{slot}"] == compact(owner["ink"]))
        self.assertTrue(saved[f"companion:{slot}"] == owner["tale"]["companion"]["drawing"])
        metadata = saved[f"member:{slot}"]
        self.assertNotIn("#7241bf", metadata)
        self.assertNotIn("#396cab", metadata)
        self.assertNotIn("숲속비밀", metadata)
        tale = json.loads(metadata)["tale"]
        self.assertEqual(tale["companion"], reference(owner["tale"]["companion"]["drawing"]))
        self.assertEqual(tale["pages"], owner["tale"]["pages"])

    def assert_read_only(self, page):
        expect(page.locator("#warning")).to_be_visible()
        expect(page.locator("#draw")).to_be_hidden()
        expect(page.locator("#friend")).to_have_attribute("data-id", "1")
        self.assertIn("밤구름", page.locator("#friend").get_attribute("aria-label"))
        page.click("#care")
        page.click('[data-care="snack"]')
        ready(page)

    def test_v2_migration_and_small_edits_do_not_rewrite_either_drawing(self):
        seed = album()
        page = self.open(seed)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertEqual(read_local(page, MARKER), "indexeddb")
        initial = records(page)
        self.assert_split(initial, seed["friends"][1])
        self.assertEqual([k for k in initial if k.startswith("companion:")], [PARTNER])
        # 진짜 분할 레코드에서 다시 연 뒤 이름, 돌봄, 이동, 글과 방을 차례로 바꾼다.
        page.reload()
        ready(page)
        watch_writes(page)
        page.click("#journey")
        rename(page, "새벽바람")
        close_book(page)
        page.click("#care")
        page.click('[data-care="snack"]')
        ready(page)
        page.locator("#friend").press("ArrowRight")
        ready(page)
        mine(page)
        branch(page, 2).click()
        make(page, "edit")
        field(page, "line").fill("이제 달빛 속으로!")
        close_book(page)
        page.click("#turn")
        expect(page.locator("#stage")).to_have_attribute("data-room", "garden")
        ready(page)
        writes = page.evaluate("window.albumWrites")
        self.assertIn(["put", "member:1"], writes)
        self.assertEqual([(op, key) for op, key in writes
                          if key == "*" or key.startswith(("ink:", "companion:"))], [])
        page.reload()
        ready(page)
        result = records(page)
        for key in ("ink:0", "ink:1", "ink:2", PARTNER):
            self.assertEqual(result[key], initial[key])
        owner = json.loads(result["member:1"])
        self.assertEqual(owner["name"], "새벽바람")
        self.assertEqual(owner["care"], ["snack"])
        self.assertEqual(owner["position"], [87000, 33300])
        self.assertEqual(owner["tale"]["pages"][1]["line"], "이제 달빛 속으로!")
        self.assertEqual(owner["tale"]["pages"][1]["duet"], "flip")
        self.assertEqual(owner["tale"]["companion"], reference(initial[PARTNER]))
        self.assertEqual(read_local(page, LEGACY), compact(seed))

    def test_interrupted_migration_retries_from_the_original_without_partial_records(self):
        seed = album()
        page = self.open(seed, """{
            const put = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function(value, key) {
                if (key === "companion:1" && this.transaction.db.name === "ludus.toy.v2.books") {
                    IDBObjectStore.prototype.put = put;
                    throw new DOMException("합성 저장 오류", "QuotaExceededError");
                }
                return put.apply(this, arguments);
            };
        }""")
        expect(page.locator("#retry-save")).to_be_visible()
        self.assertEqual(records(page), {})
        self.assertIsNone(read_local(page, MARKER))
        self.assertEqual(read_local(page, LEGACY), compact(seed))
        page.click("#retry-save")
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assert_split(records(page), seed["friends"][1])
        self.assertEqual(read_local(page, MARKER), "indexeddb")
        self.assertEqual(read_local(page, LEGACY), compact(seed))

    def test_reused_source_slot_does_not_replace_the_companion_in_a_saved_edition(self):
        seed = album()
        page = self.open(seed)
        remove(page, 2)
        add_friend(page)
        page.reload()
        ready(page)
        saved = records(page)
        self.assertNotEqual(saved["ink:2"], saved[PARTNER])
        self.assert_split(saved, seed["friends"][1])
        page.click("#album")
        page.click('[data-album="select"][data-id="1"]')
        ready(page)
        mine(page)
        make(page, "archive")
        expect(page.locator('[data-make="new"]')).to_be_visible()
        copy = volumes(page)["1"]
        self.assertNotIn("숲속비밀", copy)
        self.assertEqual(json.loads(copy)["tale"], seed["friends"][1]["tale"])

    def test_orange_is_a_real_companion_after_immediate_undo(self):
        seed = album(orange=True)
        page = self.open(seed)
        remove(page, 1)
        removed = records(page)
        self.assertEqual(removed["header"].get("companionIds", []), [])
        self.assertNotIn(PARTNER, removed)
        self.assertNotIn("ink:1", removed)
        page.click("#undo-remove")
        ready(page)
        page.reload()
        ready(page)
        restored = records(page)
        self.assertNotIn("last-removed", restored)
        self.assert_split(restored, seed["friends"][1])
        mine(page)
        expect(page.locator(".my-copy h3")).to_have_text("두 그림의 여행")

    def test_two_full_drawings_survive_restore_to_a_new_slot_and_archiving(self):
        seed = album(large=True)
        owner = seed["friends"][1]
        page = self.open(seed)
        self.assert_split(records(page), owner)
        remove(page, 1)
        ready(page)
        removed = records(page)
        self.assertEqual(removed["header"].get("companionIds", []), [])
        self.assertNotIn(PARTNER, removed.keys())
        self.assertNotIn("ink:1", removed.keys())
        self.assertIn("last-removed", removed.keys())
        page.reload()
        ready(page)
        add_friend(page)
        before = records(page)
        tools(page)
        page.click("#restore-last")
        fail_once(page)
        page.click("#restore-confirm")
        expect(page.locator("#retry-save")).to_be_visible()
        self.assertTrue(records(page) == before)
        page.click("#retry-save")
        page.click("#restore-confirm")
        expect(page.locator("#friend")).to_have_attribute("data-id", "2")
        page.reload()
        ready(page)
        after = records(page)
        self.assertNotIn("last-removed", after.keys())
        self.assertNotIn(PARTNER, after.keys())
        self.assertEqual(after["ink:1"], before["ink:1"])
        self.assert_split(after, owner, slot=2)
        mine(page)
        make(page, "archive")
        expect(page.locator('[data-make="new"]')).to_be_visible()
        snapshot = json.loads(volumes(page)["1"])
        self.assertTrue(snapshot["ink"] == owner["ink"])
        self.assertTrue(snapshot["tale"] == owner["tale"])
        page.reload()
        ready(page)
        open_shelf(page)
        books(page).click()
        expect(page.locator(".my-copy h3")).to_have_text(owner["tale"]["title"])
        self.assertTrue(read_local(page, LEGACY) == compact(seed))

    def test_changed_companion_with_unchanged_revision_blocks_the_next_edit(self):
        page = self.open(album())
        initial = records(page)
        replace_record(page, PARTNER, compact(drawing("#f57418", False)))
        changed = records(page)
        self.assertEqual(changed["header"], initial["header"])
        self.assertEqual(len(changed[PARTNER]), len(initial[PARTNER]))
        self.assertNotEqual(changed[PARTNER], initial[PARTNER])
        page.click("#care")
        page.click('[data-care="hug"]')
        ready(page)
        expect(page.locator("#warning")).to_be_visible()
        self.assertEqual(records(page), changed)
        page.reload()
        ready(page)
        self.assert_read_only(page)
        self.assertEqual(records(page), changed)

    def test_missing_and_damaged_companion_keep_the_intact_hero_read_only(self):
        seed = album()
        page = self.open(seed)
        self.assert_split(records(page), seed["friends"][1])
        for bad in (None, "[[", '[["#123456",700,[40001,0]]]'):
            with self.subTest(bad=bad):
                if bad is None:
                    delete_record(page, PARTNER)
                else:
                    replace_record(page, PARTNER, bad)
                damaged = records(page)
                page.reload()
                ready(page)
                self.assert_read_only(page)
                self.assertEqual(records(page), damaged)
                self.assertEqual(read_local(page, LEGACY), compact(seed))

    def test_damaged_split_metadata_does_not_trigger_migration_from_the_old_backup(self):
        seed = album()
        page = self.open(seed)
        saved = records(page)
        self.assert_split(saved, seed["friends"][1])
        ref = reference(saved[PARTNER])
        changed = "1" if ref["checksum"][0] == "0" else "0"
        bad_fields = {
            "version": 2, "length": ref["length"] + 1,
            "checksum": changed + ref["checksum"][1:],
        }
        for key, value in bad_fields.items():
            with self.subTest(field=key):
                metadata = json.loads(saved["member:1"])
                metadata["tale"]["companion"][key] = value
                replace_record(page, "member:1", compact(metadata))
                future = records(page)
                page.reload()
                ready(page)
                self.assert_read_only(page)
                self.assertEqual(records(page), future)
                self.assertEqual(read_local(page, LEGACY), compact(seed))

    def test_two_valid_companions_cannot_be_swapped_between_same_length_records(self):
        seed = album()
        hero, partner = seed["friends"][1:]
        partner["tale"] = dict(hero["tale"], title="서로 다른 책",
                               companion={"version": 1, "drawing": compact(hero["ink"])})
        page = self.open(seed)
        original = records(page)
        self.assertEqual(original["header"]["companionIds"], [1, 2])
        self.assertEqual(len(original[PARTNER]), len(original["companion:2"]))
        self.assertNotEqual(original[PARTNER], original["companion:2"])
        replace_record(page, PARTNER, original["companion:2"])
        replace_record(page, "companion:2", original[PARTNER])
        swapped = records(page)
        page.reload()
        ready(page)
        self.assert_read_only(page)
        self.assertEqual(records(page), swapped)
        # 복구된 원문을 다시 열면 정상 판본을 그대로 써야 한다.
        replace_record(page, PARTNER, original[PARTNER])
        replace_record(page, "companion:2", original["companion:2"])
        page.reload()
        ready(page)
        expect(page.locator("#warning")).to_be_hidden()
        self.assertEqual(records(page), original)

    def test_unlisted_companion_is_not_silently_adopted_or_removed(self):
        seed = album()
        page = self.open(seed)
        saved = records(page)
        self.assert_split(saved, seed["friends"][1])
        replace_record(page, "companion:2", saved[PARTNER])
        extra = records(page)
        page.reload()
        ready(page)
        self.assert_read_only(page)
        self.assertEqual(records(page), extra)

    def test_unknown_companion_or_scene_never_replaces_the_only_v2_document(self):
        page = self.enterContext(local_page(self.browser, "learning"))
        url = page.url + "toy/"
        for bad in ("version", "mode", "missing", "unused"):
            with self.subTest(bad=bad):
                seed = album()
                tale = seed["friends"][1]["tale"]
                if bad == "version":
                    tale["companion"]["version"] = 2
                if bad == "mode":
                    tale["pages"][1]["duet"] = "future-mode"
                if bad == "missing":
                    del tale["companion"]
                if bad == "unused":
                    for scene in tale["pages"]:
                        scene.pop("duet", None)
                raw = compact(seed)
                seed_local(page, LEGACY, raw)
                page.goto(url)
                ready(page)
                self.assert_read_only(page)
                self.assertEqual(read_local(page, LEGACY), raw)
                self.assertIsNone(read_local(page, MARKER))
                self.assertEqual(records(page), {})


if __name__ == "__main__":
    unittest.main(verbosity=2)
