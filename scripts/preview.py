# 파일명: preview.py
# 경로: scripts/preview.py
# 목적: 검증한 웹 화면과 WASM을 배포 파일 없이 로컬에서 미리 보여 줌
# 작성자: AI전략팀
# 작성일: 2026-12-26
# 수정일: 2026-12-26

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import build


def preview_assets(project, wasm):
    """검증한 한 프로젝트의 화면과 실행 파일만 메모리에 준비함"""
    data = {**project, "dev": True}
    binary = wasm.read_bytes()
    assets = {}

    def add_view(prefix, source, *, custom=False, simulation=True):
        if custom:
            html = (source / "index.html").read_text(encoding="utf-8")
        else:
            html = build.page_html(source, data)
        if custom and not (source / "app.ts").is_file():
            app = (source / "app.js").read_bytes()
            assets[prefix + "simulation.mjs"] = (
                "text/javascript",
                (build.TS_OUT / "web/simulation.js").read_bytes(),
            )
        else:
            app = build.bundle_app(source)
        assets[prefix] = ("text/html; charset=utf-8", html.encode("utf-8"))
        assets[prefix + "app.js"] = ("text/javascript; charset=utf-8", app)
        assets[prefix + "style.css"] = ("text/css", (source / "style.css").read_bytes())
        if simulation:
            assets[prefix + "toolkit_simulation.wasm"] = ("application/wasm", binary)

    for name, source, _ in build.studio_views(project):
        add_view("/studio/" if name == "studio" else "/", source)
    if project.get("template") == "learning":
        # Reuse the in-memory editor assets with the same learner flag used
        # by the final player. No standalone page or downloadable package.
        learner = {"id": project["id"], "dev": True, "player": True, "course": project["course"]}
        assets["/learn/"] = (
            "text/html; charset=utf-8",
            build.page_html(build.ROOT / "studio/author", learner).encode("utf-8"),
        )
        for path in ("app.js", "style.css", "toolkit_simulation.wasm"):
            assets["/learn/" + path] = assets["/" + path]
        for view in ("book", "kit", "toy"):
            add_view(f"/{view}/", build.ROOT / "studio" / view, custom=True, simulation=False)
    custom = build.ROOT / "games" / project["id"] / "web"
    if custom.is_dir():
        add_view("/play/" if "/" in assets else "/", custom, custom=True)
    if "/" not in assets:
        for path, value in list(assets.items()):
            assets[path.removeprefix("/studio")] = value
    return assets


def preview_server(project, wasm, port=0):
    assets = preview_assets(project, wasm)

    class PreviewHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            local = self.server.server_port
            if self.headers.get("Host") not in (
                f"127.0.0.1:{local}",
                f"localhost:{local}",
            ):
                self.send_error(403)
                return
            path = self.path.partition("?")[0]
            if path not in assets:
                self.send_error(404)
                return
            mime, body = assets[path]
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    return ThreadingHTTPServer(("127.0.0.1", port), PreviewHandler)


def serve(project, wasm, port):
    with preview_server(project, wasm, port) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"{project['title']} · {url}\n규칙과 리플레이 · {url}studio/", flush=True)
        if project.get("template") == "learning":
            print(
                f"내 낙서가 사는 책 · {url}toy/\n게임북 서재 · {url}book/\n"
                f"학습자 화면 · {url}learn/\n과학 키트 · {url}kit/",
                flush=True,
            )
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
