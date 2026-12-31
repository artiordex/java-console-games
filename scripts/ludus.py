#!/usr/bin/env python3
# 파일명: ludus.py
# 경로: scripts/ludus.py
# 목적: 공통 개발 환경 진단, 규칙 프로젝트 생성, 빌드와 재현 검증의 진입점
# 작성자: AI전략팀
# 작성일: 2026-12-26
# 수정일: 2026-12-26
"""LUDUS game development workspace."""

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from build import ROOT, build, check_id, read_project, sdk_path, toolkit_path


def create_project(name, title, root=ROOT, template="module"):
    check_id(name)
    if template not in ("module", "learning", "motion"):
        raise ValueError("지원하지 않는 프로젝트 양식입니다")
    if not title.strip() or len(title) > 100:
        raise ValueError("제목은 1~100자로 지정하세요")
    if template == "learning" and (
        len(title.encode("utf-8")) > 256
        or any(ord(char) < 32 and char not in "\t\n\r" for char in title)
    ):
        raise ValueError(
            "학습 문제집 제목은 유효한 문자로 작성하고 UTF-8 256바이트 이하여야 합니다"
        )
    projects = root / "games"
    target = projects / name
    projects.mkdir(exist_ok=True)
    if target.exists() or target.is_symlink():
        raise ValueError(f"이미 존재하는 프로젝트입니다 · {target}")
    with TemporaryDirectory(dir=projects) as stage:
        out = Path(stage) / name
        out.mkdir()
        manifest = {"id": name, "title": title, "rules": name + "-v1"}
        source = root / "templates/module"
        if template == "motion":
            source = root / "games/motion"
            defaults = json.loads((source / "game.json").read_text(encoding="utf-8"))
            manifest.update(
                rules="motion-v1",
                template=template,
                params=defaults["params"],
                seed=defaults.get("seed", 0),
            )
        elif template == "learning":
            source = root / "games/learning"
            manifest.update(rules="learning-v1", template=template)
            course = json.loads((source / "course.json").read_text(encoding="utf-8"))
            course["title"] = title
            (out / "course.json").write_text(
                json.dumps(course, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
        (out / "game.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        for part in ("rules.rs", "cases.json"):
            text = (source / part).read_text(encoding="utf-8")
            (out / part).write_text(
                text.replace("__ID__", name).replace(
                    f"games/{template}/rules.rs", f"games/{name}/rules.rs"
                ),
                encoding="utf-8",
            )
        out.rename(target)
    return target


def doctor(toolkit):
    def status(label, value):
        print(f"{label:22} {value or '찾지 못함'}")

    status("Python", sys.version.split()[0])
    for exe in ("cargo", "rustc", "rustup", "node", "npm", "dotnet", "g++"):
        status(exe, shutil.which(exe))
    typescript = ROOT / "node_modules/typescript/package.json"
    status(
        "TypeScript",
        json.loads(typescript.read_text(encoding="utf-8"))["version"]
        if typescript.is_file()
        else "npm ci 필요",
    )
    if shutil.which("rustup"):
        targets = subprocess.check_output(
            ["rustup", "target", "list", "--installed"], text=True
        )
        status("Rust targets", ", ".join(targets.split()))
    status("Toolkit", toolkit if toolkit and toolkit.is_dir() else None)
    status("Local SDK", sdk_path() if sdk_path().is_file() else None)
    for package, file in [
        ("simulation-rs", "Cargo.toml"),
        ("unity-cs", "Package/package.json"),
        ("unreal-cpp", "ToolkitSimulation/ToolkitSimulation.uplugin"),
    ]:
        status(
            package,
            "OK"
            if toolkit and (toolkit / "packages" / package / file).is_file()
            else None,
        )
    print(
        "에디터 실행 환경은 별도입니다. 웹 빌드에는 .NET과 g++ 검증 도구가 필요하지 않습니다."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="command", required=True)
    actions.add_parser("list", help="프로젝트 목록")
    new = actions.add_parser("new", help="새 규칙 프로젝트 생성")
    new.add_argument("id")
    new.add_argument("--title")
    new.add_argument(
        "--template", choices=("module", "learning", "motion"), default="module"
    )
    dev = actions.add_parser("dev", help="웹 검증 후 로컬 미리보기 실행")
    dev.add_argument("id")
    dev.add_argument("--toolkit", type=Path, help="Toolkit 루트 또는 TOOLKIT_DIR")
    dev.add_argument(
        "--port", type=int, default=4173, help="로컬 포트 (기본 4173, 0은 자동 선택)"
    )
    for command in ("doctor", "build", "verify"):
        action = actions.add_parser(command)
        action.add_argument(
            "--toolkit", type=Path, help="Toolkit 루트 또는 TOOLKIT_DIR"
        )
        if command != "doctor":
            action.add_argument("id")
            action.add_argument(
                "--target",
                choices=("web", "unity", "unreal", "all"),
                default="web" if command == "build" else "all",
            )
    args = parser.parse_args()
    try:
        if args.command == "doctor":
            doctor(toolkit_path(args.toolkit))
        elif args.command == "list":
            for path in sorted((ROOT / "games").glob("*/game.json")):
                item = read_project(path.parent.name)
                print(item["id"], item["title"], item["rules"], sep="  ·  ")
        elif args.command == "new":
            print(
                create_project(args.id, args.title or args.id, template=args.template)
            )
            print(f"python3 scripts/ludus.py verify {args.id} --target web")
        elif args.command == "dev":
            from preview import serve

            if not 0 <= args.port <= 65535:
                parser.error("포트는 0~65535 범위에서 지정하세요")
            # 미리보기는 설치된 SDK를 재사용하고 명시한 경로나 최초 설치만 처리함
            toolkit = None
            if (
                args.toolkit
                or os.environ.get("TOOLKIT_DIR")
                or not sdk_path().is_file()
            ):
                toolkit = toolkit_path(args.toolkit)
            project, wasm = build(args.id, toolkit, "web", verify=True)
            serve(project, wasm, args.port)
        else:
            if args.command == "verify" and args.target not in ("web", "all"):
                parser.error(
                    "검증 대상은 웹 단독(web) 또는 세 호출 경로의 비교(all)입니다"
                )
            build(
                args.id,
                toolkit_path(args.toolkit),
                args.target,
                verify=args.command == "verify",
            )
    except (ValueError, TypeError, OSError, subprocess.CalledProcessError) as err:
        parser.exit(1, f"LUDUS · {err}\n")


if __name__ == "__main__":
    main()
