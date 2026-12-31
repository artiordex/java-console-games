"""실제 브라우저의 뒤로 가기 캐시에서 잠들거나 새로 열리는 원고를 확인한다.

쓰기 연결 한 개만 시험용으로 보류한다. 창을 떠날 때의 원문, 다른 탭에서
확정한 수정, 복귀한 원고와 책장 판본을 비교한다. Chromium의 실제
pagehide, freeze, resume, pageshow 이벤트만 관측한다.
"""

import argparse
from collections import Counter
import json
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import album
from browser_dev import local_page
from browser_handoff import pause_open
from browser_merge import conflict, merge, name_friend
from browser_recovery import records
from browser_release_review import full_album, ready, seed_local
from browser_tale import close_book, field, make, mine
from browser_tale_shelf import volumes


KEY = "ludus.toy.tale.draft.v1:100"


def draft(page):
    return page.evaluate("key=>sessionStorage.getItem(key)", KEY)


def edit(page):
    mine(page)
    make(page, "edit")


def recover(page):
    page.click("#review-drafts")
    page.click('[data-draft-id="100"]')
    page.click('[data-draft="archive"]')
    expect(page.locator('[data-draft="shelf"]')).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("dialog[open]")).to_have_count(0)


def verify_friends(data, before):
    assert set(data) == set(before)
    for key in before:
        if key == "header":
            assert {**data[key], "revision": None} == {**before[key], "revision": None}
        elif key == "member:100":
            friend = json.loads(data[key])
            old = json.loads(before[key])
            friend["name"] = old["name"]
            friend["tale"]["title"] = old["tale"]["title"]
            friend["tale"]["pages"][0]["line"] = old["tale"]["pages"][0]["line"]
            assert friend == old
        else:
            assert data[key] == before[key], key


def run(page, rounds, rest):
    page.set_default_timeout(15000)
    page.emulate_media(reduced_motion="reduce")
    start = monotonic()
    events = Counter()
    url = page.url
    original = json.loads(full_album())
    original["friends"][-1]["tale"] = album()["friends"][1]["tale"]
    seed_local(page, "ludus.toy.v2", json.dumps(original))
    page.goto(url+"toy/")
    ready(page)
    initial = records(page)
    assert "companion:100" in initial
    previous = initial
    kept = {}

    def leaving(dialog):
        assert dialog.type == "beforeunload", dialog.type
        events["beforeunload"] += 1
        dialog.accept()

    page.on("dialog", leaving)
    errors = []
    other = page.context.new_page()
    other.set_default_timeout(15000)
    other.on("pageerror", lambda error: errors.append(str(error)))
    other.on("download", lambda _: errors.append("unexpected download"))
    other.emulate_media(reduced_motion="reduce")
    try:
        for index in range(rounds):
            count = index + 1
            mode = index % 3
            size = ((1366, 900), (390, 844), (768, 1024), (568, 320))[index % 4]
            page.set_viewport_size(dict(zip(("width", "height"), size)))
            assert records(page) == previous
            assert draft(page) is None
            other.goto(url+"toy/")
            ready(other)
            assert records(other) == previous
            assert draft(other) is None
            page.bring_to_front()
            page.evaluate("""() => {
                window.lifecycle=[];
                for (const k of ['pagehide', 'freeze', 'resume', 'pageshow']) {
                    addEventListener(k, event => {
                        lifecycle.push([k,event.persisted ?? null]);
                        sessionStorage.setItem('history.test',JSON.stringify(lifecycle));
                    }, {capture:true,once:true});
                }
            }""")
            edit(page)
            pause_open(page)
            title = f"별을 따라 {count}"
            line = f"갈림길에서 만난 열매 {count}"
            field(page, "title").fill(title)
            field(page, "line").fill(line)
            page.wait_for_function("typeof window.resumeOpen === 'function'")
            expect(page.locator("#album")).to_have_attribute("aria-busy", "true")
            page.goto(url+"kit/")
            assert records(other) == previous
            saved = draft(page)
            assert saved is not None
            tale = json.loads(saved)["tale"]
            assert tale["title"] == title and tale["pages"][0]["line"] == line
            assert tale["companion"]["drawing"] == previous["companion:100"]
            hidden = page.evaluate("JSON.parse(sessionStorage.getItem('history.test'))")
            assert hidden and hidden[0][0] == "pagehide", hidden
            if ["freeze", None] in hidden:
                events["freeze"] += 1
            if mode == 1:
                name_friend(other, f"새싹{count}")
            elif mode == 2:
                edit(other)
                field(other, "title").fill(f"구름을 따라 {count}")
                close_book(other)
            latest = records(other)
            assert (latest == previous) == (mode == 0)
            assert draft(other) is None
            if rest:
                page.wait_for_timeout(rest[index % len(rest)]*1000)
            assert draft(page) == saved
            page.go_back(wait_until="commit")
            page.wait_for_selector("main:not([hidden]) #album", state="attached")
            restored = page.evaluate("typeof window.resumeOpen === 'function'")
            if restored:
                resume = page.evaluate("window.lifecycle")
                assert ["pageshow", True] in resume and ["resume", None] in resume, resume
                events["resume"] += 1
                expect(field(page, "title")).to_have_value(title)
                expect(field(page, "line")).to_have_value(line)
                page.evaluate("window.resumeOpen()")
                ready(page)
                if mode:
                    conflict(page)
                    if mode == 1:
                        merge(page)
                        events["merge"] += 1
                    else:
                        page.click("#merge-changes")
                        expect(page.locator("#save-feedback")).to_contain_text("다르게")
                        assert records(page) == latest
                        with page.expect_navigation():
                            page.click("#rescue-tale")
                        ready(page)
                        events["archive"] += 1
                else:
                    close_book(page)
                    events["saved"] += 1
            else:
                # Browsers can evict a page at any time. Restore its manuscript
                # into a new volume without writing over a changed album slot.
                ready(page)
                recover(page)
                events["reopened"] += 1
            current = records(page)
            verify_friends(current, initial)
            if not restored or mode == 2:
                assert current == latest
                all_books = volumes(page)
                assert len(all_books) == len(kept)+1
                for key in kept:
                    assert kept[key] == all_books[key]
                key, = all_books.keys()-kept.keys()
                assert all_books[key] == saved
                kept = all_books
            else:
                member = json.loads(current["member:100"])
                assert member["tale"]["title"] == title
                assert member["tale"]["pages"][0]["line"] == line
                assert member["name"] == json.loads(latest["member:100"])["name"]
            assert draft(page) is None
            assert not errors, errors
            previous = current
            print(json.dumps({"round":count, "seconds":round(monotonic()-start,2), **events}), flush=True)
    finally:
        other.close()
    page.reload()
    ready(page)
    assert records(page) == previous
    if kept:
        assert volumes(page) == kept
    else:
        assert not page.evaluate("""async () =>
            (await indexedDB.databases()).some(db=>db.name === 'ludus.toy.tales.v1')""")
    assert draft(page) is None
    print("PASS", rounds, "rounds", len(kept), "books", dict(events), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=3)
    parser.add_argument("--rest", type=int, nargs="+", default=[0], help="seconds per visit, repeated in order")
    args = parser.parse_args()
    if not 1 <= args.rounds <= 1000 or any(not 0 <= value <= 3600 for value in args.rest):
        parser.error("rounds 1..1000, rest 0..3600")
    with sync_playwright() as engine:
        browser = engine.chromium.launch(channel="chromium", ignore_default_args=[
            "--disable-back-forward-cache", "--disable-background-timer-throttling",
            "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
        ])
        print(browser.version, args, flush=True)
        with local_page(browser, "learning", has_touch=True) as tab:
            run(tab, args.rounds, args.rest)
        browser.close()
