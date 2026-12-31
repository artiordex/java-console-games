"""A single real Chromium tab alternates play and rest on a fixed local build.

The default is a short smoke run. Use --rounds 480 --interval 60 for an eight
hour idle/resume test. There is no HTTP access outside the isolated preview.
"""

import argparse
import json
import os
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records
from browser_release_review import full_album, ready, seed_local


def check_storage(page, original, title, room):
    current = records(page)
    assert current.keys() == original.keys()
    assert current["header"]["room"] == room
    assert current["header"]["ids"] == list(range(101))
    assert current["header"]["active"] == 100
    assert current["header"]["origins"] == original["header"]["origins"]
    for number in range(101):
        assert current[f"ink:{number}"] == original[f"ink:{number}"]
        member = json.loads(current[f"member:{number}"])
        expected = json.loads(original[f"member:{number}"])
        if number == 100:
            tale = member.pop("tale")
            assert tale["title"] == title
            assert [p["no"] for p in tale["pages"]] == [1, 2, 3]
            assert [p["place"] for p in tale["pages"]] == ["meadow", "sky", "moon"]
        if room == "garden":
            expected["position"][0] = 120000 - expected["position"][0]
        assert member == expected, number


def run(page, rounds, interval):
    seed_local(page, "ludus.toy.v2", full_album())
    page.goto(page.url + "toy/")
    page.set_default_timeout(15000)
    ready(page)
    original = records(page)
    cdp = page.context.new_cdp_session(page)
    start = monotonic()
    for iteration in range(rounds):
        delay = start + iteration * interval - monotonic()
        if delay > 0:
            page.wait_for_timeout(delay * 1000)
        count = iteration + 1
        title = f"새벽 산책 {count}"
        page.click("#journey")
        page.click("#journey-tab-mine")
        if iteration:
            expect(page.locator(".my-copy h3")).to_have_text(f"새벽 산책 {iteration}")
            page.click('[data-make="edit"]')
        else:
            for place in ("sky", "moon"):
                page.click('[data-make="append"]')
                page.click(f'[data-place="{place}"]')
                page.click('[data-make="up"]')
        page.fill('[data-field="title"]', title)
        page.click('[data-make="read"]')
        page.click(f'[data-to="{2 + iteration % 2}"]')
        expect(page.locator(".my-end")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator(".journey")).to_have_count(0)
        page.locator("#turn").press("Enter")
        room = "garden" if count % 2 else "bedroom"
        expect(page.locator("#stage")).to_have_attribute("data-room", room, timeout=15000)
        ready(page)
        if not iteration % 4:
            page.click("#album")
            expect(page.locator(".album-member")).to_have_count(6)
            page.keyboard.press("Escape")
            expect(page.locator(".toy-album")).to_have_count(0)
        expect(page.locator("#warning")).to_be_hidden()
        expect(page.locator("dialog[open], #flip .leaf")).to_have_count(0)
        check_storage(page, original, title, room)
        if count <= 2 or not count % 10 or count == rounds:
            # Collect only after the UI has settled. Timing is deliberately
            # excluded from state and replay equivalence.
            cdp.send("HeapProfiler.collectGarbage")
            print(json.dumps({
                "round": count, "elapsed": round(monotonic()-start, 2),
                "heapBytes": int(cdp.send("Runtime.getHeapUsage")["usedSize"]),
                **cdp.send("Memory.getDOMCounters"),
            }), flush=True)
    cdp.detach()
    page.reload()
    ready(page)
    check_storage(page, original, title, room)
    page.click("#journey")
    page.click("#journey-tab-mine")
    expect(page.locator(".my-copy h3")).to_have_text(title)
    print("다시 열기와 친구 100마리의 그림·이름·위치·동화 원문 대조 통과", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=6)
    parser.add_argument("--interval", type=float, default=0, help="seconds between round starts")
    args = parser.parse_args()
    if not 1 <= args.rounds <= 10000 or not 0 <= args.interval <= 3600:
        parser.error("rounds 1..10000, interval 0..3600")
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        print(browser.version, args, flush=True)
        with local_page(browser, "learning") as tab:
            run(tab, args.rounds, args.interval)
        browser.close()
