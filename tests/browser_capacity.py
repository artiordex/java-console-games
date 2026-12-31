"""합성 100마리 × 20,000점. 각 그림의 원본과 페이지 전환 쓰기량을 검사한다."""

import os
from statistics import median

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page, toy_decoder
from browser_release_review import full_album, ready, seed_local

# 곡선 하나에 4,000개 좌표를 모두 다르게 둔다. 복잡도와 저장량은 실행마다 같다.
INK = """id => JSON.stringify(Array.from({length: 5}, (_, line) => {
    const path = [];
    for (let t = 0; t < 4000; ++t) {
        const a = t / 4000 * Math.PI * 2;
        const r = 15000 - 2500 * line;
        path.push(20000 + id + Math.round(r*Math.cos(a)), 20000 + Math.round(r*Math.sin(a)));
    }
    return ['#4372b8', 500, path];
}))"""

DATABASE = """async (seed) => {
    const open = indexedDB.open('ludus.toy.v2.books');
    const db = await new Promise((resolve, reject) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('book', seed ? 'readwrite' : 'readonly');
    const done = new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
    });
    const store = tx.objectStore('book');
    const ink = """ + INK + """;
    let matched = 0, bytes = 0;
    for (let id=1; id<=100; ++id) {
        if (seed) {
            const text = ink(id);
            bytes += text.length;
            store.put(text, 'ink:'+id);
        }
        else {
            const req = store.get('ink:'+id);
            req.onsuccess = () => { if (req.result === ink(id)) ++matched; };
        }
    }
    await done;
    db.close();
    return {matched, bytes};
}"""


def capacity(page):
    page.emulate_media(reduced_motion="reduce")
    seed_local(page, "ludus.toy.v2", full_album())
    page.goto(page.url + "toy/")
    ready(page)
    print("합성 잉크 크기(바이트)", page.evaluate(DATABASE, True)["bytes"])
    page.add_init_script("""
        window.writes = [];
        // Record readiness in the document. Playwright's selector polling can
        // add hundreds of milliseconds when a slow reload misses a poll.
        const observer = new MutationObserver(() => {
            const friend = document.querySelector('main:not([hidden]) #friend[data-id="100"]');
            if (!friend || !friend.getClientRects().length ||
                !document.querySelector('#album[aria-busy="false"]')) return;
            observer.disconnect();
            requestAnimationFrame(() => requestAnimationFrame(() => {
                window.albumReadyAt = performance.now();
            }));
        });
        observer.observe(document, {subtree:true, childList:true, attributes:true,
            attributeFilter:['hidden', 'data-id', 'aria-busy']});
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function(data, key) {
            if (this.transaction.db.name === 'ludus.toy.v2.books') writes.push(key);
            return put.apply(this, arguments);
        };
    """)
    samples = []
    for _ in range(3):
        page.reload(wait_until="commit")
        page.wait_for_function("window.albumReadyAt > 0", timeout=60000)
        ready(page)
        samples.append(round(page.evaluate("window.albumReadyAt")))
        expect(page.locator("#warning")).to_be_hidden()
        expect(page.locator("#pals [data-id]")).to_have_count(4)
        assert page.evaluate("writes") == []
    print("다시 열기 + 2프레임(ms)", samples, "중앙값", median(samples))
    page.click("#album")
    expect(page.locator(".album-member")).to_have_count(6)
    page.keyboard.press("Escape")
    page.click("#turn")
    page.wait_for_function("writes.includes('header')")
    ready(page)
    keys = page.evaluate("writes")
    assert sorted(keys) == sorted(["header"] + [f"member:{slot}" for slot in range(101)]), keys
    assert page.evaluate(DATABASE, False)["matched"] == 100
    module = toy_decoder(page, page.url)
    # Validate round-trip fidelity independently of the stored byte comparison.
    assert page.evaluate("""async module => {
        const {readPersistedFamily, encodeDrawingRecord} = await import(module);
        const family = await readPersistedFamily(() => indexedDB);
        const ink = """ + INK + """;
        return family.room === "garden" && family.friends.length === 101 &&
            family.friends.slice(1).every(member => encodeDrawingRecord(member) === ink(member.id));
    }""", module)
    print("방 바꾸기 뒤 100개 원본과 복원 좌표 일치, 그림 다시 쓰기 0건")


if __name__ == "__main__":
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        print("Chromium", browser.version, "headless 1366x900, reduced-motion")
        with local_page(browser, "learning") as page:
            capacity(page)
        browser.close()
