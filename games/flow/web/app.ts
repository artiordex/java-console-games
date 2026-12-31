// =============================================================================
// 파일명: app.ts
// 경로: games/flow/web/app.ts
// 목적: WASM 시뮬레이션의 응답을 화면과 사용자 선택에 연결함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

import { loadSimulation, type Simulation } from '../../../web/simulation.js';

type Route = 'upper' | 'lower' | 'bridge';
type Tick = { tick: number; costs: number[]; route: Route; x: number; y: number };
type Round = { vehicles: number; open: boolean; ticks: Tick[]; durations: number[]; total: number };
type Replay = { choices: boolean[]; rounds: Round[]; total: number; won: boolean };
type Frame = { roundIndex: number; count: number };

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('화면 요소가 없습니다. ' + id);
  return node as T;
}
function query<T extends Element = Element>(selector: string, root: ParentNode = document): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error('화면 요소가 없습니다. ' + selector);
  return node;
}
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isRoute = (value: unknown): value is Route =>
  value === 'upper' || value === 'lower' || value === 'bridge';
const isNumbers = (value: unknown): value is number[] => isArray(value) && value.every(isNumber);
const isTick = (value: unknown): value is Tick =>
  isObject(value) &&
  isNumber(value.tick) &&
  isNumbers(value.costs) &&
  isRoute(value.route) &&
  isNumber(value.x) &&
  isNumber(value.y);
const isRound = (value: unknown): value is Round =>
  isObject(value) &&
  isNumber(value.vehicles) &&
  typeof value.open === 'boolean' &&
  isArray(value.ticks) &&
  value.ticks.every(isTick) &&
  isNumbers(value.durations) &&
  isNumber(value.total);
const isReplay = (value: unknown): value is Replay =>
  isObject(value) &&
  isArray(value.choices) &&
  value.choices.length === 2 &&
  value.choices.every((choice) => typeof choice === 'boolean') &&
  isArray(value.rounds) &&
  value.rounds.length === 2 &&
  value.rounds.every(isRound) &&
  isNumber(value.total) &&
  typeof value.won === 'boolean';

const roundNames = ['아침', '저녁'];
const routeOrder: Route[] = ['upper', 'lower', 'bridge'];
const routeNames = { upper: '위쪽', lower: '아래쪽', bridge: '다리' };
const routeEdges = {
  upper: ['sa', 'at'],
  lower: ['sb', 'bt'],
  bridge: ['sa', 'ab', 'bt'],
};

let replay: Replay | null = null;
let frames: Frame[] = [];
let cursor = 0;

function choices(): boolean[] {
  return ['morning', 'evening'].map(
    (name) => query<HTMLInputElement>(`input[name="${name}"]:checked`).value === 'true',
  );
}

function show(id: string, text: string | number) {
  byId(id).textContent = String(text);
}

function renderMap(open: boolean, tick: Tick | null) {
  const x = tick?.x ?? 0;
  const y = tick?.y ?? 0;
  const activeEdges = tick ? routeEdges[tick.route] : [];
  for (const edge of ['sa', 'at', 'sb', 'bt', 'ab']) {
    byId(`edge-${edge}`).classList.toggle('active', activeEdges.includes(edge));
  }
  byId('edge-ab').classList.toggle('closed', !open);
  show('traffic-x', `${x}대 · ${x}분`);
  show('traffic-y', `${y}대 · ${y}분`);
  show('bridge-label', open ? '다리 0분' : '다리 폐쇄');
  show('map-desc', `혼잡 구간 x는 ${x}대, y는 ${y}대입니다. 다리는 ${open ? '개방' : '폐쇄'} 상태입니다.`);
  show('route', tick ? `${tick.tick}번 차량 · ${routeNames[tick.route]} 선택` : '예약 전');
  routeOrder.forEach((route, index) => {
    const card = byId(`cost-${route}`);
    card.classList.toggle('active', tick?.route === route);
    const cost = tick?.costs[index];
    query('strong', card).textContent =
      route === 'bridge' && !open ? '닫힘' : cost == null ? '—' : `${cost}분`;
  });
}

function renderHistory(round: Round | null, count: number, settled: boolean) {
  const body = byId<HTMLTableSectionElement>('history-body');
  body.replaceChildren();
  if (count === 0) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 4;
    cell.className = 'empty-row';
    cell.textContent = '예약된 차량이 없습니다.';
    return;
  }
  if (!round) return;
  round.ticks.slice(0, count).forEach((tick, index) => {
    const row = body.insertRow();
    row.classList.toggle('last-row', index === count - 1);
    const selectedCost = tick.costs[routeOrder.indexOf(tick.route)];
    const values = [
      `${tick.tick}번`,
      routeNames[tick.route],
      `${selectedCost}분`,
      settled ? `${round.durations[index]}분` : '—',
    ];
    values.forEach((value) => {
      row.insertCell().textContent = value;
    });
  });
}

function renderResult(frame: Frame | undefined, settled: boolean) {
  const selected = replay?.choices ?? choices();
  ['morning', 'evening'].forEach((name, index) => {
    show(`${name}-state`, selected[index] ? '개방' : '폐쇄');
    const round = replay?.rounds[index];
    const finished = frame && (index < frame.roundIndex || (index === frame.roundIndex && settled));
    show(`${name}-total`, finished && round ? `${round.total}분` : '—');
  });
  const completed = replay;
  const finished = completed !== null && cursor === frames.length - 1;
  show('score', finished ? completed.total : '—');
  const status = byId('result-status');
  status.dataset.result = finished ? (completed.won ? 'won' : 'lost') : 'pending';
  status.textContent = finished
    ? completed.won
      ? '목표 달성! 46분 이하입니다.'
      : '목표 초과 · 다리 상태를 바꿔 보세요.'
    : '모든 차량의 예약을 완료하세요.';
}

function render() {
  const frame = frames[cursor];
  const round = frame && replay ? replay.rounds[frame.roundIndex] : null;
  const count = frame?.count ?? 0;
  const tick = round?.ticks[count - 1] ?? null;
  const settled = round != null && count === round.ticks.length;
  const roundIndex = frame?.roundIndex ?? 0;
  show('round-title', `${roundNames[roundIndex]} 교통`);
  show('tick-counter', `차량 ${count} / ${round?.vehicles ?? 3}${settled ? ' · 정산 완료' : ''}`);
  renderMap(round?.open ?? choices()[0], tick);
  renderHistory(round, count, settled);
  renderResult(frame, settled);

  const haveReplay = replay != null;
  const atEnd = !haveReplay || cursor === frames.length - 1;
  byId<HTMLButtonElement>('rewind').disabled = !haveReplay || cursor === 0;
  byId<HTMLButtonElement>('previous').disabled = !haveReplay || cursor === 0;
  byId<HTMLButtonElement>('next').disabled = atEnd;
  byId<HTMLButtonElement>('finish').disabled = atEnd;
  show('next', settled && !atEnd ? '저녁으로' : '다음 차량');
}

function setCursor(index: number) {
  if (index >= 0 && index < frames.length) {
    cursor = index;
    render();
    if (index === frames.length - 1) {
      query('.result').scrollIntoView({ block: 'nearest' });
    }
  }
}

function clearReplay() {
  replay = null;
  frames = [];
  cursor = 0;
  byId('error').hidden = true;
  render();
}

function reportError(message: string) {
  show('error', message);
  byId('error').hidden = false;
}

document.querySelectorAll('.choices input').forEach((input) => {
  input.addEventListener('change', clearReplay);
});
byId('rewind').addEventListener('click', () => setCursor(0));
byId('previous').addEventListener('click', () => setCursor(cursor - 1));
byId('next').addEventListener('click', () => setCursor(cursor + 1));
byId('finish').addEventListener('click', () => setCursor(frames.length - 1));
render();

try {
  const run: Simulation = await loadSimulation('./toolkit_simulation.wasm');
  byId('engine-status').dataset.state = 'ready';
  show('engine-status', 'WASM 준비 완료');
  byId<HTMLButtonElement>('start').disabled = false;
  byId('start').addEventListener('click', () => {
    clearReplay();
    try {
      const request = { rules: 'flow-bridge-v1', seed: 0, strict: true, choices: choices() };
      const result: unknown = JSON.parse(run(JSON.stringify(request)));
      if (!isReplay(result)) throw new Error('리플레이 응답 형식이 올바르지 않습니다.');
      // 각 시간대의 초기 상태와 WASM이 돌려준 예약 기록을 차례로 재생함.
      const nextFrames = result.rounds.flatMap((round, roundIndex) => [
        { roundIndex, count: 0 },
        ...round.ticks.map((_, index) => ({ roundIndex, count: index + 1 })),
      ]);
      replay = result;
      frames = nextFrames;
      setCursor(1);
      query('.board').scrollIntoView({ block: 'nearest' });
    } catch (error) {
      reportError(`시뮬레이션 실행에 실패했습니다. ${errorText(error)}`);
    }
  });
} catch (error) {
  byId('engine-status').dataset.state = 'error';
  show('engine-status', 'WASM 준비 실패');
  reportError(`시뮬레이션을 불러올 수 없습니다. ${errorText(error)}`);
}
