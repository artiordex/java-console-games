"""Temporary-draft choice, retry, and viewport regression checks for the paint dialog."""

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_paint_accessibility import MODULE_URL, paint_bundle, start_page


DRAFT_KEY = "ludus.toy.paint.draft.v1:"


def stroke(color, width, *points):
    return {"color": color, "width": width, "points": [{"x": x, "y": y} for x, y in points]}


BASE_INK = [
    stroke("#3e8372", 12, (34, 52), (105, 96)),
    stroke("#f2bd36", 5, (201, 225), (267, 196), (312, 247)),
]
DRAFT_INK = BASE_INK + [stroke("#dc7194", 27, (150, 145), (190, 176))]


def expected_paths(ink):
    result = []
    for item in ink:
        points = item["points"]
        first = points[0]
        path = f'M {first["x"]} {first["y"]}'
        if len(points) == 1:
            path += f' L {first["x"]} {first["y"]}'
        else:
            path += " " + " ".join(f'L {point["x"]} {point["y"]}' for point in points[1:])
        result.append(
            {"d": path, "stroke": item["color"], "stroke-width": str(item["width"])}
        )
    return result


def actual_paths(locator):
    return locator.evaluate_all(
        "elements => elements.map(path => ({d:path.getAttribute('d'), "
        "stroke:path.getAttribute('stroke'), "
        "'stroke-width':path.getAttribute('stroke-width')}))"
    )


def open_choice(page, *, target=None, source=(), draft=DRAFT_INK,
                stored_base=None, origin="paint-choice-test", fail_remove=False):
    if stored_base is None:
        stored_base = list(source)
    page.evaluate(
        """async ({module, target, source, draft, storedBase, origin, failRemove, keyPrefix}) => {
            const key = keyPrefix + (target === null ? 'new' : `friend:${target}`);
            sessionStorage.setItem(key, JSON.stringify({
                version: 1, target, base: storedBase, ink: draft, origin
            }));
            if (failRemove) {
                Object.defineProperty(sessionStorage, 'removeItem', {
                    configurable: true,
                    value() { throw new Error('synthetic removeItem failure'); }
                });
            }
            const {openPaint} = await import(module);
            window.openPaint = openPaint;
            openPaint(source, () => true, target === null ? undefined : target, false, origin);
        }""",
        {
            "module": MODULE_URL,
            "target": target,
            "source": list(source),
            "draft": list(draft),
            "storedBase": list(stored_base),
            "origin": origin,
            "failRemove": fail_remove,
            "keyPrefix": DRAFT_KEY,
        },
    )


def key_for(target):
    return DRAFT_KEY + ("new" if target is None else f"friend:{target}")


def assert_choice_paths(test, page, source, draft):
    choice = page.locator('[data-paint="draft-choice"]')
    expect(choice).to_be_visible()
    test.assertEqual(
        actual_paths(choice.locator('[data-paint="draft-preview"] path')),
        expected_paths(draft),
    )
    test.assertEqual(
        actual_paths(choice.locator('[data-paint="base-preview"] path')),
        expected_paths(source),
    )


class PaintChoice(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.bundle = paint_bundle()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(
            viewport={"width": 900, "height": 700}, accept_downloads=False
        )
        self.addCleanup(self.context.close)

    def test_new_friend_and_existing_friend_show_the_real_draft_and_saved_ink(self):
        page = start_page(self.context, self.bundle)

        # A new-friend draft starts beside the empty saved-paper preview.
        open_choice(page, target=None, source=(), draft=DRAFT_INK[:2])
        assert_choice_paths(self, page, (), DRAFT_INK[:2])
        expect(page.locator('[data-paint="resume"]')).to_be_visible()
        expect(page.locator('[data-paint="start-over"]')).to_be_visible()
        page.locator('[data-paint="close"]').click()

        # Editing an existing friend shows both the two saved strokes and
        # the later temporary draft while the editor remains hidden.
        open_choice(page, target=7, source=BASE_INK, draft=DRAFT_INK)
        assert_choice_paths(self, page, BASE_INK, DRAFT_INK)

    def test_cancel_and_remove_failure_preserve_choice_then_retry_can_undo(self):
        page = start_page(self.context, self.bundle)
        open_choice(page, target=7, source=BASE_INK, draft=DRAFT_INK, fail_remove=True)
        choice = page.locator('[data-paint="draft-choice"]')
        draft_preview = choice.locator('[data-paint="draft-preview"] path')
        base_preview = choice.locator('[data-paint="base-preview"] path')
        raw_before = page.evaluate("key => sessionStorage.getItem(key)", key_for(7))
        assert_choice_paths(self, page, BASE_INK, DRAFT_INK)

        # Cancelling the explicit confirmation must leave the storage record
        # and both visible previews untouched.
        page.once("dialog", lambda dialog: dialog.dismiss())
        page.locator('[data-paint="start-over"]').click()
        expect(choice).to_be_visible()
        self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", key_for(7)), raw_before)
        self.assertEqual(actual_paths(draft_preview), expected_paths(DRAFT_INK))
        self.assertEqual(actual_paths(base_preview), expected_paths(BASE_INK))

        # A storage failure is announced in the choice UI and can be retried
        # after storage becomes available again.
        page.once("dialog", lambda dialog: dialog.accept())
        page.locator('[data-paint="start-over"]').click()
        expect(choice.locator('[data-paint="draft-error"]')).to_contain_text("지우지 못했어")
        expect(choice).to_be_visible()
        self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", key_for(7)), raw_before)
        self.assertEqual(actual_paths(draft_preview), expected_paths(DRAFT_INK))
        self.assertEqual(actual_paths(base_preview), expected_paths(BASE_INK))

        page.evaluate("delete sessionStorage.removeItem")
        page.once("dialog", lambda dialog: dialog.accept())
        page.locator('[data-paint="start-over"]').click()
        expect(choice).to_be_hidden()
        paint = page.locator(".toy-paint")
        self.assertEqual(actual_paths(paint.locator('[data-paint="strokes"] path')), expected_paths(BASE_INK))
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", key_for(7)))

        undo = paint.locator('[data-paint="undo"]')
        expect(undo).to_be_enabled()
        undo.click()
        self.assertEqual(actual_paths(paint.locator('[data-paint="strokes"] path')), expected_paths(DRAFT_INK))

    def test_detached_draft_requires_confirmation_but_cannot_enter_undo_history(self):
        page = start_page(self.context, self.bundle)
        older_saved = [stroke("#6f72b5", 12, (22, 40), (70, 88))]
        open_choice(
            page,
            target=12,
            source=BASE_INK,
            draft=DRAFT_INK,
            stored_base=older_saved,
        )
        choice = page.locator('[data-paint="draft-choice"]')
        expect(choice).to_be_visible()
        self.assertEqual(
            actual_paths(choice.locator('[data-paint="draft-preview"] path')),
            expected_paths(DRAFT_INK),
        )
        # The saved source belongs to a different occupant in detached mode,
        # so the action intentionally has no source preview to imply ownership.
        expect(choice.locator('[data-paint="base-preview"]')).to_have_count(0)
        expect(page.locator('[data-paint="resume"]')).to_have_text("새 친구로 이어 그리기")

        page.once("dialog", lambda dialog: dialog.accept())
        page.locator('[data-paint="start-over"]').click()
        expect(choice).to_be_hidden()
        paint = page.locator(".toy-paint")
        self.assertEqual(actual_paths(paint.locator('[data-paint="strokes"] path')), expected_paths(BASE_INK))
        expect(paint.locator('[data-paint="undo"]')).to_be_disabled()
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", key_for(12)))

    def test_choice_actions_remain_reachable_at_small_portrait_and_landscape_sizes(self):
        page = start_page(self.context, self.bundle)
        open_choice(page, target=3, source=BASE_INK, draft=DRAFT_INK)
        choice = page.locator('[data-paint="draft-choice"]')
        for size in ((320, 480), (844, 390)):
            page.set_viewport_size({"width": size[0], "height": size[1]})
            for selector in ('[data-paint="resume"]', '[data-paint="start-over"]'):
                button = choice.locator(selector)
                expect(button).to_be_visible()
                box = button.bounding_box()
                self.assertIsNotNone(box)
                self.assertGreaterEqual(box["x"], 0, (size, selector, box))
                self.assertGreaterEqual(box["y"], 0, (size, selector, box))
                self.assertLessEqual(box["x"] + box["width"], size[0], (size, selector, box))
                self.assertLessEqual(box["y"] + box["height"], size[1], (size, selector, box))

        start_over = choice.locator('[data-paint="start-over"]')
        start_over.focus()
        page.once("dialog", lambda dialog: dialog.accept())
        page.keyboard.press("Enter")
        expect(choice).to_be_hidden()
        self.assertEqual(
            actual_paths(page.locator('.toy-paint [data-paint="strokes"] path')),
            expected_paths(BASE_INK),
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
