<!--
=============================================================================
파일명: AGENTS.md
경로: AGENTS.md
목적: LUDUS의 게임 범위와 재현성 규칙을 정의함
작성자: AI전략팀
작성일: 2026-12-20
수정일: 2026-12-25
=============================================================================
-->

# LUDUS · algo-play

## Agent

- Owner = 알고리즘 자체가 핵심 플레이 메커닉인 전략·퍼즐·시뮬레이션 게임
- Input = seed · 버전이 고정된 규칙 파라미터 · 순서가 있는 플레이어/에이전트 선택
- Output = 결정적 상태 · replay log · 알고리즘 시각화 · 성능/밸런스 지표
- Determinism = fixed tick · tie-break 순서 · iteration budget을 규칙 버전에 고정함 · 같은 입력과 버전에서 같은 상태와 replay를 생성함
- Replay = 알고리즘 진행과 상태를 재생함 · wall-clock 실행 시간은 replay 동등성 비교에서 제외함
- Verify = seed·규칙 버전·선택 순서가 같은 결과를 재현함 · 재현할 수 없는 결과는 verified로 표시하지 않음
- 개발 중에는 소스 수정과 검증만 진행함. 별도 다운로드용 HTML, ZIP, 설치 파일은 사용자가 최종본을 요청할 때만 만들고, 기존 배포본은 그대로 둠.
- Evaluate = 성능은 고정된 입력·예산·실행 조건으로 별도 측정함 · 밸런스는 같은 규칙 버전과 seed 집합으로 비교함
- Exclude = 범용 게임 엔진 · 아케이드 게임 모음 · 코딩 연습용 문제 풀이를 제품 범위에서 제외함
- Reuse = 기존 웹·WASM 렌더링 도구와 공개 계약만 사용함 · 앱 간 직접 import와 사내·개인 비공개 지식 접근 금지
- MCP = 기본 sample · 선택 reuse · knowledge 금지
- OpenAI = 신규 구현의 독자 호출 금지 · Python은 `toolkit.llm.providers.complete_openai_responses` + `toolkit.text.compile_domain_pack` + `toolkit.llm.preflight`, TS/Node는 `@artiordex/toolkit-node` `openai-responses.ts` 경유
- Route = `~/projects/cast/scripts/project_route.py`의 `recommended_effort`를 따름 · L3는 `local` 전용이며 외부 호출 금지
- Effort = 기본 `xhigh` · 상태 불변식은 `strict: true`로 검증함
