# 파일명: browser_learning.py
# 경로: tests/browser_learning.py
# 목적: 네트워크 없이 제작, 내보내기, 학습과 기록 복원을 실제 브라우저에서 검사함
# 작성자: AI전략팀
# 작성일: 2026-12-26
# 수정일: 2026-12-26
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "target/games/learning"


def exercise(browser, folder):
    context = browser.new_context(offline=True, viewport={"width": 1366, "height": 900})
    page = context.new_page()
    page.set_default_timeout(4000)
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())

    def click(name, index=None):
        selector = f'[data-act="{name}"]'
        if index is not None:
            selector += f'[data-i="{index}"]'
        page.locator(selector).first.click()

    def count_attempts(n):
        page.click('[data-mode="progress"]')
        expect(page.locator(".recent")).to_have_count(n)

    def export(kind):
        click("export")
        with page.expect_download() as download:
            click(kind)
        path = folder / download.value.suggested_filename
        download.value.save_as(path)
        return path

    def upload(path):
        with page.expect_file_chooser() as event:
            click("import")
        event.value.set_files(path)

    def route():
        for key in ["Right"] * 2 + ["Up"] * 3 + ["Right"] * 4 + ["Up"] * 2:
            page.keyboard.press("Arrow" + key)

    page.goto((OUTPUT / "LUDUS-Studio.html").as_uri())
    expect(page.locator(".cell")).to_have_count(42)
    page.click('[data-x="1"][data-y="5"]')
    expect(page.locator("#issue")).to_be_visible()
    click("preview")
    expect(page.locator(".play-panel")).to_have_count(0)
    click("undo")
    expect(page.locator("#issue")).to_be_hidden()
    page.select_option("#width", "8")
    expect(page.locator(".cell")).to_have_count(48)
    click("undo")
    click("preview")
    click("plan")
    route()
    expect(page.locator(".chips button")).to_have_count(11)
    click("step")
    click("run-plan")
    expect(page.locator(".good")).to_contain_text("100점")
    click("choose", 5)
    expect(page.locator("#title")).to_have_text("영어로 길 찾기")
    click("preview")
    click("plan")
    for direction in ["down"] * 3 + ["right"] * 5 + ["down"]:
        page.locator(f'[data-dir="{direction}"]').click()
    click("run-plan")
    expect(page.locator(".good")).to_contain_text("100점")
    click("choose", 0)
    count_attempts(0)

    page.click('[data-mode="learn"]')
    page.keyboard.press("ArrowLeft")
    click("hint")
    route()
    expect(page.locator(".good")).to_contain_text("80점")
    click("choose", 1)
    click("answer", 1)
    expect(page.locator(".bad")).to_contain_text("0점")
    click("restart")
    click("answer", 0)
    expect(page.locator(".good")).to_contain_text("100점")
    click("next")
    expect(page.locator("#title")).not_to_have_text("영어 길 안내")
    click("choose", 3)
    expect(page.locator(".answer").first).to_be_disabled()
    click("trial", 2)
    click("hint")
    click("trial", 0)
    click("answer", 3)
    expect(page.locator(".good")).to_contain_text("85점")
    count_attempts(4)
    click("review", 3)
    expect(page.locator(".trace")).to_contain_text("80 N·m")
    with page.expect_download() as download:
        page.click("#case")
    exported = json.loads(download.value.path().read_text(encoding="utf-8"))[0]
    assert exported["request"]["choices"] == ["try:2", "hint", "try:0", "3"]
    assert exported["expected"]["finalState"]["observed"] == [2, 0]
    backup = export("progress-file")
    log = json.loads(backup.read_text(encoding="utf-8"))
    assert len(log["attempts"]) == 4
    click("clear")
    expect(page.locator(".recent")).to_have_count(0)
    # Same counters, path length and score, but this path never reaches the goal.
    log["attempts"][0]["choices"][-1] = "down"
    invalid = folder / "invalid.json"
    invalid.write_text(json.dumps(log), encoding="utf-8")
    upload(invalid)
    expect(page.locator("#toast")).to_contain_text("재생 결과")
    expect(page.locator(".recent")).to_have_count(0)
    upload(backup)
    expect(page.locator(".recent")).to_have_count(4)
    page.reload()
    count_attempts(4)

    page.click('[data-mode="edit"]')
    click("choose", 3)
    page.click('[data-tab="lab"]')
    click("add-trial")
    page.fill('[data-field="label"][data-i="3"]', "4 N")
    page.fill('[data-field="result"][data-i="3"]', "16 N·m")
    expect(page.locator("#result-3")).to_have_text("16 N·m")
    click("remove-trial", 3)
    click("choose", 1)
    click("correct", 2)
    click("preview")
    click("answer", 2)
    expect(page.locator(".good")).to_contain_text("정답입니다.")
    click("preview")
    click("undo")
    click("new-course")
    page.fill("#course-title", "나만의 수업")
    page.select_option("#new-subject", "science")
    page.select_option("#kind", "quiz")
    page.click("#new-item .primary")
    expect(page.locator(".item")).to_have_count(1)
    page.fill('[data-field="title"]', "새 문제 </script><script>bad()</script>")
    click("generate")
    expect(page.locator(".item")).to_have_count(2)
    page.click(".add")
    page.select_option("#kind", "grid")
    page.click("#new-item .primary")
    expect(page.locator(".item")).to_have_count(3)
    saved = export("json")
    data = json.loads(saved.read_text(encoding="utf-8"))
    assert data["title"] == "나만의 수업"
    click("duplicate")
    expect(page.locator(".item")).to_have_count(4)
    upload(saved)
    expect(page.locator(".item")).to_have_count(3)
    page.reload()
    expect(page.locator("#title")).to_have_text(data["lessons"][0]["title"])
    player = export("html")
    assert "<script>bad()" not in player.read_text(encoding="utf-8")
    assert "learn-v1-physics-4-18" not in player.read_text(encoding="utf-8")
    page.goto(player.as_uri())
    expect(page.locator(".brand")).to_contain_text("Learn")
    expect(page.locator('[data-mode="edit"]')).to_have_count(0)
    expect(page.locator("#title")).to_have_text(data["lessons"][0]["title"])
    count_attempts(0)
    click("choose", 0)
    click("answer", 0)
    count_attempts(1)
    page.reload()
    count_attempts(1)
    page.goto((OUTPUT / "author/index.html").as_uri())
    expect(page.locator(".brand")).to_contain_text("Studio")
    for width in [320, 390, 768, 1024, 1366]:
        page.set_viewport_size({"width": width, "height": 840})
        for view in ("edit", "learn", "progress"):
            page.click(f'[data-mode="{view}"]')
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
                width,
                view,
            )
    assert not failures, failures
    context.close()


if __name__ == "__main__":
    with sync_playwright() as session, TemporaryDirectory() as tmp:
        browser = session.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH")
        )
        exercise(browser, Path(tmp))
        browser.close()
        print("Offline learning studio OK")
