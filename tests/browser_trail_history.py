"""같은 탭에서 과거의 길 편집기를 복원하거나 새로 열어도 최신 원문을 지킨다."""

import argparse
from collections import Counter
import json

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once, records, tools
from browser_release_review import full_album, ready, seed_local
from browser_trail_conflict import member, open_path, save_path, set_goal


PREFIX = "ludus.toy.trail.draft.v1:"
CASES = ("same-view", "discard", "retry", "choice", "removed", "committed", "guest")

# 빌려준 탭에서는 과거 문서가 복원되자마자 손님 화면을 새로 연다.
# 앱보다 먼저 pageshow를 기록해 첫 복원과 뒤따른 새 문서를 구분한다.
OBSERVE = """
addEventListener("pageshow", event => {
    if (location.search !== "?trail-history=first") return;
    const key = "trail-history.shows";
    const shows = JSON.parse(sessionStorage.getItem(key) || "[]");
    shows.push({persisted: event.persisted, old: window.wasFirst === true,
                hidden: document.documentElement.hidden});
    sessionStorage.setItem(key, JSON.stringify(shows));
});
"""


def drafts(page):
    return page.evaluate("""prefix => Object.fromEntries(
        Object.entries(sessionStorage).filter(([key]) => key.startsWith(prefix))
    )""", PREFIX)


def check_draft(page, base, goal):
    raw = drafts(page)
    assert len(raw) == 1, raw
    key, text = next(iter(raw.items()))
    data = json.loads(text)
    assert key == f"{PREFIX}1:{data['origin']}" and data["id"] == 1, data
    assert data["base"] == {"version": 1, "goal": base, "rocks": [1, 3]}, data
    assert data["board"] == {"version": 1, "goal": goal, "rocks": [1, 3]}, data
    return raw


def finish(maker, action=None):
    maker.locator("[data-tm=close]").click()
    if action:
        maker.locator(f"[data-confirm={action}]").click()
    expect(maker).to_have_count(0)


def resume(maker, goal):
    maker.locator("[data-draft=resume]").click()
    expect(maker.locator(".tm-draft-choice")).to_have_count(0)
    expect(maker.locator(".tm-goal")).to_have_attribute("data-cell", str(goal))


def prepare(page, case):
    seed = json.loads(full_album())
    seed["friends"] = seed["friends"][:3]
    seed["active"] = 1
    seed_local(page, "ludus.toy.v2", json.dumps(seed))
    url = page.url + "toy/?trail-history="
    page.add_init_script(OBSERVE)
    page.emulate_media(reduced_motion="reduce")
    page.goto(url + "first")
    ready(page)
    page.evaluate("window.wasFirst = true")
    maker = open_path(page)
    set_goal(maker, 7)
    save_path(page, maker)
    if case == "same-view":
        finish(maker)
        page.keyboard.press("Escape")
        expect(page.locator(".journey[open]")).to_have_count(0)
    else:
        set_goal(maker, 2)
        check_draft(page, 7, 2)
        if case == "choice":
            finish(maker, "later")
            page.locator('[data-do="custom"]').click()
            expect(maker.locator(".tm-draft-choice")).to_be_visible()

    page.goto(url + "second")
    ready(page)
    if case == "guest":
        tools(page)
        page.click("#lend")
        expect(page.locator("#visitor")).to_be_visible()
        return check_draft(page, 7, 2)

    maker = open_path(page)
    if case == "same-view":
        # 첫 화면의 7번 별과 새 초안만 같고, 실제 친구첩의 별은 2번이다.
        set_goal(maker, 2)
        save_path(page, maker)
        set_goal(maker, 7)
        finish(maker, "later")
        return check_draft(page, 2, 7)
    if case == "removed":
        maker.locator("[data-draft=discard]").click()
        finish(maker)
        return {}
    resume(maker, 2)
    set_goal(maker, 10)
    if case == "committed":
        save_path(page, maker)
        finish(maker)
        return {}
    finish(maker, "later")
    return check_draft(page, 7, 10)


def back(page, persisted, rest):
    page.evaluate("sessionStorage.removeItem('trail-history.shows')")
    if rest:
        page.wait_for_timeout(rest * 1000)
    page.go_back(wait_until="commit")
    page.wait_for_function("sessionStorage.getItem('trail-history.shows') !== null")
    event = page.evaluate("JSON.parse(sessionStorage.getItem('trail-history.shows'))[0]")
    assert event["persisted"] == event["old"] == persisted, event
    return event


def stale_edit(page, case, latest, before):
    maker = page.locator(".trail-maker[open]")
    expect(maker).to_be_visible()
    if case == "choice":
        maker.locator("[data-draft=discard]").click()
        expect(maker.locator(".tm-draft-choice")).to_be_visible()
        maker.locator("[data-draft=resume]").click()
        expect(maker.locator(".tm-draft-choice")).to_be_visible()
        maker.locator("[data-draft=close]").click()
    else:
        expect(maker.locator(".tm-goal")).to_have_attribute("data-cell", "2")
        # 다시 저장할 때 일부러 새 임시 배치와 같은 좌표를 고른다.
        set_goal(maker, 10 if case == "retry" else 9)
        assert drafts(page) == latest
        if case == "retry":
            fail_once(page)
            maker.locator("[data-tm=save]").click()
            expect(maker.locator(".tm-save-error")).to_be_visible()
            assert records(page) == before and drafts(page) == latest
            save_path(page, maker)
            saved = records(page)
            assert member(saved) == {**member(before), "trail": json.loads(
                next(iter(latest.values()))
            )["board"]}
            assert saved["member:2"] == before["member:2"]
            assert saved["ink:1"] == before["ink:1"]
            return saved
        if case == "committed":
            maker.locator("[data-tm=save]").click()
            expect(page.locator("#save-dialog")).to_be_visible()
        else:
            finish(maker, "discard")
    return before


def check_case(page, case, persisted, rest):
    prompts = []

    def confirm(dialog):
        prompts.append(dialog.type)
        dialog.accept()

    page.on("dialog", confirm)
    latest = prepare(page, case)
    before = records(page)
    original = member(before)["trail"]
    assert original["goal"] == {"same-view": 2, "committed": 10}.get(case, 7)
    assert drafts(page) == latest
    event = back(page, persisted, rest)
    if case == "guest":
        if persisted:
            assert event["hidden"], event
        expect(page.locator("#visitor")).to_be_visible()
        expect(page.locator("#album")).to_be_hidden()
        expect(page.locator(".tm-draft-choice, .trail-maker")).to_have_count(0)
        assert drafts(page) == latest and records(page) == before
        page.click("#return-owner")
        page.click("#owner-book")
        expect(page.locator("#visitor")).to_be_hidden()
    ready(page)
    assert drafts(page) == latest and records(page) == before
    if persisted and case not in ("guest", "same-view"):
        before = stale_edit(page, case, latest, before)
        assert drafts(page) == latest and records(page) == before
    else:
        maker = open_path(page)
        expect(maker.locator(".tm-draft-choice")).to_be_visible()
        assert drafts(page) == latest and records(page) == before
        maker.locator("[data-draft=close]").click()

    # 복원된 화면에 보인 별과 재접속 후 실제로 남은 배치를 따로 확인한다.
    page.reload()
    ready(page)
    maker = open_path(page)
    if latest:
        expect(maker.locator(".tm-draft-choice")).to_be_visible()
        resume(maker, json.loads(next(iter(latest.values())))["board"]["goal"])
    else:
        expect(maker.locator(".tm-draft-choice")).to_have_count(0)
        expect(maker.locator(".tm-goal")).to_have_attribute("data-cell", str(original["goal"]))
    assert drafts(page) == latest and records(page) == before
    assert set(prompts) <= {"beforeunload", "confirm"}, prompts


def run(rounds, rest_values):
    totals = Counter()
    with sync_playwright() as engine:
        for persisted in (True, False):
            browser = engine.chromium.launch(
                channel="chromium",
                args=[] if persisted else ["--disable-features=BackForwardCache"],
                ignore_default_args=[
                    "--disable-back-forward-cache", "--disable-background-timer-throttling",
                    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
                ],
            )
            path = "persisted_restore" if persisted else "evicted_reopen"
            print("chromium", browser.version, path, flush=True)
            cases = CASES if persisted else ("same-view", "discard", "guest")
            for _ in range(rounds):
                for case in cases:
                    rest = rest_values[totals.total() % len(rest_values)]
                    print(case, "rest", rest, flush=True)
                    with local_page(browser, "learning", has_touch=True) as page:
                        check_case(page, case, persisted, rest)
                    totals[path] += 1
            browser.close()
    print("PASS", json.dumps(totals), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--rest", type=int, nargs="+", default=[0], help="뒤로가기 전 대기 시간(초), 순서대로 반복")
    args = parser.parse_args()
    if not 1 <= args.rounds <= 1000 or any(not 0 <= n <= 3600 for n in args.rest):
        parser.error("반복은 1~1000회, 대기는 0~3600초까지 가능합니다.")
    run(args.rounds, args.rest)
