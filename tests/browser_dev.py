# 파일명: browser_dev.py
# 경로: tests/browser_dev.py
# 목적: 실제 Chromium으로 개발 서버의 낙서책·게임북·학습·운동·리플레이를 확인함
# 작성자: AI전략팀
# 작성일: 2026-12-26
# 수정일: 2026-12-27

import json
import os
import subprocess
import sys
from contextlib import contextmanager
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import build
from preview import preview_server


@contextmanager
def local_preview(name):
    project = build.read_project(name)
    wasm = (
        build.TARGET
        / "games"
        / name
        / "cargo"
        / build.WASM
        / "release/toolkit_simulation.wasm"
    )
    if not wasm.is_file():
        raise RuntimeError(
            f"먼저 python3 scripts/ludus.py verify {name} --target web 실행 필요"
        )
    with preview_server(project, wasm) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        thread = Thread(target=server.serve_forever, args=(0.01,), daemon=True)
        thread.start()
        try:
            yield url
        finally:
            server.shutdown()
            thread.join()


@contextmanager
def local_page(browser, name, *, has_touch=False):
    with local_preview(name) as url:
        context = browser.new_context(
            viewport={"width": 1366, "height": 900},
            accept_downloads=False,
            has_touch=has_touch,
        )
        errors = []
        context.set_default_timeout(5000)
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("download", lambda _: errors.append("예상하지 않은 다운로드"))

        def local_only(route):
            if route.request.url.startswith(url):
                route.continue_()
            else:
                errors.append(route.request.url)
                route.abort()

        context.route("**/*", local_only)
        try:
            page.goto(url)
            yield page
            page.goto(url + "studio/")
            expect(page.locator("#engine-status")).to_have_attribute(
                "data-state", "ready"
            )
            page.click("#run")
            page.click("#verify")
            expect(page.locator("#verification-status")).to_have_attribute(
                "data-state", "pass"
            )
            assert not errors, errors
        finally:
            context.close()


def check_narrow_screen(page):
    page.set_viewport_size({"width": 375, "height": 812})
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.set_viewport_size({"width": 1366, "height": 900})


def editor(page):
    def cell(x, y):
        return page.locator(f'[data-act="paint"][data-x="{x}"][data-y="{y}"]')

    def center(item):
        box = item.bounding_box()
        return (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)

    expect(page.locator(".board .cell")).to_have_count(42)
    expect(page.locator(".ribbon")).to_be_visible()
    expect(page.locator(".analysis-head")).to_contain_text("11칸")
    page.click('[data-act="wave"]')
    page.wait_for_selector(".scanned.floor .distance")
    page.click('[data-act="wave"]')
    page.locator("#wave-scrub").evaluate(
        "el=>{el.value='4';el.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    expect(page.locator(".scanned")).to_have_count(4)
    page.click('[data-act="layer"][data-layer="map"]')
    expect(cell(1, 5).locator(".distance")).to_be_visible()
    page.mouse.move(*center(cell(0, 2)))
    page.mouse.down()
    page.mouse.move(*center(cell(6, 2)), steps=4)
    page.mouse.up()
    expect(page.locator('[data-y="2"].wall')).to_have_count(7)
    expect(page.locator("#issue")).to_be_visible()
    page.click('[data-act="undo"]')
    expect(page.locator('[data-y="2"].wall')).to_have_count(0)
    page.keyboard.press("Control+Shift+z")
    expect(page.locator('[data-y="2"].wall')).to_have_count(7)
    page.keyboard.press("Control+z")
    expect(page.locator("#issue")).to_be_hidden()
    page.click('[data-act="focus"]')
    expect(page.locator(".side")).to_be_hidden()
    page.keyboard.press("Escape")
    page.click('[data-act="preview"]')
    expect(page.locator(".ribbon")).to_have_count(0)
    page.click('[data-act="plan"]')
    for direction in ["Right"] * 2 + ["Up"] * 3 + ["Right"] * 4 + ["Up"] * 2:
        page.keyboard.press("Arrow" + direction)
    page.click('[data-act="run-plan"]')
    expect(page.locator(".good")).to_contain_text("100점")
    page.locator('[data-act="preview"]').first.click()
    page.click('[data-act="choose"][data-i="1"]')
    page.click('[data-tab="routes"]')
    page.select_option("#route-correct", "directions-142")
    page.select_option("#route-wrong", "!end")
    page.click('[data-act="later"]')
    expect(page.locator(".item.active")).to_have_attribute("data-i", "2")
    page.click('[data-act="preview"]')
    page.click('[data-act="answer"][data-i="0"]')
    page.click('[data-act="next"]')
    expect(page.locator("#title")).to_have_text("영어로 길 찾기")
    page.locator('[data-act="preview"]').first.click()
    expect(page.locator("#title")).to_have_text("영어 길 안내")
    page.reload()
    page.click('[data-act="preview"]')
    page.click('[data-act="answer"][data-i="1"]')
    expect(page.locator(".suggestion")).to_contain_text("진행 종료")
    expect(page.locator('[data-act="next"]')).to_have_count(0)
    page.click('[data-mode="progress"]')
    expect(page.locator(".recent")).to_have_count(0)
    page.click('[data-mode="learn"]')
    page.click('[data-act="choose"][data-i="3"]')
    expect(page.locator('[data-experiment="lever"]')).to_be_visible()
    page.click('[data-act="trial"][data-i="2"]')
    expect(page.locator('[data-tilt="right"]')).to_be_visible()
    page.click('[data-act="choose"][data-i="7"]')
    page.click('[data-act="trial"][data-i="0"]')
    expect(page.locator('[data-plant="A"]')).to_have_attribute("data-observed", "true")
    expect(page.locator('[data-plant="B"]')).to_have_attribute("data-observed", "false")


def learning(page):
    page.click('[data-act="export"]')
    expect(page.locator('[data-act="html"]')).to_be_disabled()
    page.keyboard.press("Escape")
    page.click('[data-mode="learn"]')
    page.click('[data-act="choose"][data-i="1"]')
    page.click('[data-act="answer"][data-i="1"]')
    expect(page.locator(".bad")).to_contain_text("0점")
    page.reload()
    page.click('[data-mode="progress"]')
    expect(page.locator(".recent")).to_have_count(1)
    expect(page.locator(".wrong-review-row")).to_have_count(1)
    expect(page.locator(".wrong-review-row")).to_contain_text("영어 길 안내")
    check_narrow_screen(page)
    page.click('[data-act="retry-wrong"]')
    page.click('[data-act="answer"][data-i="0"]')
    expect(page.locator(".good")).to_contain_text("100점")
    page.click('[data-mode="progress"]')
    expect(page.locator(".recent")).to_have_count(2)
    expect(page.locator(".wrong-review-row")).to_have_count(0)
    expect(page.locator(".empty-review")).to_be_visible()


def gamebook(page):
    def choose(number):
        page.click(f'[data-to="{number}"]')
        expect(page.locator(".folio")).to_have_text(f"{number}쪽")

    def chapter(title, body, scene, ending=None):
        page.fill("#chapter", title)
        page.fill("#body", body)
        page.select_option("#scene", scene)
        if ending is not None:
            page.fill("#ending", ending)

    link = page.get_by_role("link", name="게임북")
    expect(link).to_have_attribute("href", "/book/")
    page.emulate_media(reduced_motion="reduce")
    page.goto(page.url + "book/")
    expect(page.locator("h1")).to_have_text("내 서재")
    expect(page.locator("#books .cover")).to_have_count(3)
    for scene in ("station", "whale", "hill"):
        expect(page.locator(f'.cover[data-scene="{scene}"] svg').first).to_be_visible()
    check_narrow_screen(page)

    page.fill("#query", "미스터리")
    expect(page.locator("#books .cover")).to_have_count(1)
    page.get_by_role("button", name="0시 17분의 승강장 읽기").click()
    choose(9)
    choose(23)
    expect(page.locator(".paper footer")).to_contain_text("추리 2")
    expect(page.locator('[data-to="58"]')).to_be_visible()
    expect(page.locator('[data-to="72"]')).to_have_count(0)
    page.click("#exit")

    page.get_by_role("button", name="고래가 잠든 바다 읽기").click()
    choose(7)
    choose(26)
    expect(page.locator(".paper footer")).to_contain_text("이솔의 신뢰 2")
    expect(page.locator('[data-to="64"]')).to_be_visible()
    expect(page.locator('[data-to="49"]')).to_have_count(0)
    page.click("#mark")
    expect(page.locator("#mark")).to_have_attribute("aria-pressed", "true")
    page.click("#trail")
    page.click("#restart")
    choose(18)
    choose(26)
    expect(page.locator(".paper footer")).to_contain_text("유리 조개")
    expect(page.locator(".paper footer")).to_contain_text("이솔의 신뢰 1")
    expect(page.locator('[data-to="49"]')).to_be_visible()
    expect(page.locator('[data-to="64"]')).to_have_count(0)
    choose(49)
    page.click("#write")
    text = "고래에게 별빛을 노래해 줬어. <b>반짝</b>"
    page.fill("#note", text)
    page.click("#keep")
    expect(page.locator("blockquote")).to_have_text(text)
    expect(page.locator("blockquote b")).to_have_count(0)
    check_narrow_screen(page)
    page.reload()
    page.click('[data-filter="reading"]')
    expect(page.locator("#books .cover")).to_have_count(2)
    page.get_by_role("button", name="고래가 잠든 바다 읽기").click()
    expect(page.locator(".folio")).to_have_text("49쪽")
    expect(page.locator("blockquote")).to_have_text(text)
    page.click("#trail")
    expect(page.locator(".paths h3").last).to_contain_text("1 / 3")
    page.click('[data-route="4"]')
    expect(page.locator(".folio")).to_have_text("26쪽")
    expect(page.locator("#mark")).to_have_attribute("aria-pressed", "true")
    choose(64)
    page.click("#trail")
    expect(page.locator(".paths h3").last).to_contain_text("2 / 3")
    page.click('[data-route="5"]')
    expect(page.locator("blockquote")).to_have_text(text)
    page.click("#exit")

    page.click("#new")
    page.fill('#new-form [name="title"]', "별빛 도서관")
    page.fill('#new-form [name="author"]', "나")
    page.fill('#new-form [name="genre"]', "모험")
    page.click("#new-form button.primary")
    expect(page.locator(".toc [data-page]")).to_have_count(1)
    chapter("문 앞", "유리문 아래에 작은 불빛이 있었어.", "station")
    expect(page.locator("#draft-state")).to_have_text("초안 저장됨")
    page.reload()
    page.click("[data-resume]")
    expect(page.locator("#chapter")).to_have_value("문 앞")
    expect(page.locator("#body")).to_have_value("유리문 아래에 작은 불빛이 있었어.")
    page.click("#save")
    expect(page.locator("#problem")).to_be_visible()
    page.click("#connect")
    expect(page.locator(".toc [data-page]")).to_have_count(2)
    page.fill(".branch .line", "달빛 열쇠를 줍는다")
    page.click(".branch summary")
    page.fill('[data-field="set"]', "달빛 열쇠")
    page.fill('[data-field="gain"]', "관찰")
    page.click(".branch .jump")
    chapter("잠긴 방", "작은 열쇠가 문과 같은 색으로 빛났어.", "archive")
    page.click("#connect")
    page.fill(".branch .line", "문을 열어 본다")
    page.click(".branch summary")
    page.fill('[data-field="requires"]', "달빛 열쇠")
    page.fill(".branch .need", "관찰")
    page.click(".branch .jump")
    chapter("별빛 나무", "책 한 권이 별처럼 빛났어.", "dawn", "어떤 책일까?")
    page.fill("#number", "9")
    page.press("#number", "Tab")
    expect(page.locator('.toc [data-page="9"]')).to_be_visible()
    page.click("#map")
    expect(page.locator(".gb-map-node")).to_have_count(3)
    expect(page.locator(".gb-map-sheet svg path.conditional")).to_have_count(1)
    page.click('[data-jump="2"]')
    expect(page.locator("#chapter")).to_have_value("잠긴 방")
    expect(page.locator(".branch select")).to_have_value("9")
    check_narrow_screen(page)

    page.click("#preview")
    expect(page.locator(".folio")).to_have_text("1쪽")
    choose(2)
    expect(page.locator(".paper footer")).to_contain_text("달빛 열쇠")
    expect(page.locator(".paper footer")).to_contain_text("관찰 1")
    choose(9)
    page.click("#mark")
    page.click("#write")
    page.fill("#note", "미리 읽기에서만 쓴 글")
    page.click("#keep")
    page.click("#exit")
    expect(page.locator("#chapter")).to_have_value("잠긴 방")

    page.click("#source")
    source = page.locator("#inside textarea").input_value()
    manuscript = json.loads(source)
    assert manuscript["title"] == "별빛 도서관"
    assert len(manuscript["book"]["pages"]) == 3
    assert "미리 읽기에서만 쓴 글" not in source
    assert page.evaluate("Object.keys(localStorage).filter(k => k.includes('reading:user-')).length") == 0
    # 이 테스트의 원고는 격리된 메모리 안에서만 복사한다.
    page.evaluate("""() => {
        let copied = "";
        Object.defineProperty(navigator, 'clipboard', {value: {
          writeText: async text => { copied = text; },
          readText: async () => copied
        }});
    }""")
    page.click("#copy")
    expect(page.locator("dialog")).to_be_hidden()
    assert page.evaluate("navigator.clipboard.readText()") == source
    page.click("#save")
    expect(page.locator('[data-filter="mine"]')).to_have_attribute("aria-pressed", "true")
    expect(page.locator("[data-resume]")).to_have_count(0)
    page.get_by_role("button", name="별빛 도서관 읽기", exact=True).click()
    expect(page.locator(".folio")).to_have_text("1쪽")
    choose(2)
    choose(9)
    expect(page.locator("blockquote")).to_have_count(0)
    expect(page.locator("#mark")).to_have_attribute("aria-pressed", "false")
    page.click("#exit")
    page.click("#paste")
    page.fill("#source", source)
    page.click("#import")
    expect(page.locator("#book-name")).to_have_value("별빛 도서관")
    page.fill("#book-name", "별빛 도서관 속편")
    page.click("#save")
    expect(page.locator("#books .cover")).to_have_count(2)
    page.reload()
    page.click('[data-filter="mine"]')
    expect(page.locator("#books .cover")).to_have_count(2)
    page.get_by_role("button", name="별빛 도서관 속편 읽기").click()
    expect(page.locator(".folio")).to_have_text("1쪽")
    check_narrow_screen(page)


def kit(page):
    link = page.get_by_role("link", name="과학 키트")
    expect(link).to_have_attribute("href", "/kit/")
    page.emulate_media(reduced_motion="no-preference")
    page.goto(page.url + "kit/")
    expect(page.locator("h1")).to_have_text("내 종이 헬리콥터")
    page.click("#open-kit")
    expect(page.locator(".lk-figure")).to_have_count(3)
    page.click("#close-kit")
    expect(page.locator("#instructions")).to_be_hidden()
    page.click(".lw-clear")
    page.click(".lw-undo")
    expect(page.locator("#drawing .lw-ink polyline")).to_have_count(5)
    page.click(".lw-clear")
    page.click('[aria-label="보라 색연필"]')
    page.locator("#drawing .lw-board").scroll_into_view_if_needed()
    board = page.locator("#drawing .lw-board").bounding_box()
    assert board
    page.mouse.move(board["x"] + 30, board["y"] + 23)
    page.mouse.down()
    page.mouse.move(board["x"] + board["width"] - 30, board["y"] + 40, steps=8)
    page.mouse.up()
    points = page.locator("#drawing .lw-ink polyline").get_attribute("points")
    page.click(".lw-done")
    expect(page.locator("#craft polyline")).to_have_attribute("points", points)
    expect(page.locator("#craft polyline")).to_have_attribute("stroke", "#785a85")
    page.click("#again")
    expect(page.locator("#craft")).to_have_class("craft is-flying")
    page.click("#motion")
    expect(page.locator("body")).to_have_attribute("data-motion", "off")
    page.click("#motion")
    expect(page.locator("body")).to_have_attribute("data-motion", "on")
    page.select_option("#prediction-a", "cw")
    page.select_option("#observation-a", "cw")
    page.select_option("#prediction-b", "cw")
    page.select_option("#observation-b", "ccw")
    expect(page.locator("#result-a")).to_contain_text("예상대로")
    expect(page.locator("#result-b")).to_contain_text("예상과 다른")
    expect(page.locator("#compare")).to_contain_text("도는 방향이 바뀌었어")
    page.fill("#note", "더 작은 날개도 살펴보고 싶어")
    page.click("#clear-records")
    expect(page.locator("#note")).to_have_value("")
    expect(page.locator("#prediction-a")).to_have_value("")
    expect(page.locator("#observation-b")).to_have_value("")
    expect(page.locator("#compare")).to_contain_text("고르면")
    check_narrow_screen(page)
    page.reload()
    expect(page.locator("#craft polyline")).to_have_count(5)
    expect(page.locator("#prediction-a")).to_have_value("")


def toy_decoder(page, url):
    # 실제 저장 형식은 검증된 TypeScript 저장 모듈로 읽는다.
    # 테스트 전용 모듈은 이 브라우저 컨텍스트에서만 제공한다.
    decoder_url = url + "__test-family.mjs"
    family_js = "./" + (build.TS_OUT / "studio/toy/family.js").relative_to(
        build.ROOT
    ).as_posix()
    saves_js = "./" + (build.TS_OUT / "studio/toy/saves.js").relative_to(
        build.ROOT
    ).as_posix()
    module_source = (
        f"export {{ change, LIMIT, encodeFamily, encodeDrawingRecord }} from {json.dumps(family_js)};\n"
        f"export {{ readPersistedFamily, openPersistentBook, TOY_DB_NAME, "
        f"TOY_DB_MARKER_KEY }} from {json.dumps(saves_js)};"
    )
    decoder = subprocess.check_output(
        [
            build.ESBUILD,
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--log-level=warning",
            "--sourcefile=toy-fixture.mjs",
        ],
        cwd=build.ROOT,
        input=module_source.encode(),
    )
    page.context.route(
        decoder_url,
        lambda route: route.fulfill(
            status=200, content_type="text/javascript", body=decoder
        ),
    )
    return decoder_url


def toy(page):
    key = "ludus.toy.v2"
    legacy_key = "ludus.toy.v1"
    root = page.url
    url = root + "toy/"
    decoder_url = toy_decoder(page, url)

    def remembered():
        # 모든 비동기 저장이 끝난 뒤 권위 저장소를 읽는다.
        expect(page.locator("#album")).to_have_attribute("aria-busy", "false")
        return page.evaluate(
            """async decoder => {
                const {readPersistedFamily} = await import(decoder);
                const family = await readPersistedFamily(() => indexedDB);
                if (!family) return null;
                const {version, room, active, friends} = family;
                return {
                    version, room, active,
                    friends: friends.map(({id, ink, position, dance, care}) =>
                        ({id, ink, position, dance, care}))
                };
            }""",
            decoder_url,
        )

    def reset_book(*, legacy=None, v2=None, reset_marker=True):
        # 이 테스트의 독립된 브라우저 컨텍스트에 있는 저장소만 초기화함.
        # 낙서책에서 벗어나 저장 연결을 닫은 뒤 DB의 삭제 완료를 기다림.
        page.goto(root)
        page.evaluate(
            """async ({decoder, key, legacyKey, legacy, v2, resetMarker}) => {
                const {TOY_DB_NAME, TOY_DB_MARKER_KEY} = await import(decoder);
                await new Promise((resolve, reject) => {
                    const request = indexedDB.deleteDatabase(TOY_DB_NAME);
                    request.onsuccess = () => resolve();
                    request.onerror = () => reject(request.error);
                    request.onblocked = () => reject(new Error('테스트 DB 삭제 대기'));
                });
                if (resetMarker) localStorage.removeItem(TOY_DB_MARKER_KEY);
                for (const [name, value] of [[key, v2], [legacyKey, legacy]]) {
                    if (value === null) localStorage.removeItem(name);
                    else localStorage.setItem(name, value);
                }
            }""",
            {
                "decoder": decoder_url, "key": key, "legacyKey": legacy_key,
                "legacy": legacy, "v2": v2, "resetMarker": reset_marker,
            },
        )

    def members(family):
        return {member["id"]: member for member in family["friends"]}

    def current(family):
        return members(family)[family["active"]]

    def actor_is(actor):
        expect(friend).to_have_attribute("data-id", str(actor))
        assert remembered()["active"] == actor

    def album_action(action, actor=None):
        selector = f'[data-album="{action}"]'
        if actor is not None:
            selector += f'[data-id="{actor}"]'
        return page.locator(selector)

    def open_album():
        page.click("#album")
        expect(album).to_be_visible()

    def album_group(actor):
        if actor:
            group = str((actor - 1) // 5)
            album_action("page").select_option(group)
            expect(album).to_have_attribute("data-group", group)

    def select(actor):
        open_album()
        album_group(actor)
        album_action("select", actor).click()
        expect(album).to_have_count(0)
        actor_is(actor)

    def stroke(color, width, points, *, existing=0, save=True):
        expect(paint).to_be_visible()
        if paint.locator('[data-paint="start-over"]').is_visible():
            page.once("dialog", lambda dialog: dialog.accept())
            paint.locator('[data-paint="start-over"]').click()
        paths = paint.locator('[data-paint="strokes"] path')
        expect(paths).to_have_count(existing)
        paint.get_by_role("button", name=color, exact=True).click()
        paint.get_by_role("button", name=width, exact=True).click()
        board = paint.locator(".paint-board").bounding_box()
        assert board

        def paper_point(point):
            return (
                board["x"] + board["width"] * point[0],
                board["y"] + board["height"] * point[1],
            )

        page.mouse.move(*paper_point(points[0]))
        page.mouse.down()
        for point in points[1:]:
            page.mouse.move(*paper_point(point), steps=7)
        page.mouse.up()
        expect(paths).to_have_count(existing + 1)
        action = "save" if save else "close"
        paint.locator(f'[data-paint="{action}"]').click()
        expect(paint).to_have_count(0)

    def teach(dx_ratio, dy_ratio):
        book = stage.bounding_box()
        character = friend.bounding_box()
        assert book and character
        x = character["x"] + character["width"] / 2
        y = character["y"] + character["height"] / 2
        dx, dy = book["width"] * dx_ratio, book["height"] * dy_ratio
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=10)
        page.mouse.move(x + dx * 1.3, y + dy * 0.5, steps=10)
        page.mouse.move(x, y, steps=10)
        page.mouse.up()
        expect(page.locator("#memory")).to_be_visible()
        page.click("#keep")
        expect(page.locator("#memory")).to_be_hidden()
        learned = current(remembered())["dance"]
        assert learned[0] == {"x": 0, "y": 0, "angle": 0}
        assert len(learned) > 1
        assert any(frame["x"] or frame["y"] for frame in learned)
        return learned

    def play_dance(selector, *, tap=False):
        expect(page.locator("#friend.dancing")).to_have_count(0)
        if tap:
            page.tap(selector)
        else:
            page.click(selector)
        expect(page.locator("#friend.dancing")).to_be_visible()
        expect(page.locator("#friend.dancing")).to_have_count(0)

    def remove(actor, *, cancel=False):
        open_album()
        album_group(actor)
        album_action("remove", actor).click()
        expect(confirmation).to_be_visible()
        album_action("cancel" if cancel else "confirm").click()
        expect(confirmation).to_have_count(0)
        if cancel:
            expect(album).to_be_visible()
        else:
            expect(album).to_have_count(0)

    link = page.get_by_role("link", name="낙서책", exact=True)
    expect(link).to_have_attribute("href", "/toy/")
    page.emulate_media(reduced_motion="no-preference")
    page.goto(url)
    stage = page.locator("#stage")
    friend = page.locator("#friend")
    paint = page.locator(".toy-paint")
    album = page.locator("dialog.toy-album[open]")
    confirmation = page.locator("dialog.toy-album-confirm[open]")
    expect(stage).to_have_attribute("data-room", "bedroom")
    expect(friend).to_have_attribute("data-id", "0")
    expect(friend).to_be_visible()

    # 실제 포인터 경로로 귤이에게 두 번의 움직임을 가르친다.
    book = stage.bounding_box()
    character = friend.bounding_box()
    assert book and character
    x = character["x"] + character["width"] / 2
    y = character["y"] + character["height"] / 2
    dx = book["width"] * 0.085
    dy = book["height"] * 0.16
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y - dy, steps=12)
    page.mouse.move(x + dx * 2, y, steps=12)
    page.mouse.move(x + dx, y - dy / 2, steps=12)
    page.mouse.move(x, y, steps=12)
    page.mouse.up()
    expect(page.locator("#memory")).to_be_visible()
    expect(page.locator("#keep")).to_be_visible()
    # 모서리를 살짝 들췄다 놓아도 고르지 않은 춤을 잃지 않는다.
    corner = page.locator("#turn").bounding_box()
    assert corner
    cx = corner["x"] + corner["width"] / 2
    cy = corner["y"] + corner["height"] / 2
    before = remembered()
    page.mouse.move(cx, cy)
    page.mouse.down()
    page.mouse.move(cx - book["width"] * 0.14, cy, steps=4)
    expect(page.locator("#flip")).to_be_visible()
    page.mouse.up()
    expect(page.locator("#flip")).to_be_hidden()
    assert remembered() == before
    expect(page.locator("#keep")).to_be_visible()
    page.click("#keep")
    expect(page.locator("#memory")).to_be_hidden()
    taught = remembered()
    assert taught["version"] == 2
    assert taught["room"] == "bedroom"
    assert taught["active"] == 0
    orange = current(taught)
    assert orange["dance"][0] == {"x": 0, "y": 0, "angle": 0}
    assert len(orange["dance"]) > 1
    assert any(frame["x"] or frame["y"] for frame in orange["dance"])
    play_dance("#dance")

    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "garden")
    garden = remembered()
    assert garden["room"] == "garden"
    assert current(garden)["dance"] == orange["dance"]
    assert abs(current(garden)["position"]["x"] + orange["position"]["x"] - 1200) < 0.01
    assert current(garden)["position"]["y"] == orange["position"]["y"]
    page.reload()
    expect(stage).to_have_attribute("data-room", "garden")
    actor_is(0)
    assert remembered() == garden
    play_dance("#friend")
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "bedroom")
    assert remembered() == taught

    # 빈 슬롯의 그림판은 바로 열리고, 닫으면 빈 슬롯 그대로다.
    first_shape = [(0.24, 0.64), (0.48, 0.28), (0.76, 0.64)]
    page.click("#draw")
    expect(album).to_have_count(0)
    expect(paint.locator('[data-paint="save"]')).to_be_disabled()
    stroke("보라", "굵은 선", first_shape, save=False)
    assert remembered() == taught

    # 첫 그림은 현재 춤을 물려받지만 각자의 몸짓으로 기억된다.
    page.click("#draw")
    expect(album).to_have_count(0)
    stroke("보라", "굵은 선", first_shape)
    actor_is(1)
    assert current(remembered())["dance"] == orange["dance"]
    assert members(remembered())[0] == orange
    teach(-0.09, -0.12)
    drawn = remembered()
    first_friend = current(drawn)
    assert first_friend["dance"] != orange["dance"]
    assert len(first_friend["ink"]) == 1
    assert first_friend["ink"][0]["color"] == "#8465b8"
    assert first_friend["ink"][0]["width"] == 27
    assert len(first_friend["ink"][0]["points"]) > 1
    drawn_path = friend.locator('svg path[stroke="#8465b8"]')
    expect(drawn_path).to_have_count(1)
    path = drawn_path.get_attribute("d")
    page.reload()
    expect(stage).to_have_attribute("data-room", "bedroom")
    actor_is(1)
    expect(drawn_path).to_have_attribute("d", path)
    assert remembered() == drawn

    page.click("#hide")
    expect(page.locator("#covers button")).to_have_count(3)
    expect(page.locator("#finish")).to_be_visible()
    page.click("#finish")
    expect(page.locator("#covers")).to_be_hidden()

    page.set_viewport_size({"width": 375, "height": 812})
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    play_dance("#friend", tap=True)
    page.tap("#guide")
    expect(page.locator("#help")).to_be_visible()
    page.tap("#play")
    expect(page.locator("#help")).to_be_hidden()
    page.tap("#turn")
    expect(stage).to_have_attribute("data-room", "garden")
    assert current(remembered())["ink"] == first_friend["ink"]
    assert current(remembered())["dance"] == first_friend["dance"]
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.set_viewport_size({"width": 1366, "height": 900})
    page.goto(url)
    expect(stage).to_have_attribute("data-room", "garden")
    expect(drawn_path).to_have_attribute("d", path)

    # 이어 그리기도 닫으면 원래 그림으로 돌아온다.
    before_edit = remembered()
    open_album()
    album_action("edit", 1).click()
    stroke("노랑", "가는 선", [(0.44, 0.44), (0.57, 0.49)], existing=1, save=False)
    assert remembered() == before_edit

    # 다른 탭에서 먼저 연 오래된 책을 넘겨도 새 그림을 덮어쓰지 않는다.
    stale = page.context.new_page()
    try:
        stale.goto(url)
        expect(stale.locator("#stage")).to_have_attribute("data-room", "garden")
        open_album()
        album_action("edit", 1).click()
        expect(album).to_have_count(0)
        stroke("노랑", "가는 선", [(0.44, 0.44), (0.57, 0.49)], existing=1)
        latest = remembered()
        assert len(current(latest)["ink"]) == 2
        assert current(latest)["dance"] == first_friend["dance"]
        stale.click("#turn")
        expect(stale.locator("#warning")).to_be_visible()
        assert remembered() == latest
    finally:
        stale.close()

    # 여러 친구의 상태를 확인하는 동안 장식 애니메이션을 쉬게 한다.
    # 가르친 고정 틱 몸짓은 동작 줄이기 설정에서도 실제로 재생된다.
    page.emulate_media(reduced_motion="reduce")

    # 네 친구를 더 그리고 각각 다른 몸짓을 저장한다. 앞서 만든 친구들의
    # 상태와 비교하며 모음집의 추가와 주 화면의 그리기를 모두 사용한다.
    samples = [
        (2, "초록", "#338d79", [(0.23, 0.3), (0.49, 0.68), (0.73, 0.3)], 0.06, -0.08),
        (3, "하늘", "#438ec4", [(0.25, 0.35), (0.72, 0.35), (0.49, 0.72)], -0.08, 0.06),
        (4, "분홍", "#da7195", [(0.3, 0.25), (0.3, 0.69), (0.72, 0.69)], 0.12, -0.04),
        (5, "빨강", "#ce4941", [(0.24, 0.6), (0.7, 0.3), (0.52, 0.72)], -0.05, -0.1),
    ]
    for actor, color, hex_color, points, dx_ratio, dy_ratio in samples:
        earlier = members(remembered())
        if actor == 2:
            open_album()
            album_action("add").click()
            expect(album).to_have_count(0)
        else:
            page.click("#draw")
            expect(album).to_have_count(0)
        stroke(color, "보통 선", points)
        actor_is(actor)
        teach(dx_ratio, dy_ratio)
        now = remembered()
        assert set(members(now)) == set(earlier) | {actor}
        assert all(members(now)[old_id] == old for old_id, old in earlier.items())
        assert current(now)["ink"][0]["color"] == hex_color

    full = remembered()
    assert set(members(full)) == set(range(6))
    assert len({json.dumps(member["dance"]) for member in full["friends"]}) == 6
    assert len({json.dumps(member["ink"]) for member in full["friends"]}) == 6
    # 한 장의 다섯 칸이 찼어도 다음 장의 빈자리에 새로 그릴 수 있다.
    open_album()
    expect(album).to_be_visible()
    expect(paint).to_have_count(0)
    expect(album.locator('[data-album="select"]')).to_have_count(6)
    expect(album).to_have_attribute("data-group", "0")
    expect(album_action("next")).to_be_enabled()
    album_action("vacancy").click()
    expect(album).to_have_attribute("data-group", "1")
    expect(album.locator('[data-slot="6"] [data-album="add"]')).to_be_enabled()
    expect(album.locator('[data-album="select"]')).to_have_count(1)
    album_action("prev").click()
    expect(album).to_have_attribute("data-group", "0")
    album_action("close").click()
    expect(album).to_have_count(0)
    assert remembered() == full
    expect(page.locator("#pals .actor")).to_have_count(4)

    # 다른 친구를 골라 이어 그릴 때도 그림 이외의 기억은 그대로다.
    earlier = members(full)
    open_album()
    album_action("edit", 3).click()
    stroke("연두", "가는 선", [(0.34, 0.45), (0.47, 0.54)], existing=1)
    actor_is(3)
    full = remembered()
    edited = current(full)
    assert edited["ink"][:-1] == earlier[3]["ink"]
    assert edited["ink"][-1]["color"] == "#87ab48"
    assert edited["dance"] == earlier[3]["dance"]
    assert edited["position"] == earlier[3]["position"]
    assert all(
        members(full)[actor] == item for actor, item in earlier.items() if actor != 3
    )

    # 휴대폰에서도 다섯 친구가 모음집에 들어 있고 선택할 수 있다.
    page.set_viewport_size({"width": 375, "height": 812})
    page.tap("#album")
    expect(album).to_be_visible()
    expect(album_action("vacancy")).to_be_visible()
    expect(album_action("next")).to_be_enabled()
    expect(album.locator('[data-album="select"]')).to_have_count(6)
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    album_action("select", 3).tap()
    actor_is(3)
    page.set_viewport_size({"width": 1366, "height": 900})

    # 화면에 한 친구를 선택해도 다른 친구들의 원본과 춤은 바뀌지 않는다.
    colors = ["#8465b8", "#338d79", "#438ec4", "#da7195", "#ce4941"]
    for actor, color in enumerate(colors, 1):
        select(actor)
        expect(friend.locator(f'svg path[stroke="{color}"]')).to_have_count(1)
        assert members(remembered()) == members(full)
        expect(page.locator("#pals .actor")).to_have_count(4)
        siblings = page.locator("#pals .actor").evaluate_all(
            "nodes => nodes.map(node => Number(node.dataset.id))"
        )
        assert set(siblings) == set(range(1, 6)) - {actor}
    page.click("#dance")
    expect(page.locator("#friend.dancing")).to_be_visible()
    expect(page.locator("#pals .actor.dancing")).to_have_count(4)
    expect(page.locator("#friend.dancing")).to_have_count(0)
    expect(page.locator("#pals .actor.dancing")).to_have_count(0)
    assert members(remembered()) == members(full)
    page.locator('#pals .actor[data-id="1"]').click()
    actor_is(1)
    expect(page.locator("#friend.dancing")).to_have_count(0)
    select(0)
    assert current(remembered())["ink"] == []
    select(1)

    # 삭제 취소와 삭제 확정, 되돌리기는 활성 친구와 모든 그림을 보존한다.
    before_remove = remembered()
    remove(1, cancel=True)
    assert remembered() == before_remove
    expect(album_action("select", 1)).to_be_visible()
    album_action("close").click()
    remove(1)
    after_remove = remembered()
    assert set(members(after_remove)) == set(range(6)) - {1}
    assert all(
        members(after_remove)[actor] == item
        for actor, item in members(before_remove).items()
        if actor != 1
    )
    expect(page.locator("#undo-remove")).to_be_visible()
    page.click("#undo-remove")
    expect(page.locator("#undo-remove")).to_be_hidden()
    actor_is(1)
    assert remembered() == before_remove
    page.reload()
    actor_is(1)
    assert remembered() == before_remove

    # 삭제한 슬롯을 새 그림으로 채워도 나머지 친구들의 기억은 그대로다.
    select(2)
    remove(1)
    actor_is(2)
    survivors = members(remembered())
    page.click("#draw")
    expect(album).to_have_count(0)
    stroke("갈색", "보통 선", [(0.29, 0.32), (0.68, 0.42), (0.41, 0.7)])
    actor_is(1)
    teach(0.05, 0.1)
    replaced = remembered()
    assert set(members(replaced)) == set(range(6))
    assert all(members(replaced)[actor] == item for actor, item in survivors.items())
    assert current(replaced)["ink"][0]["color"] == "#966348"
    assert current(replaced)["ink"] != first_friend["ink"]
    assert current(replaced)["dance"] != first_friend["dance"]
    expect(page.locator("#undo-remove")).to_be_hidden()
    page.reload()
    actor_is(1)
    assert remembered() == replaced
    expect(friend.locator('svg path[stroke="#966348"]')).to_have_count(1)

    # 모든 친구의 기억이 함께 방을 이동하며 두 번의 넘김으로 돌아온다.
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "bedroom")
    turned = remembered()
    for actor, old in members(replaced).items():
        moved = members(turned)[actor]
        assert moved["ink"] == old["ink"] and moved["dance"] == old["dance"]
        assert abs(moved["position"]["x"] + old["position"]["x"] - 1200) < 0.01
        assert moved["position"]["y"] == old["position"]["y"]
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "garden")
    assert remembered() == replaced

    # 먹이고 안아주며 함께 놀면 친구가 자란다. 다른 친구들은 그대로다.
    expect(friend).to_have_attribute("data-stage", "0")
    before_care = remembered()
    care_history = ["snack", "hug", "snack", "play", "snack"]

    def care_for(care):
        page.click("#care")
        option = page.locator(f'[data-care="{care}"]')
        expect(option).to_be_visible()
        option.click()
        expect(option).to_be_hidden()
        if care == "play":
            expect(page.locator("#friend.dancing")).to_have_count(0)

    care_for(care_history[0])
    first_care = remembered()
    care_for(care_history[0])
    assert remembered() == first_care
    expect(friend).to_have_attribute("data-stage", "0")
    care_for(care_history[1])
    expect(friend).to_have_attribute("data-stage", "1")
    for care in care_history[2:]:
        care_for(care)
    expect(friend).to_have_attribute("data-stage", "2")
    expect(friend).to_have_attribute("data-trait", "snack")
    expect(friend.locator(".shape")).to_be_visible()
    grown = remembered()
    assert current(grown)["ink"] == current(before_care)["ink"]
    assert current(grown)["dance"] == current(before_care)["dance"]
    assert current(grown)["care"] == care_history
    assert all(
        members(grown)[actor] == item
        for actor, item in members(before_care).items()
        if actor != 1
    )
    care_for("hug")
    assert remembered() == grown
    page.reload()
    actor_is(1)
    expect(friend).to_have_attribute("data-stage", "2")
    expect(friend).to_have_attribute("data-trait", "snack")
    assert remembered() == grown

    # 6번째 친구를 실제로 그리면 다음 다섯 칸의 모임으로 이동한다.
    open_album()
    expect(album).to_have_attribute("data-group", "0")
    album_action("next").click()
    expect(album).to_have_attribute("data-group", "1")
    album.locator('[data-slot="6"] [data-album="add"]').click()
    expect(album).to_have_count(0)
    stroke("하늘", "가는 선", [(0.3, 0.32), (0.7, 0.32), (0.52, 0.76)])
    actor_is(6)
    six = remembered()
    assert set(members(six)) == set(range(7))
    assert all(members(six)[actor] == member for actor, member in members(grown).items())
    expect(page.locator("#pals .actor")).to_have_count(0)
    select(1)
    expect(page.locator("#pals .actor")).to_have_count(4)
    select(6)
    expect(page.locator("#pals .actor")).to_have_count(0)
    assert members(remembered()) == members(six)

    # 남은 94개 빈 슬롯은 실제 모델·IndexedDB 저장 경로로 채운다.
    # 100번 친구와 마지막 장의 브라우저 조작은 아래에서 직접 수행한다.
    page.goto(root)
    seeded = page.evaluate(
        """async decoder => {
            const {change, LIMIT, openPersistentBook} = await import(decoder);
            const notices = [];
            const book = await openPersistentBook(
                () => localStorage, () => indexedDB, issue => notices.push(issue)
            );
            let family = book.initial;
            while (family.friends.length - 1 < LIMIT) {
                const offset = family.friends.length % 25;
                const ink = [{
                    color: "#438ec4", width: 8,
                    points: [{x: 80 + offset, y: 90}, {x: 260, y: 230}]
                }];
                family = change(family, {type: "add", ink});
            }
            family = change(family, {type: "select", id: LIMIT});
            return {saved: await book.save(family), notices};
        }""",
        decoder_url,
    )
    assert seeded["saved"], seeded["notices"]
    page.goto(url)
    actor_is(100)
    hundred = remembered()
    assert set(members(hundred)) == set(range(101))
    assert all(members(hundred)[actor] == member for actor, member in members(six).items())
    expect(page.locator("#pals .actor")).to_have_count(4)
    assert set(page.locator("#pals .actor").evaluate_all(
        "nodes => nodes.map(node => Number(node.dataset.id))"
    )) == set(range(96, 100))

    page.click("#draw")
    expect(album).to_be_visible()
    expect(paint).to_have_count(0)
    expect(album).to_have_attribute("data-group", "19")
    expect(album_action("page").locator("option")).to_have_count(20)
    expect(album_action("add")).to_be_disabled()
    expect(album_action("next")).to_be_disabled()
    expect(album.locator(".album-summary")).to_contain_text("100 / 100")
    expect(album.locator('[data-album="select"]')).to_have_count(6)
    album_action("close").click()
    assert remembered() == hundred
    select(1)
    select(100)
    assert remembered() == hundred

    # 마지막 친구도 수정할 수 있고 다른 100명의 그림과 몸짓은 보존된다.
    open_album()
    album_group(100)
    album_action("edit", 100).click()
    stroke("연두", "보통 선", [(0.37, 0.44), (0.58, 0.52)], existing=1)
    actor_is(100)
    last_edited = remembered()
    assert current(last_edited)["ink"][:-1] == current(hundred)["ink"]
    assert current(last_edited)["ink"][-1]["color"] == "#87ab48"
    assert current(last_edited)["dance"] == current(hundred)["dance"]
    assert current(last_edited)["position"] == current(hundred)["position"]
    assert all(
        members(last_edited)[actor] == member
        for actor, member in members(hundred).items() if actor != 100
    )
    page.reload()
    actor_is(100)
    expect(friend.locator('svg path[stroke="#87ab48"]')).to_have_count(1)
    assert remembered() == last_edited
    remove(100)
    assert set(members(remembered())) == set(range(100))
    expect(page.locator("#undo-remove")).to_be_visible()
    page.click("#undo-remove")
    actor_is(100)
    assert remembered() == last_edited
    page.reload()
    actor_is(100)
    assert remembered() == last_edited
    page.set_viewport_size({"width": 375, "height": 812})
    page.tap("#album")
    expect(album).to_be_visible()
    expect(album).to_have_attribute("data-group", "19")
    expect(album_action("add")).to_be_disabled()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    album_action("select", 100).tap()
    actor_is(100)
    page.set_viewport_size({"width": 1366, "height": 900})

    # v1 단일 친구가 v2로 이행되어도 기존 원본과 몸짓, 위치가 같다.
    legacy = {
        "version": 1,
        "room": "garden",
        "ink": [
            {
                "color": "#8465b8",
                "width": 12,
                "points": [{"x": 80, "y": 90}, {"x": 280, "y": 215}],
            }
        ],
        "position": {"x": 780, "y": 360},
        "dance": [
            {"x": 0, "y": 0, "angle": 0},
            {"x": -12, "y": -26, "angle": -4},
            {"x": 0, "y": 0, "angle": 0},
        ],
    }

    def migrate(old):
        raw = json.dumps(old, separators=(",", ":"))
        reset_book(legacy=raw)
        page.goto(url)
        expect(stage).to_have_attribute("data-room", old["room"])
        actor = 1 if old["ink"] else 0
        actor_is(actor)
        migrated = remembered()
        assert migrated["version"] == 2 and migrated["room"] == old["room"]
        assert set(members(migrated)) == ({0, 1} if actor else {0})
        for field in ("ink", "position", "dance"):
            assert current(migrated)[field] == old[field]
        assert current(migrated)["care"] == []
        assert page.evaluate("key => localStorage.getItem(key)", legacy_key) == raw
        page.reload()
        assert remembered() == migrated
        return raw

    migrate({**legacy, "ink": []})
    raw = migrate(legacy)
    expect(friend.locator('svg path[stroke="#8465b8"]')).to_have_count(1)
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "bedroom")
    after_migration = remembered()
    assert after_migration["room"] == "bedroom"
    assert page.evaluate("key => localStorage.getItem(key)", legacy_key) == raw
    page.reload()
    expect(stage).to_have_attribute("data-room", "bedroom")
    assert remembered() == after_migration

    # 기존 v2 localStorage도 새 IDB로 이행하지만 이전 문자열은 남긴다.
    raw_v2 = page.evaluate(
        """async decoder => {
            const {readPersistedFamily, encodeFamily} = await import(decoder);
            return encodeFamily(await readPersistedFamily(() => indexedDB));
        }""",
        decoder_url,
    )
    reset_book(legacy=raw, v2=raw_v2)
    page.goto(url)
    actor_is(1)
    assert remembered() == after_migration
    assert page.evaluate("key => localStorage.getItem(key)", key) == raw_v2
    assert page.evaluate("key => localStorage.getItem(key)", legacy_key) == raw
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "garden")
    assert remembered()["room"] == "garden"
    assert page.evaluate("key => localStorage.getItem(key)", key) == raw_v2

    # 권위 저장소가 사라졌다면 이전의 부분적으로 오래된 복사본으로 돌아가지 않는다.
    assert page.evaluate(
        """async decoder => {
            const {TOY_DB_MARKER_KEY} = await import(decoder);
            return localStorage.getItem(TOY_DB_MARKER_KEY) !== null;
        }""",
        decoder_url,
    )
    reset_book(legacy=raw, v2=raw_v2, reset_marker=False)
    page.goto(url)
    expect(page.locator("#warning")).to_be_visible()
    expect(friend).to_have_attribute("data-id", "0")
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "garden")
    assert remembered() is None
    assert page.evaluate("key => localStorage.getItem(key)", key) == raw_v2
    assert page.evaluate("key => localStorage.getItem(key)", legacy_key) == raw

    # 손상된 v2는 이전 v1이 남아 있어도 덮어쓰지 않는다.
    reset_book(legacy=raw, v2="broken")
    page.goto(url)
    expect(page.locator("#warning")).to_be_visible()
    expect(friend).to_have_attribute("data-id", "0")
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "garden")
    assert remembered() is None
    assert page.evaluate("key => localStorage.getItem(key)", key) == "broken"
    assert page.evaluate("key => localStorage.getItem(key)", legacy_key) == raw

    # 손상된 v1은 v2가 없을 때 별도로 검사한다.
    reset_book(legacy="broken")
    page.goto(url)
    expect(page.locator("#warning")).to_be_visible()
    expect(friend).to_have_attribute("data-id", "0")
    page.click("#turn")
    expect(stage).to_have_attribute("data-room", "garden")
    assert remembered() is None
    assert page.evaluate("key => localStorage.getItem(key)", key) is None
    assert page.evaluate("key => localStorage.getItem(key)", legacy_key) == "broken"


def journey(page):
    page.emulate_media(reduced_motion="reduce")
    page.goto(page.url + "toy/")
    page.tap("#draw")
    page.tap('[data-paint="hamster"]')
    page.tap('[data-paint="save"]')
    expect(page.locator("#friend")).to_have_attribute("data-form", "round")
    expect(page.locator("#album")).to_have_attribute("aria-busy", "false")
    page.tap("#journey")
    book = page.locator(".journey")
    expect(book.locator(".tale-stages button")).to_have_count(3)
    expect(book.locator(".tale-copy p")).to_contain_text("동글동글")
    page.click('[data-do="rename"]')
    book.locator("input").fill("<b>bad</b>")
    book.locator("form [type=submit]").click()
    expect(book.locator("[role=alert]")).to_be_visible()
    book.locator("input").fill("땅콩이")
    book.locator("form [type=submit]").click()
    expect(book.locator("h2")).to_contain_text("땅콩이")
    expect(page.locator("#album")).to_have_attribute("aria-busy", "false")
    page.click('[data-picture="2"]')
    expect(book.locator("[data-future]")).to_have_count(3)
    page.click('[data-future="2"]')
    expect(book.locator('[data-picture="2"]')).to_contain_text("무지개방울")
    expect(page.locator("#friend")).to_have_attribute("data-stage", "0")
    page.click('[data-do="care"]')
    expect(page.locator("#nurture")).to_be_visible()
    page.click('[data-care="snack"]')
    page.click("#care")
    page.click('[data-care="hug"]')
    expect(page.locator("#friend")).to_have_attribute("data-stage", "1")
    expect(page.locator("#album")).to_have_attribute("aria-busy", "false")
    page.reload()
    expect(page.locator("#friend")).to_have_attribute("aria-label", "땅콩이, 방울귀")
    page.set_viewport_size({"width": 390, "height": 844})
    page.tap("#journey")
    expect(book.locator(".tale-hero .shape")).to_be_visible()
    page.tap('.journey-bar [data-mode="story"]')
    expect(book.locator(".tale-copy")).to_contain_text("땅콩이")
    for step in [4, 12]:
        page.tap(f'[data-choice="{step}"]')
    expect(book.locator("h2")).to_have_text("베개 옆에서 반짝")
    page.tap('[data-do="back"]')
    page.tap('[data-choice="9"]')
    expect(book.locator("h2")).to_have_text("밤하늘의 새 친구")
    page.tap('[data-do="again"]')
    page.tap('[data-choice="7"]')
    page.tap('[data-choice="15"]')
    expect(book.locator("h2")).to_have_text("물속에 뜬 보름달")
    book.locator('.tale-copy [data-mode="path"]').tap()
    page.tap('[data-move="left"]')
    page.tap('[data-do="run"]')
    expect(book.locator(".blocked")).to_have_count(1)
    page.tap('[data-do="undo"]')
    for index, moves in enumerate([
        ["right", "right", "up"],
        ["right", "right", "up", "up", "right"],
        ["right", "up"],
    ]):
        for move in moves:
            page.tap(f'[data-move="{move}"]')
        if index == 2:
            page.tap('[data-do="twice"]')
            expect(book.locator(".trail-code")).to_have_text("→↑→↑")
        page.tap('[data-do="run"]')
        expect(book.locator("[data-solved=true]")).to_be_visible()
        if index < 2:
            page.tap('[data-do="run"]')
    expect(book.locator(".trail-status")).to_contain_text("모든 길")
    for width, height in [(320, 568), (568, 320), (768, 1024)]:
        page.set_viewport_size({"width": width, "height": height})
        for mode in ["picture", "story", "path"]:
            page.tap(f'.journey-bar [data-mode="{mode}"]')
            assert book.evaluate("el => el.clientWidth >= el.scrollWidth")
    page.keyboard.press("Escape")
    expect(book).to_have_count(0)
    expect(page.locator("#friend")).to_have_attribute("aria-label", "땅콩이, 방울귀")


def motion(page):
    result = page.locator("#result-status")
    expect(result).to_have_attribute("data-state", "active")
    expect(page.locator("#remaining")).to_have_text("6")
    page.click("#preset-hard")
    expect(page.locator("#velocity")).to_have_text("+1")
    page.reload()
    expect(page.locator("#preset-hard")).to_have_attribute("aria-pressed", "true")
    page.click("#preset-easy")
    page.keyboard.press("d")
    expect(page.locator("#position")).to_have_text("3")
    expect(page.locator("#position-chart svg")).to_be_visible()
    expect(page.locator("#velocity-chart svg")).to_be_visible()
    page.click("#preset-default")
    page.click("#hint")
    expect(page.locator("#feedback")).to_contain_text("오른쪽 가속")
    for action in ["right"] * 3 + ["left"] * 3:
        page.click("#" + action)
    expect(result).to_have_attribute("data-state", "arrived")
    expect(page.locator("#position")).to_have_text("10")
    expect(page.locator("#velocity")).to_have_text("0")
    expect(page.locator("#right")).to_be_disabled()
    page.click("#verify")
    expect(page.locator("#verification-status")).to_have_attribute("data-state", "pass")
    page.click("#previous")
    expect(page.locator("#velocity")).to_have_text("+1")
    page.click("#branch")
    expect(page.locator("#history-body tr")).to_have_count(6)
    page.click("#undo")
    page.click("#coast")
    expect(result).to_have_attribute("data-state", "stuck")
    request = json.loads(page.locator("#request-json").text_content())
    assert request["choices"] == ["right", "right", "right", "left", "coast"]
    page.click("#restart")
    page.fill("#length", "31")
    page.fill("#fuel-input", "0")
    page.click("#apply")
    expect(result).to_have_attribute("data-state", "stuck")
    expect(page.locator("#track .cell")).to_have_count(31)
    check_narrow_screen(page)
    page.fill("#start", "10")
    page.click("#apply")
    expect(result).to_have_attribute("data-state", "arrived")
    expect(page.locator("#remaining")).to_have_text("0")
    page.click("#reset-params")
    page.click("#apply")
    expect(result).to_have_attribute("data-state", "active")
    expect(page.locator("#error")).to_be_hidden()


if __name__ == "__main__":
    with sync_playwright() as engine:
        browser = engine.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        with local_page(browser, "learning") as page:
            editor(page)
        print("스테이지 편집 · 브라우저 검증 통과")
        with local_page(browser, "learning") as page:
            kit(page)
        print("과학 키트 · 브라우저 검증 통과")
        with local_page(browser, "learning") as page:
            gamebook(page)
        print("게임북 · 브라우저 검증 통과")
        with local_page(browser, "learning", has_touch=True) as page:
            toy(page)
        print("낙서책 · 브라우저 검증 통과")
        with local_page(browser, "learning", has_touch=True) as page:
            journey(page)
        print("친구의 성장 그림책·게임북·길 찾기 · 브라우저 검증 통과")
        for exercise in (learning, motion):
            with local_page(browser, exercise.__name__) as page:
                exercise(page)
            print(f"{exercise.__name__} · 브라우저 검증 통과")
        browser.close()
