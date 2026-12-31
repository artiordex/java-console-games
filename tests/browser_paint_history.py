"""같은 탭에서 과거의 그림 창을 복원해도 새 임시본과 삭제 상태가 유지되는지 검사한다."""

import argparse
from collections import Counter
import json

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import fail_once
from browser_release_review import ready


DRAFT_KEY = "ludus.toy.paint.draft.v1:new"
EVENT_KEY = "ludus.paint.history.events"

OBSERVE_HISTORY = r"""
(() => {
  window.__paintHistoryDocId = `${performance.timeOrigin}-${Math.random()}`;
  const record = (kind, persisted) => {
    try {
      const key = 'ludus.paint.history.events';
      const events = JSON.parse(sessionStorage.getItem(key) || '[]');
      events.push({kind, persisted, href: location.href, doc: window.__paintHistoryDocId});
      sessionStorage.setItem(key, JSON.stringify(events));
    } catch {}
  };
  addEventListener('pageshow', event => record('show', event.persisted));
  addEventListener('pagehide', event => record('hide', event.persisted));
})();
"""


def raw_draft(page):
    return page.evaluate("key => sessionStorage.getItem(key)", DRAFT_KEY)


def open_paint(page):
    page.click('#draw')
    expect(page.locator('.toy-paint[open]')).to_be_visible()


def dot(page, x_ratio, y_ratio=0.55, expected_count=None):
    board = page.locator('.toy-paint .paint-board')
    board.scroll_into_view_if_needed()
    box = board.bounding_box()
    page.mouse.click(box['x'] + box['width'] * x_ratio, box['y'] + box['height'] * y_ratio)
    if expected_count is not None:
        expect(page.locator('.toy-paint [data-paint="strokes"] path')).to_have_count(expected_count)


def draw_count(raw):
    if raw is None:
        return None
    return len(json.loads(raw)['ink'])


def close_stale_editor(page, expected_raw):
    """Close an editor whose expected record is stale; approve its loss warning."""
    messages = []

    def accept(dialog):
        messages.append(dialog.message)
        dialog.accept()

    page.once('dialog', accept)
    page.locator('.toy-paint [data-paint="close"]').click()
    expect(page.locator('.toy-paint[open]')).to_have_count(0)
    assert len(messages) == 1 and '임시 그림을 보관하지 못했어' in messages[0], messages
    assert raw_draft(page) == expected_raw, (raw_draft(page), expected_raw)


def start_case(page, base_url, mode, case_id):
    first_url = f'{base_url}toy/?paint-history={case_id}-first'
    second_url = f'{base_url}toy/?paint-history={case_id}-second'
    page.goto(first_url, wait_until='domcontentloaded')
    ready(page)
    page.evaluate(
        """([draftKey,eventKey]) => {
            sessionStorage.removeItem(draftKey);
            sessionStorage.removeItem(eventKey);
        }""",
        [DRAFT_KEY, EVENT_KEY],
    )

    # The old document owns a one-stroke draft. In start-over mode, leave it at
    # the explicit choice screen so a stale remove can be tested after restore.
    open_paint(page)
    dot(page, 0.27, expected_count=1)
    raw_one = raw_draft(page)
    assert draw_count(raw_one) == 1
    if mode == 'start-over':
        page.locator('.toy-paint [data-paint="close"]').click()
        expect(page.locator('.toy-paint[open]')).to_have_count(0)
        open_paint(page)
        expect(page.locator('[data-paint="draft-choice"]')).to_be_visible()

    old_doc = page.evaluate('window.__paintHistoryDocId')
    page.goto(second_url, wait_until='domcontentloaded')
    ready(page)

    # A second document in the same tab reads the same sessionStorage key.
    open_paint(page)
    expect(page.locator('[data-paint="draft-choice"]')).to_be_visible()

    if mode == 'delete':
        messages = []
        page.once('dialog', lambda dialog: (messages.append(dialog.message), dialog.accept()))
        page.locator('[data-paint="start-over"]').click()
        expect(page.locator('[data-paint="draft-choice"]')).to_be_hidden()
        assert messages and raw_draft(page) is None, messages
        page.locator('.toy-paint [data-paint="close"]').click()
        expected_raw = None
    else:
        page.locator('[data-paint="resume"]').click()
        dot(page, 0.72, expected_count=2)
        raw_two = raw_draft(page)
        assert draw_count(raw_two) == 2
        assert raw_two != raw_one
        if mode == 'complete':
            page.locator('.toy-paint [data-paint="save"]').click()
            expect(page.locator('.toy-paint[open]')).to_have_count(0)
            expected_raw = None
            assert raw_draft(page) is None
        elif mode == 'retry':
            fail_once(page)
            page.locator('.toy-paint [data-paint="save"]').click()
            expect(page.locator('.paint-status')).to_contain_text('친구첩에 저장하지 못했어')
            assert raw_draft(page) == raw_two
            page.locator('.toy-paint [data-paint="save"]').click()
            expect(page.locator('.toy-paint[open]')).to_have_count(0)
            expected_raw = None
            assert raw_draft(page) is None
        else:
            page.locator('.toy-paint [data-paint="close"]').click()
            expect(page.locator('.toy-paint[open]')).to_have_count(0)
            expected_raw = raw_two

    assert raw_draft(page) == expected_raw
    assert page.evaluate('window.__paintHistoryDocId') != old_doc
    return {
        'first_url': first_url,
        'old_doc': old_doc,
        'expected_raw': expected_raw,
        'raw_one': raw_one,
        'mode': mode,
    }


def return_and_check(page, case, rest_seconds, totals, expect_evicted=False):
    if rest_seconds:
        page.wait_for_timeout(rest_seconds * 1000)
    page.go_back(wait_until='commit')
    page.wait_for_function("""([url, key]) => location.href === url &&
        JSON.parse(sessionStorage.getItem(key) || '[]').some(e => e.kind === 'show' && e.href === url)
    """, arg=[case['first_url'], EVENT_KEY])
    ready(page)

    restored_doc = page.evaluate('window.__paintHistoryDocId')
    persisted = restored_doc == case['old_doc']
    if expect_evicted:
        assert not persisted, 'the no-BFCache Chromium run unexpectedly persisted the document'
    totals['persisted_restore' if persisted else 'evicted_reopen'] += 1
    events = page.evaluate("key => JSON.parse(sessionStorage.getItem(key) || '[]')", EVENT_KEY)
    shows = [event for event in events if event['kind'] == 'show' and event['href'] == case['first_url']]
    assert shows, events
    show_persisted = shows[-1]['persisted']
    assert bool(show_persisted) == persisted, (persisted, shows)

    if persisted:
        expect(page.locator('.toy-paint[open]')).to_be_visible()
        if case['mode'] == 'start-over':
            expect(page.locator('[data-paint="draft-choice"]')).to_be_visible()
            before_cancel = raw_draft(page)
            page.once('dialog', lambda dialog: dialog.dismiss())
            page.locator('.toy-paint [data-paint="start-over"]').click()
            expect(page.locator('[data-paint="draft-choice"]')).to_be_visible()
            assert raw_draft(page) == before_cancel
            messages = []
            page.once('dialog', lambda dialog: (messages.append(dialog.message), dialog.accept()))
            page.locator('.toy-paint [data-paint="start-over"]').click()
            expect(page.locator('[data-paint="draft-error"]')).to_contain_text('다른 화면에서 임시 그림이 바뀌었어')
            assert messages, 'stale start-over did not ask for confirmation'
            expect(page.locator('[data-paint="draft-choice"]')).to_be_visible()
            assert raw_draft(page) == case['expected_raw']
            page.locator('.toy-paint [data-paint="close"]').click()
            expect(page.locator('.toy-paint[open]')).to_have_count(0)
        else:
            close_stale_editor(page, case['expected_raw'])
    else:
        # An evicted document must reopen from the exact key left by the newer
        # document and must not revive a completed or discarded temporary draft.
        expect(page.locator('.toy-paint[open]')).to_have_count(0)
        open_paint(page)
        if case['expected_raw'] is None:
            expect(page.locator('[data-paint="draft-choice"]')).to_be_hidden()
            expect(page.locator('.toy-paint [data-paint="strokes"] path')).to_have_count(0)
        else:
            expect(page.locator('[data-paint="draft-choice"]')).to_be_visible()
            preview = page.locator('[data-paint="draft-preview"] path')
            expect(preview).to_have_count(draw_count(case['expected_raw']))
        page.locator('.toy-paint [data-paint="close"]').click()

    assert raw_draft(page) == case['expected_raw'], (case['mode'], raw_draft(page), case['expected_raw'])
    totals[f"mode_{case['mode']}"] += 1
    print(json.dumps({
        'mode': case['mode'],
        'history': 'persisted' if persisted else 'evicted/reopened',
        'strokes': draw_count(case['expected_raw']),
        'rest_seconds': rest_seconds,
    }, ensure_ascii=False), flush=True)


def run_cases(browser, modes, rounds, rest_values, totals, label, expect_evicted=False):
    index = 0
    # Each full round commits two new friends. Start a fresh synthetic album
    # before the next run would exceed the one hundred available slots.
    for start in range(0, rounds, 50):
        with local_page(browser, 'learning', has_touch=True) as page:
            page.context.add_init_script(OBSERVE_HISTORY)
            base_url = page.url.rstrip('/') + '/'
            for round_index in range(start, min(rounds, start + 50)):
                for mode in modes:
                    case = start_case(page, base_url, mode, f'{label}-{round_index}-{mode}')
                    rest_seconds = rest_values[index % len(rest_values)]
                    return_and_check(page, case, rest_seconds, totals, expect_evicted)
                    index += 1


def main(rounds, rest_values):
    totals = Counter()
    with sync_playwright() as engine:
        browser = engine.chromium.launch(
            channel='chromium',
            ignore_default_args=[
                '--disable-back-forward-cache',
                '--disable-background-timer-throttling',
                '--disable-backgrounding-occluded-windows',
                '--disable-renderer-backgrounding',
            ],
        )
        print('chromium', browser.version, 'rounds', rounds, 'rest', rest_values, flush=True)
        run_cases(
            browser,
            ('close', 'start-over', 'complete', 'delete', 'retry'),
            rounds,
            rest_values,
            totals,
            'persisted',
        )
        browser.close()

        # A second real Chromium process with BFCache disabled guarantees that
        # the browser's ordinary document-reopen path is also exercised.
        reopened = engine.chromium.launch(
            channel='chromium',
            args=['--disable-features=BackForwardCache'],
            ignore_default_args=[
                '--disable-back-forward-cache',
                '--disable-background-timer-throttling',
                '--disable-backgrounding-occluded-windows',
                '--disable-renderer-backgrounding',
            ],
        )
        print('chromium reopen-path', reopened.version, flush=True)
        run_cases(reopened, ('evict-reopen',), rounds, rest_values, totals, 'reopened', True)
        reopened.close()

    summary = dict(totals)
    summary['persisted_restore'] = totals['persisted_restore']
    summary['evicted_reopen'] = totals['evicted_reopen']
    print('PASS', json.dumps(summary, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--rounds', type=int, default=1)
    parser.add_argument('--rest', type=int, nargs='+', default=[0], help='seconds before each back navigation, repeated in order')
    arguments = parser.parse_args()
    if not 1 <= arguments.rounds <= 1000 or any(value < 0 or value > 3600 for value in arguments.rest):
        parser.error('rounds must be 1..1000 and rest values 0..3600')
    main(arguments.rounds, arguments.rest)
