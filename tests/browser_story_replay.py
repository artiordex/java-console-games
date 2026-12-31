"""같은 15쪽짜리 동화를 친구첩, 책장, 친구 대여와 보관본 대여에서 끝까지 재생해 대조한다."""

import argparse
import json
import os
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import compact
from browser_dev import local_page
from browser_recovery import records, tools
from browser_release_review import full_album, ready, seed_local
from browser_tale import branch, check_page, close_book, make, mine
from browser_tale_shelf import books, open_shelf, volumes
from browser_tap_play import sample


def setup(page):
    family = json.loads(full_album())
    hero = sample(programmed=True)["friends"][1]
    scenes = hero["tale"]["pages"]
    script = [dict(scenes[(i - 1) % 3], no=i, sign="같은 길" if i > 1 else "", line=f"우리 집으로 {i}쪽")
              for i in range(1, 16)]
    # 짝꿍이 있어도 대답을 쓰지 않은 쪽과 대답이 더 긴 쪽을 함께 읽는다.
    for scene in script:
        look = ("baby", "bud", "snack", "hug", "play", None)[(scene["no"] - 1) % 6]
        if look:
            scene["look"] = look
        if scene.get("duet") and scene["no"] % 4:
            scene["reply"] = f'{scene["no"]}쪽에서 <같이> 가자!'.ljust(48, "별")
    hero["tale"]["pages"] = script
    family["friends"][100] = dict(hero, id=100)
    seed_local(page, "ludus.toy.v2", compact(family))
    page.goto(page.url + "toy/")
    ready(page)
    expect(page.locator("#album")).to_contain_text("100/100")
    mine(page)
    make(page, "archive")
    expect(page.locator("[data-make=new]")).to_be_visible()
    close_book(page)
    return script


def replay(page, script, seed, mode):
    # 홀수 보폭으로 여덟 결말을 각각 한 번씩 방문한다.
    trace = []
    for i in range(8):
        ending = 8 + (seed + 3 * i) % 8
        route = [1, ending // 4, ending // 2, ending]
        for depth, number in enumerate(route):
            check_page(page, number, "read")
            scene = script[number - 1]
            expect(page.locator(".my-bubble")).to_have_text(scene["line"])
            taps = scene["taps"]
            actor = page.locator(".my-actor")
            # 한 바퀴 돈 뒤 다시 첫 동작을 한다. 중간 두 쪽에서는 입력 길이를 바꾼다.
            count = len(taps) + 1 if depth in (0, 3) else 1 + (seed + number) % len(taps)
            look, image = actor.evaluate("el => [el.dataset.look, el.querySelector('span').innerHTML]")
            assert look == scene.get("look", "now") and image, (mode, number, look)
            # 스크롤 위치에 관계없이 종이 위에서 친구가 눌리는 자리를 비교한다.
            snapshot = """el => {
                const spread = el.closest('.my-spread'), bubble = spread.querySelector('.my-bubble');
                const box = el.closest('.tale-hero').getBoundingClientRect(), picture = spread.querySelector('.tale-picture').getBoundingClientRect();
                return [Number(el.dataset.step), el.dataset.playing, el.getAttribute('aria-pressed'),
                    spread.querySelector('.tap-cues li[aria-current=step]')?.textContent,
                    bubble.dataset.speaker, bubble.textContent,
                    [box.x-picture.x, box.y-picture.y, box.width, box.height].map(Math.round)];
            }"""
            start = actor.evaluate(snapshot)
            assert start[:2] == [0, scene["motion"]] and start[4:6] == ["hero", scene["line"]], (mode, number, start)
            for tick in range(count):
                if mode == "친구첩":
                    actor.press("Space")
                elif mode == "책장":
                    actor.tap()
                else:
                    actor.click()
                seen = actor.evaluate(snapshot)
                idx = tick % len(taps)
                flipped = str(tick % 2 == 0).lower() if scene.get("duet") == "flip" else None
                assert seen[:3] == [idx + 1, taps[idx], flipped] and seen[3], (mode, number, tick, seen)
                reply = scene.get("reply") if tick % 2 == 0 else None
                expected = ["companion", reply] if reply else ["hero", scene["line"]]
                assert seen[4:6] == expected, (mode, number, tick, seen)
                assert seen[-1] == start[-1], (mode, number, tick, start, seen)
                trace.append((number, look, image, *seen[:-1]))
            if number < 8:
                if mode == "친구첩":
                    page.locator(".my-heading h2").press("ArrowRight")
                else:
                    page.locator("[data-leaf=choose]").click()
                expect(branch(page, number * 2)).to_be_focused()
                branch(page, route[depth + 1]).press("Enter")
        expect(page.locator(".my-end")).to_be_visible()
        make(page, "read")
    check_page(page, 1, "read")
    return trace


def run(page, rounds, seed, rest):
    page.emulate_media(reduced_motion="reduce")
    script = setup(page)
    initial = records(page), volumes(page)
    assert len(initial[1]) == 1
    reference = None
    start = monotonic()
    for round_no in range(rounds):
        for view, mode in enumerate(("친구첩", "책장", "친구 빌려주기", "보관본 빌려주기")):
            width, height = [(1366, 900), (390, 844), (568, 320), (320, 480)][(round_no + view) % 4]
            page.set_viewport_size(dict(width=width, height=height))
            page.reload()
            ready(page)
            page.evaluate("""() => {
                window.readWrites=[];
                for (const operation of ['put','add','delete','clear']) {
                    const method=IDBObjectStore.prototype[operation];
                    IDBObjectStore.prototype[operation]=function(...args) {
                        readWrites.push([this.transaction.db.name,this.name,operation]);
                        return method.apply(this,args);
                    };
                }
            }""")
            if mode == "친구첩":
                mine(page)
            elif mode == "책장":
                open_shelf(page)
                books(page).click()
            else:
                if mode == "친구 빌려주기":
                    tools(page)
                    page.click("#lend-tale")
                else:
                    open_shelf(page)
                    books(page).press("Enter")
                    page.locator("[data-shelf=lend]").press("Enter")
                    page.locator("[data-shelf=confirm-lend]").press("Enter")
                expect(page.locator("#visitor")).to_be_visible()
                expect(page.locator("[data-make=edit],[data-make=archive]")).to_have_count(0)
            trace = replay(page, script, seed, mode)
            if reference is None:
                reference = trace
            assert trace == reference, (mode, round_no)
            assert page.evaluate("readWrites") == []
            assert (records(page), volumes(page)) == initial
            print(json.dumps(dict(round=round_no+1, mode=mode, width=width, endings=8,
                                  actions=len(trace), seconds=round(monotonic()-start, 2)), ensure_ascii=False), flush=True)
            if mode.endswith("빌려주기"):
                close_book(page)
                page.click("#return-owner")
                with page.expect_navigation():
                    page.click("#owner-book")
                ready(page)
                assert (records(page), volumes(page)) == initial
        if round_no + 1 < rounds and rest:
            page.wait_for_timeout(rest*1000)
    print("PASS", rounds, "rounds across 4 readers", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=17)
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--rest", type=int, default=0, help="seconds between complete four-reader runs")
    args = parser.parse_args()
    if not 1 <= args.rounds <= 100 or not 0 <= args.rest <= 1800:
        parser.error("rounds 1..100, rest 0..1800")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        print(browser.version, args, flush=True)
        with local_page(browser, "learning", has_touch=True) as tab:
            run(tab, args.rounds, args.seed, args.rest)
        browser.close()
