// 파일명: app.ts
// 경로: studio/motion/app.ts
// 목적: 운동 실험의 WASM 호출, 상태 시각화, 리플레이 탐색을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { loadSimulation, type Simulation } from '../../web/simulation.js';
import { logo } from '../author/art.js';
import { createScene, renderTelemetry } from './scene.js';
import {
  ACTIONS,
  MAX_TICKS,
  makeRequest,
  parseReplay,
  validateParams,
  validateSeed,
  type Action,
  type Params,
  type Replay,
  type State,
  type Status,
} from '../motion.js';
const LABELS: Record<Action, string> = { left: '왼쪽 가속', coast: '관성 이동', right: '오른쪽 가속' };
const STATUS_LABELS: Record<Status, string> = {
  active: '이동 가능',
  arrived: '목표 도달',
  stuck: '도달 불가',
};
const ACCELERATION: Record<Action, number> = { left: -1, coast: 0, right: 1 };
const PRESET_IDS = ['easy', 'default', 'hard'] as const;
type Preset = (typeof PRESET_IDS)[number];
const PRESET_PARAMS: Record<Exclude<Preset, 'default'>, Params> = {
  easy: { length: 9, start: 2, target: 5, velocity: 0, maxSpeed: 2, fuel: 2 },
  hard: { length: 17, start: 12, target: 3, velocity: 1, maxSpeed: 3, fuel: 7 },
};

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('화면 요소가 없습니다. ' + id);
  return node as T;
}
function text(id: string, value: string | number) {
  byId(id).textContent = String(value);
}
function disable(id: string, disabled: boolean) {
  byId<HTMLButtonElement>(id).disabled = disabled;
}
function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const fields: Record<keyof Params, HTMLInputElement> = {
  length: byId<HTMLInputElement>('length'),
  start: byId<HTMLInputElement>('start'),
  target: byId<HTMLInputElement>('target'),
  velocity: byId<HTMLInputElement>('velocity-input'),
  maxSpeed: byId<HTMLInputElement>('max-speed'),
  fuel: byId<HTMLInputElement>('fuel-input'),
};
const parameterKeys = Object.keys(fields) as (keyof Params)[];
const form = byId<HTMLFormElement>('settings-form');
const range = byId<HTMLInputElement>('timeline-range');
const body = byId<HTMLTableSectionElement>('history-body');
byId('brand-logo').innerHTML = logo;
const scene = createScene(byId('track'));
let initialParams: Params;
let params: Params;
let seed = 0;
let storageKey = '';
let run: Simulation | null = null;
let replay: Replay | null = null;
let request = '';
let response = '';
let actions: Action[] = [];
let cursor = 0;
let hintVisible = false;
let timer: number | null = null;

function reportError(message = '') {
  text('error', message);
  byId('error').hidden = message.length === 0;
}
function updateLimits() {
  const length = fields.length.valueAsNumber;
  fields.start.max = fields.target.max = String(
    Number.isInteger(length) && length >= 3 && length <= 31 ? length - 1 : 30,
  );
  const maxSpeed = fields.maxSpeed.valueAsNumber;
  const limit = Number.isInteger(maxSpeed) && maxSpeed >= 1 && maxSpeed <= 4 ? maxSpeed : 4;
  fields.velocity.min = String(-limit);
  fields.velocity.max = String(limit);
}
function fillDraft(value: Params) {
  for (const key of parameterKeys) fields[key].value = String(value[key]);
  updateLimits();
}
function readDraft(): Params {
  return validateParams(Object.fromEntries(parameterKeys.map((key) => [key, fields[key].valueAsNumber])));
}
function dirty(): boolean {
  return parameterKeys.some((key) => fields[key].valueAsNumber !== params[key]);
}
function sameParams(a: Params, b: Params): boolean {
  return parameterKeys.every((key) => a[key] === b[key]);
}
function presetParams(id: Preset): Params {
  return id === 'default' ? { ...initialParams } : { ...PRESET_PARAMS[id] };
}
function saveParams() {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ version: 'motion-params-v1', seed, base: initialParams, params }),
    );
    text('saved-status', '조건 저장됨');
  } catch {
    text('saved-status', '조건 저장 불가');
  }
}
function restoreParams(): Params {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      const value: unknown = JSON.parse(stored);
      if (
        isObject(value) &&
        value.version === 'motion-params-v1' &&
        value.seed === seed &&
        sameParams(validateParams(value.base), initialParams)
      ) {
        return validateParams(value.params);
      }
    }
  } catch {
    text('saved-status', '로컬 실험');
  }
  return { ...initialParams };
}
function stateAt(index: number): State | null {
  if (!replay) return null;
  return index === 0 ? replay.initial : (replay.ticks[index - 1]?.state ?? null);
}
function signed(value: number) {
  return value > 0 ? '+' + value : String(value);
}
function labelRemaining(value: number | null) {
  return value === null ? '—' : String(value);
}
function badge(id: string, state: string, label: string) {
  byId(id).dataset.state = state;
  text(id, label);
}

function renderTrack(state: State | null) {
  const track = byId('track');
  const position = state?.position ?? params.start;
  const velocity = state?.velocity ?? params.velocity;
  const visited = new Set([
    params.start,
    ...(replay?.ticks.slice(0, cursor).map((tick) => tick.state.position) ?? []),
  ]);
  track.setAttribute(
    'aria-label',
    '출발 ' +
      params.start +
      ' · 현재 위치 ' +
      position +
      ' · 목표 ' +
      params.target +
      ' · 속도 ' +
      signed(velocity),
  );
  scene(params, state, visited);
  text('motion-direction', velocity === 0 ? '정지' : velocity < 0 ? '← 왼쪽 이동' : '오른쪽 이동 →');
  text('scene-tick', 'T+' + String(cursor).padStart(2, '0'));
  text('overview-label', '위치 ' + position + ' / 목표 ' + params.target);
  byId('overview-current').style.left = (position * 100) / (params.length - 1) + '%';
  byId('overview-target').style.left = (params.target * 100) / (params.length - 1) + '%';
  const scroll = byId('track-scroll');
  const current = track.querySelector('.cell.current');
  if (current) {
    const view = scroll.getBoundingClientRect();
    const marker = current.getBoundingClientRect();
    if (marker.left < view.left || marker.right > view.right) {
      scroll.scrollLeft += (marker.left + marker.right - view.left - view.right) / 2;
    }
  }
}

function previewAction(state: State | null, action: Action): string {
  if (!state) return '대기 중';
  if (state.status !== 'active') return '실험 종료';
  const velocity = state.velocity + ACCELERATION[action];
  const position = state.position + velocity;
  if (!state.allowed.includes(action)) {
    if (action !== 'coast' && state.fuel === 0) return '연료 부족';
    if (Math.abs(velocity) > params.maxSpeed) return '속도 제한';
    if (position < 0 || position >= params.length) return '트랙 경계';
    return '이동 불가';
  }
  return '위치 ' + position + ' · 속도 ' + signed(velocity);
}

function motionFeedback(state: State): string {
  if (state.position === params.target)
    return '목표 위치입니다. 속도가 ' + signed(state.velocity) + '이므로 감속하여 정지하세요.';
  const previous = stateAt(cursor - 1);
  if (previous && cursor > 0) {
    const action = actions[cursor - 1];
    const distance = state.position - previous.position;
    if (action === 'coast')
      return '속도 ' + signed(state.velocity) + ' 유지 · ' + Math.abs(distance) + '칸 이동 · 연료 소모 없음';
    return (
      '속도 ' +
      signed(previous.velocity) +
      ' → ' +
      signed(state.velocity) +
      ' · ' +
      Math.abs(distance) +
      '칸 이동 · 연료 1 소모'
    );
  }
  return '최소 ' + state.remaining + '틱의 경로가 있습니다. 행동별 예상 위치와 속도를 비교하세요.';
}

function renderHistory() {
  body.replaceChildren();
  if (!replay) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 6;
    cell.textContent = '기록을 불러오는 중입니다.';
    return;
  }
  function addRow(index: number, choice: string, state: State) {
    const row = body.insertRow();
    row.dataset.tick = String(index);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'seek-tick';
    button.textContent = String(index);
    button.setAttribute('aria-label', index + '틱 보기');
    button.addEventListener('click', () => selectFrame(index));
    row.insertCell().append(button);
    for (const value of [
      choice,
      state.position,
      signed(state.velocity),
      state.fuel,
      labelRemaining(state.remaining),
    ]) {
      row.insertCell().textContent = String(value);
    }
  }
  addRow(0, '초기 상태', replay.initial);
  replay.ticks.forEach((tick) => addRow(tick.tick, LABELS[tick.choice], tick.state));
}

function render() {
  const state = stateAt(cursor);
  const changed = dirty();
  const viewingPast = cursor < actions.length;
  text('position', state?.position ?? '—');
  text('target-position', '목표 ' + params.target);
  text('velocity', state ? signed(state.velocity) : '—');
  text('fuel', state?.fuel ?? '—');
  text('remaining', state ? labelRemaining(state.remaining) : '—');
  byId('fuel-bar').style.width = (state && params.fuel > 0 ? (100 * state.fuel) / params.fuel : 0) + '%';
  text('move-counter', cursor + ' / ' + MAX_TICKS + '틱');
  renderTrack(state);
  if (replay) {
    renderTelemetry(
      byId('position-chart'),
      byId('velocity-chart'),
      [replay.initial, ...replay.ticks.map((tick) => tick.state)],
      params,
      cursor,
    );
  }
  badge('result-status', state?.status ?? 'idle', state ? STATUS_LABELS[state.status] : '실험 대기');
  for (const action of ACTIONS) {
    const button = byId<HTMLButtonElement>(action);
    button.disabled =
      !run ||
      changed ||
      viewingPast ||
      timer !== null ||
      !state ||
      state.status !== 'active' ||
      !state.allowed.includes(action) ||
      actions.length >= MAX_TICKS;
    button.classList.toggle('hinted', hintVisible && state?.next === action);
    text('preview-' + action, previewAction(state, action));
  }
  const feedback = byId('feedback');
  feedback.dataset.state = state?.status ?? 'idle';
  if (changed) {
    feedback.textContent = '실험 조건을 변경했습니다. 적용하면 새 실험을 시작합니다.';
  } else if (hintVisible && state?.next) {
    feedback.textContent =
      '최단 경로의 다음 행동은 ' +
      LABELS[state.next] +
      '입니다.' +
      (viewingPast ? ' 이 단계부터 재실험하면 선택을 바꿀 수 있습니다.' : '');
  } else if (viewingPast) {
    feedback.textContent = '이전 상태를 보고 있습니다. 이 단계부터 재실험하거나 마지막 단계로 이동하세요.';
  } else if (state?.status === 'arrived') {
    feedback.textContent =
      '목표 위치에서 정지했습니다. ' + state.moves + '틱에 도착했고 연료 ' + state.fuel + '이 남았습니다.';
  } else if (state?.status === 'stuck') {
    feedback.textContent =
      '현재 조건과 남은 예산으로는 목표 위치에서 정지할 수 없습니다. 이전 선택이나 조건을 변경해 보세요.';
  } else if (state?.status === 'active') {
    feedback.textContent = motionFeedback(state);
  } else {
    feedback.textContent = '실험 조건을 불러오는 중입니다.';
  }

  disable('apply', !run);
  disable('reset-params', !run);
  for (const id of PRESET_IDS) {
    const selected = sameParams(presetParams(id), params);
    const preset = byId<HTMLButtonElement>('preset-' + id);
    preset.disabled = !run;
    preset.classList.toggle('active', selected);
    preset.setAttribute('aria-pressed', String(selected));
  }
  text('settings-note', changed ? '변경한 조건은 적용 후 반영됩니다.' : '트랙 좌표는 0부터 시작합니다.');
  disable('hint', !state?.next || changed || timer !== null);
  disable('undo', !run || changed || actions.length === 0);
  disable('restart', !run || changed || !replay);
  disable('verify', !replay || !run);
  disable('rewind', !replay || cursor === 0);
  disable('previous', !replay || cursor === 0);
  disable('next', !replay || cursor >= actions.length);
  disable('finish', !replay || cursor >= actions.length);
  disable('play-replay', !replay || actions.length === 0);
  disable('branch', !replay || changed || !viewingPast);
  text('play-replay', timer === null ? '▶ 재생' : 'Ⅱ 일시정지');
  text('frame-title', cursor === 0 ? '초기 상태' : cursor + '틱 · ' + LABELS[actions[cursor - 1]]);
  text('step-counter', cursor + ' / ' + actions.length);
  range.max = String(actions.length);
  range.value = String(cursor);
  range.disabled = actions.length === 0;
  for (const row of Array.from(body.rows))
    row.classList.toggle('active', row.dataset.tick === String(cursor));
}

function stopReplay() {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
}
function selectFrame(index: number) {
  if (index < 0 || index > actions.length || !Number.isInteger(index)) return;
  stopReplay();
  cursor = index;
  hintVisible = false;
  render();
}
function playReplay() {
  if (!replay || !actions.length) return;
  if (timer !== null) {
    stopReplay();
    render();
    return;
  }
  if (cursor === actions.length) cursor = 0;
  hintVisible = false;
  timer = window.setInterval(() => {
    cursor++;
    if (cursor >= actions.length) stopReplay();
    render();
  }, 500);
  render();
}
function execute(nextParams: Params, choices: Action[]): boolean {
  if (!run) return false;
  stopReplay();
  try {
    const nextRequest = makeRequest(nextParams, choices, seed);
    const input = JSON.stringify(nextRequest);
    const output = run(input);
    const result = parseReplay(nextRequest, output);
    params = { ...nextParams };
    actions = [...choices];
    replay = result;
    request = input;
    response = output;
    cursor = choices.length;
    hintVisible = false;
    reportError();
    badge('verification-status', 'idle', '동일 입력 재실행 대기');
    text('request-json', JSON.stringify(nextRequest, null, 2));
    text('response-json', JSON.stringify(result, null, 2));
    renderHistory();
    if (!choices.length) saveParams();
    render();
    return true;
  } catch (error) {
    reportError('실험 실행 실패 · ' + errorText(error));
    render();
    return false;
  }
}
function choose(action: Action) {
  const state = stateAt(cursor);
  if (
    dirty() ||
    cursor !== actions.length ||
    timer !== null ||
    !state ||
    state.status !== 'active' ||
    !state.allowed.includes(action) ||
    actions.length >= MAX_TICKS
  )
    return;
  execute(params, [...actions, action]);
}

function verify() {
  if (!run || !replay) return;
  try {
    const same = run(request) === response;
    badge(
      'verification-status',
      same ? 'pass' : 'fail',
      same ? '일치 · 동일 입력의 응답 바이트' : '불일치 · 다시 실행한 응답이 다릅니다.',
    );
  } catch (error) {
    badge('verification-status', 'fail', '재실행 실패 · ' + errorText(error));
  }
}

async function initialize() {
  try {
    const config: unknown = JSON.parse(byId('project').textContent ?? '');
    if (!isObject(config)) throw new Error('프로젝트 설정은 객체여야 합니다.');
    if (typeof config.title === 'string' && config.title.trim()) {
      text('project-title', config.title);
      document.title = config.title + ' · LUDUS Motion';
    }
    initialParams = validateParams(config.params);
    seed = config.seed === undefined ? 0 : validateSeed(config.seed);
    storageKey = 'ludus:motion-v1:' + (typeof config.id === 'string' ? config.id : document.title);
    params = restoreParams();
  } catch (error) {
    badge('engine-status', 'error', '프로젝트 설정 오류');
    badge('result-status', 'error', '실험 중지');
    text('feedback', '프로젝트의 실험 조건을 확인하고 다시 열어 주세요.');
    text('settings-note', '유효하지 않은 프로젝트 설정입니다.');
    for (const key of parameterKeys) fields[key].disabled = true;
    form.addEventListener('submit', (event) => event.preventDefault());
    reportError('프로젝트 설정 오류 · ' + errorText(error));
    return;
  }
  fillDraft(params);
  renderHistory();
  render();
  form.addEventListener('input', () => {
    updateLimits();
    stopReplay();
    hintVisible = false;
    render();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      execute(readDraft(), []);
    } catch (error) {
      reportError(errorText(error));
    }
  });
  byId('reset-params').addEventListener('click', () => {
    fillDraft(initialParams);
    stopReplay();
    hintVisible = false;
    render();
  });
  for (const id of PRESET_IDS) {
    byId('preset-' + id).addEventListener('click', () => {
      const selected = presetParams(id);
      fillDraft(selected);
      execute(selected, []);
    });
  }
  ACTIONS.forEach((action) => byId(action).addEventListener('click', () => choose(action)));
  document.addEventListener('keydown', (event) => {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.repeat ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement ||
      (event.target instanceof HTMLElement && event.target.isContentEditable)
    )
      return;
    const key = event.key.toLowerCase();
    const action = key === 'a' ? 'left' : key === 's' ? 'coast' : key === 'd' ? 'right' : null;
    if (action) {
      event.preventDefault();
      choose(action);
    }
  });
  byId('hint').addEventListener('click', () => {
    hintVisible = !hintVisible;
    render();
  });
  byId('undo').addEventListener('click', () => {
    if (actions.length && !dirty()) execute(params, actions.slice(0, -1));
  });
  byId('restart').addEventListener('click', () => {
    if (!dirty()) execute(params, []);
  });
  byId('branch').addEventListener('click', () => {
    if (!dirty() && cursor < actions.length) execute(params, actions.slice(0, cursor));
  });
  byId('rewind').addEventListener('click', () => selectFrame(0));
  byId('previous').addEventListener('click', () => selectFrame(cursor - 1));
  byId('next').addEventListener('click', () => selectFrame(cursor + 1));
  byId('finish').addEventListener('click', () => selectFrame(actions.length));
  byId('play-replay').addEventListener('click', playReplay);
  range.addEventListener('input', () => selectFrame(Number(range.value)));
  byId('verify').addEventListener('click', verify);

  try {
    run = await loadSimulation('./toolkit_simulation.wasm');
    badge('engine-status', 'ready', 'WASM 준비 완료');
    execute(params, []);
  } catch (error) {
    badge('engine-status', 'error', 'WASM 준비 실패');
    reportError('시뮬레이션을 불러올 수 없습니다. ' + errorText(error));
  }
}

await initialize();
