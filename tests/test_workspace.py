# 파일명: test_workspace.py
# 경로: tests/test_workspace.py
# 목적: 규칙 모듈 생성과 빌드 격리, 예시 입력 검증, 오프라인 자료 삽입을 검사함
# 작성자: AI전략팀
# 작성일: 2026-12-26
# 수정일: 2026-12-26
import json
import re
import shutil
import sys
import tempfile
import unittest
from http.client import HTTPConnection
from pathlib import Path
from threading import Thread
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build
import ludus
import preview


class WorkspaceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        build.compile_typescript()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        shutil.copytree(ROOT / "templates", self.root / "templates")
        patcher = patch.object(build, "ROOT", self.root)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_two_independent_projects(self):
        for name in ["lesson", "studio-2"]:
            path = ludus.create_project(name, "규칙 연습", root=self.root)
            project = build.read_project(name)
            self.assertEqual(project["rules"], name + "-v1")
            self.assertIn(name + "-v1", (path / "rules.rs").read_text(encoding="utf-8"))
            self.assertTrue(
                all(c["request"]["rules"] == name + "-v1" for c in project["cases"])
            )
            self.assertNotIn("flow", json.dumps(project))
        with self.assertRaises(ValueError):
            ludus.create_project("lesson", "untitled", root=self.root)
        self.assertEqual(build.read_project("lesson")["title"], "규칙 연습")

    def test_verify_isolated_from_release_even_on_failure(self):
        shutil.copytree(ROOT / "games/learning", self.root / "games/learning")
        target = self.root / "target"
        out = target / "games/learning"
        wasm = out / "cargo" / build.WASM / "release/toolkit_simulation.wasm"
        wasm.parent.mkdir(parents=True)
        wasm.write_bytes(b"fixture")
        staged = []

        def inspect_run(*args, **kwargs):
            if args[:2] == ("node", "scripts/check-course.mjs") and len(args) == 5:
                self.assertEqual(args[2], self.root / "games/learning/course.json")
                self.assertEqual(args[3], args[4].parent)
                self.assertNotEqual(args[3], out)
                staged.append(args[3])
            if args[:2] == ("node", "scripts/verify.mjs"):
                self.assertEqual(args[2], staged[-1])
                self.assertTrue((args[2] / "simulation.mjs").exists())
                self.assertTrue((args[2] / wasm.name).exists())
                if len(staged) == 2:
                    raise RuntimeError("verification failed")

        with (
            patch.object(build, "TARGET", target),
            patch.object(build, "compile_typescript"),
            patch.object(build, "run", side_effect=inspect_run),
            patch.object(build, "sdk_path", return_value=wasm),
            patch.object(build, "web_outputs") as publish,
        ):
            build.build("learning", None, "web", verify=True)
            with self.assertRaisesRegex(RuntimeError, "verification failed"):
                build.build("learning", None, "web", verify=True)
            publish.assert_not_called()
        self.assertEqual(len(staged), 2)
        self.assertTrue(all(not directory.exists() for directory in staged))
        self.assertEqual(list(out.iterdir()), [out / "cargo"])

    def test_bad_path_and_version(self):
        for name in ["", "..", "../test", "A", "new/g", "con", "x" * 49]:
            with self.assertRaises(ValueError):
                ludus.create_project(name, "test", root=self.root)
        path = ludus.create_project("demo", "test", root=self.root)
        (path / "game.json").write_text(
            '{"id":"demo","title":"test","rules":"wrong"}', encoding="utf-8"
        )
        with self.assertRaisesRegex(ValueError, "버전"):
            build.read_project("demo")

    def test_motion_template_independent_config_and_fixtures(self):
        source = self.root / "games/motion"
        shutil.copytree(ROOT / "games/motion", source)
        folder = ludus.create_project("glide", "관성 연습", self.root, "motion")
        manifest = folder / "game.json"
        meta = json.loads(manifest.read_text(encoding="utf-8"))
        meta["params"]["fuel"] = 3
        meta["seed"] = 4294967295
        manifest.write_text(json.dumps(meta), encoding="utf-8")
        project = build.read_project("glide")
        self.assertEqual(project["title"], "관성 연습")
        self.assertEqual(project["rules"], "motion-v1")
        self.assertEqual(project["cases"][0]["request"]["params"]["fuel"], 3)
        self.assertEqual(project["cases"][0]["request"]["seed"], 4294967295)
        self.assertEqual(project["cases"][0]["request"]["choices"], [])
        self.assertTrue(project["cases"][0]["request"]["strict"])
        self.assertEqual(build.read_project("motion")["params"]["fuel"], 6)
        self.assertIn(
            "games/glide/rules.rs", (folder / "rules.rs").read_text(encoding="utf-8")
        )
        self.assertEqual(
            (source / "cases.json").read_bytes(), (folder / "cases.json").read_bytes()
        )
        meta["rules"] = "motion-v2"
        manifest.write_text(json.dumps(meta), encoding="utf-8")
        with self.assertRaises(ValueError):
            build.read_project("glide")

    def test_preview_only_serves_local_assets(self):
        for name in ("games/learning", "studio"):
            shutil.copytree(ROOT / name, self.root / name)
        project = build.read_project("learning")
        project["title"] = "</script><script>bad()</script>"
        wasm = self.root / "toolkit_simulation.wasm"
        wasm.write_bytes(b"fixture")
        before = set(self.root.rglob("*"))
        with preview.preview_server(project, wasm) as server:
            self.assertEqual(server.server_address[0], "127.0.0.1")
            thread = Thread(target=server.serve_forever, args=(0.01,), daemon=True)
            thread.start()
            try:

                def read(path, status=200, **headers):
                    conn = HTTPConnection(*server.server_address, timeout=3)
                    try:
                        conn.request("GET", path, headers=headers)
                        response = conn.getresponse()
                        self.assertEqual(response.status, status)
                        return response.read()
                    finally:
                        conn.close()

                html = read("/?preview=1").decode()
                self.assertIn('"dev": true', html)
                self.assertNotIn(project["title"], html)
                self.assertNotIn("data:application/wasm", html)
                self.assertNotIn("dev", project)
                self.assertIn(b"function validateCourse(", read("/app.js"))
                self.assertNotIn('"player": true', html)
                player = read("/learn/").decode()
                self.assertIn('"player": true', player)
                self.assertNotIn(project["title"], player)
                self.assertNotIn("player", project)
                self.assertEqual(read("/learn/app.js"), read("/app.js"))
                self.assertEqual(read("/learn/toolkit_simulation.wasm"), b"fixture")
                read("/learn/app.ts", 404)
                self.assertIn(b'id="spread"', read("/book/"))
                self.assertNotIn(b'id="project"', read("/book/"))
                self.assertIn(b"function validateBook(", read("/book/app.js"))
                self.assertNotIn(b"mountWorkshop", read("/book/app.js"))
                read("/book/style.css")
                read("/book/toolkit_simulation.wasm", 404)
                read("/book/story.ts", 404)
                self.assertNotIn(b'id="project"', read("/kit/"))
                self.assertIn(b"mountWorkshop", read("/kit/app.js"))
                self.assertNotIn(b"function validateBook(", read("/kit/app.js"))
                read("/kit/style.css")
                read("/kit/toolkit_simulation.wasm", 404)
                read("/kit/workshop.ts", 404)
                self.assertIn(b'id="friend"', read("/toy/"))
                self.assertIn(b"ludus.toy.v1", read("/toy/app.js"))
                read("/toy/style.css")
                read("/toy/toolkit_simulation.wasm", 404)
                read("/toy/model.ts", 404)
                self.assertIn(b'id="request"', read("/studio/"))
                self.assertNotIn(b"function validateCourse(", read("/studio/app.js"))
                self.assertEqual(read("/studio/toolkit_simulation.wasm"), b"fixture")
                self.assertEqual(read("/toolkit_simulation.wasm"), b"fixture")
                read("/games/learning/game.json", 404)
                read("/../studio/app.ts", 404)
                read("/", 403, Host="example.org")
            finally:
                server.shutdown()
                thread.join()
        self.assertEqual(before, set(self.root.rglob("*")))

    def test_data_cannot_close_script(self):
        for folder in ("web", "studio"):
            shutil.copytree(ROOT / folder, self.root / folder)
        title = "</script><script>bad()</script>"
        ludus.create_project("demo", title, root=self.root)
        wasm = self.root / "toolkit_simulation.wasm"
        wasm.write_bytes(b"test fixture")
        out = self.root / "output"
        build.web_outputs(build.read_project("demo"), out, wasm)
        self.assertFalse((out / "web").exists())
        html = (out / "studio.html").read_text(encoding="utf-8")
        self.assertNotIn(title, html)
        self.assertIn(r"\u003c/script>", html)
        self.assertIn("data:application/wasm;base64,", html)
        self.assertNotIn('src="app.js"', html)

    def test_learning_template_copies_independent_courses_with_project_titles(self):
        source = self.root / "games/learning"
        shutil.copytree(ROOT / "games/learning", source)
        original = json.loads((source / "course.json").read_text(encoding="utf-8"))
        folders = []
        for name, title in [
            ("class-one", "첫 번째 수업"),
            ("class-two", "두 번째 수업"),
        ]:
            folder = ludus.create_project(
                name, title, root=self.root, template="learning"
            )
            folders.append(folder)
            project = build.read_project(name)
            self.assertEqual(project["title"], title)
            self.assertEqual(project["template"], "learning")
            self.assertEqual(project["rules"], "learning-v1")
            self.assertEqual(project["course"], {**original, "title": title})
            self.assertIn(
                f"games/{name}/rules.rs",
                (folder / "rules.rs").read_text(encoding="utf-8"),
            )
            self.assertTrue(
                all(
                    case["request"]["rules"] == "learning-v1"
                    for case in project["cases"]
                )
            )
        first = folders[0] / "course.json"
        changed = json.loads(first.read_text(encoding="utf-8"))
        changed["lessons"][0]["prompt"] = "첫 수업에서만 변경한 문제"
        first.write_text(json.dumps(changed, ensure_ascii=False), encoding="utf-8")
        self.assertEqual(build.read_project("class-one")["course"], changed)
        self.assertEqual(
            build.read_project("class-two")["course"]["lessons"], original["lessons"]
        )
        self.assertEqual(
            json.loads((source / "course.json").read_text(encoding="utf-8")), original
        )
        with self.assertRaises(ValueError):
            ludus.create_project(
                "long-title", "가" * 100, root=self.root, template="learning"
            )
        self.assertFalse((self.root / "games/long-title").exists())

    def test_learning_standalone_embeds_course_and_escapes_script_data(self):
        shutil.copytree(ROOT / "games/learning", self.root / "games/learning")
        for folder in ("web", "studio"):
            shutil.copytree(ROOT / folder, self.root / folder)
        title = "수업 </script><script>bad()</script>"
        folder = ludus.create_project(
            "class-one", title, root=self.root, template="learning"
        )
        course_path = folder / "course.json"
        course = json.loads(course_path.read_text(encoding="utf-8"))
        prompt = "문제 </script><script>prompt()</script> 맞히세요"
        course["lessons"][0]["prompt"] = prompt
        course_path.write_text(json.dumps(course, ensure_ascii=False), encoding="utf-8")
        project = build.read_project("class-one")
        wasm = self.root / "toolkit_simulation.wasm"
        wasm.write_bytes(b"test fixture")
        out = self.root / "output"
        build.web_outputs(project, out, wasm)
        self.assertTrue((out / "studio.html").is_file())
        self.assertFalse((out / "web").exists())
        html = (out / "LUDUS-Studio.html").read_text(encoding="utf-8")
        self.assertNotIn(title, html)
        self.assertNotIn(prompt, html)
        self.assertIn(r"\u003c/script>", html)
        data = re.search(
            r'<script type="application/json" id="project">(.*?)</script>',
            html,
            re.DOTALL,
        )
        self.assertIsNotNone(data)
        embedded = json.loads(data.group(1))
        self.assertEqual(embedded, project)
        self.assertEqual(embedded["course"], course)
        self.assertIn("data:application/wasm;base64,", html)
        self.assertIn("function validateCourse(", html)
        self.assertIn("function generate(", html)
        self.assertIn("function createSimulation(", html)
        self.assertIn("function icon(", html)
        self.assertNotRegex(html, r"""from\s+['"]\.{1,2}/""")
        self.assertFalse(list(out.rglob("*.ts")))
        self.assertEqual(html, (out / "author/index.html").read_text(encoding="utf-8"))
        self.assertIn("<style>", html)
        self.assertNotIn('href="style.css"', html)
        self.assertNotIn('src="app.js"', html)
