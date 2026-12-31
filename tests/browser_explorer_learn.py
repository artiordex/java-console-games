# 파일명: browser_explorer_learn.py
# 경로: tests/browser_explorer_learn.py
# 목적: 동행 친구와 하는 영어·수 놀이, 학습자 진도 격리와 실패 후 재시도를 검증함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import json
import os
import unittest
from urllib.parse import urljoin, urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from explorer_fixture import launch_explorer


def findings(page):
    return page.evaluate("""() => {
        const t = JSON.parse(sessionStorage.getItem('ludus.explorer.v1'));
        return JSON.parse(sessionStorage.getItem('ludus.findings.v1:' + t.id + ':' + t.origin));
    }""")


def active(page, index):
    expect(page.locator(f'[data-learn-cell="{index}"]')).to_have_attribute('aria-current', 'true')


class LearnExplorer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.enterContext(local_page(self.browser, 'learning', has_touch=True))
        self.page.emulate_media(reduced_motion='reduce')
        self.page.set_viewport_size(dict(width=320, height=480))

    def check_controls(self):
        problems = self.page.locator('.learn-pond').evaluate("""root => {
            return [...root.querySelectorAll('button')].filter(b => {
                const r = b.getBoundingClientRect();
                if (!r.width) return false;
                const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth ||
                    r.top < 0 || r.bottom > innerHeight || b.scrollWidth > b.clientWidth + 1 ||
                    b.scrollHeight > b.clientHeight + 1 || !b.contains(hit);
            }).map(b => b.outerHTML.slice(0, 90));
        }""")
        self.assertEqual(problems, [])

    def test_direction_walk_preserves_real_dance_and_course_data(self):
        page = self.page
        page.click('[data-act="choose"][data-i="2"]')
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        page.goto(urljoin(page.url, '/learn/'))
        page.click('[data-act="choose"][data-i="1"]')
        page.click('[data-act="answer"][data-i="0"]')
        expect(page.locator('.good')).to_contain_text('100점')
        expect(page.locator("#save-label")).to_have_text("이 기기에 저장됨")
        before = page.evaluate('JSON.stringify(localStorage)')
        self.assertEqual(len(json.loads(before)), 2)
        ticket = launch_explorer(page, 'learn', findings=('book',))
        friend = page.locator('[data-explorer-friend]')
        expect(friend).to_be_visible()
        self.assertEqual(friend.get_attribute('src'), ticket['image'])
        self.assertEqual(friend.get_attribute('alt'), ticket['name'])
        self.assertEqual(friend.evaluate('img => img.naturalWidth'), 320)
        expect(page.locator('[data-act],.items,.play-panel')).to_have_count(0)
        self.check_controls()
        active(page, 4)
        page.emulate_media(reduced_motion='no-preference')
        dance = page.locator('[data-learn-cell="4"]').evaluate("""b => {
            b.click();
            const e = document.querySelector('[data-explorer-friend]').getAnimations()[0].effect;
            return [e.getTiming().duration, e.getKeyframes().map(f => f.transform)];
        }""")
        self.assertEqual(dance[0], 80)
        self.assertEqual(len(dance[1]), 3)
        self.assertIn('25deg', dance[1][1])
        page.emulate_media(reduced_motion='reduce')
        page.keyboard.press('ArrowDown')
        active(page, 4)
        expect(page.locator('[data-learn-direction=up][data-hint]')).to_be_visible()
        page.tap('[data-learn-cell="1"]')
        active(page, 1)
        page.tap('[data-learn-direction=right]')
        active(page, 2)
        expect(page.locator('.pond-goal')).to_have_accessible_name('fish 물고기')
        page.tap('[data-learn-cell="8"]')
        active(page, 5)
        page.tap('[data-learn-cell="8"]')
        active(page, 8)
        page.keyboard.press('ArrowLeft')
        active(page, 8)
        page.keyboard.press('ArrowUp')
        page.keyboard.down('ArrowLeft')
        page.keyboard.down('ArrowLeft')
        page.keyboard.up('ArrowLeft')
        active(page, 4)
        page.keyboard.press('ArrowLeft')
        self.assertEqual(findings(page), ['book'])
        page.keyboard.press('ArrowDown')
        active(page, 6)
        expect(page.locator('[data-learn-finished=english]')).to_be_visible()
        self.check_controls()
        self.assertEqual(findings(page), ['book', 'english'])
        self.assertEqual(page.evaluate('document.getAnimations().length'), 0)
        self.assertEqual(page.evaluate('JSON.stringify(localStorage)'), before)
        page.locator('[data-learn-again]').press('Enter')
        active(page, 4)
        self.assertEqual(findings(page), ['book', 'english'])
        page.locator('[data-explorer-home]').press('Enter')
        expect(page.locator('#album')).to_have_attribute('aria-busy', 'false')
        self.assertEqual(urlsplit(page.url).path, '/toy/')

    def test_acorns_pattern_help_switch_and_retry(self):
        page = self.page
        launch_explorer(page, 'learn', name='반짝이는도토리별')
        page.emulate_media(forced_colors='active')
        mode = page.locator('[data-learn-mode=number]')
        mode.tap()
        send = page.locator('[data-learn-send]')
        self.check_controls()
        send.tap()
        expect(page.locator('[data-learn-more][data-hint]')).to_be_visible()
        expect(page.locator('.pond-goal svg')).to_have_count(2)
        self.assertEqual(findings(page), [])
        page.tap('[data-learn-more]')
        expect(page.locator('.pond-basket svg')).to_have_count(2)
        expect(send).to_have_attribute('data-hint', '')
        send.tap()
        expect(page.locator('.pond-goal svg')).to_have_count(5)
        page.tap('[data-learn-count="6"]')
        send.tap()
        expect(page.locator('[data-learn-less][data-hint]')).to_be_visible()
        page.keyboard.press('ArrowLeft')
        send.press('Enter')
        expect(page.locator('.pond-goal b')).to_have_text(['1', '2', '3', '?'])
        page.tap('[data-learn-mode=english]')
        page.keyboard.press('ArrowUp')
        active(page, 1)
        mode.tap()
        for w, h in ((568, 320), (480, 320), (768, 1024), (1366, 768), (320, 480)):
            page.set_viewport_size(dict(width=w, height=h))
            self.check_controls()
        page.tap('[data-learn-count="4"]')
        send.tap()
        expect(page.locator('.pond-goal b')).to_have_text(['2', '4', '?'])
        page.evaluate("""() => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (this === sessionStorage && key.startsWith('ludus.findings.')) {
                    Storage.prototype.setItem = set;
                    throw new DOMException('시험', 'QuotaExceededError');
                }
                return set.call(this, key, value);
            };
        }""")
        page.tap('[data-learn-count="6"]')
        send.tap()
        expect(page.locator('[data-learn-finished=number]')).to_be_visible()
        retry = page.locator('[data-learn-retry]')
        expect(retry).to_be_focused()
        self.assertEqual(findings(page), [])
        retry.press('Enter')
        expect(retry).to_be_hidden()
        self.assertEqual(findings(page), ['number'])
        page.tap('[data-learn-another]')
        active(page, 1)
        page.reload()
        expect(page.locator('[data-learn-mode=number][data-found]')).to_be_visible()
        self.assertEqual(findings(page), ['number'])

    def test_simulation_retry_and_direct_learner_are_separate(self):
        page = self.page
        page.route('**/learn/toolkit_simulation.wasm', lambda route: route.fulfill(status=503), times=1)
        launch_explorer(page, 'learn')
        expect(page.locator('.pond-wait')).to_contain_text('연못을 열 수 없어')
        expect(page.locator('[data-explorer-home]')).to_be_enabled()
        self.assertEqual(findings(page), [])
        page.click('.pond-wait button')
        expect(page.locator('[data-learn-direction=up]')).to_be_visible()
        page.goto(urljoin(page.url, '/learn/'))
        expect(page.locator('.play-panel')).to_be_visible()
        expect(page.locator('[data-explorer-friend],[data-mode=edit]')).to_have_count(0)
        page.goto(urljoin(page.url, '/#explore'))
        expect(page.locator('[data-mode=edit]')).to_be_visible()
        expect(page.locator('[data-explorer-friend]')).to_have_count(0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
