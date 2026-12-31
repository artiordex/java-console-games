# 파일명: browser_fork_motion.py
# 경로: tests/browser_fork_motion.py
# 목적: 양쪽 몸짓 미리보기와 원고 반영, 실제 춤, 작은 화면 조작을 검증함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from browser_recovery import records
from browser_release_review import add_friend, ready
from browser_tale import branch, make, mine, saved_member


def motion(dialog, index, key):
    return dialog.locator('.fork-side').nth(index).locator(f'[data-fork-motion="{key}"]')


def preview(button):
    return button.evaluate("""b => {
        b.click();
        const actor = b.closest('.fork-side').querySelector('.fork-actor');
        return actor.getAnimations().map(({effect}) => ({
            time:effect.getTiming().duration, frames:effect.getKeyframes().map(f => f.transform)
        }));
    }""")


class ForkMotion(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.enterContext(local_page(self.browser, 'learning', has_touch=True))
        self.page.emulate_media(reduced_motion='reduce')
        self.page.goto(self.page.url + 'toy/')
        ready(self.page)
        add_friend(self.page)
        self.dialog = self.page.locator('dialog.tale-fork[open]')

    def test_dance_is_the_same_in_preview_and_reading(self):
        page, dialog = self.page, self.dialog
        page.locator('#steps').press('Enter')
        for key in ('ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'):
            page.keyboard.press(key)
        page.locator('[data-step=play]').press('Enter')
        page.locator('#keep').press('Enter')
        ready(page)
        before = records(page)
        mine(page)
        make(page, 'fork')
        for _ in range(2):
            dialog.locator('[data-fork-place=moon]').press('Enter')
        page.emulate_media(reduced_motion='no-preference')
        self.assertEqual(preview(motion(dialog, 0, 'hop'))[0]['time'], 800)
        self.assertEqual(len(preview(motion(dialog, 0, 'spin'))[0]['frames']), 2)
        dance = preview(motion(dialog, 0, 'dance'))
        self.assertEqual(len(dance), 1)
        self.assertEqual(dance[0]['time'], 4 * 320)
        self.assertEqual(len(dance[0]['frames']), 33)
        self.assertEqual(preview(motion(dialog, 1, 'rest')), [])
        expect(motion(dialog, 0, 'dance')).to_have_attribute('aria-pressed', 'true')
        self.assertEqual(records(page), before)
        dialog.locator('[data-fork-apply]').press('Enter')
        ready(page)
        children = saved_member(page)['tale']['pages'][1:]
        self.assertEqual([(p['motion'], p['line'], p['sign']) for p in children],
                         [('dance', '', ''), ('rest', '', '')])
        make(page, 'read')
        branch(page, 2).press('Enter')
        replay = page.locator('.my-actor').evaluate("""b => {
            b.click();
            const e = b.querySelector('span').getAnimations()[0].effect;
            return {time:e.getTiming().duration, frames:e.getKeyframes().map(f => f.transform)};
        }""")
        self.assertEqual(dance, [replay])

    def test_touch_keyboard_cancel_and_undo(self):
        page, dialog = self.page, self.dialog
        page.emulate_media(forced_colors='active')
        page.set_viewport_size(dict(width=320, height=480))
        before, member = records(page), saved_member(page)
        mine(page)
        opener = page.locator('[data-make=fork]')
        opener.press('Enter')
        expect(dialog.locator('.fork-motions [aria-pressed=true]')).to_have_count(2)
        motion(dialog, 0, 'hop').press('ArrowDown')
        expect(motion(dialog, 0, 'dance')).to_be_focused()
        page.keyboard.press('Space')
        motion(dialog, 1, 'spin').tap()
        expect(dialog.locator('[data-fork-apply]')).to_be_disabled()
        page.keyboard.press('Escape')
        expect(opener).to_be_focused()
        self.assertEqual(records(page), before)
        opener.press('Enter')
        expect(motion(dialog, 0, 'hop')).to_have_attribute('aria-pressed', 'true')
        page.evaluate("performance.now = () => 150")
        for _ in range(2):
            dialog.locator('[data-fork-place=leaf]').tap()
        expect(dialog.locator('[data-fork-apply]')).to_be_disabled()
        motion(dialog, 0, 'spin').tap()
        dialog.locator('[data-fork-place=home]').tap()
        page.set_viewport_size(dict(width=568, height=320))
        dialog.locator('[data-fork-look="1"]').tap()
        motion(dialog, 1, 'dance').tap()
        self.assertEqual(dialog.locator('.fork-actor').evaluate_all(
            "all => all.flatMap(e => e.getAnimations()).length"), 0)
        for side, key in ((0, 'spin'), (1, 'dance')):
            button = motion(dialog, side, key)
            expect(button).to_have_attribute('aria-pressed', 'true')
            expect(button.locator('svg')).to_be_visible()
            self.assertEqual(button.evaluate("b => getComputedStyle(b).outlineStyle"), "double")
        for width, height in [(568, 320), (320, 480)]:
            page.set_viewport_size(dict(width=width, height=height))
            self.assertTrue(dialog.evaluate("""d => [...d.querySelectorAll('button')].every(b => {
                const r = b.getBoundingClientRect();
                return r.width >= 44 && r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight &&
                  r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1;
            })"""))
        self.assertEqual(records(page), before)
        dialog.locator('[data-fork-apply]').tap()
        ready(page)
        children = saved_member(page)['tale']['pages'][1:]
        self.assertEqual([(p['motion'], p.get('look')) for p in children],
                         [('spin', None), ('dance', 'bud')])
        page.locator('[data-make=undo]').press('Enter')
        ready(page)
        self.assertEqual(saved_member(page), member)


if __name__ == '__main__':
    unittest.main(verbosity=2)
