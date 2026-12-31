import os
import unittest
import browser_dev

from playwright.sync_api import expect, sync_playwright


def open_path(page):
    page.goto(page.url + 'toy/')
    page.emulate_media(reduced_motion='reduce')
    page.click('#journey')
    book = page.locator('.journey')
    page.click('.journey-bar [data-mode="path"]')
    return book


def fill_moves(scope, sequence):
    for move in sequence:
        scope.locator(f'[data-move="{move}"]').click()


def read_active_progress(page, decoder):
    return page.evaluate('''async decoder => {
      const {readPersistedFamily} = await import(decoder);
      const family = await readPersistedFamily(() => indexedDB);
      const current = family?.friends.find(friend => friend.id === family.active);
      return current?.progress?.path ?? null;
    }''', decoder)


def snapshot_family(page, decoder):
    return page.evaluate('''async decoder => {
      const {readPersistedFamily} = await import(decoder);
      const family = await readPersistedFamily(() => indexedDB);
      return family && JSON.stringify(family);
    }''', decoder)


class TrailCorrectionBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.play = sync_playwright().start()
        cls.browser = cls.play.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.play.stop()

    def test_full_standard_path_middle_edit_cancel_keyboard_touch_reopen_and_solve(self):
        with browser_dev.local_page(self.browser, 'learning', has_touch=True) as page:
            page.emulate_media(reduced_motion='reduce')
            book = open_path(page)
            for sequence in (["right", "right", "up"], ["right", "right", "up", "up", "right"]):
                fill_moves(book, sequence)
                page.click('.journey [data-do="run"]')
                expect(book.locator('[data-do="run"]')).to_have_attribute('data-solved', 'true')
                page.click('.journey [data-do="run"]')

            # Level 3 has an eight-step route. Its fourth command is wrong,
            # while the later commands still form a valid route after repair.
            fill_moves(book, ['right', 'up', 'right', 'up', 'right', 'left', 'right', 'up'])
            expect(book.locator('[data-review-step]')).to_have_count(8)
            decoder = browser_dev.toy_decoder(page, page.url + 'toy/')
            before = read_active_progress(page, decoder)
            self.assertEqual(before['moves'], ['right', 'up', 'right', 'up', 'right', 'left', 'right', 'up'])

            target = book.locator('[data-review-step="3"]')
            target.focus()
            page.keyboard.press('Enter')
            review = page.locator('.trail-review')
            expect(review).to_be_visible()
            expect(review.locator('[data-preview="up"]')).to_have_attribute('aria-pressed', 'true')
            # This candidate reaches a rock. Inspecting it must not write.
            page.tap('.trail-review [data-preview="down"]')
            expect(review.locator('[role="status"]')).to_contain_text('돌')
            expect(review.locator('.trail-walker')).to_have_attribute('data-tile', '6')
            page.keyboard.press('Escape')
            expect(review).to_have_count(0)
            self.assertEqual(read_active_progress(page, decoder), before)
            expect(target).to_be_focused()

            # Reopen, preview a valid replacement, then explicitly apply it.
            target.focus()
            page.keyboard.press('Enter')
            review = page.locator('.trail-review')
            page.tap('.trail-review [data-preview="left"]')
            expect(review.locator('.trail-walker')).to_have_attribute('data-tile', '5')
            page.tap('.trail-review [data-apply]')
            expect(review).to_have_count(0)
            expect(book.locator('[data-review-step]')).to_have_count(8)
            self.assertEqual(read_active_progress(page, decoder)['moves'],
                             ['right', 'up', 'right', 'left', 'right', 'left', 'right', 'up'])
            # The replacement can be opened again; restore it after a deliberate
            # mistaken edit to check recovery without truncating the suffix.
            book.locator('[data-review-step="3"]').focus()
            page.keyboard.press('Enter')
            review = page.locator('.trail-review')
            expect(review.locator('[data-preview="left"]')).to_have_attribute('aria-pressed', 'true')
            page.tap('.trail-review [data-preview="up"]')
            page.tap('.trail-review [data-apply]')
            book.locator('[data-review-step="3"]').focus()
            page.keyboard.press('Enter')
            review = page.locator('.trail-review')
            page.tap('.trail-review [data-preview="left"]')
            page.tap('.trail-review [data-apply]')
            expect(book.locator('[data-review-step]')).to_have_count(8)
            page.click('.journey [data-do="run"]')
            expect(book.locator('[data-do="run"]')).to_have_attribute('data-solved', 'true')
            self.assertEqual(read_active_progress(page, decoder)['moves'],
                             ['right', 'up', 'right', 'left', 'right', 'left', 'right', 'up'])

    def test_custom_trail_and_borrowed_puzzle_correction_are_temporary_until_applied(self):
        with browser_dev.local_page(self.browser, 'learning', has_touch=True) as page:
            page.emulate_media(reduced_motion='reduce')
            book = open_path(page)
            page.click('.journey [data-do="custom"]')
            maker = page.locator('.trail-maker')
            expect(maker).to_be_visible()
            maker.locator('.tm-cell[data-cell="2"]').click()
            page.click('.trail-maker [data-tm="save"]')
            expect(page.locator('.trail-maker [data-tm="challenge"]')).to_be_enabled()
            page.click('.trail-maker [data-tm="challenge"]')
            fill_moves(maker, ['right', 'up', 'right', 'up', 'right', 'left', 'right', 'up'])
            self.assertEqual(maker.locator('[data-review-step]').count(), 8)
            decoder = browser_dev.toy_decoder(page, page.url + 'toy/')
            before = snapshot_family(page, decoder)
            maker.locator('[data-review-step="3"]').click()
            review = page.locator('.trail-review')
            page.tap('.trail-review [data-preview="left"]')
            expect(review.locator('.trail-walker')).to_have_attribute('data-tile', '5')
            page.keyboard.press('Escape')
            expect(review).to_have_count(0)
            self.assertEqual(snapshot_family(page, decoder), before)
            maker.locator('[data-review-step="3"]').focus()
            page.keyboard.press('Enter')
            page.tap('.trail-review [data-preview="left"]')
            page.tap('.trail-review [data-apply]')
            expect(maker.locator('[data-review-step]')).to_have_count(8)
            page.click('.trail-maker [data-tm="run"]')
            expect(maker.locator('[data-tm="run"]')).to_have_attribute('data-solved', 'true')

            owner = snapshot_family(page, decoder)
            page.click('[data-tm="close"]')
            expect(maker).to_have_count(0)
            page.click('.journey [data-do="close"]')
            page.click('#guide')
            page.click('#owner-tools summary')
            page.click('#lend-trail')
            self.assertTrue(page.url.endswith('#visit'), page.url)
            guest = page.locator('.trail-maker')
            expect(guest).to_be_visible()
            expect(guest.locator('[data-tm="save"]')).to_have_count(0)
            fill_moves(guest, ['right', 'up', 'right', 'up', 'right', 'left', 'right', 'up'])
            guest.locator('[data-review-step="3"]').click()
            page.tap('.trail-review [data-preview="left"]')
            page.tap('.trail-review [data-apply]')
            page.click('.trail-maker [data-tm="run"]')
            expect(guest.locator('[data-tm="run"]')).to_have_attribute('data-solved', 'true')
            self.assertEqual(snapshot_family(page, decoder), owner)

    def test_story_puzzle_keeps_companion_and_selected_look_for_the_original_hero(self):
        with browser_dev.local_page(self.browser, 'learning', has_touch=True) as page:
            page.emulate_media(reduced_motion='reduce')
            page.goto(page.url + 'toy/')
            page.click('#draw')
            page.click('[data-paint="hamster"]')
            page.click('[data-paint="save"]')
            expect(page.locator('#album')).to_have_attribute('aria-busy', 'false')
            page.click('#journey')
            book = page.locator('.journey')
            page.click('.journey-bar [data-mode="path"]')
            page.click('.journey [data-do="custom"]')
            maker = page.locator('.trail-maker')
            maker.locator('.tm-cell[data-cell="2"]').click()
            page.click('.trail-maker [data-tm="save"]')
            expect(page.locator('.trail-maker [data-tm="challenge"]')).to_be_enabled()
            page.click('.trail-maker [data-tm="close"]')

            page.click('.journey-bar [data-mode="mine"]')
            page.click('.my-copy [data-make="looks"]')
            page.click('.my-copy [data-look="hug"]')
            page.click('.my-copy [data-make="cast"]')
            page.locator('.toy-album [data-album="select"][data-id="0"]').click()
            page.click('.my-copy [data-make="meet"]')
            actor = page.locator('.journey .my-actor')
            expect(actor).to_have_attribute('data-look', 'hug')
            expect(actor).to_have_attribute('data-duet', 'meet')
            expect(actor.locator('.cast-drawing svg')).to_be_visible()
            page.fill('.my-copy [data-field="line"]', '안녕, 같이 가자!')
            page.fill('.my-copy [data-field="reply"]', '그래, 별을 찾자!')
            page.click('.my-copy [data-make="attach"]')
            page.click('.my-copy [data-make="read"]')
            expect(page.locator('.journey .my-actor')).to_have_attribute('data-look', 'hug')
            expect(page.locator('.my-bubble')).to_contain_text('안녕, 같이 가자!')
            page.tap('.journey .my-actor')
            expect(page.locator('.my-bubble')).to_have_attribute('data-speaker', 'companion')
            expect(page.locator('.my-bubble')).to_contain_text('그래, 별을 찾자!')
            page.click('.my-copy [data-make="solve"]')
            maker = page.locator('.trail-maker')
            header = maker.locator('.tm-friend > div > span').inner_text()
            self.assertIn(' · ', header)
            actor_label = page.locator('.journey .my-actor').get_attribute('aria-label')
            self.assertTrue(actor_label.startswith(header.split(' · ', 1)[1] + ' 모습,'), actor_label)
            main_paths = page.locator('.journey .my-actor > span:first-child svg path').evaluate_all('(nodes) => nodes.map(node => node.getAttribute("d"))')
            maker_paths = maker.locator('.tm-friend > svg path').evaluate_all('(nodes) => nodes.map(node => node.getAttribute("d"))')
            self.assertEqual(main_paths, maker_paths)
            fill_moves(maker, ['right', 'up', 'right', 'up', 'right', 'left', 'right', 'up'])
            maker.locator('[data-review-step="3"]').click()
            review = page.locator('.trail-review')
            review_paths = review.locator('.trail-walker svg path').evaluate_all('(nodes) => nodes.map(node => node.getAttribute("d"))')
            self.assertEqual(maker_paths, review_paths)
            page.tap('.trail-review [data-preview="left"]')
            expect(review.locator('.trail-walker')).to_have_attribute('data-tile', '5')
            page.tap('.trail-review [data-apply]')
            expect(maker.locator('[data-review-step]')).to_have_count(8)
            page.click('.trail-maker [data-tm="run"]')
            expect(maker.locator('[data-tm="run"]')).to_have_attribute('data-solved', 'true')
            expect(page.locator('#friend')).to_have_attribute('data-stage', '0')


if __name__ == '__main__':
    unittest.main(verbosity=2)
