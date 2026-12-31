"""임시 디스크 프로필에서 브라우저 저장 한도를 낮춰 실제 커밋 실패와 재시도를 대조한다."""

import argparse
import json
import os
from contextlib import contextmanager
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_preview
from browser_editor_focus import album_with_lines
from browser_previous_drawing import draw_mark, drawing_record, edit_friend
from browser_recovery import records
from browser_release_review import ready, seed_local
from browser_tale_undo import removed
from browser_tale import field, make, mine
from browser_tale_draft import draft
from browser_tale_shelf import books, open_shelf, request_remove, shelf, volumes


@contextmanager
def fresh_process(engine, directory, url, width, height, seed=False):
    # 새 프로세스에서 매번 한도를 걸어, 직전 쓰기 때 확보한 여유분을 재사용하지 않는다.
    with engine.chromium.launch_persistent_context(
        directory, headless=True, executable_path=os.environ.get("CHROMIUM_PATH"),
        accept_downloads=False, service_workers="block", has_touch=True,
        reduced_motion="reduce", viewport=dict(width=width, height=height),
        args=["--disable-background-networking"],
    ) as context:
        errors = []
        context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
        page = context.pages[0]
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('download', lambda _: errors.append("예상하지 않은 다운로드"))
        page.set_default_timeout(12000)
        if seed:
            page.goto(url)
            seed_local(page, 'ludus.toy.v2', album_with_lines())
        page.goto(url + 'toy/')
        ready(page)
        expect(page.locator('#warning')).to_be_hidden()
        yield page
        assert not errors, errors


@contextmanager
def out_of_space(page):
    origin = page.evaluate('location.origin')
    dev = page.context.new_cdp_session(page)
    page.evaluate("""() => {
        // 원래 저장 요청과 오류 처리는 그대로 두고 브라우저가 보낸 이벤트만 관찰한다.
        window.diskResults = [];
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function(...args) {
            const tx = transaction.apply(this, args);
            if (tx.mode === 'readwrite') {
                tx.addEventListener('complete', () => diskResults.push('complete'));
                tx.addEventListener('abort', () => diskResults.push(tx.error?.name || 'abort'));
            }
            return tx;
        };
    }""")
    try:
        dev.send('Storage.overrideQuotaForOrigin', {'origin': origin, 'quotaSize': 1})
        state = dev.send('Storage.getUsageAndQuota', {'origin': origin})
        assert state['overrideActive'] and state['quota'] == 1 and state['usage'] > 1, state
        yield
        results = page.evaluate('diskResults')
        assert results == ['QuotaExceededError'], results
    finally:
        dev.send('Storage.overrideQuotaForOrigin', {'origin': origin})
        dev.detach()


def check_edit(page, before, number):
    line = f'별을 찾은 날 {number}'
    mine(page)
    make(page, 'edit')
    with out_of_space(page):
        field(page, 'reply').fill(line)
        ready(page)
        expect(page.locator('.journey #retry-save')).to_be_visible()
        assert records(page) == before
        assert line in draft(page, 100)
    page.locator('#retry-save').press('Enter')
    ready(page)
    expect(page.locator('#warning')).to_be_hidden()
    assert draft(page, 100) is None
    after = records(page)
    member = json.loads(after['member:100'])
    old = json.loads(before['member:100'])
    old['tale']['pages'][0]['reply'] = line
    assert member == old
    check_keys(before, after, {'header', 'member:100'})
    return after


def check_keys(before, after, changed):
    keys = set(before) | set(after)
    assert {k for k in keys if before.get(k) != after.get(k)} == changed


def check_paint(page, before):
    paint = edit_friend(page)
    draw_mark(page, paint)
    save = paint.locator('[data-paint=save]')
    with out_of_space(page):
        save.press('Enter')
        expect(paint.locator('#warning')).to_be_visible()
        expect(save).to_be_enabled()
        assert records(page) == before
    save.press('Enter')
    expect(paint).to_have_count(0)
    ready(page)
    after = records(page)
    check_keys(before, after, {'header', 'last-ink', 'ink:100'})
    assert drawing_record(after)['before'] == before['ink:100']
    assert drawing_record(after)['after'] == after['ink:100']
    assert len(json.loads(after['ink:100'])) == len(json.loads(before['ink:100'])) + 1
    return after


def check_archive(page, before):
    mine(page)
    with out_of_space(page):
        make(page, 'archive')
        expect(page.locator('.my-storage [role=status]')).to_contain_text('못했어')
        assert volumes(page) == before
    make(page, 'archive')
    expect(page.locator('[data-make=new]')).to_be_visible()
    after = volumes(page)
    assert len(after) == len(before) + 1
    assert all(after[key] == raw for key, raw in before.items())
    return after


def check_remove(page, before):
    open_shelf(page)
    books(page).first.click()
    request_remove(page)
    confirm = shelf(page).locator('[data-shelf=remove]')
    with out_of_space(page):
        confirm.press('Enter')
        expect(shelf(page).locator('[role=alert]')).to_contain_text('못했어')
        assert volumes(page) == before and removed(page) == {}
    confirm.press('Enter')
    expect(shelf(page).locator('[data-restore-review]')).to_be_visible()
    after = {key: text for key, text in before.items() if key != max(before, key=int)}
    assert volumes(page) == after and len(removed(page)) == 1
    return after


def check_restore(page, before, original):
    backup = removed(page)
    assert len(backup) == 1
    open_shelf(page)
    shelf(page).locator('[data-restore-review]').press('Enter')
    confirm = shelf(page).locator('[data-restore=confirm]')
    with out_of_space(page):
        confirm.press('Enter')
        alert = shelf(page).locator('[role=alert]')
        expect(alert).to_be_visible()
        expect(alert).to_contain_text('보관')
        assert volumes(page) == before and removed(page) == backup
    confirm.press('Enter')
    expect(books(page)).to_have_count(min(len(original), 5))
    assert volumes(page) == original and removed(page) == {}
    return original


def run(engine, directory, url, cycles, interval):
    started = monotonic()
    with fresh_process(engine, directory, url, 390, 844, seed=True) as p:
        print(p.context.new_cdp_session(p).send("Browser.getVersion")["product"])
        original = records(p)
        open_shelf(p)
        assert volumes(p) == {}
    retained = {}
    for i in range(cycles):
        if i:
            sleep(max(0, started + interval * i - monotonic()))
        width, height = [(390, 844), (568, 320), (320, 480), (1366, 900), (768, 1024)][i % 5]
        for work in ('edit', 'paint', 'archive', 'remove', 'restore'):
            with fresh_process(engine, directory, url, width, height) as p:
                assert records(p) == original and volumes(p) == retained
                if work == 'edit':
                    original = check_edit(p, original, i + 1)
                elif work == 'paint':
                    original = check_paint(p, original)
                elif work == 'archive':
                    retained = check_archive(p, retained)
                elif work == 'remove':
                    prior = retained
                    retained = check_remove(p, retained)
                else:
                    retained = check_restore(p, retained, prior)
                assert p.evaluate('diskResults') == ['QuotaExceededError', 'complete'], work
                assert records(p) == original and volumes(p) == retained
                print(i+1, width, work, 'abort → retry', round(monotonic()-started, 1), flush=True)
    with fresh_process(engine, directory, url, 390, 844) as p:
        assert records(p) == original and volumes(p) == retained and removed(p) == {}
        open_shelf(p)
        expect(books(p)).to_have_count(min(cycles, 5))
    print('PASS', 5 * cycles, 'native quota aborts and retries', round(monotonic()-started, 2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cycles', type=int, default=1)
    parser.add_argument('--interval', type=int, default=0)
    args = parser.parse_args()
    if not 1 <= args.cycles <= 50 or not 0 <= args.interval <= 900:
        parser.error("cycles 1..50, interval 0..900")
    with sync_playwright() as pw, local_preview('learning') as address, TemporaryDirectory(prefix='ludus-quota-') as root:
        run(pw, root, address, args.cycles, args.interval)
