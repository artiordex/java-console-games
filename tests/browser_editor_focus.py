"""긴 대사와 저장 경고가 작은 화면에서 현재 입력과 다음 조작을 가리지 않아야 한다."""

import json
import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_companion_storage import compact
from browser_confirm_tap import tap_twice
from browser_dev import local_page
from browser_recovery import records
from browser_release_review import full_album, ready, seed_local
from browser_tale import branch, field, make, mine
from browser_tale_map import choice, scene
from browser_tale_shelf import volumes


def album_with_lines():
    family = json.loads(full_album())
    friend = family["friends"][100]
    pages = [dict(scene(i), line="안녕!", reply="응!", duet="meet", look="bud",
                  taps=["dance", "rest", "hop", "spin", "hop", "rest"],
                  trail={"version": 1, "goal": 10, "rocks": [1, 3, 4]})
             for i in range(1, 16)]
    stamp = {"version": 1, "drawing": compact(family["friends"][99]["ink"])}
    friend["tale"] = {"version": 1, "title": "봄" * 20, "pages": pages, "companion": stamp}
    return compact(family)


def assert_visible_field(page):
    page.wait_for_function("""() => {
        const e = document.activeElement, b = e.getBoundingClientRect();
        const panel = e.closest('dialog')?.getBoundingClientRect();
        if (!panel || e.dataset.field !== 'reply' || b.bottom > panel.bottom || b.top < panel.top) return false;
        return [b.top + 3, b.bottom - 3].every(y => e.contains(document.elementFromPoint(b.x + b.width / 2, y)));
    }""", timeout=3000)


class EditorFocus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def test_late_close_does_not_redirect_the_next_keystroke_or_reuse_panel_ids(self):
        page = self.enterContext(local_page(self.browser, 'learning', has_touch=True))
        page.emulate_media(reduced_motion='reduce')
        seed_local(page, 'ludus.toy.v2', album_with_lines())
        page.goto(page.url + 'toy/')
        ready(page)
        before = records(page)
        mine(page)
        make(page, 'edit')

        def pick_next(dialog, close, target):
            page.evaluate("""([dialog, close, target]) => {
                document.querySelector(dialog).querySelector(close).click();
                document.querySelector(target).focus();
            }""", [dialog, close, target])
            expect(page.locator(dialog)).to_have_count(0)
            expect(page.locator(target)).to_be_focused()

        make(page, 'taps')
        pick_next('.tap-editor', '[data-tap=close]', '[data-field=title]')
        make(page, 'map')
        pick_next('.tale-map', '[data-map-close]', '[data-field=line]')
        page.locator('#journey-tab-path').press('Enter')
        page.locator('[data-do=custom]').press('Enter')
        pick_next('.trail-maker', '[data-tm=close]', '#journey-tab-mine')
        count = page.evaluate("""() => {
            document.querySelector('.journey-bar [data-do=close]').click();
            document.querySelector('#journey').click();
            return document.querySelectorAll('#journey-panel').length;
        }""")
        self.assertEqual(count, 1)
        page.locator('#journey-tab-mine').press('Enter')
        expect(page.locator('.my-copy h3')).to_have_text('봄' * 20)
        self.assertEqual(records(page), before)

    def test_rotating_inside_a_dialog_returns_to_a_visible_button(self):
        with local_page(self.browser, 'learning', has_touch=True) as page:
            page.emulate_media(reduced_motion='reduce')
            seed_local(page, 'ludus.toy.v2', album_with_lines())
            page.goto(page.url + 'toy/')
            ready(page)
            mine(page)
            make(page, 'edit')
            before = records(page)
            for name, dialog in [('taps', 'tap-editor'), ('solve', 'trail-maker'), ('map', 'tale-map')]:
                for width, height in ((320, 568), (568, 320)):
                    with self.subTest(name=name, width=width):
                        page.set_viewport_size(dict(width=width, height=height))
                        opener = page.locator(f'[data-make={name}]')
                        opener.press('Enter')
                        expect(page.locator(f'dialog.{dialog}[open]')).to_be_visible()
                        page.set_viewport_size(dict(width=height, height=width))
                        page.keyboard.press('Escape')
                        expect(page.locator(f'dialog.{dialog}')).to_have_count(0)
                        expect(opener).to_be_focused()
                        expect(opener).to_be_in_viewport(ratio=0.95)
            self.assertEqual(records(page), before)

    def test_map_or_look_double_tap_keeps_attached_trail_and_previous_edit(self):
        for width, height, target in ((390, 844, 'detach'), (720, 960, 'undo'), (768, 1024, 'looks')):
            with self.subTest(width=width), local_page(self.browser, 'learning', has_touch=True) as page:
                page.set_viewport_size(dict(width=width, height=height))
                page.emulate_media(reduced_motion='reduce')
                seed_local(page, 'ludus.toy.v2', album_with_lines())
                page.goto(page.url + 'toy/')
                ready(page)
                mine(page)
                make(page, 'edit')
                field(page, 'reply').fill("이 길로 갈까?")
                ready(page)
                before = records(page)
                if target == 'looks':
                    branch(page, 2).tap()
                    make(page, 'looks')
                    tap_twice(page, '.my-looks [data-look=play]', '[data-make=detach]')
                else:
                    make(page, 'map')
                    tap_twice(page, '[data-map-page="15"]', f'[data-make={target}]')
                page.reload()
                ready(page)
                after = records(page)
                if target == 'looks':
                    changed = json.loads(after['member:100'])
                    self.assertEqual(changed['tale']['pages'][1]['look'], 'play')
                    changed['tale']['pages'][1]['look'] = 'bud'
                    self.assertEqual(changed, json.loads(before['member:100']))
                else:
                    self.assertEqual(after, before)

    def test_multiline_and_other_tab_save_keep_caret_and_actions_visible(self):
        for width, height in ((320, 480), (568, 320), (768, 1024)):
            with self.subTest(width=width), local_page(self.browser, 'learning', has_touch=True) as page:
                page.set_viewport_size(dict(width=width, height=height))
                page.emulate_media(reduced_motion='reduce')
                seed_local(page, 'ludus.toy.v2', album_with_lines())
                page.goto(page.url + "toy/")
                ready(page)
                mine(page)
                make(page, 'edit')
                make(page, 'map')
                choice(page, 15).tap()
                reply = field(page, "reply")
                field(page, "line").focus()
                page.keyboard.press('Tab')
                expect(reply).to_be_focused()
                reply.press('Control+a')
                page.keyboard.insert_text('우리 그림책에서 다시 만나자!'.ljust(48, '별'))
                ready(page)
                assert_visible_field(page)
                reply.fill("다녀올게!")
                ready(page)
                other = page.context.new_page()
                other.goto(page.url)
                ready(other)
                mine(other)
                make(other, 'edit')
                field(other, 'reply').fill('먼저 쓴 대답')
                ready(other)
                original = records(other)
                other.close()
                page.bring_to_front()
                reply.fill('나도 같이 가자!')
                expect(page.locator('.journey #warning')).to_contain_text('다른 창')
                assert_visible_field(page)
                last = '아직 꾸미는 중이야!'.ljust(48, '달')
                reply.fill(last)
                ready(page)
                assert_visible_field(page)
                seen = []
                for _ in range(25):
                    page.keyboard.press('Tab')
                    key, visible = page.evaluate("""() => {
                        const e = document.activeElement, b = e.getBoundingClientRect();
                        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
                        return [e.dataset.make || e.dataset.motion || e.id, e.contains(hit)];
                    }""")
                    self.assertTrue(visible, key)
                    seen.append(key)
                    if key == 'reopen-book':
                        break
                self.assertTrue({'change', 'looks', 'cast', 'solve', 'map', 'remove', 'undo', 'reopen-book'} <= set(seen), seen)
                page.keyboard.press("Enter")
                page.locator('#rescue-tale').press('Enter')
                expect(page.locator('.journey')).to_have_count(0)
                ready(page)
                self.assertEqual(records(page), original)
                saved = json.loads(next(iter(volumes(page).values())))
                self.assertEqual(saved['tale']['pages'][14]['reply'], last)

    def test_tapping_twice_cannot_drop_a_reply_or_replace_all_companion_pictures(self):
        for width, height in ((320, 480), (568, 320)):
            with self.subTest(width=width), local_page(self.browser, 'learning', has_touch=True) as page:
                page.set_viewport_size(dict(width=width, height=height))
                page.emulate_media(reduced_motion='reduce')
                seed_local(page, 'ludus.toy.v2', album_with_lines())
                page.goto(page.url + 'toy/')
                ready(page)
                before = records(page)
                mine(page)
                make(page, 'edit')
                make(page, 'map')
                choice(page, 15).tap()
                tap_twice(page, '[data-make=cast]', '[data-make=solo]')
                self.assertEqual(records(page), before)
                page.locator('[data-make=pick-pair]').press('Enter')
                tap_twice(page, '[data-album=select][data-id="96"]', '[data-make=replace-pair]')
                self.assertEqual(records(page), before)
                page.locator('[data-make=keep-pair]').press('Enter')
                page.locator('[data-make=pick-pair]').press('Enter')
                page.locator('.toy-album [data-album=find]').press('Enter')
                page.locator('.album-search input').fill('96')
                yes = tap_twice(page, '[data-match="96"]', '[data-make=replace-pair]')
                self.assertEqual(records(page), before)
                yes.press('Enter')
                ready(page)
                current = records(page)
                self.assertEqual(current['companion:100'], before['ink:96'])
                self.assertNotEqual(current['companion:100'], before['companion:100'])
                page.reload()
                ready(page)
                self.assertEqual(records(page), current)
                scenes = json.loads(current['member:100'])['tale']['pages']
                self.assertEqual([scene.get('reply') for scene in scenes], ['응!'] * 15)
