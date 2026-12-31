// 파일명: app.ts
// 경로: studio/author/app.ts
// 목적: 문제집 제작과 WASM 미리보기, 학습 이력 및 오프라인 자료 관리
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-29

import { loadSimulation, type Simulation } from '../../web/simulation.js';
import { subjects, generate } from '../generator.js';
import { getExplorer } from '../explorer.js';
import { openPond } from './learn-pond.js';
import {
  validateCourse,
  routeFor,
  setRoute,
  removeLesson,
  makeRequest,
  parseReplay,
  record,
  newProgress,
  validateProgress,
  stats,
  recommend,
  wrongReviewQueue,
  lessonVersion,
  MAX_ATTEMPTS,
  type Subject,
  type Lesson,
  type Course,
  type Progress,
  type Direction,
  type LearningState,
  type LearningReplay,
} from '../course.js';
import { icon, logo } from './art.js';
import { gridAfterStroke, type Point } from '../grid-analysis.js';
import {
  analysisDock,
  animateMoves,
  bindBrush,
  levelGrid,
  scan,
  stopWave,
  tools,
  type Layer,
} from './board.js';
import { landscape } from './world.js';
import { experiment } from './experiment.js';
import { blockSaves, createSaveGuard, observeText, readText, writeIfCurrent } from './storage.js';
import type { SaveGuard, StorageLockManager, WriteResult } from './storage.js';

type Mode = 'edit' | 'learn' | 'progress';
type Inspector = 'info' | 'help' | 'lab' | 'routes';
type Tile = keyof typeof tools;
type IconName = Parameters<typeof icon>[0];
type EditableField =
  | 'choices'
  | 'hints'
  | 'feedback'
  | 'label'
  | 'result'
  | 'title'
  | 'prompt'
  | 'explanation';

function $(id: 'dialog'): HTMLDialogElement;
function $(id: 'kind' | 'new-subject' | 'new-level' | 'width' | 'height'): HTMLSelectElement;
function $(id: 'new-title' | 'course-title' | 'seed' | 'new-seed' | 'upload'): HTMLInputElement;
function $(id: string): HTMLElement;
function $(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error('제작 화면에 요소가 없습니다. ' + id);
  return element;
}
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
function isDirection(value: string | undefined): value is Direction {
  return value !== undefined && Object.hasOwn(directions, value);
}
function subjectOf(value: string): Subject {
  if (!Object.hasOwn(subjects, value)) throw new Error('알 수 없는 과목입니다.');
  return value as Subject;
}
function isTile(value: string | undefined): value is Tile {
  return value !== undefined && Object.hasOwn(tools, value);
}
function objectOf(text: string) {
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON 객체가 필요합니다.');
  return value as Record<string, unknown>;
}
const esc = (value: unknown) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const encode = (data: unknown) => JSON.stringify(data).replaceAll('<', '\\u003c');
const directions: Record<Direction, string> = { up: '위', right: '오른쪽', down: '아래', left: '왼쪽' };

const initialDocument = document.documentElement.cloneNode(true);
const config = objectOf($('project').textContent ?? '');
if (typeof config.id !== 'string') throw new Error('프로젝트 ID가 필요합니다.');
const player = Boolean(config.player);
const dev = config.dev === true;
const storage = 'ludus:learning-v1:' + config.id + (player ? ':learn:' : ':edit:');
const storageKey = storage + 'data';
const base = validateCourse(config.course);
const backdrop = landscape();
let run: Simulation,
  course = structuredClone(base),
  progress: Progress = newProgress(),
  selected = 0;
let mode: Mode = player ? 'learn' : 'edit',
  brush: Tile = '#',
  inspector: Inspector = 'info',
  history: Array<{ course: Course; selected: number }> = [];
let saveGuard: SaveGuard = createSaveGuard(null),
  dirty = false,
  storageUnavailable = false;
let saveRevision = 0,
  saveInFlight: Promise<boolean> | null = null;
let actions: string[] = [],
  replay: LearningReplay | null = null,
  preview = false,
  saved = true,
  timer: number | undefined,
  filter = '',
  editing: EventTarget | null = null;
let layer: Layer = 'path',
  focusStage = false,
  previewOrigin = 0;
const future: typeof history = [];
let planning = false,
  plan: Direction[] = [];
const current = () => course.lessons[selected];
function simulate(lesson: Lesson, inputs: string[]): LearningReplay {
  const request = makeRequest(lesson, inputs);
  return parseReplay(request, run(JSON.stringify(request)));
}
const disabled = (test: boolean) => (test ? ' disabled' : '');
const active = (test: boolean) => (test ? ' active' : '');
const option = (value: string | number, label: string | number, selected: string | number) =>
  `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
const options = (from: number, to: number, value: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => option(i + from, i + from, value)).join('');
const subjectOptions = (value: string) =>
  Object.entries(subjects)
    .map(([k, v]) => option(k, v, value))
    .join('');
const button = (action: string, name: IconName, label: string, cls = '') =>
  `<button data-act="${action}" title="${label}" aria-label="${label}" class="icon ${cls}">${icon(name)}</button>`;
const badge = (item: Pick<Lesson, 'subject'>) =>
  `<span class="subject ${item.subject}">${icon(item.subject, 19)}</span>`;
const level = (n: number) =>
  `<span class="levels" aria-label="난이도 ${n}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'fill' : ''}"></i>`).join('')}</span>`;

function say(message: string) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').hidden = true), 3400);
}

function issue() {
  try {
    validateCourse(course);
    return '';
  } catch (e) {
    return messageOf(e);
  }
}

function browserLocks(): StorageLockManager | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { locks?: StorageLockManager }).locks;
}

function save(): Promise<boolean> {
  saveRevision++;
  saved = false;
  dirty = true;
  storageUnavailable = false;
  if (saveInFlight) {
    refreshSaveStatus();
    return saveInFlight;
  }
  const job = (async () => {
    while (dirty) {
      const revision = saveRevision;
      let next: string;
      try {
        if (issue()) throw new Error('invalid');
        next = JSON.stringify({ base, course, progress, selected });
      } catch {
        saved = false;
        storageUnavailable = false;
        refreshSaveStatus();
        return false;
      }
      const result: WriteResult = await writeIfCurrent(
        () => window.localStorage,
        storageKey,
        saveGuard,
        next,
        browserLocks(),
      );
      if (result !== 'saved') {
        saved = false;
        dirty = true;
        storageUnavailable = result === 'unavailable';
        refreshSaveStatus();
        return false;
      }
      storageUnavailable = false;
      if (revision === saveRevision) {
        saved = true;
        dirty = false;
      }
      refreshSaveStatus();
    }
    return true;
  })();
  saveInFlight = job;
  refreshSaveStatus();
  return job.finally(() => {
    if (saveInFlight === job) saveInFlight = null;
    refreshSaveStatus();
  });
}
const saveText = () => {
  if (issue()) return '문제 수정 후 저장';
  if (saveGuard.state === 'conflict') return '다른 탭에서 변경됨 · 새로고침해 최신본 열기';
  if (saveGuard.state === 'blocked') {
    if (saveGuard.reason === 'base-changed') return '기본 판본 변경 · 원문 보존 · 맞는 판본으로 새로고침';
    if (saveGuard.reason === 'unreadable') return '저장소 읽기 실패 · 원문 보존 · 새로고침해 재시도';
    return '저장 자료 오류 · 원문 보존';
  }
  if (storageUnavailable) return '저장 불가 · 다시 저장을 눌러 주세요';
  if (saveInFlight && dirty) return '저장 중';
  return saved ? '이 기기에 저장됨' : '아직 저장되지 않음';
};

function saveAction(): { act: 'save-retry' | 'save-reload'; label: string } | null {
  if (storageUnavailable && saveGuard.state === 'ready') return { act: 'save-retry', label: '다시 저장' };
  if (saveGuard.state === 'conflict') return { act: 'save-reload', label: '최신본 새로고침' };
  if (saveGuard.state === 'blocked' && saveGuard.reason === 'unreadable') {
    return { act: 'save-reload', label: '다시 읽기' };
  }
  if (saveGuard.state === 'blocked' && saveGuard.reason === 'base-changed') {
    return { act: 'save-reload', label: '새로고침 후 확인' };
  }
  return null;
}

function saveActionMarkup(): string {
  const action = saveAction();
  return action ? `<button type="button" id="save-action" data-act="${action.act}">${action.label}</button>` : '';
}

function refreshSaveStatus() {
  const label = document.getElementById('save-label');
  if (!label) return;
  label.textContent = saveText();
  const action = saveAction();
  let button = document.getElementById('save-action');
  if (!action) {
    button?.remove();
    return;
  }
  if (!(button instanceof HTMLButtonElement)) {
    label.insertAdjacentHTML('afterend', saveActionMarkup());
    button = document.getElementById('save-action');
  }
  if (button instanceof HTMLButtonElement) {
    button.dataset.act = action.act;
    button.textContent = action.label;
  }
}

function checkedProgress(data: unknown) {
  const log = validateProgress(data);
  for (const entry of log.attempts) {
    const state = simulate(JSON.parse(entry.lessonVersion), entry.choices).finalState;
    if ((['status', 'hints', 'moves', 'blocked', 'score'] as const).some((k) => entry[k] !== state[k])) {
      throw new Error('실제 재생 결과와 다른 학습 기록이 있습니다.');
    }
  }
  return log;
}

function restore() {
  const source = readText(() => window.localStorage, storageKey);
  if (source.type === 'unavailable') {
    saveGuard = createSaveGuard(null);
    blockSaves(saveGuard, 'unreadable');
    saved = false;
    return;
  }
  if (source.type === 'empty') {
    saveGuard = createSaveGuard(null);
    return;
  }
  const raw = source.text;
  saveGuard = createSaveGuard(raw);
  let data: Record<string, unknown>;
  try {
    data = objectOf(raw);
  } catch {
    blockSaves(saveGuard, 'damaged');
    say('저장 자료를 읽지 못했습니다. 기존 원문을 보존하고 새 저장을 멈췄습니다.');
    return;
  }
  if (!Object.hasOwn(data, 'base')) {
    blockSaves(saveGuard, 'damaged');
    say('저장 자료에 기본 판본이 없습니다. 기존 원문을 보존하고 새 저장을 멈췄습니다.');
    return;
  }
  if (JSON.stringify(data.base) !== JSON.stringify(base)) {
    blockSaves(saveGuard, 'base-changed');
    say('기본 자료 판본이 달라 기존 저장본을 보존했습니다. 문제집 JSON으로 백업해 주세요.');
    return;
  }
  try {
    const log = checkedProgress(data.progress);
    const loadedCourse = validateCourse(data.course);
    if (player && JSON.stringify(loadedCourse) !== JSON.stringify(base)) {
      blockSaves(saveGuard, 'damaged');
      say('학습용 문제집과 다른 자료가 있어 기존 기록을 보존하고 기본 문제집을 열었어요.');
      return;
    }
    const loadedSelected =
      typeof data.selected === 'number' && Number.isInteger(data.selected) && loadedCourse.lessons[data.selected]
        ? data.selected
        : 0;
    course = player ? structuredClone(base) : loadedCourse;
    progress = log;
    selected = loadedSelected;
    saved = true;
  } catch {
    blockSaves(saveGuard, 'damaged');
    say('저장 자료에 오류가 있어 기본 문제집을 열었습니다. 기존 원문을 보존하고 새 저장을 멈췄습니다.');
  }
}

function rewind(redo: boolean) {
  const change = (redo ? future : history).pop();
  if (!change) return;
  (redo ? history : future).push({ course, selected });
  ({ course, selected } = change);
  inspector = 'info';
  filter = '';
  resetRun();
  save();
  render();
  document.querySelector('.item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function snapshot() {
  future.length = 0;
  if (history.length === 25) history.shift();
  history.push({ course: structuredClone(course), selected });
}
function resetRun() {
  actions = [];
  replay = null;
  preview = false;
  planning = false;
  plan = [];
}
function choose(index: number) {
  if (issue() && index !== selected) return say(issue());
  focusStage = false;
  selected = index;
  inspector = 'info';
  resetRun();
  if (mode === 'progress') mode = player ? 'learn' : 'edit';
  save();
  render();
}
function retryWrong(index: number) {
  const problem = issue();
  if (problem) return say(problem);
  if (!course.lessons[index]) return;
  mode = 'learn';
  filter = '';
  choose(index);
  document.querySelector('.item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function navigate(to: Mode) {
  if (player && to === 'edit') return;
  focusStage = false;
  if (issue() && to !== 'edit') return say(issue());
  mode = to;
  resetRun();
  filter = '';
  render();
}
function mutate(fn: () => void) {
  snapshot();
  fn();
  resetRun();
  save();
  render();
}
function header() {
  const links: Array<[Mode, IconName, string]> = [
    ['learn', 'play', '플레이'],
    ['progress', 'chart', '학습 기록'],
  ];
  if (!player) links.unshift(['edit', 'layers', '스테이지 편집']);
  return `<header class="header"><div class="brand">${logo}<b>LUDUS</b><span>${player ? 'Learn' : 'Studio'}</span></div>
    <nav>${links.map(([id, img, text]) => `<button class="nav${active(mode === id)}" data-act="mode" data-mode="${id}">${icon(img, 17)}${text}</button>`).join('')}
      ${dev && !player ? `<a class="nav" href="/toy/" target="_blank" rel="noopener">${icon('pencil', 17)}낙서책</a>
        <a class="nav" href="/book/" target="_blank" rel="noopener">${icon('book', 17)}게임북</a>
        <a class="nav" href="/kit/" target="_blank" rel="noopener">${icon('layers', 17)}과학 키트</a>` : ''}</nav>
    <div class="files">
      <button data-act="import" aria-label="가져오기" class="outline">${icon('upload', 16)}<span>가져오기</span></button>
      <button data-act="export" class="primary">${icon('download', 16)}내보내기</button>
    </div></header>`;
}

function sidebar() {
  const valid = !issue();
  return `<aside class="side"><div class="course-name"><span>${icon('book', 14)} 프로젝트</span>
    <h2>${esc(course.title)}${mode === 'edit' ? button('rename', 'pencil', '문제집 이름 변경') + button('new-course', 'book', '새 문제집 만들기') : ''}</h2></div>
    <div class="side-tools"><b>스테이지 <span>${course.lessons.length}</span></b>${
      mode === 'edit' && !preview
        ? `<div class="sequence">
       <button class="icon" data-act="earlier" title="스테이지 위로 이동" aria-label="스테이지 위로 이동"${disabled(selected === 0 || !!filter)}>${icon('up', 15)}</button>
       <button class="icon" data-act="later" title="스테이지 아래로 이동" aria-label="스테이지 아래로 이동"${disabled(selected === course.lessons.length - 1 || !!filter)}>${icon('down', 15)}</button>
       </div>`
        : ''
    }</div>
    <select id="filter" aria-label="과목 필터">${option('', '모든 과목', filter)}${subjectOptions(filter)}</select>
    <div class="items">${
      course.lessons
        .map((item, i) => {
          if (filter && filter !== item.subject) return '';
          const stat = valid ? stats(progress, item) : null;
          return `<button data-act="choose" data-i="${i}" class="item${active(i === selected)}">${badge(item)}
        <span><strong>${esc(item.title) || '제목 없음'}</strong><small>${subjects[item.subject]}<i>·</i>Lv. ${item.level}</small></span>
        ${stat?.correct ? icon('check', 16) : ''}</button>`;
        })
        .join('') || '<p>이 과목의 문제가 없습니다.</p>'
    }</div>
    ${mode === 'edit' ? `<button data-act="add" class="add">${icon('plus', 17)}스테이지 추가</button>` : ''}
    <div class="saved">${icon('save', 17)}<span id="save-label" role="status" aria-live="polite">${saveText()}</span>${saveActionMarkup()}</div></aside>`;
}

function paint(points: Point[], tool: Tile) {
  const item = current();
  if (preview || mode !== 'edit' || item.kind !== 'grid') return;
  const updated = gridAfterStroke(item.grid, points, tool);
  if (updated.every((row, i) => row === item.grid[i])) {
    if (
      points.length === 1 &&
      'SG'.includes(item.grid[points[0].y][points[0].x]) &&
      (tool === '#' || tool === '.')
    )
      say('출발 또는 도착 도구로 위치를 옮기세요.');
    return;
  }
  mutate(() => {
    item.grid = updated;
  });
}
bindBrush(() => brush, paint);

function resize(width: number, height: number) {
  const rows = current().grid;
  const next = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => rows[y]?.[x] ?? '.'),
  );
  for (const mark of ['S', 'G']) {
    if (next.some((row) => row.includes(mark))) continue;
    const order = mark === 'S' ? next : [...next].reverse();
    const slot = order.find((row) => row.some((x) => x !== 'S' && x !== 'G'));
    if (!slot) throw new Error('출발점과 도착점을 놓을 칸이 부족합니다.');
    slot[slot.findIndex((x) => x !== 'S' && x !== 'G')] = mark;
  }
  mutate(() => {
    current().grid = next.map((row) => row.join(''));
  });
}

function trials(item: Lesson, playing: boolean, state: LearningState | null) {
  if (!item.trials) return '';
  const observed = state?.observed ?? [];
  const done = playing && state?.status !== 'active';
  const help = playing
    ? '조건을 하나 이상 골라 결과를 관찰하세요.'
    : '조건과 관찰값은 문제 설정에서 편집하세요.';
  return `<div class="observations">
    <h4>${icon('science')}관찰 실험 ${playing ? '· ' + observed.length + ' / ' + item.trials.length : ''}</h4>
    ${done ? '' : `<p>${help}</p>`}
    <section class="instrument">${experiment(item, playing ? observed : item.trials.map((_, i) => i))}</section>
    <div>${item.trials
      .map(({ label, result }, i) => {
        const open = !playing || observed.includes(i);
        return `<button data-act="trial" data-i="${i}" class="outline${active(open)}"${disabled(done || (playing && open))}>
        <b id="label-${i}">${esc(label)}</b>${open ? `<span id="result-${i}">${esc(result)}</span>` : icon('play', 14)}
      </button>`;
      })
      .join('')}</div></div>`;
}

function trialSettings(item: Lesson) {
  const entries = item.trials ?? [];
  return `<p class="muted">조건을 고르면 작성한 관찰값이 나타납니다. 조건이 있으면 한 번 이상 관찰한 뒤 답할 수 있어요.</p>
    ${entries
      .map(
        ({ label, result }, i) => `<section class="trial-fields">
      <h4>실험 ${i + 1}<button data-act="remove-trial" data-i="${i}" class="icon" aria-label="실험 ${i + 1} 삭제">${icon('trash', 16)}</button></h4>
      ${field('label', '조건', label, i)}${field('result', '관찰값', result, i, true)}
    </section>`,
      )
      .join('')}
    <button data-act="add-trial" class="outline"${disabled(entries.length >= 6)}>${icon('plus', 16)}실험 조건 추가</button>`;
}
function quiz(item: Lesson, playing: boolean, state: LearningState | null) {
  const done = state?.status !== 'active';
  const locked = Boolean(item.trials && !state?.observed?.length);
  return `${trials(item, playing, state)}<div class="answers">${item.choices
    .map((value, i) => {
      const answer = i === item.correct;
      const selected = playing && done && actions.at(-1) === String(i);
      const flag = answer && (!playing || done) ? ' correct' : selected ? ' wrong' : '';
      return playing
        ? `<button data-act="answer" data-i="${i}" class="answer${flag}"${disabled(done || locked)}><b>${i + 1}</b><span>${esc(value)}</span>${flag ? icon(answer ? 'check' : 'close') : ''}</button>`
        : `<div class="answer${flag}"><button data-act="correct" data-i="${i}" title="${i + 1}번 정답 지정" aria-pressed="${answer}">${answer ? icon('check') : i + 1}</button>
      <input aria-label="보기 ${i + 1}" data-field="choices" data-i="${i}" value="${esc(value)}">
      ${item.choices.length > 2 ? `<button data-act="remove" class="icon" data-i="${i}" aria-label="보기 ${i + 1} 삭제">${icon('close', 15)}</button>` : ''}</div>`;
    })
    .join(
      '',
    )}${!playing ? `<button class="outline" data-act="option"${disabled(item.choices.length >= 6)}>${icon('plus', 16)}보기 추가</button><p class="caption">왼쪽 번호를 눌러 정답을 지정하세요.</p>` : ''}</div>`;
}

function field(key: EditableField, name: string, value: string, i: number | null = null, multi = false) {
  const attrs = `data-field="${key}" ${i === null ? '' : 'data-i="' + i + '"'}`;
  return `<label class="field">${name}${multi ? `<textarea rows="3" ${attrs}>${esc(value)}</textarea>` : `<input ${attrs} value="${esc(value)}">`}</label>`;
}

function routePanel(item: Lesson) {
  const choice = (when: 'correct' | 'wrong') => {
    const route = routeFor(course, item.id, when);
    const value = route === undefined ? '' : route === null ? '!end' : route;
    const label = when === 'correct' ? (item.kind === 'grid' ? '도착하면' : '정답이면') : '오답이면';
    return `<label class="branch ${when}">
      <span>${icon(when === 'correct' ? 'check' : 'close', 15)}${label}</span>
      <select id="route-${when}" aria-label="${label} 이동할 스테이지">
      ${option('', '자동 추천', value)}${option('!end', '여기서 종료', value)}
      ${course.lessons.map((target, i) => option(target.id, target.id === item.id ? '현재 스테이지 재시도' : String(i + 1).padStart(2, '0') + '  ' + target.title, value)).join('')}
      </select></label>`;
  };
  return `<section class="flow-panel">
    <h4>${icon('route', 16)}다음 스테이지</h4>
    <p class="muted">결과에 따라 이어질 장면을 정하세요. 테스트 플레이에서 연결을 확인할 수 있어요.</p>
    <div class="flow-start">${badge(item)}<b>${esc(item.title)}</b></div>
    ${choice('correct')}${item.kind === 'grid' ? '' : choice('wrong')}
    <p class="muted">자동 추천은 풀이 기록과 난이도를 바탕으로 다음 문제를 고릅니다.</p>
    <button class="outline" data-act="sequence"${disabled(!!issue())}>${icon('layers', 16)}현재 순서로 연결</button>
    <p class="muted">정답과 도착 시 목록의 다음 스테이지로 이동하고 마지막에서 종료합니다. 오답 분기는 유지됩니다.</p>
    </section>`;
}

function properties(item: Lesson) {
  const grid = item.kind === 'grid';
  const tabs = [
    ['info', '기본'],
    ['routes', '분기'],
    ['help', '힌트'],
  ];
  if (!grid) tabs.push(['lab', '실험']);
  return `<aside class="properties"><h3>${icon('settings')}스테이지 설정</h3>
    <div class="tabs">${tabs.map(([id, t]) => `<button data-act="tab" data-tab="${id}" class="${active(inspector === id)}">${t}</button>`).join('')}</div>
    ${
      inspector === 'routes'
        ? routePanel(item)
        : inspector === 'lab' && !grid
          ? trialSettings(item)
          : inspector !== 'help'
            ? `
      ${field('title', '제목', item.title)}
      <div class="cols"><label class="field">과목<select id="subject">${subjectOptions(item.subject)}</select></label>
      <label class="field">난이도<select id="level">${[1, 2, 3, 4, 5].map((i) => option(i, 'Lv. ' + i, item.level)).join('')}</select></label></div>
      ${field('prompt', '목표 설명', item.prompt, null, true)}
      ${
        grid
          ? `<div class="cols"><label class="field">가로 칸 수<select id="width">${options(3, 10, item.grid[0].length)}</select></label>
      <label class="field">세로 칸 수<select id="height">${options(3, 10, item.grid.length)}</select></label></div>`
          : ''
      }
      <div class="generator"><h4>${icon('magic', 17)}스테이지 생성기</h4>
      <p>과목과 난이도에 맞춰 다음 스테이지를 만듭니다.</p>
      <div class="seed"><label for="seed">시드</label><input id="seed" type="number" min="0" max="4294967295" value="${(item.seed + 1) >>> 0}"></div>
      <button data-act="generate" class="purple">${icon('plus', 17)}새 스테이지 생성</button></div>
    `
            : `
      <p class="muted">학습자가 요청하면 첫 번째 힌트부터 순서대로 보여 줍니다.</p>
      ${item.hints.map((t, i) => field('hints', '힌트 ' + (i + 1), t, i, true)).join('')}
      ${field('explanation', '풀이 해설', item.explanation, null, true)}
      ${item.feedback.map((t, i) => field('feedback', i + 1 + '번 보기 피드백', t, i, true)).join('')}`
    }
    </aside>`;
}

function routeTools() {
  if (!planning) return `<button class="outline" data-act="plan">${icon('list', 16)}경로 미리 짜기</button>`;
  return `<section class="plan">
    <h4>이동 순서 · ${plan.length}칸</h4>
    <p>방향키로 이동을 추가하고, 빼려는 화살표를 누르세요.</p>
    <div class="chips">${plan.map((dir, i) => `<button data-act="unplan" data-i="${i}" aria-label="${i + 1}번째 ${directions[dir]} 취소">${icon(dir, 16)}</button>`).join('')}</div>
    <div class="plan-buttons"><button class="outline" data-act="step"${disabled(!plan.length)}>한 칸 실행</button>
    <button class="primary" data-act="run-plan"${disabled(!plan.length)}>전체 실행</button></div>
    <button class="plain" data-act="plan">계획 지우고 직접 이동</button>
  </section>`;
}

function playPanel(item: Lesson, log: LearningReplay) {
  const state = log.finalState;
  const grid = item.kind === 'grid',
    won = state.status === 'correct',
    done = state.status !== 'active',
    end = actions.length >= 64;
  const hit = state.blocked > (log.ticks.at(-2)?.state?.blocked ?? 0);
  const destination = done ? routeFor(course, item.id, won ? 'correct' : 'wrong') : undefined;
  const suggestion =
    done && destination === undefined
      ? recommend(preview ? record(progress, item, log) : progress, course, item.id)
      : destination;
  const nextItem = course.lessons.find((t) => t.id === suggestion);
  const nextButton = !done
    ? ''
    : !nextItem
      ? `<div class="suggestion"><small>진행 종료</small><b>마지막 스테이지입니다</b>${preview ? '' : '<button class="primary" data-act="mode" data-mode="progress">학습 기록 보기</button>'}</div>`
      : `<div class="suggestion"><small>${destination === undefined ? '다음 추천' : '스테이지 연결'} · ${subjects[nextItem.subject]} Lv. ${nextItem.level}</small><b>${esc(nextItem.title)}</b>
      <button class="primary" data-act="next" data-i="${course.lessons.indexOf(nextItem)}">${nextItem === item ? '다시 도전' : '다음 스테이지'} ${icon('right', 16)}</button></div>`;
  return `<aside class="properties play-panel">
    <h3>${icon(preview ? 'play' : 'chart')}${preview ? '테스트 중' : '학습 도우미'}</h3>
    ${preview ? '<p class="muted">테스트 결과는 학습 기록에 남지 않습니다.</p>' : ''}
    ${grid ? `<div class="counters"><div>이동<b>${state.moves}회</b></div><div>막힘<b>${state.blocked}회</b></div><div>최단 경로<b>${state.optimal}칸</b></div></div>` : ''}
    ${
      done
        ? `<div class="feedback ${won ? 'good' : 'bad'}"><b>${won ? '성공했어요!' : '다시 생각해 볼까요?'} · ${state.score}점</b>
      ${grid ? `<p>최단 경로보다 ${state.moves - state.blocked - state.optimal}칸 더 이동했어요. 벽과 경계에 막힌 횟수는 ${state.blocked}회예요.</p>` : `<p>${esc(item.feedback[Number(actions.at(-1))])}</p>`}
      ${!grid && item.feedback[Number(actions.at(-1))].includes(item.explanation) ? '' : `<p>${esc(item.explanation)}</p>`}</div>`
        : `
      ${end ? '<p class="bad feedback">64단계를 모두 사용했어요. 다시 시작하세요.</p>' : ''}
      ${hit ? '<p class="bad feedback">벽이나 맵의 경계에 막혔어요. 다른 방향을 찾아보세요.</p>' : ''}
      ${grid && !end ? routeTools() : ''}
      <div class="hint-box"><h4>${icon('hint', 17)}단계별 힌트<span>${state.hints} / 2</span></h4>
      ${
        state.hints === 0
          ? '<p>힌트를 열면 한 번에 15점씩 차감돼요.</p>'
          : item.hints
              .slice(0, state.hints)
              .map((h) => `<p>${esc(h)}</p>`)
              .join('')
      }
      ${grid && state.next && state.hints === 2 ? `<b>다음 한 칸은 ${directions[state.next]} 방향이에요.</b>` : ''}
      <button class="outline" data-act="hint"${disabled(actions.length + plan.length >= 64 || state.hints >= 2)}>${state.hints === 2 ? '힌트 사용 완료' : '힌트 보기'}</button></div>
    `
    }
    ${nextButton}
    <button data-act="restart" class="outline">${icon('redo', 16)}${done && !won && !preview ? '오답 다시 풀기' : '다시 시작'}</button>
    ${preview ? '<button data-act="preview" class="purple">편집으로 돌아가기</button>' : ''}
    ${actions.length ? '<button data-act="trace" class="plain">단계별 기록 보기</button>' : ''}
    </aside>`;
}

function workspace() {
  const item = current();
  const playing = mode === 'learn' || preview,
    grid = item.kind === 'grid';
  const error = issue();
  if (playing && !replay) replay = simulate(item, actions);
  const log = playing ? replay : null;
  const state = log?.finalState ?? null;
  const ready = grid && !error && !playing ? simulate(item, []).initial : null;
  const control = (act: string, name: IconName, label: string, blocked = false) =>
    `<button class="icon" data-act="${act}" title="${label}" aria-label="${label}"${disabled(blocked)}>${icon(name, 17)}</button>`;
  const title = playing ? '플레이' : grid ? '맵 편집' : '문제 편집';
  return `<section class="work ${grid ? 'grid-work' : 'quiz-work'}">
    <div class="work-head">
      <span class="type">${icon(grid ? 'grid' : 'list', 16)}${title} <span>${grid ? item.grid[0].length + ' × ' + item.grid.length : item.trials ? '관찰 실험' : '선택형'}</span></span>
      <div class="tool-row">${
        !playing
          ? control('undo', 'undo', '실행 취소', !history.length) +
            control('redo', 'forward', '다시 실행', !future.length) +
            '<i></i>' +
            control('duplicate', 'copy', '스테이지 복제') +
            control('delete', 'trash', '스테이지 삭제')
          : `<span class="tag">${subjects[item.subject]} · Lv. ${item.level}</span>${level(item.level)}`
      }
        ${!playing || grid ? control('focus', focusStage ? 'collapse' : 'focus', focusStage ? '전체 화면 닫기' : '장면 확대') : ''}
        ${mode === 'edit' ? `<i></i><button class="primary preview" data-act="preview">${icon(preview ? 'edit' : 'play', 15)}${preview ? '편집 복귀' : '테스트 플레이'}</button>` : ''}
      </div>
    </div>
    <div class="stage">
      <div class="backdrop" aria-hidden="true">${backdrop}</div>
      <div class="question">
        <div class="chapter"><i></i>STAGE ${String(selected + 1).padStart(2, '0')}<i></i></div>
        <h1 id="title">${esc(item.title)}</h1><p id="prompt">${esc(item.prompt)}</p></div>
      ${
        grid
          ? levelGrid(item.grid, log, brush, layer) +
            (playing
              ? `<div class="moves">${(['left', 'up', 'down', 'right'] as const).map((d) => `<button class="outline" data-act="move" data-dir="${d}" aria-label="${directions[d]} 이동"${disabled(state?.status !== 'active' || actions.length >= 64)}>${icon(d, 21)}</button>`).join('')}</div>
        <p class="caption">${planning ? '방향키로 계획에 한 칸씩 추가하세요.' : '방향키로 한 칸씩 이동하세요.'} · ${actions.length} / 64 단계</p>`
              : '')
          : quiz(item, playing, state)
      }
      <p id="issue" class="warn"${error ? '' : ' hidden'}>${esc(error)}</p>
    </div>
    ${grid && !playing ? analysisDock(item.grid, layer, ready?.optimal) : ''}
  </section>${log ? playPanel(item, log) : properties(item)}`;
}

function wrongReviewPanel() {
  const queue = wrongReviewQueue(progress, course);
  const lessonIndices = new Map(course.lessons.map((lesson, index) => [lesson.id, index]));
  return `<section id="wrong-review-list" class="stats-box wrong-review-box">
    <h3>오답 다시 풀기 <span class="review-count">${queue.length}개</span></h3>
    <p>연속 오답이 많은 문제를 먼저 추천하고 횟수가 같으면 오래된 오답부터 복습해요. 정답을 맞히면 목록에서 제외돼요.</p>
    ${
      queue
        .map((entry, rank) => {
          const i = lessonIndices.get(entry.lessonId)!;
          const item = course.lessons[i];
          return `<div class="wrong-review-row" data-lesson-id="${esc(item.id)}">${badge(item)}
      <div><b>${esc(item.title)}</b><small>${subjects[item.subject]} · Lv. ${item.level} · 오답 ${entry.wrongAttempts}회</small></div>
      <button data-act="retry-wrong" data-i="${i}" class="${rank === 0 ? 'primary' : 'outline'}" aria-label="${esc(item.title)} 오답 다시 풀기">다시 풀기</button></div>`;
        })
        .join('') || '<p class="empty-review">현재 복습할 오답이 없어요.</p>'
    }
  </section>`;
}

function dashboard() {
  const problem = issue();
  if (problem) {
    return `<section class="dashboard"><h1>학습 기록</h1>
      <p class="warn" role="status">문제를 수정하면 학습 기록을 확인할 수 있어요. ${esc(problem)}</p>
      ${player ? '' : '<button class="outline" data-act="mode" data-mode="edit">문제 편집으로 돌아가기</button>'}
    </section>`;
  }
  const rows = course.lessons.map((item) => stats(progress, item));
  const count = (key: 'attempts' | 'mistakes' | 'correct') => rows.reduce((num, row) => num + row[key], 0);
  const n = count('attempts'),
    correct = count('correct');
  const versions = new Set(course.lessons.map(lessonVersion));
  const recent = progress.attempts
    .map((a, i) => ({ ...a, index: i }))
    .filter((a) => versions.has(a.lessonVersion))
    .reverse();
  return `<section class="dashboard">
    <h1>학습 기록</h1><p>이 기기의 최근 ${MAX_ATTEMPTS}개 완료 기록 중 현재 문제와 일치하는 시도만 집계합니다.</p>
    <div class="scorecards">${[
      ['해결한 문제', rows.filter((r) => r.correct).length + ' / ' + rows.length],
      ['완료한 시도', n],
      ['정답률', n ? Math.round((correct * 100) / n) + '%' : '—'],
      ['오답 · 막힘', count('mistakes')],
    ]
      .map(([key, v]) => `<div>${key}<b>${v}</b></div>`)
      .join('')}</div>
    ${wrongReviewPanel()}
    <div class="stats-box"><h3>과목별 정답률</h3>
      ${Object.entries(subjects)
        .map(([subject, label]) => {
          const list = rows.filter((_, i) => course.lessons[i].subject === subject);
          const total = list.reduce((n, v) => n + v.attempts, 0),
            win = list.reduce((n, v) => n + v.correct, 0);
          return `<div class="bar">${badge({ subject: subjectOf(subject) })}<b>${label}</b><progress max="${total || 1}" value="${win}"></progress><span>${win} / ${total}</span></div>`;
        })
        .join('')}
    </div>
    <div class="stats-box"><h3>최근 시도</h3>
      ${
        recent
          .map((a) => {
            const item: Lesson = JSON.parse(a.lessonVersion);
            return `<div class="recent">${badge(item)}<div><b>${esc(item.title)}</b><small>${a.status === 'correct' ? '정답' : '오답'} · 힌트 ${a.hints}회 · 막힘 ${a.blocked}회</small></div><b>${a.score}점</b><button data-act="review" data-i="${a.index}" class="outline">복기</button></div>`;
          })
          .join('') || '<p>학습하기에서 문제를 완료하면 기록이 생겨요.</p>'
      }
    </div>
    <button class="outline" data-act="clear">진도 초기화</button>
  </section>`;
}

function render() {
  stopWave();
  const items = document.querySelector('.items');
  const panel = document.querySelector('.properties');
  const selectedBefore = items?.querySelector<HTMLElement>('.active')?.dataset.i;
  const workY = document.querySelector('.work')?.scrollTop || 0;
  $('app').innerHTML =
    header() +
    `<main class="${mode}${focusStage && mode !== 'progress' ? ' focus-stage' : ''}">${sidebar()}${mode === 'progress' ? dashboard() : workspace()}</main>`;
  document.querySelector('.items')?.scrollTo(items?.scrollLeft || 0, items?.scrollTop || 0);
  const nextPanel = document.querySelector('.properties');
  if (selectedBefore === String(selected) && panel && nextPanel && nextPanel.className === panel.className) {
    nextPanel.scrollTop = panel.scrollTop;
    document.querySelector('.work')?.scrollTo(0, workY);
  }
  $('app').setAttribute('aria-busy', 'false');
}
function move(direction: Direction) {
  if (!planning) return action(direction);
  if (actions.length + plan.length >= 64) return say('계획을 포함해 최대 64단계까지 사용할 수 있어요.');
  plan.push(direction);
  render();
}
function action(...values: string[]) {
  if (!replay || replay.finalState.status !== 'active' || actions.length >= 64) return;
  const previousTick = actions.length;
  const updated = [...actions];
  let result = replay;
  for (const value of values) {
    updated.push(value);
    result = simulate(current(), updated);
    if (result.finalState.status !== 'active' || updated.length === 64) {
      planning = false;
      plan = [];
      break;
    }
  }
  if (mode === 'learn' && result.finalState.status !== 'active') {
    progress = record(progress, current(), result);
    save();
  }
  actions = updated;
  if (result.finalState.status !== 'active') focusStage = false;
  replay = result;
  render();
  if (current().kind === 'grid') animateMoves(result, previousTick, current().grid);
  if (result.finalState.status !== 'active')
    document.querySelector('.feedback')?.scrollIntoView({ block: 'nearest' });
}

function modal(title: string, html: string) {
  $('dialog').innerHTML =
    `<div class="dialog-head"><h2>${esc(title)}</h2>${button('cancel', 'close', '닫기')}</div>${html}`;
  $('dialog').showModal();
}
function addDialog(fresh = false) {
  modal(
    fresh ? '새 문제집 만들기' : '스테이지 추가',
    `<form id="new-item">
    ${fresh ? '<label class="field">문제집 이름<input id="course-title" required placeholder="새 문제집"></label><p class="muted">현재 작업을 새 문제집으로 교체합니다. 기존 문제집을 보관하려면 먼저 JSON으로 내보내세요.</p>' : ''}
    <label class="field">만드는 방법<select id="kind"><option value="generated">시드로 생성</option><option value="quiz">직접 쓰는 선택형 퀴즈</option><option value="grid">직접 그리는 격자 퍼즐</option></select></label>
    <div class="cols"><label class="field">과목<select id="new-subject">${subjectOptions(filter || current().subject)}</select></label>
    <label class="field">난이도<select id="new-level">${options(1, 5, current().level)}</select></label></div>
    <label class="field">시드<input required type="number" id="new-seed" min="0" max="4294967295" value="${(current().seed + 1) >>> 0}"></label>
    <p class="muted">같은 과목, 난이도, 시드는 같은 문제를 생성합니다. 생성한 내용은 자유롭게 고칠 수 있습니다.</p>
    <button class="primary">${fresh ? '첫 문제로 시작하기' : '스테이지 추가'}</button></form>`,
  );
}
function appendLesson(item: Lesson) {
  if (issue()) return say(issue());
  let count = 1;
  const baseId = item.id.slice(0, 54);
  while (course.lessons.some((t) => t.id === item.id)) item.id = baseId + '-' + ++count;
  validateCourse({ version: 'course-v1', title: course.title, lessons: [item] });
  mutate(() => {
    course.lessons.splice(selected + 1, 0, item);
    selected++;
    inspector = 'info';
    filter = '';
  });
  document.querySelector('.item.active')?.scrollIntoView({ block: 'nearest' });
}
function newItem(kind: string, subject: Subject, level: number, seed: number): Lesson {
  if (kind === 'generated') {
    return generate(subject, level, seed);
  } else {
    if (kind !== 'quiz' && kind !== 'grid') throw new Error('문제 유형을 확인하세요.');
    const grid = kind === 'grid';
    return {
      id: 'item-' + seed,
      kind,
      subject,
      level,
      seed,
      title: '새 문제',
      prompt: grid ? '로봇을 깃발까지 이동하세요.' : '질문을 입력하세요.',
      choices: grid ? [] : ['보기 1', '보기 2'],
      grid: grid ? ['....G', '.....', '.....', '.....', 'S....'] : [],
      correct: 0,
      hints: ['첫 번째 힌트를 작성하세요.', '두 번째 힌트를 작성하세요.'],
      explanation: '풀이 방법을 작성하세요.',
      feedback: grid ? [] : ['정답입니다.', '다시 확인해 보세요.'],
    };
  }
}
function traceDialog(item: Lesson, inputs: string[]) {
  const log = simulate(item, inputs);
  function describe(choice: string) {
    if (choice.startsWith('try:')) {
      const trial = item.trials?.[Number(choice.slice(4))];
      if (!trial) throw new Error('관찰 기록이 올바르지 않습니다.');
      return trial.label + ' → ' + trial.result;
    }
    return isDirection(choice)
      ? directions[choice]
      : choice === 'hint'
        ? '힌트'
        : item.choices[Number(choice)];
  }
  modal(
    item.title,
    `<p class="muted">같은 입력을 다시 실행한 결과입니다.</p><div class="trace">
    ${log.ticks.map(({ tick, choice, state: s }) => `<div><b>${tick}</b><span>${esc(describe(choice))}</span><span>${item.kind === 'grid' ? `${s.y + 1}행 ${s.x + 1}열 · 남은 ${s.remaining}칸` : s.status === 'wrong' ? '오답' : s.status === 'correct' ? '정답' : '진행 중'}</span></div>`).join('')}
    </div>${item.kind === 'quiz' ? `<p>${esc(item.feedback[Number(inputs.at(-1))] || '')}</p>` : ''}
    <details><summary>실행 기록 JSON</summary><pre>${esc(JSON.stringify(log, null, 2))}</pre></details>
    <button class="primary" id="case">검증 사례 저장</button>`,
  );
  $('case').onclick = () =>
    download('case.json', [{ name: item.title, request: makeRequest(item, inputs), expected: log }]);
}
function download(name: string, data: unknown) {
  const html = name.endsWith('.html');
  const url = URL.createObjectURL(
    new Blob([html ? String(data) : JSON.stringify(data, null, 2)], {
      type: html ? 'text/html;charset=utf-8' : 'application/json',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  $('dialog').close();
}
function exportPlayer() {
  if (dev) return say('개발 모드에서는 학습자 HTML을 만들지 않아요.');
  const doc = initialDocument.cloneNode(true) as HTMLElement;
  doc.querySelector('title')!.textContent = 'LUDUS Learn · ' + course.title;
  doc.querySelector('#project')!.textContent = encode({ id: config.id, course, player: true });
  download('LUDUS-Learn.html', '<!doctype html>\n' + doc.outerHTML);
}
function exportMenu() {
  modal(
    '내보내기',
    `<div class="menu">${
      player
        ? ''
        : `
    <button class="primary" data-act="html"${disabled(dev)}>${icon('play')}학습용 HTML</button>
    ${dev ? '<a href="/learn/" class="outline open-learner" target="_blank" rel="noopener">기본 문제집으로 학습자 화면 열기</a><p>프로젝트의 기본 문제집을 열어요. 제작실과 학습 기록은 따로 보관해요.</p>' : ''}
    <p>${dev ? '개발 모드에서는 학습자 HTML을 만들지 않아요.' : '편집 메뉴와 내 진도 없이 문제집을 열 수 있습니다. 정답이 파일에 포함되므로 연습용으로 사용하세요.'}</p>
    <button class="outline" data-act="json">문제집 JSON</button>`
    }
    <button class="outline" data-act="progress-file">진도 백업 JSON</button>
    <p>진도 백업에는 완료한 문제의 내용과 선택 기록이 포함됩니다.</p></div>`,
  );
}

async function importData(file: File | undefined) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) throw new Error('5MB 이하의 JSON 파일을 선택하세요.');
  const next = objectOf(await file.text());
  if (next.version === 'progress-v1') {
    if (issue()) return say(issue());
    const verified = checkedProgress(next);
    if (!confirm('현재 기기의 진도를 파일의 기록으로 교체할까요?')) return;
    progress = verified;
    mode = 'progress';
  } else {
    if (player) throw new Error('학습 모드는 진도 백업 파일만 읽을 수 있습니다.');
    const incoming = validateCourse(next);
    if (!confirm('현재 문제집을 교체할까요? 실행 취소로 되돌릴 수 있어요.')) return;
    snapshot();
    course = incoming;
    selected = 0;
    mode = 'edit';
    filter = '';
    inspector = 'info';
  }
  resetRun();
  save();
  render();
  say('불러왔습니다.');
}

function changeAnswer(item: Lesson, correct: number) {
  if (item.correct === correct) return;
  mutate(() => {
    item.feedback[item.correct] = '다른 보기를 다시 살펴보세요.';
    item.correct = correct;
    item.feedback[correct] = '정답입니다.';
    inspector = 'help';
  });
  document.querySelector('.properties')?.scrollTo(0, 0);
  say('정답을 변경한 두 보기의 피드백을 초기화했어요. 힌트와 해설도 확인하세요.');
}

// The learner and editor share this bundle. Restrict dispatch as well as the
// controls we render, including when returning from a saved progress view.
const learnerActions = new Set([
  'mode', 'choose', 'retry-wrong', 'cancel', 'focus', 'layer', 'wave', 'trial', 'save-retry', 'save-reload',
  'plan', 'unplan', 'step', 'run-plan', 'move', 'answer', 'hint', 'next',
  'restart', 'trace', 'review', 'clear', 'export', 'progress-file', 'import',
]);
function handle(b: HTMLElement) {
  const { act, dir } = b.dataset,
    i = Number(b.dataset.i),
    item = current();
  if (player && (!act || !learnerActions.has(act))) return;
  switch (act) {
    case 'save-retry':
      void save();
      return;
    case 'save-reload':
      if (!dirty || confirm('저장되지 않은 변경이 있어요. 최신 저장본으로 다시 열까요?')) {
        // The child has already made the choice in this dialog.
        window.removeEventListener('beforeunload', guardChanges);
        window.location.reload();
      }
      return;
    case 'mode':
      if (b.dataset.mode === 'edit' || b.dataset.mode === 'progress' || b.dataset.mode === 'learn')
        navigate(b.dataset.mode);
      return;
    case 'choose':
      return choose(i);
    case 'retry-wrong':
      return retryWrong(i);
    case 'add':
      return issue() ? say(issue()) : addDialog();
    case 'new-course':
      return issue() ? say(issue()) : addDialog(true);
    case 'cancel':
      return $('dialog').close();
    case 'rename':
      modal(
        '문제집 이름 변경',
        `<form id="rename"><label class="field">문제집 이름<input id="new-title" value="${esc(course.title)}" required></label><button class="primary">적용</button></form>`,
      );
      return;
    case 'duplicate':
      return appendLesson({ ...structuredClone(item), title: item.title + ' 복사' });
    case 'delete':
      if (course.lessons.length === 1) return say('문제가 한 개 이상 있어야 합니다.');
      if (confirm('스테이지와 연결된 분기를 삭제할까요?'))
        mutate(() => {
          course = removeLesson(course, item.id);
          selected = Math.min(course.lessons.length - 1, selected);
          filter = '';
        });
      return;
    case 'undo':
    case 'redo':
      return rewind(act === 'redo');
    case 'focus':
      focusStage = !focusStage;
      render();
      return;
    case 'layer':
      if (b.dataset.layer === 'path' || b.dataset.layer === 'map') {
        layer = layer === b.dataset.layer ? 'plain' : b.dataset.layer;
        render();
      }
      return;
    case 'wave':
      return scan(true);
    case 'earlier':
    case 'later': {
      const dest = selected + (act === 'earlier' ? -1 : 1);
      if (!course.lessons[dest] || filter || preview) return;
      mutate(() => {
        [course.lessons[selected], course.lessons[dest]] = [course.lessons[dest], item];
        selected = dest;
      });
      document.querySelector('.item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    case 'generate':
      if (!$('seed').value || !$('seed').reportValidity()) return say('시드를 정수로 입력하세요.');
      return appendLesson(newItem('generated', item.subject, item.level, Number($('seed').value)));
    case 'sequence': {
      if (issue()) return say(issue());
      const routes =
        course.version === 'course-v2' ? course.routes.filter((rule) => rule.when === 'wrong') : [];
      const connected = validateCourse({
        version: 'course-v2',
        title: course.title,
        lessons: course.lessons,
        routes: [
          ...routes,
          ...course.lessons.map((l, index) => ({
            from: l.id,
            when: 'correct',
            to: course.lessons[index + 1]?.id ?? null,
          })),
        ],
      });
      mutate(() => {
        course = connected;
      });
      say('현재 순서대로 연결했어요. 실행 취소로 되돌릴 수 있어요.');
      return;
    }
    case 'tab':
      if (
        b.dataset.tab !== 'routes' &&
        b.dataset.tab !== 'help' &&
        b.dataset.tab !== 'lab' &&
        b.dataset.tab !== 'info'
      )
        return;
      inspector = b.dataset.tab;
      render();
      document.querySelector('.properties')?.scrollTo(0, 0);
      return;
    case 'add-trial':
      mutate(() => {
        item.trials ??= [];
        let n = item.trials.length + 1;
        while (item.trials.some((t) => t.label === '조건 ' + n)) n++;
        item.trials.push({ label: '조건 ' + n, result: '관찰값을 입력하세요.' });
      });
      document.querySelector<HTMLInputElement>('.trial-fields:last-of-type input')?.focus();
      return;
    case 'remove-trial':
      return mutate(() => {
        if (!item.trials) return;
        item.trials.splice(i, 1);
        if (!item.trials.length) delete item.trials;
      });
    case 'trial':
      if (mode === 'learn' || preview) return action('try:' + i);
      inspector = 'lab';
      render();
      document.querySelector<HTMLInputElement>(`[data-field="label"][data-i="${i}"]`)?.focus();
      return;
    case 'correct':
      return changeAnswer(item, i);
    case 'remove':
      return mutate(() => {
        item.choices.splice(i, 1);
        item.feedback.splice(i, 1);
        if (item.correct === i) {
          item.correct = 0;
          item.feedback[0] = '정답입니다.';
          inspector = 'help';
          say('첫 번째 보기를 정답으로 지정했어요. 힌트와 해설을 확인하세요.');
        } else if (item.correct > i) item.correct--;
      });
    case 'option':
      return mutate(() => {
        let n = item.choices.length + 1;
        while (item.choices.some((choice) => choice.trim() === '추가 보기 ' + n)) n++;
        item.choices.push('추가 보기 ' + n);
        item.feedback.push('선택한 답에 대한 설명을 작성하세요.');
      });
    case 'brush':
      if (!isTile(b.dataset.tile)) return;
      brush = b.dataset.tile;
      render();
      return;
    case 'paint':
      return paint([{ x: Number(b.dataset.x), y: Number(b.dataset.y) }], brush);
    case 'preview':
      if (issue()) return say(issue());
      focusStage = false;
      if (preview) {
        resetRun();
        selected = previewOrigin;
      } else {
        previewOrigin = selected;
        preview = true;
      }
      render();
      return;
    case 'plan':
      planning = !planning;
      plan = [];
      render();
      return;
    case 'unplan':
      plan.splice(i, 1);
      render();
      return;
    case 'step':
      const step = plan.shift();
      if (step) action(step);
      return;
    case 'run-plan':
      return action(...plan.splice(0));
    case 'move':
      if (isDirection(dir)) move(dir);
      return;
    case 'answer':
      return action(String(i));
    case 'hint':
      return action('hint');
    case 'next':
      filter = '';
      if (preview) {
        resetRun();
        selected = i;
        preview = true;
        render();
      } else choose(i);
      document.querySelector('.item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    case 'restart':
      actions = [];
      replay = null;
      planning = false;
      plan = [];
      render();
      return;
    case 'trace':
      return traceDialog(item, actions);
    case 'review': {
      const attempt = progress.attempts[i];
      return traceDialog(JSON.parse(attempt.lessonVersion), attempt.choices);
    }
    case 'clear':
      if (confirm('이 기기에 기록된 진도를 모두 지울까요?')) {
        progress = newProgress();
        save();
        render();
      }
      return;
    case 'export':
      return issue() ? say(issue()) : exportMenu();
    case 'html':
      return exportPlayer();
    case 'json':
      return download('course.json', course);
    case 'progress-file':
      return download('progress.json', progress);
    case 'import':
      $('upload').value = '';
      $('upload').click();
      return;
  }
}

function guardChanges(e: BeforeUnloadEvent) {
  if (!saved && dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
}

// 친구와 온 탭에는 문제집의 키보드 처리와 저장·복원 경로를 연결하지 않음
const exploring = location.hash === '#explore';
if (player && dev) {
  // 같은 문서에서 주소 조각만 바뀔 때도 이전 화면의 입력기를 그대로 쓰지 않음
  window.addEventListener('hashchange', () => {
    if (exploring !== (location.hash === '#explore')) location.reload();
  });
}
if (player && dev && exploring) {
  const explorer = getExplorer('learn');
  if (explorer) await openPond($('app'), explorer);
} else {
  await startCourse();
}

async function startCourse() {
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const b = e.target.closest<HTMLElement>('[data-act]');
    if (b)
      try {
        handle(b);
      } catch (err) {
        say(messageOf(err));
      }
  });
  $('dialog').addEventListener('submit', (e) => {
    e.preventDefault();
    if (player) return;
    try {
      if (e.target instanceof HTMLFormElement && e.target.id === 'new-item') {
        const item = newItem(
          $('kind').value,
          subjectOf($('new-subject').value),
          Number($('new-level').value),
          Number($('new-seed').value),
        );
        if (document.getElementById('course-title')) {
          const fresh = validateCourse({
            version: 'course-v1',
            title: $('course-title').value.trim(),
            lessons: [item],
          });
          mutate(() => {
            course = fresh;
            selected = 0;
            filter = '';
            inspector = 'info';
          });
        } else appendLesson(item);
      } else {
        const title = $('new-title').value.trim();
        validateCourse({ ...course, title });
        mutate(() => {
          course.title = title;
        });
      }
      $('dialog').close();
    } catch (err) {
      alert(messageOf(err));
    }
  });
  document.addEventListener('input', (e) => {
    if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) return;
    if (e.target.id === 'wave-scrub') return scan(false);
    if (player) return;
    const { field: key, i } = e.target.dataset;
    if (!key) return;
    if (editing !== e.target) {
      snapshot();
      editing = e.target;
    }
    if (key === 'label' || key === 'result') {
      const trial = current().trials?.[Number(i)];
      if (!trial) return;
      trial[key] = e.target.value;
      $(key + '-' + i).textContent = e.target.value;
    } else if (key === 'choices' || key === 'hints' || key === 'feedback')
      current()[key][Number(i)] = e.target.value;
    else if (key === 'title' || key === 'prompt' || key === 'explanation') current()[key] = e.target.value;
    else return;
    if (key === 'title' || key === 'prompt') $(key).textContent = e.target.value;
    if (key === 'title') {
      const title = document.querySelector('.item.active strong');
      if (title) title.textContent = e.target.value;
    }
    const instrument = document.querySelector('.instrument');
    if (instrument) instrument.innerHTML = experiment(current(), current().trials?.map((_, i) => i) ?? []);
    const problem = issue();
    const selectedRow = document.querySelector('.item.active');
    selectedRow?.querySelector(':scope > svg')?.remove();
    if (!problem && stats(progress, current()).correct)
      selectedRow?.insertAdjacentHTML('beforeend', icon('check', 16));
    $('issue').hidden = !problem;
    $('issue').textContent = problem;
    const undo = document.querySelector<HTMLButtonElement>('[data-act="undo"]');
    if (undo) undo.disabled = false;
    const redo = document.querySelector<HTMLButtonElement>('[data-act="redo"]');
    if (redo) redo.disabled = true;
    save();
  });
  document.addEventListener('focusout', () => {
    editing = null;
  });
  document.addEventListener('change', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLSelectElement || input instanceof HTMLInputElement)) return;
    if (player && input.id !== 'filter' && input.id !== 'upload') return;
    switch (input.id) {
      case 'filter':
        filter = input.value;
        render();
        break;
      case 'route-correct':
      case 'route-wrong': {
        const when = input.id === 'route-correct' ? 'correct' : 'wrong';
        const dest = input.value === '' ? undefined : input.value === '!end' ? null : input.value;
        try {
          const updated = setRoute(course, current().id, when, dest);
          mutate(() => {
            course = updated;
          });
        } catch (error) {
          say(messageOf(error));
          render();
        }
        break;
      }
      case 'subject':
        mutate(() => {
          current().subject = subjectOf(input.value);
          filter = '';
        });
        break;
      case 'level':
        mutate(() => {
          current().level = Number(input.value);
        });
        break;
      case 'width':
      case 'height':
        resize(Number($('width').value), Number($('height').value));
        break;
      case 'upload':
        importData($('upload').files?.[0]).catch((err) => say(messageOf(err)));
        break;
    }
  });
  window.addEventListener('keydown', (e) => {
    if ($('dialog').open || e.isComposing || !(e.target instanceof Element)) return;
    if (e.key === 'Escape' && focusStage) {
      focusStage = false;
      render();
      return;
    }
    if (e.target.matches('input,textarea,select')) return;
    if (mode === 'edit' && !preview) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        rewind(e.shiftKey);
        return;
      }
      if (current().kind === 'grid' && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-4]$/.test(e.key)) {
        brush = (Object.keys(tools) as Tile[])[Number(e.key) - 1];
        render();
        return;
      }
    }
    const direction = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'up' }[e.key];
    if (
      isDirection(direction) &&
      e.target instanceof Element &&
      !$('dialog').open &&
      !e.target.matches('input,textarea,select') &&
      (preview || mode === 'learn') &&
      current().kind === 'grid'
    ) {
      e.preventDefault();
      move(direction);
    }
  });
  window.addEventListener('beforeunload', guardChanges);
  try {
    run = await loadSimulation('./toolkit_simulation.wasm');
    restore();
    window.addEventListener('storage', event => {
      if (event.key !== storageKey) return;
      const current = readText(() => window.localStorage, storageKey);
      if (current.type === 'unavailable') {
        storageUnavailable = true;
        saved = false;
        refreshSaveStatus();
        return;
      }
      const actual = current.type === 'empty' ? null : current.text;
      if (!observeText(saveGuard, actual)) return;
      saved = false;
      refreshSaveStatus();
    });
    render();
  } catch (err) {
    $('app').textContent = '학습 환경을 열 수 없습니다. ' + messageOf(err);
  }
}
