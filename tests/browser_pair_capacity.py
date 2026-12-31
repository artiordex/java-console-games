"""친구 100마리와 각자의 짝꿍 100장, 총 400만 점으로 편집·재생을 번갈아 검사한다."""

import argparse
import json
import os
from statistics import median
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from browser_capacity import INK
from browser_companion_storage import watch_writes
from browser_dev import local_page
from browser_release_review import full_album, ready, seed_local
from browser_tale import branch, close_book, field, make, mine
from browser_trail_storage import maker

# 시험 전용 임시 DB에 한 번만 쓴다. 복원할 때는 같은 기하 규칙으로 200장을
# 다시 만들어 저장 내용과 직접 비교하며, 일치 여부를 앱 내부 검사값에 맡기지 않는다.
VERIFY = """async ({seed}) => {
    const ink = """ + INK + """;
    function stamp(s) {
        let a = 2166136261, b = 2654435769;
        for (let i=0; i<s.length; ++i) {
            a=Math.imul(a^s.charCodeAt(i),16777619);
            b=Math.imul(b^s.charCodeAt(i),2246822507);
        }
        return {version:1, length:s.length, checksum:[a,b].map(v =>
            (v>>>0).toString(16).padStart(8,'0')).join('')};
    }
    const db = await new Promise((res, rej) => {
        const r = indexedDB.open("ludus.toy.v2.books");
        r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
    });
    try {
        const tx = db.transaction("book",seed ? "readwrite" : "readonly");
        const store = tx.objectStore("book");
        let result = {checked:0, bytes:0, errors:[], members:[]};
        const done = new Promise((res,rej) => {
            tx.oncomplete = res; tx.onabort = ()=>rej(tx.error);
        });
        const get = key => new Promise((res,rej) => {
            const r=store.get(key); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
        });
        const header = await get('header');
        if (seed) {
            header.companionIds=header.ids.slice(1);
            store.put(header, 'header');
        }
        result.header=header;
        for (let id=0; id<=100; ++id) {
            const member = JSON.parse(await get('member:'+id));
            if (id>0) {
                const a=ink(id), b=ink(id+100);
                if (seed) {
                    member.tale={version:1,title:'별 '+id,pages:[
                        {no:1,place:'home',motion:'rest',line:'어서 와!',sign:'',duet:'meet'},
                        {no:2,place:'sky',motion:'hop',line:'내가 누구게?',sign:'변신',
                            trail:{version:1,goal:10,rocks:[1,3,4]},duet:'flip'},
                        {no:3,place:'moon',motion:'dance',line:'달에서 춤추자!',sign:'춤',duet:'meet'}
                    ],companion:stamp(b)};
                    store.put(a,'ink:'+id);
                    store.put(b,'companion:'+id);
                    store.put(JSON.stringify(member),'member:'+id);
                } else {
                    if (a!==await get('ink:'+id)) result.errors.push('ink:'+id);
                    if (b!==await get('companion:'+id)) result.errors.push('companion:'+id);
                    result.checked+=2;
                }
                result.bytes+=a.length+b.length;
            } else if ("[]"!==await get('ink:0')) result.errors.push('ink:0');
            result.members.push(member);
        }
        await done;
        return result;
    } finally { db.close(); }
}"""


def verify(page, prepared, count):
    actual = page.evaluate(VERIFY, {"seed": False})
    assert actual["checked"] == 200 and not actual["errors"], actual["errors"]
    assert actual["bytes"] == prepared["bytes"]
    header = actual["header"]
    assert header["revision"] != prepared["header"]["revision"]
    expected_room = "garden" if count % 2 else "bedroom"
    assert header == {**prepared["header"], "revision": header["revision"], "room": expected_room}
    for number, item in enumerate(actual["members"]):
        old = prepared["members"][number]
        if number == 100:
            assert item["tale"]["title"] == f"하늘 놀이 {count}"
            item["tale"]["title"] = old["tale"]["title"]
        if count % 2:
            item["position"][0] = 120000 - item["position"][0]
        assert item == old, number


def play(page, count):
    mine(page)
    title = f"하늘 놀이 {count-1}" if count > 1 else "별 100"
    expect(page.locator(".my-copy h3")).to_have_text(title)
    expect(page.locator(".cast-drawing")).to_be_visible()
    make(page, "edit")
    start = monotonic()
    field(page, "title").fill(f"하늘 놀이 {count}")
    ready(page)
    edit_ms = round(1000 * (monotonic()-start))
    make(page, "read")
    branch(page, 3).press("Enter")
    expect(page.locator('.my-actor[data-duet="meet"]')).to_be_visible()
    make(page, "read")
    branch(page, 2).tap()
    actor = page.locator(".my-actor")
    actor.press("Space")
    expect(actor.locator(".cast-drawing")).to_be_visible()
    make(page, "solve")
    panel = maker(page)
    for _ in range(2):
        panel.locator('[data-move="right"]').tap()
    panel.locator('[data-tm="run"]').tap()
    expect(panel.locator('[data-tm="run"]')).to_have_attribute("data-solved", "true")
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)
    expect(actor).to_have_attribute("aria-pressed", "true")
    close_book(page)
    start = monotonic()
    page.locator("#turn").press("Enter")
    room = "garden" if count % 2 else "bedroom"
    expect(page.locator("#stage")).to_have_attribute("data-room", room, timeout=20000)
    ready(page)
    return edit_ms, round(1000*(monotonic()-start))


def run(page, rounds, interval):
    page.set_default_timeout(30000)
    page.emulate_media(reduced_motion="reduce")
    seed_local(page, "ludus.toy.v2", full_album())
    page.goto(page.url + "toy/")
    ready(page)
    prepared = page.evaluate(VERIFY, {"seed": True})
    print("raw bytes", prepared["bytes"], flush=True)
    page.add_init_script("""
      const observer=new MutationObserver(()=>{
        if (!document.querySelector('main:not([hidden]) #friend[data-id="100"]')?.getClientRects().length ||
            !document.querySelector('#album[aria-busy=false]')) return;
        observer.disconnect();
        requestAnimationFrame(()=>requestAnimationFrame(()=>window.friendsReady=performance.now()));
      });
      observer.observe(document,{childList:true,subtree:true,attributes:true,
        attributeFilter:['data-id','hidden','aria-busy']});
    """)
    cdp = page.context.new_cdp_session(page)

    def reload():
        page.reload(wait_until="commit")
        page.wait_for_function("window.friendsReady>0", timeout=90000)
        expect(page.locator("#warning")).to_be_hidden()
        ready(page)
        return round(page.evaluate("friendsReady"))

    initial = reload()
    watch_writes(page)
    print("reload + 2 frames (ms)", initial, flush=True)
    starts = monotonic()
    edits, turns = [], []
    for i in range(rounds):
        delay = starts + i * interval - monotonic()
        if delay > 0:
            page.wait_for_timeout(1000 * delay)
        w, h = [(1366, 900), (390, 844), (568, 320), (768, 1024)][i % 4]
        page.set_viewport_size({"width": w, "height": h})
        edit, turn = play(page, i+1)
        expect(page.locator("#warning")).to_be_hidden()
        writes = page.evaluate("albumWrites.splice(0)")
        expected = ["header", "header", "member:100", *(f"member:{id}" for id in range(101))]
        assert sorted(writes) == sorted(["put", key] for key in expected), writes
        verify(page, prepared, i+1)
        edits.append(edit)
        turns.append(turn)
        if i < 2 or (i + 1) % 5 == 0 or i + 1 == rounds:
            cdp.send("HeapProfiler.collectGarbage")
            print(json.dumps({
                "round":i+1, "elapsed":round(monotonic()-starts,2), "width":w,
                "editMs":edit, "turnMs":turn,
                "heapBytes":int(cdp.send("Runtime.getHeapUsage")["usedSize"]),
                **cdp.send("Memory.getDOMCounters"),
            }), flush=True)
    print("reload + 2 frames (ms)", reload(), flush=True)
    verify(page, prepared, rounds)
    mine(page)
    expect(page.locator(".my-copy h3")).to_have_text(f"하늘 놀이 {rounds}")
    expect(page.locator(".cast-drawing")).to_be_visible()
    close_book(page)
    cdp.detach()
    print("PASS", rounds, "median edit ms", median(edits), "turn ms", median(turns), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=4)
    parser.add_argument("--interval", type=float, default=0, help="seconds between round starts")
    args = parser.parse_args()
    if not 1 <= args.rounds <= 1000 or not 0 <= args.interval <= 3600:
        parser.error("rounds 1..1000, interval 0..3600")
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        print(browser.version, args, flush=True)
        with local_page(browser, "learning", has_touch=True) as tab:
            run(tab, args.rounds, args.interval)
        browser.close()
