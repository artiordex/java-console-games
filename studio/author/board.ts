// 파일명: board.ts
// 경로: studio/author/board.ts
// 목적: 맵 편집, 최단 경로와 탐색 재생을 한 격자에 표시함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { analyzeGrid, type Point } from '../grid-analysis.js';
import type { LearningReplay } from '../course.js';
import { icon } from './art.js';
import { piece } from './world.js';

type Tile = Parameters<typeof piece>[0];
export const tools: Record<Tile, string> = { '#': '벽', '.': '지우개', S: '출발', G: '도착' };
const key = ({ x, y }: Point) => y * 10 + x;
const point = (cell: HTMLElement) => ({ x: Number(cell.dataset.x), y: Number(cell.dataset.y) });
export type Layer = 'path' | 'map' | 'plain';

function ribbon(path: Point[], w: number, h: number) {
  if (path.length < 2) return '';
  const points = path.map(({ x, y }) => `${x * 100 + 50},${y * 100 + 50}`).join(' ');
  return `<svg aria-hidden="true" class="ribbon" viewBox="0 0 ${w * 100} ${h * 100}" preserveAspectRatio="none">
    <polyline points="${points}" stroke="#142333" stroke-width="12" />
    <polyline points="${points}" stroke="currentColor" stroke-width="5" stroke-dasharray="7 12" />
    ${path
      .slice(1, -1)
      .map(
        ({ x, y }) =>
          `<circle cx="${x * 100 + 50}" cy="${y * 100 + 50}" r="8" fill="#152b37" stroke="currentColor" stroke-width="4"/>`,
      )
      .join('')}
  </svg>`;
}

// 실제 이동 좌표 사이를 보간함. 재생 시간은 WASM 상태와 학습 기록에 포함되지 않음
export function animateMoves(log: LearningReplay, from: number, rows: string[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const board = document.querySelector<HTMLElement>('.board');
  const bot = board?.querySelector<SVGElement>('.start .piece');
  if (!bot || !board) return;
  const states = [log.initial, ...log.ticks.map((t) => t.state)].slice(from);
  if (states.length < 2) return;
  const end = log.finalState;
  const w = board.clientWidth / rows[0].length,
    h = board.clientHeight / rows.length;
  if (states.length === 2 && states[0].blocked < end.blocked) {
    bot.animate([{ translate: '0px' }, { translate: '-4px' }, { translate: '4px' }, { translate: '0px' }], {
      duration: 190,
    });
    return;
  }
  bot.animate(
    states.map((p) => ({ translate: `${(p.x - end.x) * w}px ${(p.y - end.y) * h}px` })),
    {
      duration: Math.min(3200, (states.length - 1) * 145),
      easing: 'linear',
    },
  );
}

function palette(brush: Tile) {
  return `<div class="palette" aria-label="맵 도구">${(Object.keys(tools) as Tile[])
    .map(
      (k, i) =>
        `<button data-act="brush" data-tile="${k}" class="brush${k === brush ? ' active' : ''}" aria-pressed="${k === brush}" title="${tools[k]} · ${i + 1}">${piece(k)}${tools[k]}<kbd>${i + 1}</kbd></button>`,
    )
    .join('')}</div>`;
}

export function levelGrid(rows: string[], log: LearningReplay | null, brush: Tile, layer: Layer) {
  const state = log?.finalState;
  const w = rows[0].length;
  const h = rows.length;
  const analysis = log ? null : analyzeGrid(rows);
  const route = log
    ? [log.initial, ...log.ticks.map((t) => t.state)]
        .map((s) => ({ x: s.x, y: s.y }))
        .filter((p, i, all) => !i || key(p) !== key(all[i - 1]))
    : analysis!.path;
  const onPath = new Set(route.map(key));
  const visit = new Map(analysis?.visited.map((p, i) => [key(p), i + 1]));
  const cells = rows
    .map((row, y) =>
      [...row]
        .map((value, x) => {
          const here = key({ x, y });
          const type = (state?.x === x && state.y === y ? 'S' : log && value === 'S' ? '.' : value) as Tile;
          const tag = log ? 'div' : 'button';
          const distance = analysis?.distances[y][x];
          const label = type === '.' ? '빈칸' : tools[type];
          const data = log
            ? ''
            : `data-act="paint" data-x="${x}" data-y="${y}" data-visit="${visit.get(here) ?? 0}"`;
          const tileClass = { '#': 'wall', G: 'goal', S: 'start', '.': 'floor' }[type];
          const marking = type === '.' ? `<span class="distance">${distance ?? '–'}</span>` : piece(type);
          return `<${tag} ${data} class="cell ${tileClass}${onPath.has(here) ? ' on-route' : ''}" aria-label="${y + 1}행 ${x + 1}열 ${label}">${marking}</${tag}>`;
        })
        .join(''),
    )
    .join('');
  return `<div class="canvas"><div class="board-frame" style="--cols:${w};--rows:${h}">
    <div class="board" data-layer="${log ? 'path' : layer}">${cells}${ribbon(route, w, h)}</div>
  </div></div>${log ? '' : palette(brush)}`;
}

export function analysisDock(rows: string[], layer: Layer, optimal?: number) {
  const a = analyzeGrid(rows);
  const connected = optimal !== undefined && optimal === a.distance;
  return `<section class="analysis" aria-label="맵 분석">
    <div class="analysis-head">
      <span class="status-led ${connected ? '' : 'broken'}"></span>
      <b>${connected ? '경로 연결됨' : a.distance === null ? '경로 막힘' : '설정 확인'}</b>
      <span>최단 거리 <b>${a.distance ?? '–'}칸</b></span>
      <span>최단 경로 <b>${a.shortestPaths.toLocaleString('ko-KR')}개</b></span>
      <span class="area">도달 가능 <b>${a.reachable}칸</b></span>
    </div>
    <div class="analysis-bar">
      <button data-act="wave" class="pulse" aria-label="탐색 재생" title="너비 우선 탐색 재생">${icon('play', 15)}<span>탐색 재생</span></button>
      <input id="wave-scrub" type="range" min="0" max="${a.visited.length}" value="0" aria-label="너비 우선 탐색 단계">
      <output id="wave-count">0 / ${a.visited.length}</output>
      <div class="layers">${(['path', 'map'] as const).map((l) => `<button data-act="layer" data-layer="${l}" aria-pressed="${layer === l}" title="${l === 'path' ? '최단 경로 표시' : '출발점부터의 최단 거리 표시'}">${icon(l === 'path' ? 'route' : 'grid', 15)}${l === 'path' ? '경로' : '거리'}</button>`).join('')}</div>
    </div>
  </section>`;
}

// 편집기에서만 재생하는 탐색 순서이며 규칙의 행동이나 채점에 포함하지 않음
let waveTimer: number | undefined;
export function stopWave() {
  window.clearInterval(waveTimer);
  waveTimer = undefined;
}
export function scan(play: boolean) {
  const slider = document.querySelector<HTMLInputElement>('#wave-scrub');
  const count = document.getElementById('wave-count');
  const board = document.querySelector<HTMLElement>('.board');
  const control = document.querySelector<HTMLButtonElement>('[data-act="wave"]');
  if (!slider || !count || !board || !control) return;
  const resume = play && waveTimer === undefined;
  stopWave();
  const last = Number(slider.max);
  const cells = board.querySelectorAll<HTMLElement>('[data-visit]');
  const show = (i: number) => {
    slider.value = String(i);
    count.textContent = i + ' / ' + last;
    board.classList.toggle('scanning', i > 0 && i < last);
    for (const cell of cells) {
      const step = Number(cell.dataset.visit);
      cell.classList.toggle('scanned', step > 0 && step <= i && i < last);
      cell.classList.toggle('cursor', i > 0 && step === i && i < last);
    }
    if (i === last) stopWave();
    const playing = waveTimer !== undefined;
    const label = playing ? '일시정지' : '탐색 재생';
    control.innerHTML = icon(playing ? 'pause' : 'play', 15) + '<span>' + label + '</span>';
    control.setAttribute('aria-label', label);
    control.title = label;
  };
  if (resume) {
    if (slider.valueAsNumber === last) slider.value = '0';
    waveTimer = window.setInterval(() => show(slider.valueAsNumber + 1), 125);
  }
  show(slider.valueAsNumber);
}

// 드래그 한 번을 한 편집으로 기록하고 취소된 포인터는 원본에 반영하지 않음
export function bindBrush(getBrush: () => Tile, commit: (points: Point[], brush: Tile) => void) {
  let stroke: { id: number; board: HTMLElement; points: Point[]; brush: Tile } | undefined;
  const dab = (p: Point) => {
    if (!stroke) return;
    const { board, points, brush } = stroke;
    const cell = board.querySelector<HTMLElement>(`[data-x="${p.x}"][data-y="${p.y}"]`);
    if (!cell) return;
    if (brush === 'S' || brush === 'G') {
      board.querySelector('.painting')?.classList.remove('painting');
      points.length = 0;
    }
    if (points.length && key(points.at(-1)!) === key(p)) return;
    points.push(p);
    if (
      (brush === '.' || brush === '#') &&
      (cell.classList.contains('start') || cell.classList.contains('goal'))
    )
      return;
    cell.classList.add('painting');
  };
  document.addEventListener('pointerdown', (e) => {
    if (stroke || !e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) return;
    const cell = e.target.closest<HTMLElement>('[data-act="paint"]');
    const board = cell?.closest<HTMLElement>('.board');
    if (!board || !cell) return;
    board.setPointerCapture(e.pointerId);
    stroke = { id: e.pointerId, board, points: [], brush: getBrush() };
    board.dataset.brush = stroke.brush;
    dab(point(cell));
  });
  document.addEventListener('pointermove', (e) => {
    if (!stroke || stroke.id !== e.pointerId) return;
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-act="paint"]');
    if (!cell || !stroke.board.contains(cell)) return;
    const start = stroke.points.at(-1)!;
    const to = point(cell);
    const dx = to.x - start.x,
      dy = to.y - start.y,
      count = Math.max(Math.abs(dx), Math.abs(dy));
    for (let n = 1; n <= count; n++)
      dab({ x: Math.round(start.x + (dx * n) / count), y: Math.round(start.y + (dy * n) / count) });
  });
  function end(e: PointerEvent) {
    if (!stroke || stroke.id !== e.pointerId) return;
    const { board, points, brush } = stroke;
    stroke = undefined;
    board.querySelectorAll('.painting').forEach((el) => el.classList.remove('painting'));
    if (e.type === 'pointerup' && board.isConnected) commit(points, brush);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    document.addEventListener(name, end);
}
