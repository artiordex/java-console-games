#!/usr/bin/env python3
# 파일명: build.py
# 경로: scripts/build.py
# 목적: 선택한 규칙을 WASM과 엔진별 패키지로 빌드하고 재생 결과를 대조함
# 작성자: AI전략팀
# 작성일: 2026-12-26
# 수정일: 2026-12-26
"""Shared project build. The command-line entry retains the original FLOW paths."""

import argparse
import base64
import json
import os
import platform
import re
import shutil
import subprocess
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "target"
TS_OUT = TARGET / "ts"
ESBUILD = ROOT / "node_modules/.bin" / ("esbuild.cmd" if os.name == "nt" else "esbuild")
VERSION = "0.1.0"
WASM = "wasm32-unknown-unknown"


def check_id(name):
    if not re.fullmatch(r"[a-z][a-z0-9-]{0,47}", name) or re.fullmatch(
        r"(con|prn|aux|nul|com[1-9]|lpt[1-9])", name
    ):
        raise ValueError(
            "ID는 소문자로 시작하는 영문 소문자·숫자·하이픈 1~48자입니다. 예약된 파일명은 제외합니다"
        )


def read_project(name):
    check_id(name)
    folder = ROOT / "games" / name
    meta = json.loads((folder / "game.json").read_text(encoding="utf-8"))
    if (
        not isinstance(meta, dict)
        or meta.get("id") != name
        or not all(
            isinstance(meta.get(k), str) and meta[k].strip() for k in ("title", "rules")
        )
    ):
        raise ValueError(f"{name}/game.json · id, title, rules를 확인하세요")
    if not (folder / "rules.rs").is_file():
        raise ValueError(f"{name}/rules.rs 파일이 없습니다")
    cases = json.loads((folder / "cases.json").read_text(encoding="utf-8"))
    if not isinstance(cases, list) or not cases:
        raise ValueError(f"{name}/cases.json · 예시를 한 개 이상 등록하세요")
    for i, case in enumerate(cases, 1):
        if (
            not isinstance(case, dict)
            or not isinstance(case.get("request"), dict)
            or not isinstance(case.get("name"), str)
        ):
            raise TypeError(f"{name}/cases.json · {i}번 예시를 확인하세요")
        if not case.get("reject") and case["request"].get("rules") != meta["rules"]:
            raise ValueError(f"{name}/cases.json · {i}번 규칙 버전 불일치")
    if meta.get("template") == "learning":
        if meta["rules"] != "learning-v1":
            raise ValueError("학습 프로젝트 규칙은 learning-v1이어야 합니다")
        meta["course"] = json.loads(
            (folder / "course.json").read_text(encoding="utf-8")
        )
    if meta.get("template") == "motion":
        if meta["rules"] != "motion-v1" or not isinstance(meta.get("params"), dict):
            raise ValueError(
                f"{name}/game.json · motion-v1 규칙과 params 객체가 필요합니다"
            )
        # 제작자가 편집한 초기 조건도 참조 사례와 같은 Rust 규칙으로 검증함
        cases.insert(
            0,
            {
                "name": "game.json · 실험 시작 조건",
                "request": {
                    "rules": meta["rules"],
                    "seed": meta.get("seed", 0),
                    "strict": True,
                    "params": meta["params"],
                    "choices": [],
                },
                "expected": {"finalState": {"moves": 0}, "ticks": []},
            },
        )
    return {**meta, "cases": cases}


def toolkit_path(path):
    if path or os.environ.get("TOOLKIT_DIR"):
        return Path(path or os.environ["TOOLKIT_DIR"]).expanduser().resolve()
    sibling = ROOT.parent.parent / "projects" / "toolkit"
    return sibling if sibling.is_dir() else None


def sdk_path():
    return ROOT / ".sdk" / f"toolkit-simulation-{VERSION}" / "Cargo.toml"


def run(*args, project=None):
    env = os.environ.copy()
    if project:
        env["LUDUS_GAME"] = project
    subprocess.run(args, cwd=ROOT, check=True, env=env)


def prepare_sdk(packages):
    """Use the versioned crate produced by Cargo, never import a sibling app."""
    manifest = packages / "simulation-rs/Cargo.toml"
    run(
        "cargo",
        "package",
        "--allow-dirty",
        "--locked",
        "--manifest-path",
        manifest,
        "--target-dir",
        TARGET / "sdk",
    )
    name = f"toolkit-simulation-{VERSION}"
    archive = TARGET / "sdk/package" / (name + ".crate")
    with tarfile.open(archive) as crate:
        # Cargo normalizes archive mtimes. Keep fresh file timestamps so that
        # changing a local SDK at the same version invalidates Cargo's cache.
        for entry in crate:
            entry.mtime = None
            crate.extract(entry, ROOT / ".sdk", filter="data")


def compile_typescript():
    compiler = ROOT / "node_modules/typescript/bin/tsc"
    if not compiler.is_file():
        raise ValueError("TypeScript가 없습니다. 프로젝트 루트에서 npm ci를 실행하세요")
    run("node", compiler, "--project", ROOT / "tsconfig.json")


def bundle_app(source):
    """Compile one checked entry in memory for either preview or release."""
    if not ESBUILD.is_file():
        raise ValueError("esbuild가 없습니다. 프로젝트 루트에서 npm ci를 실행하세요")
    return subprocess.check_output(
        [
            ESBUILD,
            TS_OUT / source.relative_to(ROOT) / "app.js",
            "--bundle",
            "--format=esm",
            "--platform=browser",
            "--target=es2022",
            "--charset=utf8",
            "--log-level=warning",
        ],
        cwd=ROOT,
    )


def page_html(source, project):
    """Insert public project data while preserving the JSON script boundary."""
    doc = (source / "index.html").read_text(encoding="utf-8")
    marker = '<script type="application/json" id="project">{}</script>'
    if doc.count(marker) != 1:
        raise ValueError(f"{source.name} · 프로젝트 자료 삽입 위치를 확인하세요")
    data = json.dumps(project, ensure_ascii=False, allow_nan=False).replace(
        "<", r"\u003c"
    )
    return doc.replace(marker, marker.replace("{}", data))


def studio_views(project):
    """The workbench is always present. Each template can add its own view."""
    yield "studio", ROOT / "studio", "studio.html"
    if project.get("template") == "learning":
        yield "author", ROOT / "studio/author", "LUDUS-Studio.html"
    if project.get("template") == "motion":
        yield "motion", ROOT / "studio/motion", "LUDUS-Motion.html"


def standalone(web, output):
    """Inline local assets for a file:// demo with no server or external requests."""

    def uri(name, mime):
        encoded = base64.b64encode((web / name).read_bytes()).decode("ascii")
        return f"data:{mime};base64,{encoded}"

    html = (web / "index.html").read_text(encoding="utf-8")
    app = (web / "app.js").read_text(encoding="utf-8")
    if "./simulation.mjs" in app:
        app = app.replace("./simulation.mjs", uri("simulation.mjs", "text/javascript"))
    app = app.replace(
        "./toolkit_simulation.wasm", uri("toolkit_simulation.wasm", "application/wasm")
    )
    css = (web / "style.css").read_text(encoding="utf-8")
    html = html.replace(
        '<link rel="stylesheet" href="style.css">', f"<style>{css}</style>"
    )
    html = html.replace(
        '<script type="module" src="app.js"></script>',
        f'<script type="module">{app}</script>',
    )
    output.write_text(html, encoding="utf-8")


def web_outputs(project, out, wasm):
    folder = ROOT / "games" / project["id"]
    runtime = "web/simulation.js"
    pages = []
    for name, source, entry in studio_views(project):
        destination = out / name
        destination.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source / "style.css", destination)
        (destination / "app.js").write_bytes(bundle_app(source))
        (destination / "index.html").write_text(
            page_html(source, project), encoding="utf-8"
        )
        pages.append((destination, out / entry))
    # The standalone Node verifier imports the same compiled bridge directly.
    shutil.copy2(TS_OUT / runtime, out / "studio/simulation.mjs")
    if (folder / "web").is_dir():
        player = out / "web"
        source = folder / "web"
        shutil.copytree(
            source, player, dirs_exist_ok=True, ignore=shutil.ignore_patterns("*.ts")
        )
        if (source / "app.ts").is_file():
            (player / "app.js").write_bytes(bundle_app(source))
        else:
            # Previously created custom projects may still supply a plain JS entry.
            shutil.copy2(TS_OUT / runtime, player / "simulation.mjs")
        pages.append((player, out / (project["id"].upper() + ".html")))
    for src, dest in pages:
        shutil.copy2(wasm, src)
        standalone(src, dest)
        if dest.name == "LUDUS-Studio.html":
            # The learner export clones the page, so the hosted entry point
            # must also contain all assets and the WASM module.
            shutil.copy2(dest, src / "index.html")
        print(dest, flush=True)


def native_outputs(packages, target, out, cargo_dir, *, announce=True):
    windows = platform.system() == "Windows"
    lib = "toolkit_simulation.dll" if windows else "libtoolkit_simulation.so"
    host = "Win64" if windows else "Linux"
    destination = out / "engines" / host
    unity_plugins = destination / "Unity/Assets/Plugins/x86_64"
    unreal_plugin = destination / "Unreal/Plugins/ToolkitSimulation"
    unreal_plugins = unreal_plugin / "Binaries/ThirdParty" / host
    adapters = {
        "unity": (
            packages / "unity-cs/Package",
            "package.json",
            "version",
            destination / "Unity/Packages/com.artiordex.toolkit.simulation",
            unity_plugins,
        ),
        "unreal": (
            packages / "unreal-cpp/ToolkitSimulation",
            "ToolkitSimulation.uplugin",
            "VersionName",
            unreal_plugin,
            unreal_plugins,
        ),
    }
    for name, (source, manifest, key, adapter, folder) in adapters.items():
        if target not in ("all", name):
            continue
        if json.loads((source / manifest).read_text(encoding="utf-8"))[key] != VERSION:
            raise ValueError(f"Expected {VERSION} in {manifest}")
        shutil.copytree(
            source,
            adapter,
            dirs_exist_ok=True,
            ignore=shutil.ignore_patterns(
                "Binaries", "Intermediate", "Saved", "DerivedDataCache"
            ),
        )
        folder.mkdir(parents=True, exist_ok=True)
        shutil.copy2(cargo_dir / "release" / lib, folder)
        if announce:
            print(adapter, flush=True)
    return unity_plugins, unreal_plugins / lib


def verify_clients(packages, out, unity_plugins, unreal_lib):
    dotnet = packages / "unity-cs/InteropProbe"
    run(
        "dotnet",
        "build",
        dotnet / "InteropProbe.csproj",
        "--configfile",
        dotnet / "NuGet.Config",
        "-o",
        out / "csharp",
    )
    unreal = packages / "unreal-cpp"
    for program in ["probe", "transport_test"]:
        run(
            "g++",
            "-std=c++17",
            "-Wall",
            "-Wextra",
            "-Werror",
            "-pedantic",
            "-I",
            unreal_lib.parents[3] / "Source/ToolkitSimulation/Public",
            unreal / f"tests/{program}.cpp",
            "-ldl",
            "-o",
            out / program,
        )
    run(out / "transport_test")
    return [out / "csharp/InteropProbe.dll", out / "probe", unity_plugins, unreal_lib]


def verify_project(folder, cargo_dir, wasm, project, packages):
    """Keep the build cache, but never create or update a release on verification."""
    with TemporaryDirectory(dir=cargo_dir, prefix="verify-") as temporary:
        work = Path(temporary)
        shutil.copy2(TS_OUT / "web/simulation.js", work / "simulation.mjs")
        shutil.copy2(wasm, work)
        clients = []
        if packages is not None:
            paths = native_outputs(packages, "all", work, cargo_dir, announce=False)
            clients = verify_clients(packages, work, *paths)
        # Verify exactly the same cases that appear in the workbench.
        suite = work / "cases.json"
        suite.write_text(
            json.dumps(project["cases"], ensure_ascii=False, allow_nan=False),
            encoding="utf-8",
        )
        suites = [suite]
        if project.get("template") == "learning":
            cases = work / "course-cases.json"
            run("node", "scripts/check-course.mjs", folder / "course.json", work, cases)
            suites.append(cases)
        for suite in suites:
            run("node", "scripts/verify.mjs", work, suite, *clients)


def build(name, toolkit, target, *, verify=False, legacy=False):
    if verify and target not in ("web", "all"):
        raise ValueError("검증 대상은 web 또는 all이어야 합니다")
    project = read_project(name)
    learning = project.get("template") == "learning"
    if target in ("web", "all") or learning:
        compile_typescript()
    if learning:
        run("node", "scripts/check-course.mjs", ROOT / "games" / name / "course.json")
    native = target != "web"
    if native and (
        platform.system() not in ("Linux", "Windows")
        or platform.machine().lower() not in ("x86_64", "amd64")
    ):
        raise ValueError("엔진 패키지는 Linux x86_64와 Windows x64를 지원합니다")
    if verify and native and platform.system() != "Linux":
        raise ValueError(
            "C++ 교차 검증은 Linux에서 지원합니다. 웹 검증은 --target web을 사용하세요"
        )
    if toolkit:
        packages = toolkit / "packages"
        prepare_sdk(packages)
    elif native or not sdk_path().is_file():
        raise ValueError("--toolkit 경로 또는 TOOLKIT_DIR을 지정하세요")
    out = TARGET if legacy else TARGET / "games" / name
    cargo_dir = out if legacy else out / "cargo"
    args = ["--locked", "--target-dir", cargo_dir]
    if verify:
        features = ["--features", "studio-tests"] if learning else []
        run("cargo", "test", *args, *features, project=name)
    wasm = cargo_dir / WASM / "release/toolkit_simulation.wasm"
    if target in ("web", "all"):
        run(
            "cargo",
            "build",
            "--release",
            "--lib",
            *args,
            "--target",
            WASM,
            project=name,
        )
    if native:
        run("cargo", "build", "--release", "--lib", *args, project=name)
    if verify:
        verify_project(
            ROOT / "games" / name,
            cargo_dir,
            wasm,
            project,
            packages if native else None,
        )
        return project, wasm
    if target in ("web", "all"):
        web_outputs(project, out, wasm)
    if native:
        native_outputs(packages, target, out, cargo_dir)
    if learning:
        shutil.copy2(ROOT / "games" / name / "course.json", out)
        if target in ("web", "all"):
            run(
                "node",
                "scripts/check-course.mjs",
                out / "course.json",
                out / "studio",
                out / "course-cases.json",
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--toolkit", type=Path)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    build("flow", toolkit_path(args.toolkit), "all", verify=args.verify, legacy=True)
