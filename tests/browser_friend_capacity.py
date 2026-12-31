"""친구 100마리의 2백만 점 원화를 열어 글자 검색, 그림 분류, 스무 장 이동을 반복한다."""

import argparse
import json
import os
from statistics import median
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from browser_capacity import DATABASE
from browser_companion_storage import compact, watch_writes
from browser_dev import local_page
from browser_release_review import full_album, ready, seed_local


def populate(page):
    data = json.loads(full_album())
    for hero in data["friends"][1:]:
        number = hero["id"]
        if number % 4 == 1:
            hero["care"] = ["snack", "play", "hug", "play", "snack"]
        if number % 3 == 0:
            hero["trail"] = {"version": 1, "goal": 10, "rocks": [1, 3]}
        if number % 2 == 0:
            hero["tale"] = {
                "version": 1,
                "title": "별을 만난 날",
                "pages": [{"no": 1, "place": "sky", "motion": "hop", "line": "", "sign": ""}],
            }
    seed_local(page, "ludus.toy.v2", compact(data))
    page.goto(page.url + "toy/")
    ready(page)
    print("원화 바이트", page.evaluate(DATABASE, True)["bytes"])
    page.reload()
    ready(page)
    watch_writes(page)


# 입력 직전부터 두 번째 화면 갱신 콜백까지 잰다. 결과 검사는 그 뒤에 한다.
EXERCISE = """async () => {
    const lookup = document.querySelector('dialog.album-search[open]');
    const input = lookup.querySelector('input');
    const results = {text: [], category: [], next: []};
    async function check(key, act, expected) {
        const start = performance.now();
        act();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        results[key].push(performance.now() - start);
        const cards = [...lookup.querySelectorAll('[data-match]')];
        const ids = cards.map(card => Number(card.dataset.match));
        if (String(ids) !== String(expected) || cards.some(card => !card.querySelector('svg'))) {
            throw Error(key + ' ' + ids + ' / ' + expected);
        }
    }
    for (const [query, ids] of [['별조각',[100]],['97번',[97]],['없는이름',[]],['',[0,1,2,3,4,5]]]) {
        await check('text', () => {
            input.value = query;
            input.dispatchEvent(new InputEvent('input', {bubbles: true}));
        }, ids);
    }
    for (const [filter, ids] of [
        ['tale',[2,4,6,8,10]], ['trail',[3,6,9,12,15]], ['grown',[1,5,9,13,17]],
        ['growing',[0,2,3,4,6,7]], ['all',[0,1,2,3,4,5]]
    ]) {
        await check('category', () => lookup.querySelector('[data-filter=' + filter + ']').click(), ids);
    }
    const next = lookup.querySelector('[data-results=next]');
    for (let sheet = 1; sheet < 20; sheet++) {
        await check('next', () => next.click(), Array.from({length: 5}, (_, i) => 5*sheet + i + 1));
    }
    if (!next.disabled) throw Error('20장 끝을 넘어갔어요.');
    return results;
}"""


def run(page, rounds, interval):
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    populate(page)
    cdp = page.context.new_cdp_session(page)
    samples = {"text": [], "category": [], "next": []}
    start = monotonic()
    for index in range(rounds):
        delay = start + interval * index - monotonic()
        if delay > 0:
            page.wait_for_timeout(delay * 1000)
        page.tap("#album")
        page.tap("[data-album=find]")
        expect(page.locator(".album-search[open]")).to_be_visible()
        for key, values in page.evaluate(EXERCISE).items():
            samples[key].extend(values)
        page.keyboard.press("Escape")
        expect(page.locator("[data-album=find]")).to_be_focused()
        page.keyboard.press("Escape")
        expect(page.locator(".toy-album")).to_have_count(0)
        assert page.evaluate("albumWrites") == []
        assert page.evaluate(DATABASE, False)["matched"] == 100
        if index == 0 or (index + 1) % 10 == 0 or index + 1 == rounds:
            cdp.send("HeapProfiler.collectGarbage")
            print(json.dumps({
                "round": index + 1,
                "seconds": round(monotonic() - start, 1),
                "medianMs": {k: round(median(v), 1) for k, v in samples.items()},
                "measurements": {k: len(v) for k, v in samples.items()},
                "heapBytes": cdp.send("Runtime.getHeapUsage")["usedSize"],
                **cdp.send("Memory.getDOMCounters"),
            }), flush=True)
    print("PASS 100 drawings per round, 0 album writes", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--interval", type=int, default=0)
    args = parser.parse_args()
    if not (1 <= args.rounds <= 500 and 0 <= args.interval <= 1800):
        parser.error("rounds 1..500, interval 0..1800")
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        print("Chromium", browser.version, "headless 390x844, reduced-motion")
        with local_page(browser, "learning", has_touch=True) as page:
            run(page, args.rounds, args.interval)
        browser.close()
