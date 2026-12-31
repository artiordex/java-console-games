/*
파일명: app.ts
경로: studio/app.ts
목적: 규칙을 실행하고 예상 결과, 상태, 재현성과 저장을 관리함
작성자: AI전략팀
작성일: 2026-12-26
수정일: 2026-12-26
*/
import { loadSimulation, type Simulation } from '../web/simulation.js';

type JsonObject = Record<string, unknown>;
type Execution = { input: string; raw: string; response: unknown };
type Frame = { label: string; state: unknown; group: number };

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('화면 요소가 없습니다. ' + id);
  return node as T;
}
const text = (id: string, value: unknown) => {
  byId(id).textContent = value == null ? null : String(value);
};
const json = (value: unknown) => JSON.stringify(value, null, 2);
const byteLength = (value: string) => new TextEncoder().encode(value).byteLength;
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !isArray(value);
const has = (object: JsonObject, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const preset = byId<HTMLSelectElement>('preset');
const requestField = byId<HTMLTextAreaElement>('request');

let project: JsonObject = {};
let projectError: unknown = null;
try {
  const parsed: unknown = JSON.parse(byId('project').textContent ?? '');
  if (!isObject(parsed)) throw new Error('프로젝트 설정은 JSON 객체여야 합니다.');
  project = parsed;
} catch (error) {
  projectError = error;
  project = {};
}
const cases = isArray(project.cases)
  ? project.cases.filter((item): item is JsonObject => isObject(item) && has(item, 'request'))
  : [];
const defaultRequest = {
  rules: typeof project.rules === 'string' ? project.rules : '',
  seed: 0,
  strict: true,
  choices: [],
};

let runSimulation: Simulation | null = null;
let execution: Execution | null = null;
let frames: Frame[] = [];
let cursor = 0;

function status(id: string, state: string, message: string) {
  byId(id).dataset.state = state;
  text(id, message);
}

function errorMessage(message = '') {
  text('error', message);
  byId('error').hidden = message.length === 0;
}

// Return the first divergent JSON path. Expected case objects are partial,
// while arrays always preserve their order and require the same length.
function difference(actual: unknown, expected: unknown, partial = false, path = '$'): string | null {
  if (actual === expected) return null;
  if (isArray(expected)) {
    if (!isArray(actual)) return path;
    if (actual.length !== expected.length) return path + '.length';
    for (let index = 0; index < expected.length; index++) {
      const found = difference(actual[index], expected[index], partial, path + '[' + index + ']');
      if (found !== null) return found;
    }
    return null;
  }
  if (isObject(expected)) {
    if (!isObject(actual)) return path;
    for (const key of Object.keys(expected)) {
      const childPath = path + '[' + JSON.stringify(key) + ']';
      if (!has(actual, key)) return childPath;
      const found = difference(actual[key], expected[key], partial, childPath);
      if (found !== null) return found;
    }
    if (!partial && Object.keys(actual).length !== Object.keys(expected).length) return path;
    return null;
  }
  return path;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  value?: unknown,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value === null ? null : String(value);
  return node;
}

function populateProject() {
  const title = typeof project.title === 'string' && project.title ? project.title : '퍼즐 실험실';
  text('project-title', title);
  document.title = title + ' · LUDUS Studio';
  text('project-id', project.id ?? '프로젝트');
  text(
    'project-rules',
    project.rules === undefined
      ? '규칙 미설정'
      : typeof project.rules === 'string'
        ? project.rules
        : json(project.rules),
  );
  cases.forEach((item, index) => {
    const option = element('option', '', item.name || '케이스 ' + (index + 1));
    option.value = String(index);
    byId('preset').append(option);
  });
  if (project.content !== undefined && project.content !== null) {
    const entries = isObject(project.content) ? Object.entries(project.content) : [['자료', project.content]];
    for (const [key, value] of entries) {
      const section = element('section');
      section.append(element('h3', '', key));
      section.append(
        element(typeof value === 'string' ? 'p' : 'pre', '', typeof value === 'string' ? value : json(value)),
      );
      byId('project-content').append(section);
    }
    byId('content-panel').hidden = entries.length === 0;
  }
}

function chosenCase(): JsonObject | null {
  const value = preset.value;
  return value === 'custom' ? null : (cases[Number(value)] ?? null);
}

function describePreset() {
  const item = chosenCase();
  let description = '직접 작성한 입력을 실행할 수 있습니다.';
  if (item?.reject === true) {
    description = '예상 결과 · 엔진이 유효하지 않은 입력을 거부합니다.';
  } else if (item && has(item, 'expected')) {
    description = '예상 결과 · 지정된 응답 필드를 자동으로 대조합니다.';
  } else if (item) {
    description = '이 케이스의 응답과 리플레이를 확인할 수 있습니다.';
  }
  text('preset-description', description);
}

function renderInputSize() {
  text('input-size', byteLength(requestField.value).toLocaleString('ko-KR') + ' B');
}

function clearExecution() {
  execution = null;
  frames = [];
  cursor = 0;
  errorMessage();
  status('run-status', 'idle', '실행 대기');
  status('case-status', 'idle', '예상 결과 확인 대기');
  status('verification-status', 'idle', '동일 입력 재실행 대기');
  byId<HTMLButtonElement>('verify').disabled = true;
  byId<HTMLButtonElement>('export').disabled = true;
  byId<HTMLButtonElement>('save-case').disabled = true;
  byId('result-overview').replaceChildren();
  byId('result-overview').hidden = true;
  text('response', '실행 결과가 여기에 표시됩니다.');
  text('output-size', '—');
  renderFrame();
}

function loadPreset() {
  const item = chosenCase();
  requestField.value = json(item ? item.request : defaultRequest);
  renderInputSize();
  describePreset();
  clearExecution();
}

function resetInput() {
  if (!chosenCase()) preset.value = cases.length > 0 ? '0' : 'custom';
  loadPreset();
}

function updateInput() {
  const item = chosenCase();
  if (item) {
    try {
      if (difference(JSON.parse(requestField.value), item.request) !== null) {
        preset.value = 'custom';
      }
    } catch {
      preset.value = 'custom';
    }
  }
  renderInputSize();
  describePreset();
  clearExecution();
}

function tickFrames(result: unknown): Frame[] {
  if (isObject(result) && isArray(result.ticks) && result.ticks.length) {
    return result.ticks.map((state, index) => ({ label: '단계 ' + (index + 1), state, group: 0 }));
  }
  if (isObject(result) && isArray(result.rounds)) {
    const nested: Frame[] = [];
    result.rounds.forEach((round, roundIndex) => {
      if (isObject(round) && isArray(round.ticks)) {
        round.ticks.forEach((state, index) => {
          nested.push({
            label: '라운드 ' + (roundIndex + 1) + ' · 단계 ' + (index + 1),
            state,
            group: roundIndex,
          });
        });
      }
    });
    if (nested.length) return nested;
  }
  return [{ label: '응답 상태', state: result, group: 0 }];
}

function renderFrame() {
  const frame = frames[cursor];
  const haveFrames = frames.length > 0;
  text('step-counter', (haveFrames ? cursor + 1 : 0) + ' / ' + frames.length);
  text('frame-title', frame?.label ?? '실험을 실행하세요');
  const range = byId<HTMLInputElement>('timeline-range');
  range.max = String(Math.max(frames.length - 1, 0));
  range.value = String(cursor);
  range.disabled = frames.length <= 1;
  byId<HTMLButtonElement>('rewind').disabled = byId<HTMLButtonElement>('previous').disabled =
    !haveFrames || cursor === 0;
  byId<HTMLButtonElement>('next').disabled = byId<HTMLButtonElement>('finish').disabled =
    !haveFrames || cursor === frames.length - 1;
  byId('frame-empty').hidden = haveFrames;
  byId('frame-values').hidden = !haveFrames;
  byId('frame-json').hidden = !haveFrames;
  const container = byId('frame-values');
  container.replaceChildren();
  text('step-state', '');
  if (!frame) return;
  text('step-state', json(frame.state));
  const state = isObject(frame.state) ? frame.state : { value: frame.state };
  const previous = frames[cursor - 1];
  for (const [key, value] of Object.entries(state).slice(0, 12)) {
    const pair = element('dl', 'state-value');
    const previousState = previous?.state;
    if (
      previous?.group === frame.group &&
      isObject(previousState) &&
      (!has(previousState, key) || difference(previousState[key], value) !== null)
    ) {
      pair.classList.add('changed');
    }
    const formatted = typeof value === 'string' ? value : JSON.stringify(value);
    const compact = formatted.length > 180 ? formatted.slice(0, 179) + '…' : formatted;
    pair.append(element('dt', '', key), element('dd', '', compact));
    container.append(pair);
  }
}

function seek(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= frames.length) return;
  cursor = index;
  renderFrame();
}

function renderOverview(result: unknown) {
  const container = byId('result-overview');
  const excluded = new Set(['rules', 'seed', 'strict', 'choices']);
  const summary = isObject(result) && isObject(result.finalState) ? result.finalState : result;
  const metrics = isObject(summary)
    ? Object.entries(summary).filter(
        ([key, value]) =>
          !excluded.has(key) && (value === null || ['number', 'boolean', 'string'].includes(typeof value)),
      )
    : [];
  metrics.slice(0, 6).forEach(([key, value]) => {
    const card = element('div', 'metric');
    card.append(element('small', '', key), element('strong', '', String(value)));
    container.append(card);
  });
  container.hidden = !container.childElementCount;
}

function checkCase(testCase: JsonObject | null, response: unknown, rejected: boolean) {
  if (!testCase) {
    status('case-status', 'idle', '직접 입력 · 예상 결과 미설정');
    return;
  }
  if (testCase.reject === true) {
    status(
      'case-status',
      rejected ? 'pass' : 'fail',
      rejected ? '통과 · 예상대로 입력 거부' : '불일치 · 거부되어야 할 입력이 실행됨',
    );
    return;
  }
  if (rejected) {
    status('case-status', 'fail', '불일치 · 엔진이 입력을 거부함');
    return;
  }
  if (!has(testCase, 'expected')) {
    status('case-status', 'idle', '예상 응답 미설정');
    return;
  }
  const mismatch = difference(response, testCase.expected, true);
  status(
    'case-status',
    mismatch === null ? 'pass' : 'fail',
    mismatch === null ? '통과 · 예상 결과와 일치' : '불일치 · ' + mismatch,
  );
}

function execute() {
  if (!runSimulation) return;
  clearExecution();
  let request: unknown;
  try {
    request = JSON.parse(requestField.value);
  } catch (error) {
    status('run-status', 'error', 'JSON 오류');
    errorMessage('입력 JSON을 확인하세요. ' + errorText(error));
    return;
  }
  const testCase = chosenCase();
  const input = JSON.stringify(request);
  let raw: string;
  try {
    raw = runSimulation(input);
  } catch (error) {
    if (!isObject(error) || error.code !== -1) {
      status('run-status', 'error', '실행 오류');
      status('case-status', 'fail', '실행 실패 · 입력 거부와 구분됨');
      errorMessage(errorText(error));
      return;
    }
    status('run-status', 'rejected', '입력 거부');
    errorMessage('엔진 실행 실패 · ' + errorText(error));
    checkCase(testCase, null, true);
    return;
  }
  let response: unknown;
  try {
    response = JSON.parse(raw);
  } catch (error) {
    status('run-status', 'error', '응답 오류');
    errorMessage('엔진 응답의 JSON 형식이 올바르지 않습니다. ' + errorText(error));
    text('response', raw);
    return;
  }
  execution = { input, raw, response };
  frames = tickFrames(response);
  text('response', json(response));
  text('output-size', byteLength(raw).toLocaleString('ko-KR') + ' B');
  renderOverview(response);
  renderFrame();
  status('run-status', 'success', '실행 완료');
  checkCase(testCase, response, false);
  byId<HTMLButtonElement>('export').disabled = false;
  byId<HTMLButtonElement>('save-case').disabled = false;
  byId<HTMLButtonElement>('verify').disabled = false;
}

function verifyReplay() {
  if (!execution || !runSimulation) return;
  try {
    const repeated = runSimulation(execution.input);
    if (repeated === execution.raw) {
      status('verification-status', 'pass', '일치 · 동일 입력의 응답 바이트');
    } else {
      const mismatch = difference(JSON.parse(repeated), execution.response);
      status(
        'verification-status',
        'fail',
        mismatch === null ? '불일치 · JSON 직렬화 차이' : '불일치 · ' + mismatch,
      );
    }
  } catch (error) {
    status('verification-status', 'fail', '재실행 실패 · ' + errorText(error));
  }
}

function exportResponse(asCase: boolean) {
  if (!execution) return;
  const payload = asCase
    ? json([
        {
          name: chosenCase()?.name ?? '직접 입력',
          request: JSON.parse(execution.input),
          expected: execution.response,
        },
      ])
    : execution.raw;
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = element('a');
  link.href = url;
  const name = (typeof project.id === 'string' ? project.id : 'ludus').replace(/[^\w-]/g, '_');
  link.download = (name || 'ludus') + (asCase ? '-cases.json' : '-response.json');
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

populateProject();
resetInput();
byId('preset').addEventListener('change', loadPreset);
byId('request').addEventListener('input', updateInput);
byId('format').addEventListener('click', () => {
  try {
    requestField.value = json(JSON.parse(requestField.value));
    renderInputSize();
    errorMessage();
  } catch (error) {
    errorMessage('JSON을 정리할 수 없습니다. ' + errorText(error));
  }
});
byId('reset').addEventListener('click', resetInput);
byId('run').addEventListener('click', execute);
byId('rewind').addEventListener('click', () => seek(0));
byId('previous').addEventListener('click', () => seek(cursor - 1));
byId('next').addEventListener('click', () => seek(cursor + 1));
byId('finish').addEventListener('click', () => seek(frames.length - 1));
byId<HTMLInputElement>('timeline-range').addEventListener('input', () =>
  seek(Number(byId<HTMLInputElement>('timeline-range').value)),
);
byId('verify').addEventListener('click', verifyReplay);
byId('export').addEventListener('click', () => exportResponse(false));
byId('save-case').addEventListener('click', () => exportResponse(true));

if (projectError) errorMessage('프로젝트 설정을 불러올 수 없습니다. ' + errorText(projectError));
try {
  runSimulation = await loadSimulation('./toolkit_simulation.wasm');
  status('engine-status', 'ready', 'WASM 준비 완료');
  byId<HTMLButtonElement>('run').disabled = false;
} catch (error) {
  status('engine-status', 'error', 'WASM 준비 실패');
  errorMessage('시뮬레이션을 불러올 수 없습니다. ' + errorText(error));
}
