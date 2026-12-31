# 파일명: browser_explorer_kit.py
# 경로: tests/browser_explorer_kit.py
# 목적: 친구와 함께 날개 방향을 비교하고 별등의 전기 길을 바꾸는 화면을 확인함
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

import os
import unittest

from playwright.sync_api import expect, sync_playwright

from browser_dev import local_page
from explorer_fixture import launch_explorer


def findings_key(ticket):
    return f'ludus.findings.v1:{ticket["id"]}:{ticket["origin"]}'


def findings(page, ticket):
    return page.evaluate("key => JSON.parse(sessionStorage.getItem(key))", findings_key(ticket))


def control(page, name):
    return page.locator(f'[data-circuit="{name}"]')


class ExplorerKit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = cls.enterClassContext(sync_playwright())
        cls.browser = engine.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.enterContext(local_page(self.browser, "learning", has_touch=True))

    def test_pilot_descends_with_drawing_and_only_comparing_directions_records_discovery(self):
        page = self.page
        ticket = launch_explorer(page, "kit", findings=["book"])
        pilot = page.locator("#craft [data-explorer-friend]")
        expect(pilot).to_have_attribute("src", ticket["image"])
        expect(pilot).to_have_attribute("alt", ticket["name"])
        expect(page.locator(".stage-label")).to_contain_text(ticket["name"])
        page.select_option("#observation-a", "cw")
        page.fill("#note", "보라 날개 실험")
        page.locator(".lw-clear").press("Enter")
        page.locator('[aria-label="보라 색연필"]').press("Enter")
        page.locator(".lw-board").focus()
        for key in ("Space", "Shift+ArrowRight", "ArrowUp", "Space"):
            page.keyboard.press(key)
        page.locator(".lw-done").press("Enter")
        expect(page.locator("#craft polyline")).to_have_attribute("points", "90,54 114,54 114,48")
        expect(page.locator("#craft polyline")).to_have_attribute("stroke", "#785a85")
        flight = page.locator("#rotor-kit")
        expect(flight).to_have_attribute("data-rotation", "cw")
        positions = pilot.evaluate("""img => {
            const descent = img.parentElement.getAnimations().find(a => a.animationName === 'kit-descent')
            descent.pause()
            return [0, 1].map(percent => {
                descent.currentTime = descent.effect.getTiming().duration * percent
                return img.getBoundingClientRect().top
            })
        }""")
        self.assertGreater(positions[1], positions[0] + 50)
        page.locator("#again").press("Enter")
        self.assertEqual(findings(page, ticket), ["book"])
        page.locator("#reverse-wings").press("Enter")
        expect(flight).to_have_attribute("data-rotation", "ccw")
        expect(page.locator("#craft .lw-wing-spin")).to_have_css("animation-direction", "reverse")
        self.assertEqual(findings(page, ticket), ["book", "rotor"])
        page.locator("#reverse-wings").press("Enter")
        expect(flight).to_have_attribute("data-rotation", "cw")
        expect(page.locator("#craft .lw-wing-spin")).to_have_css("animation-direction", "normal")
        page.locator("#show-circuit").press("Enter")
        page.locator("#show-rotor").press("Enter")
        expect(page.locator("#note")).to_have_value("보라 날개 실험")
        expect(page.locator("#observation-a")).to_have_value("cw")
        expect(page.locator("#observation-b")).to_have_value("")
        expect(pilot).to_have_attribute("src", ticket["image"])
        self.assertEqual(findings(page, ticket), ["book", "rotor"])
        page.locator("[data-explorer-home]").press("Enter")
        page.wait_for_url("**/toy/**")

    def test_day_and_night_sensors_light_only_the_complete_loop_and_replay_the_dance(self):
        page = self.page
        ticket = launch_explorer(page, "kit")
        page.locator("#show-circuit").press("Enter")
        panel = page.locator("#circuit-kit")
        dancer = panel.locator("#lantern-dancer")
        expect(dancer.locator("img")).to_have_attribute("src", ticket["image"])
        expect(dancer).to_have_attribute("aria-label", "구름이에게 끊긴 곳 물어보기")
        page.evaluate("""() => {
            const animate = Element.prototype.animate
            window.dances = []
            Element.prototype.animate = function(frames, options) {
                if (this.matches('#lantern-dancer img')) {
                    dances.push([frames.map(f => f.transform), options.duration])
                }
                return animate.call(this, frames, options)
            }
        }""")
        for action, gap in (("wire", "switch"), ("switch", "sensor")):
            control(page, action).press("Space")
            expect(control(page, action)).to_be_focused()
            expect(panel).to_have_attribute("data-gap", gap)
            expect(panel).to_have_attribute("data-lit", "false")
            self.assertEqual(findings(page, ticket), [])
            self.assertEqual(page.evaluate("dances"), [])
        control(page, "sensor").press("Space")
        expect(panel).to_have_attribute("data-lit", "true")
        expect(panel.locator(".current")).to_be_visible()
        expect(dancer).to_have_attribute("aria-label", "구름이 춤 보기")
        self.assertEqual(findings(page, ticket), ["circuit"])
        frames, duration = page.evaluate("dances[0]")
        self.assertEqual(duration, (len(ticket["dance"]) - 1) * 40)
        self.assertEqual(len(frames), len(ticket["dance"]))
        self.assertIn("rotate(25deg)", frames[1])
        dancer.press("Enter")
        self.assertEqual(page.evaluate("dances[1]"), [frames, duration])
        control(page, "sky").press("Enter")
        expect(panel).to_have_attribute("data-sky", "night")
        expect(panel).to_have_attribute("data-lit", "false")
        expect(dancer).to_have_attribute("aria-label", "구름이에게 끊긴 곳 물어보기")
        control(page, "sensor").press("Enter")
        expect(panel).to_have_attribute("data-lit", "true")
        page.click("#motion")
        for button in ("wire", "switch"):
            control(page, button).click()
            expect(panel).to_have_attribute("data-lit", "false")
            control(page, button).click()
            expect(panel).to_have_attribute("data-lit", "true")
        self.assertEqual(page.evaluate("dances.length"), 3)
        control(page, "reset").click()
        expect(panel).to_have_attribute("data-sky", "day")
        expect(panel).to_have_attribute("data-gap", "wire")
        self.assertEqual(findings(page, ticket), ["circuit"])

    def test_friend_points_out_each_gap_and_surprising_predictions_do_not_change_the_rules(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        page.set_viewport_size({"width": 320, "height": 480})
        ticket = launch_explorer(page, "kit")
        expect(page.locator("#flight-status")).to_contain_text("종이 없이")
        expect(page.locator("#flight-predict")).to_be_hidden()
        page.tap("#again")
        expect(page.locator("#craft .turn-arrow")).to_have_css("transform", "none")
        expect(page.locator("#flight-predict")).to_be_in_viewport(ratio=1)
        page.tap("[data-flight-guess=cw]")
        expect(page.locator("#flight-status")).to_contain_text("예상과 달라!")
        expect(page.locator("#flight-status")).to_contain_text("반시계 방향")
        expect(page.locator("#craft .turn-arrow")).to_have_css("transform", "matrix(-1, 0, 0, 1, 0, 0)")
        page.locator("[data-flight-guess=cw]").press("Space")
        expect(page.locator("#flight-status")).to_contain_text("예상대로야!")
        expect(page.locator("#craft .turn-arrow")).to_have_css("transform", "none")
        expect(page.locator("#observation-a")).to_have_value("")
        expect(page.locator("#observation-b")).to_have_value("")

        page.tap("#show-circuit")
        panel = page.locator("#circuit-kit")
        friend = panel.locator("#lantern-dancer")
        for gap in ("wire", "switch", "sensor"):
            friend.press("Enter")
            expect(panel).to_have_attribute("data-clue", gap)
            expect(panel).to_have_attribute("data-gap", gap)
            expect(control(page, gap)).to_be_focused()
            expect(panel).to_have_attribute("data-lit", "false")
            if gap != "sensor":
                page.keyboard.press("Enter")
        self.assertEqual(findings(page, ticket), ["rotor"])
        off = page.locator("[data-lamp-guess=off]")
        expect(off).to_be_in_viewport(ratio=1)
        off.tap()
        expect(panel).to_have_attribute("data-sky", "night")
        expect(panel).to_have_attribute("data-lit", "true")
        expect(panel.locator("#lamp-status")).to_contain_text("예상과 달라!")
        expect(panel.locator(".rays")).to_be_visible()
        off.press("Space")
        expect(panel).to_have_attribute("data-sky", "day")
        expect(panel).to_have_attribute("data-lit", "false")
        expect(panel.locator("#lamp-status")).to_contain_text("예상대로야!")
        expect(panel.locator(".rays")).to_be_hidden()
        expect(control(page, "switch")).to_have_attribute("aria-pressed", "true")
        expect(control(page, "wire")).to_have_attribute("aria-pressed", "true")
        expect(control(page, "sensor")).to_have_attribute("data-closed", "false")
        self.assertEqual(findings(page, ticket), ["rotor", "circuit"])

    def test_touch_and_reduced_motion_show_the_result_in_both_orientations(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        ticket = launch_explorer(page, "kit", name="푸른구름빛노란달")
        for width, height in ((320, 480), (568, 320)):
            page.set_viewport_size({"width": width, "height": height})
            for entry in ("#again", "#reverse-wings", "#show-circuit"):
                expect(page.locator(entry)).to_be_in_viewport(ratio=1)
                page.tap(entry)
            panel = page.locator("#circuit-kit")
            for button in ("wire", "switch", "sky", "sensor", "reset"):
                target = control(page, button)
                expect(target).to_be_in_viewport(ratio=1)
                self.assertGreaterEqual(target.bounding_box()["height"], 44)
            for button in ("wire", "switch", "sky"):
                control(page, button).tap()
            expect(panel).to_have_attribute("data-lit", "true")
            expect(panel.locator(".rays")).to_be_visible()
            self.assertEqual(panel.evaluate("el => el.getAnimations({subtree:true}).length"), 0)
            expect(panel.locator("#lantern-dancer")).to_have_attribute("data-pose", "left")
            panel.locator("#lantern-dancer").tap()
            expect(panel.locator("#lantern-dancer")).to_have_attribute("data-pose", "right")
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            control(page, "reset").tap()
            page.tap("#show-rotor")
        self.assertEqual(findings(page, ticket), ["rotor", "circuit"])

    def test_bad_findings_stay_untouched_and_next_experiment_recovers(self):
        page = self.page
        ticket = launch_explorer(page, "kit")
        key = findings_key(ticket)
        page.evaluate("key => sessionStorage.setItem(key, 'broken')", key)
        page.click("#show-circuit")
        for action in ("sky", "switch", "wire"):
            control(page, action).click()
        expect(page.locator("#kit-notice")).to_be_visible()
        expect(page.locator("#circuit-kit")).to_have_attribute("data-lit", "true")
        self.assertEqual(page.evaluate("key => sessionStorage.getItem(key)", key), "broken")
        page.evaluate("key => sessionStorage.setItem(key, '[]')", key)
        control(page, "switch").click()
        control(page, "switch").click()
        expect(page.locator("#kit-notice")).to_be_hidden()
        self.assertEqual(findings(page, ticket), ["circuit"])

    def test_direct_visit_preserves_work_and_uses_a_firefly_without_a_ticket(self):
        page = self.page
        page.goto(page.url + "kit/")
        expect(page.locator("h1")).to_have_text("내 종이 헬리콥터")
        expect(page.locator("[data-explorer-home]")).to_be_hidden()
        expect(page.locator("[data-explorer-friend]")).to_have_count(0)
        page.fill("#note", "첫 번째 실험")
        page.click("#show-circuit")
        for action in ("sensor", "switch", "wire"):
            control(page, action).tap()
        expect(page.locator("#lantern-dancer svg")).to_be_visible()
        expect(page.locator("#circuit-kit")).to_have_attribute("data-lit", "true")
        page.click("#show-rotor")
        expect(page.locator("#note")).to_have_value("첫 번째 실험")
        self.assertEqual(page.evaluate("Object.keys(sessionStorage).filter(k => k.startsWith('ludus.findings'))"), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
