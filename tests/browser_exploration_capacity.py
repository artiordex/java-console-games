# 파일명: browser_exploration_capacity.py
# 경로: tests/browser_exploration_capacity.py
# 목적: 최대 크기 친구첩으로 세 화면을 왕복할 때 그림 보존과 반응 시간을 측정함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import argparse
import json
import os
from statistics import median
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from browser_capacity import DATABASE
from browser_dev import local_page
from browser_friend_capacity import populate
from browser_release_review import ready


def measure(page, rounds):
    page.set_viewport_size(dict(width=390, height=844))
    page.emulate_media(reduced_motion="reduce")
    page.set_default_timeout(20000)
    populate(page)
    assert page.evaluate("albumWrites") == []
    page.add_init_script("""(() => {
        const store = IDBObjectStore.prototype;
        for (const method of ["put", "add", "delete", "clear"]) {
            const original = store[method];
            store[method] = function(...args) {
                if (this.transaction.db.name === 'ludus.toy.v2.books') console.log('unexpected-album-write');
                return original.apply(this,args);
            };
        }
    })()""")
    writes = []
    page.on("console", lambda msg: writes.append(msg.text) if msg.text == "unexpected-album-write" else None)
    samples = {key: [] for key in ("map", "book", "kit", "learn", "home")}
    image = None
    ticket_sizes = []

    def elapsed(key, start):
        page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))")
        samples[key].append((monotonic() - start) * 1000)

    for _ in range(rounds):
        start = monotonic()
        page.locator("#explore").press("Enter")
        expect(page.locator(".atlas-boat")).to_contain_text("별조각")
        elapsed("map", start)
        for area in ("book", "kit", "learn"):
            start = monotonic()
            page.locator(f"[data-stop={area}]").press("Enter")
            friend = page.locator("[data-explorer-friend]:visible").first
            expect(friend).to_be_visible()
            friend.evaluate("el => el.decode()")
            elapsed(area, start)
            captured = friend.get_attribute("src")
            if image is None:
                image = captured
            assert image and captured == image and image.startswith("data:image/png;base64,")
            ticket_sizes.append(page.evaluate("new Blob([sessionStorage.getItem('ludus.explorer.v1')]).size"))
            start = monotonic()
            page.locator("[data-explorer-home]").press("Enter")
            ready(page)
            expect(page.locator(".atlas-boat")).to_contain_text("별조각")
            elapsed("home", start)
            assert page.evaluate("sessionStorage.getItem('ludus.explorer.v1')") is None
        page.keyboard.press("Escape")
        expect(page.locator(".atlas")).to_have_count(0)
        assert page.evaluate(DATABASE, False)["matched"] == 100
        assert not writes, writes
    print(json.dumps({
        "rounds": rounds,
        "trips": rounds * 3,
        "albumWrites": len(writes),
        "matchesPerRound": 100,
        "maxTicketBytes": max(ticket_sizes),
        "milliseconds": {key: {"n":len(values), "median":round(median(values), 1), "max":round(max(values), 1)}
                         for key, values in samples.items()},
    }, ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=3)
    options = parser.parse_args()
    if not 1 <= options.rounds <= 100:
        parser.error("rounds 1..100")
    with sync_playwright() as pw, pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH")) as browser:
        print("Chromium", browser.version, "headless 390×844, reduced-motion, 100×20,000 points")
        with local_page(browser, "learning", has_touch=True) as tab:
            measure(tab, options.rounds)
