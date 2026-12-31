"""표지 100권에 주인공과 짝꿍을 각각 2만 점으로 저장한 뒤 책 찾기와 원문을 대조한다."""

import argparse
import math
import os
from statistics import median
from time import monotonic, sleep

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_release_review import ready
from browser_shelf_scale import manuscript
from browser_tale_shelf import books, open_shelf, shelf


# 같은 규칙으로 다시 만든 원본과 한 권씩 대조해 100권 전체를 메모리에 붙들지 않는다.
FIXTURE = """async ({create, template, different}) => {
    const db = await new Promise((ok, bad) => {
        const req = indexedDB.open('ludus.toy.tales.v1');
        req.onsuccess = () => ok(req.result);
        req.onerror = () => bad(req.error);
    });
    let bytes = 0;
    try {
        const hero = JSON.parse(template);
        const tx = db.transaction('volumes', create ? 'readwrite' : 'readonly');
        const end = new Promise((ok, bad) => {
            tx.oncomplete = () => ok();
            tx.onabort = () => bad(tx.error);
        });
        const store = tx.objectStore('volumes');
        const start = hero.ink[0][2][0];
        const art = different ? JSON.parse(hero.tale.companion.drawing) : null;
        const encoder = new TextEncoder();
        for (let i = 1; i <= 100; ++i) {
            hero.name = '별조각' + i;
            hero.tale.title = '무지개 ' + String(i).padStart(4, '0') + '호';
            hero.ink[0][2][0] = start + i;
            hero.id = i;
            if (art) {
                const last = art.at(-1)[2];
                last[last.length - 1] = 12000 + i;
                hero.tale.companion.drawing = JSON.stringify(art);
            }
            const raw = JSON.stringify(hero);
            bytes += encoder.encode(raw).length;
            if (create) {
                store.add(raw);
            } else {
                const read = store.get(i);
                const saved = await new Promise((ok, bad) => {
                    read.onsuccess = () => ok(read.result);
                    read.onerror = () => bad(read.error);
                });
                if (saved !== raw) throw Error('changed volume ' + i);
            }
        }
        await end;
        return bytes;
    } finally { db.close(); }
}"""


MEASURE = """button => new Promise(resolve => {
    const start = performance.now();
    const timer = setTimeout(() => { observer.disconnect(); resolve(-1); }, 30000);
    const observer = new MutationObserver(() => {
        if (!document.querySelector('.shelf-list[data-filtered=true] [data-shelf=clear-filter]')) return;
        observer.disconnect();
        clearTimeout(timer);
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
    });
    observer.observe(document.body, {childList:true, subtree:true});
    button.click();
})"""


def run(page, rounds=3, interval=0, different=False):
    page.set_default_timeout(45_000)
    page.set_viewport_size(dict(width=390, height=844))
    page.emulate_media(reduced_motion="reduce")
    page.goto(page.url + "toy/")
    ready(page)
    open_shelf(page)
    expect(shelf(page).locator(".shelf-list")).to_contain_text("꽂기")
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    fixture = dict(template=manuscript(44, large=True), different=different)
    amount = page.evaluate(FIXTURE, dict(create=True, **fixture))
    print("volumes 100, points 4000000, bytes", amount, flush=True)
    open_shelf(page)
    expect(books(page)).to_have_count(5, timeout=40_000)
    client = page.context.new_cdp_session(page)
    page.evaluate("""() => {
        window.modified = [];
        const original = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (stores, mode, ...extra) {
            if (mode === 'readwrite') modified.push(this.name);
            return original.call(this, stores, mode, ...extra);
        };
    }""")
    samples = {}
    expected = {"0001호": [1], "무지개": [100, 99, 98, 97, 96], "없는 이름": []}
    start = monotonic()
    for index in range(rounds):
        sleep(max(0, start + interval * index - monotonic()))
        for text, results in expected.items():
            box = shelf(page)
            box.locator("[data-shelf=find]").click()
            box.locator("[data-search-input]").fill(text)
            duration = box.locator("[data-search=submit]").evaluate(MEASURE)
            assert duration > 0, duration
            keys = books(page).evaluate_all("books => books.map(e => Number(e.dataset.volume))")
            assert keys == results, (text, keys)
            covers = books(page).locator(".volume-number").all_text_contents()
            assert covers == [str(key) + "번" for key in results], covers
            samples.setdefault(text, []).append(round(duration, 1))
            client.send("HeapProfiler.collectGarbage")
            heap = int(client.send("Runtime.getHeapUsage")["usedSize"])
            print(index, text, "ms", round(duration, 1), "heap after gc", heap,
                  "seconds", round(monotonic()-start, 1), flush=True)
        if (index + 1) % 10 == 0:
            assert page.evaluate("modified") == []
            assert page.evaluate(FIXTURE, dict(create=False, **fixture)) == amount
    assert page.evaluate("modified") == []
    assert page.evaluate(FIXTURE, dict(create=False, **fixture)) == amount
    print("PASS original data, writes 0, median ms", {key: median(times) for key, times in samples.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=3)
    parser.add_argument("--interval", type=float, default=0)
    parser.add_argument("--different", action="store_true", help="책마다 짝꿍 그림의 마지막 점을 다르게 한다")
    args = parser.parse_args()
    if not 1 <= args.rounds <= 1000 or not math.isfinite(args.interval) or args.interval < 0:
        parser.error("rounds 1..1000, interval >= 0")
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        print(browser.version, flush=True)
        with local_page(browser, "learning", has_touch=True) as tab:
            run(tab, args.rounds, args.interval, args.different)
        browser.close()
