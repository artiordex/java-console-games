"""임시 사용자 프로필을 유지하고 Chromium을 재시작해 작품과 진도를 원문 대조한다.

--rounds 60 --interval 120 으로 두 시간 동안 60권을 꽂고 마지막에 다시 읽는다.
프로필은 임시 폴더 안에서만 생성하며 시험을 마치면 자동 정리한다.
"""

import argparse
import json
import os
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from playwright.sync_api import expect, sync_playwright

from browser_book_storage import publish, records as books
from browser_dev import local_preview
from browser_recovery import records
from browser_release_review import full_album, ready, seed_local
from browser_tale import append, branch, close_book, make, mine
from browser_tale_shelf import archive, books as titles, open_shelf, shelf, volumes
from browser_trail_storage import close_path, maker, open_path, save


def storage(page):
    return page.evaluate("""() => Object.fromEntries(Object.entries(localStorage)
        .filter(([name]) => name.startsWith('ludus:learning-v1:')))""")


def first_visit(page, url):
    page.goto(url)
    seed_local(page, 'ludus.toy.v2', full_album())
    for section in ('', 'learn/'):
        page.goto(url + section)
        page.click('[data-act="choose"][data-i="1"]')
        expect(page.locator('#save-label')).to_have_text('이 기기에 저장됨')
    assert len(storage(page)) == 2
    page.goto(url + 'book/')
    publish(page)
    assert books(page)
    page.goto(url + 'toy/')
    ready(page)
    expect(page.locator('#friend')).to_have_attribute('data-id', '100')
    puzzle = open_path(page)
    puzzle.locator('[data-cell="10"]').click()
    save(page)
    close_path(page)
    mine(page)
    make(page, 'attach')
    for place in ('dawn', 'home'):
        append(page, place)
        make(page, 'up')


def resume(page, url, count, previous):
    page.goto(url + 'toy/')
    ready(page)
    expect(page.locator('#warning')).to_be_hidden()
    expect(page.locator('#friend')).to_have_attribute('data-id', '100')
    assert records(page) == previous['friends'], '친구첩 저장 원문 불일치'
    assert volumes(page) == previous['shelf'], '책장에 꽂아 둔 동화 원문 불일치'
    assert books(page) == previous['books'], '게임북 저장 원문 불일치'
    assert storage(page) == previous['learning'], '제작실 또는 학습 진도 불일치'
    open_shelf(page)
    expect(titles(page)).to_have_count(min(5, count))
    expect(titles(page).first.locator('b')).to_have_text(f'별 산책 {count}')
    titles(page).first.click()
    page.locator('[data-make="solve"]').click()
    panel = maker(page)
    expect(panel.locator('[data-tm="save"]')).to_have_count(0)
    for _ in range(2):
        panel.locator('[data-move="right"]').click()
    panel.locator('[data-tm="run"]').click()
    expect(panel.locator('[data-tm="run"]')).to_have_attribute('data-solved', 'true')
    page.keyboard.press('Escape')
    expect(panel).to_have_count(0)
    branch(page, count % 2 + 2).click()
    expect(shelf(page).locator('.my-end')).to_be_visible()
    shelf(page).locator('[data-do="close"]').click()
    page.keyboard.press('Escape')
    expect(page.locator('dialog[open]')).to_have_count(0)
    assert records(page) == previous['friends'], '읽기만 했는데 친구첩이 바뀜'
    assert volumes(page) == previous['shelf'], '읽기만 했는데 판본이 바뀜'


def run(engine, directory, url, rounds, interval):
    errors = []
    previous = {}
    start = monotonic()
    for number in range(rounds + 1):
        sleep(max(0, start + number * interval - monotonic()))
        width, height = ((1280, 850), (390, 844), (768, 1024), (568, 320))[number % 4]
        context = engine.chromium.launch_persistent_context(
            directory, executable_path=os.environ.get("CHROMIUM_PATH"),
            accept_downloads=False, service_workers='block',
            has_touch=True, viewport={'width': width, 'height': height},
            reduced_motion='reduce',
        )
        try:
            def local_only(route):
                if route.request.url.startswith(url):
                    route.continue_()
                else:
                    errors.append(route.request.url)
                    route.abort()

            context.route('**/*', local_only)
            context.set_default_timeout(15000)
            page = context.pages[0]
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('download', lambda _: errors.append('예상하지 않은 다운로드'))
            if number == 0:
                print(page.evaluate("navigator.userAgent"), flush=True)
                first_visit(page, url)
            else:
                resume(page, url, number, previous)
                if number < rounds:
                    mine(page)
                    make(page, 'edit')
            if number < rounds:
                archive(page, f'별 산책 {number + 1}')
                close_book(page)
                current = records(page)
                editions = volumes(page)
                assert len(editions) == number + 1
                member = json.loads(current['member:100'])
                assert member['tale']['title'] == f'별 산책 {number + 1}'
                assert member['tale']['pages'][0]['trail']['goal'] == 10
                if previous:
                    for key, raw in previous['friends'].items():
                        if key not in ('member:100', 'header'):
                            assert current[key] == raw, key
                    for key, raw in previous['shelf'].items():
                        assert editions[key] == raw, key
                previous = dict(friends=current, shelf=editions, books=books(page), learning=storage(page))
            assert not errors, errors
        finally:
            context.close()
        print(json.dumps(dict(restarts=number, width=width, editions=len(previous['shelf']),
                              seconds=round(monotonic() - start, 2))), flush=True)
    print('브라우저 재시작, 저장 원문과 동화 속 별 찾기 재생 대조 통과', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--rounds', type=int, default=3)
    parser.add_argument('--interval', type=float, default=0)
    options = parser.parse_args()
    if not 1 <= options.rounds <= 200 or not 0 <= options.interval <= 3600:
        parser.error('rounds 1..200, interval 0..3600')
    with sync_playwright() as driver, TemporaryDirectory(prefix='ludus-restart-') as temp:
        with local_preview('learning') as origin:
            run(driver, temp, origin, options.rounds, options.interval)
