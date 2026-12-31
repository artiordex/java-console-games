"""직접 그린 선부터 성장, 고친 춤, 내 동화, 책장, 빌려 읽기까지 같은 작품을 비교한다."""

import argparse
import json
import math
import os
import re
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_preview
from browser_recovery import records, tools
from browser_release_review import ready
from browser_tale import check_page, close_book, mine
from browser_tale_shelf import archive, books, open_shelf, shelf, volumes


FORMS = (('round', .32, .32), ('wide', .37, .16), ('tall', .17, .36), ('spike', .35, .35))
CARE = ('snack', 'hug', 'play')
SIZES = ((320, 480), (390, 844), (568, 320), (768, 1024), (1280, 820))


def sketch(page, number):
    form, rx, ry = FORMS[(number - 1) % len(FORMS)]
    page.click('#draw')
    page.locator('.paint-color').nth(number % 9).click()
    board = page.locator('.paint-board')
    board.scroll_into_view_if_needed()
    box = board.bounding_box()

    def xy(x, y):
        return box['x'] + (.5 + x*rx)*box['width'], box['y'] + (.5 + y*ry)*box['height']

    sides = 10 if form == 'spike' else 20
    for i in range(sides + 1):
        r = .45 if i % 2 and form == 'spike' else 1
        angle = 2*math.pi*i/sides
        page.mouse.move(*xy(r*math.sin(angle), -r*math.cos(angle)))
        if i == 0:
            page.mouse.down()
    page.mouse.up()
    page.mouse.click(*xy(-.18, -.06))
    page.mouse.click(*xy(.18, -.06))
    page.mouse.click(*xy(((number % 11)-5)*.012, .2))
    expect(page.locator('[data-paint=strokes] path')).to_have_count(4)
    page.click('[data-paint=save]')
    friend = page.locator('#friend')
    expect(friend).to_have_attribute('data-id', str(number))
    expect(friend).to_have_attribute('data-form', form)
    ready(page)
    ink = records(page)[f'ink:{number}']
    favorite = number % 3
    chosen = [CARE[(favorite + k % 2) % 3] for k in range(5)]
    for i, action in enumerate(chosen):
        page.tap('#care')
        page.tap(f'[data-care={action}]')
        expect(friend).to_have_attribute('data-stage', str(0 if i == 0 else 1 if i < 4 else 2))
        ready(page)
    expect(friend).to_have_attribute('data-trait', chosen[0])
    before = records(page)
    assert before[f'ink:{number}'] == ink
    assert json.loads(before[f'member:{number}'])['care'] == chosen
    return before


def teach(page, number):
    before = sketch(page, number)
    pad = page.locator('#step-editor')
    page.locator('#steps').press('Enter')
    pattern = ['Right', 'Up', 'Left', 'Down']
    count = 4 * (1 + number % 4)
    directions = [pattern[(i + number) % 4] for i in range(count)]
    for direction in directions:
        page.keyboard.press('Arrow' + direction)
    pad.locator('[data-step=play]').press('Enter')
    page.locator('#revise').press('Enter')
    index = (number * 5) % count
    pad.locator(f'[data-slot="{index}"]').press('Enter')
    page.keyboard.press('Arrow' + pattern[(pattern.index(directions[index]) + 1) % 4])
    pad.locator('[data-step=apply]').press('Enter')
    pad.locator('[data-step=play]').press('Enter')
    expect(page.locator('#keep')).to_be_focused()
    assert records(page) == before
    page.locator('#keep').press('Enter')
    ready(page)
    saved = records(page)
    motion = json.loads(saved[f'member:{number}'])['dance']
    assert len(motion) == (count*8 + 1)*3, len(motion)
    assert saved[f'ink:{number}'] == before[f'ink:{number}']
    mine(page)
    page.locator('[data-motion=dance]').press('Enter')
    archive(page, f'별의 춤 {number}')
    close_book(page)
    original, copies = records(page), volumes(page)
    assert len(copies) == number
    frozen = json.loads(copies[str(number)])
    assert frozen['dance'] == motion
    assert frozen['ink'] == json.loads(original[f'ink:{number}'])
    return original, copies


def playback(page, expected):
    check_page(page, 1, 'read')
    button = page.locator('.my-actor')
    button.press('Enter')
    assert button.evaluate('el => el.getAnimations({subtree:true}).length') == 0
    page.emulate_media(reduced_motion='no-preference')
    result = button.evaluate("""el => {
        el.click();
        const effect = el.querySelector('span').getAnimations()[0].effect;
        return {time:effect.getTiming().duration, frames:effect.getKeyframes().map(f => f.transform)};
    }""")
    page.emulate_media(reduced_motion='reduce')
    frames = list(zip(expected[::3], expected[1::3], expected[2::3]))
    assert result['time'] == (len(frames)-1)*40
    assert len(result['frames']) == len(frames)
    reach = max(14000, max(max(abs(x), abs(y)) for x,y,_ in frames))
    for (x,y,a), transform in zip(frames, result['frames']):
        actual = [float(n) for n in re.findall(r'-?\d+(?:\.\d+)?(?:e[+-]?\d+)?', transform)]
        if len(actual) == 2 and y == 0:
            actual.insert(1, 0)
        wanted = [25*x/reach, 22*y/reach, a/100]
        assert len(actual) == 3 and all(abs(u-v) < .0001 for u,v in zip(actual, wanted)), (wanted, actual, transform)
    return result


def reopen(page, number, saved, copies):
    assert records(page) == saved and volumes(page) == copies
    motion = json.loads(saved[f'member:{number}'])['dance']
    mine(page)
    expected = playback(page, motion)
    close_book(page)
    open_shelf(page)
    books(page).first.click()
    assert playback(page, motion) == expected
    shelf(page).locator('[data-do=close]').click()
    page.keyboard.press('Escape')
    tools(page)
    page.click('#lend-tale')
    expect(page.locator('#visitor')).to_be_visible()
    expect(page.locator('[data-make=edit],[data-make=archive]')).to_have_count(0)
    assert playback(page, motion) == expected
    close_book(page)
    page.click('#return-owner')
    page.click('#owner-book')
    ready(page)
    assert records(page) == saved and volumes(page) == copies
    return len(expected['frames'])


def run(engine, profile, url, rounds, interval):
    start = monotonic()
    errors = []
    saved, copies = {}, {}
    frames = 0
    for i in range(rounds+1):
        sleep(max(0, start + i*interval - monotonic()))
        w,h = SIZES[i % len(SIZES)]
        with engine.chromium.launch_persistent_context(
            profile, executable_path=os.environ.get('CHROMIUM_PATH'), has_touch=True,
            accept_downloads=False, service_workers='block', viewport={'width':w, 'height':h},
            reduced_motion='reduce',
        ) as context:
            def allow_local(route):
                if route.request.url.startswith(url):
                    route.continue_()
                else:
                    errors.append(route.request.url)
                    route.abort()
            context.route('**/*', allow_local)
            page = context.pages[0]
            page.set_default_timeout(10000)
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('download', lambda _: errors.append('예상하지 않은 다운로드'))
            page.goto(url + 'toy/')
            ready(page)
            if i:
                frames += reopen(page, i, saved, copies)
            else:
                print(page.evaluate('navigator.userAgent'), flush=True)
            if i < rounds:
                family, shelf_copy = teach(page, i+1)
                assert all(family[k] == v for k,v in saved.items() if k != 'header')
                assert all(shelf_copy[k] == v for k,v in copies.items())
                saved, copies = family, shelf_copy
            elif rounds == 100:
                page.click('#draw')
                expect(page.locator('dialog.toy-album[open]')).to_be_visible()
                expect(page.locator('.toy-paint')).to_have_count(0)
                assert records(page) == saved
            assert not errors, errors
        print(json.dumps(dict(restarts=i, width=w, books=len(copies), frames=frames, seconds=round(monotonic()-start,2))), flush=True)
    print('PASS', rounds, 'friends and books,', frames*3, 'keyframes compared', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--rounds', type=int, default=1)
    parser.add_argument('--interval', type=float, default=0)
    args = parser.parse_args()
    if not 1 <= args.rounds <= 100 or not math.isfinite(args.interval) or args.interval < 0:
        parser.error('rounds 1..100, interval >= 0')
    with sync_playwright() as engine, TemporaryDirectory() as profile, local_preview('learning') as url:
        run(engine, profile, url, args.rounds, args.interval)
