// 파일명: course.ts
// 경로: studio/course.ts
// 목적: 학습 문제와 진도를 검사하고 요청 생성, 통계와 추천을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { analyzeGrid } from './grid-analysis.js';

export type Subject = 'logic' | 'language' | 'math' | 'physics' | 'science';
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Trial {
  label: string;
  result: string;
}

export interface Lesson {
  id: string;
  subject: Subject;
  level: number;
  seed: number;
  title: string;
  prompt: string;
  kind: 'quiz' | 'grid';
  choices: string[];
  correct: number;
  grid: string[];
  hints: string[];
  explanation: string;
  feedback: string[];
  trials?: Trial[];
}

export type RouteOutcome = 'correct' | 'wrong';

export interface CourseRoute {
  from: string;
  when: RouteOutcome;
  to: string | null;
}

interface CourseContent {
  title: string;
  lessons: Lesson[];
}

export interface CourseV1 extends CourseContent {
  version: 'course-v1';
  routes?: never;
}

export interface CourseV2 extends CourseContent {
  version: 'course-v2';
  routes: CourseRoute[];
}

export type Course = CourseV1 | CourseV2;

type Status = 'active' | 'correct' | 'wrong';
interface Counters {
  hints: number;
  moves: number;
  blocked: number;
  score: number;
}

export interface Attempt extends Counters {
  lessonId: string;
  lessonVersion: string;
  choices: string[];
  status: Exclude<Status, 'active'>;
}

export interface Progress {
  version: 'progress-v1';
  attempts: Attempt[];
}

export interface LearningState extends Counters {
  status: Status;
  x: number;
  y: number;
  optimal: number;
  remaining: number;
  next: Direction | '';
  observed?: number[];
}

export interface LearningReplay {
  rules: 'learning-v1';
  strict: true;
  seed: number;
  initial: LearningState;
  ticks: { tick: number; choice: string; state: LearningState }[];
  finalState: LearningState;
}

export interface LearningRequest {
  rules: 'learning-v1';
  strict: true;
  seed: number;
  params: {
    kind: Lesson['kind'];
    level: number;
    choices: string[];
    correct: number;
    grid: string[];
    trials?: number;
  };
  choices: string[];
}

const LESSON_FIELDS = [
  'id',
  'subject',
  'level',
  'seed',
  'title',
  'prompt',
  'kind',
  'choices',
  'correct',
  'grid',
  'hints',
  'explanation',
  'feedback',
] as const satisfies readonly (keyof Lesson)[];
const ATTEMPT_FIELDS = [
  'lessonId',
  'lessonVersion',
  'choices',
  'status',
  'hints',
  'moves',
  'blocked',
  'score',
];
const SUBJECTS: readonly Subject[] = ['logic', 'language', 'math', 'physics', 'science'];
const MOVES: readonly Direction[] = ['up', 'down', 'left', 'right'];
const TERMINAL: readonly string[] = ['correct', 'wrong'];
const MAX_U32 = 4294967295;
const MAX_ACTIONS = 64;
const MAX_VERSION_BYTES = 16384;
export const MAX_ATTEMPTS = 96;

const utf8 = new TextEncoder();
const bytes = (text: string) => utf8.encode(text).byteLength;
// Rust str::trim uses the Unicode White_Space property (including U+0085
// and excluding U+FEFF), which differs from ECMAScript String.prototype.trim.
const rustTrim = (value: string) => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null &&
  typeof value === 'object' &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fields(
  value: unknown,
  expected: readonly string[],
  label: string,
): asserts value is Record<string, unknown> {
  requireCondition(isObject(value), label + '은(는) 객체여야 합니다.');
  const names = Object.keys(value);
  requireCondition(
    names.length === expected.length &&
      expected.every((key) => Object.prototype.hasOwnProperty.call(value, key)),
    label + '의 필드를 확인하세요.',
  );
}

function text(
  value: unknown,
  limit: number,
  label: string,
  trim = (value: string) => value.trim(),
): asserts value is string {
  requireCondition(typeof value === 'string' && trim(value).length > 0, label + '에 내용을 입력하세요.');
  requireCondition(bytes(value) <= limit, label + '은(는) UTF-8 ' + limit + '바이트 이하로 입력하세요.');
  for (const char of value) {
    const point = char.codePointAt(0)!;
    requireCondition(
      !(point >= 0xd800 && point <= 0xdfff) && !(point < 32 && ![9, 10, 13].includes(point)),
      label + '에 유효하지 않은 문자가 있습니다.',
    );
  }
}

function integer(value: unknown, min: number, max: number, label: string): asserts value is number {
  requireCondition(
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max,
    label + '은(는) ' + min + '~' + max + ' 범위의 정수여야 합니다.',
  );
}

function list(value: unknown, min: number, max: number, label: string): asserts value is unknown[] {
  requireCondition(
    Array.isArray(value) && value.length >= min && value.length <= max,
    label + '의 항목 수를 ' + min + '~' + max + '개로 맞추세요.',
  );
}

function validateGrid(grid: unknown): number {
  list(grid, 3, 10, '격자 행');
  requireCondition(grid.every((row): row is string => typeof row === 'string'), '격자 행은 문자열이어야 합니다.');
  const { distance } = analyzeGrid(grid);
  requireCondition(distance !== null, '격자에서 출발점과 도착점을 잇는 경로를 찾을 수 없습니다.');
  requireCondition(distance <= MAX_ACTIONS, '격자의 최단 경로가 64단계 이하여야 합니다.');
  return distance;
}

function canonicalLesson(lesson: Lesson): string {
  const canonical: Record<string, unknown> = Object.fromEntries(
    LESSON_FIELDS.map((key) => [key, lesson[key]]),
  );
  if (Object.hasOwn(lesson, 'trials')) {
    canonical.trials = lesson.trials!.map(({ label, result }) => ({ label, result }));
  }
  return JSON.stringify(canonical);
}

function validateLesson(lesson: unknown): { lesson: Lesson; optimal: number } {
  const hasTrials = isObject(lesson) && Object.hasOwn(lesson, 'trials');
  fields(lesson, hasTrials ? [...LESSON_FIELDS, 'trials'] : LESSON_FIELDS, '레슨');
  requireCondition(
    typeof lesson.id === 'string' &&
      lesson.id.length >= 1 &&
      lesson.id.length <= 64 &&
      /^[A-Za-z0-9]/.test(lesson.id) &&
      !/[^A-Za-z0-9_-]/.test(lesson.id),
    '레슨 ID는 영문, 숫자, 하이픈, 밑줄을 사용해 64자 이하로 작성하세요.',
  );
  requireCondition(
    SUBJECTS.some((subject) => subject === lesson.subject),
    '레슨의 과목을 확인하세요.',
  );
  integer(lesson.level, 1, 5, '난이도');
  integer(lesson.seed, 0, MAX_U32, '시드');
  text(lesson.title, 256, '레슨 제목');
  text(lesson.prompt, 4096, '문제');
  text(lesson.explanation, 4096, '해설');
  list(lesson.hints, 2, 2, '힌트');
  for (const hint of lesson.hints) text(hint, 1024, '힌트');
  requireCondition(
    lesson.kind === 'quiz' || lesson.kind === 'grid',
    '레슨 종류는 quiz 또는 grid여야 합니다.',
  );
  let optimal = 0;
  if (lesson.kind === 'quiz') {
    list(lesson.choices, 2, 6, '선택지');
    for (const choice of lesson.choices) text(choice, 384, '선택지', rustTrim);
    requireCondition(
      new Set((lesson.choices as string[]).map(rustTrim)).size === lesson.choices.length,
      '선택지가 중복됩니다.',
    );
    integer(lesson.correct, 0, lesson.choices.length - 1, '정답 번호');
    list(lesson.grid, 0, 0, '퀴즈 격자');
    list(lesson.feedback, lesson.choices.length, lesson.choices.length, '선택지별 피드백');
    for (const feedback of lesson.feedback) text(feedback, 1024, '피드백');
    if (hasTrials) {
      list(lesson.trials, 1, 6, '관찰 실험');
      for (const trial of lesson.trials) {
        fields(trial, ['label', 'result'], '관찰 실험');
        text(trial.label, 256, '관찰 실험 이름', rustTrim);
        text(trial.result, 1024, '관찰 결과');
      }
      requireCondition(
        new Set((lesson.trials as Trial[]).map((trial) => rustTrim(trial.label))).size ===
          lesson.trials.length,
        '관찰 실험 이름이 중복됩니다.',
      );
    }
  } else {
    requireCondition(!hasTrials, '관찰 실험은 선택형 퀴즈에만 등록할 수 있습니다.');
    list(lesson.choices, 0, 0, '격자 선택지');
    integer(lesson.correct, 0, 0, '격자 정답 번호');
    list(lesson.feedback, 0, 0, '격자 피드백');
    optimal = validateGrid(lesson.grid);
  }
  // Every field has been checked before converting the validated record.
  const validated = lesson as unknown as Lesson;
  requireCondition(
    bytes(canonicalLesson(validated)) <= MAX_VERSION_BYTES,
    '레슨 전체 크기는 UTF-8 16384바이트 이하여야 합니다.',
  );
  return { lesson: validated, optimal };
}

function validateRoute(route: unknown, lessons: ReadonlyMap<string, Lesson>): asserts route is CourseRoute {
  fields(route, ['from', 'when', 'to'], '분기');
  requireCondition(typeof route.from === 'string' && lessons.has(route.from), '분기의 출발 레슨 ID가 존재하지 않습니다.');
  requireCondition(route.when === 'correct' || route.when === 'wrong', '분기 조건은 정답 또는 오답이어야 합니다.');
  requireCondition(
    route.when !== 'wrong' || lessons.get(route.from)!.kind === 'quiz',
    '격자 퍼즐에는 오답 분기를 설정할 수 없습니다.',
  );
  requireCondition(
    route.to === null || (typeof route.to === 'string' && lessons.has(route.to)),
    '분기의 목적지 레슨 ID가 존재하지 않습니다.',
  );
}

export function validateCourse(course: unknown): Course {
  const version2 = isObject(course) && course.version === 'course-v2';
  fields(course, version2 ? ['version', 'title', 'lessons', 'routes'] : ['version', 'title', 'lessons'], '코스');
  requireCondition(course.version === 'course-v1' || course.version === 'course-v2', '지원하지 않는 코스 버전입니다.');
  text(course.title, 256, '코스 제목');
  requireCondition(
    Array.isArray(course.lessons) && course.lessons.length > 0,
    '레슨을 한 개 이상 등록하세요.',
  );
  const lessons = new Map<string, Lesson>();
  for (const value of course.lessons as unknown[]) {
    const { lesson } = validateLesson(value);
    requireCondition(!lessons.has(lesson.id), '레슨 ID가 중복됩니다. ' + lesson.id);
    lessons.set(lesson.id, lesson);
  }
  if (course.version === 'course-v2') {
    requireCondition(Array.isArray(course.routes), '분기는 배열이어야 합니다.');
    const keys = new Set<string>();
    for (const route of course.routes as unknown[]) {
      validateRoute(route, lessons);
      const key = route.from + ':' + route.when;
      requireCondition(!keys.has(key), '같은 레슨의 분기 조건이 중복됩니다.');
      keys.add(key);
    }
  }
  return course as unknown as Course;
}

/** 분기 미설정은 undefined, 명시적 종료는 null로 구분한다. */
export function routeFor(course: Course, from: string, when: RouteOutcome): string | null | undefined {
  if (course.version === 'course-v1') return undefined;
  return course.routes.find((route) => route.from === from && route.when === when)?.to;
}

function withRoutes(title: string, lessons: Lesson[], routes: CourseRoute[]): Course {
  return routes.length
    ? { version: 'course-v2', title, lessons, routes }
    : { version: 'course-v1', title, lessons };
}

/** 레슨 ID와 결과 조건으로 분기를 설정하거나 제거한다. */
export function setRoute(
  course: Course,
  from: string,
  when: RouteOutcome,
  to: string | null | undefined,
): Course {
  validateCourse(course);
  const lessons = new Map(course.lessons.map((lesson) => [lesson.id, lesson]));
  const route = { from, when, to: to === undefined ? null : to };
  validateRoute(route, lessons);
  const routes = [...(course.routes ?? [])];
  const index = routes.findIndex((entry) => entry.from === from && entry.when === when);
  if (to === undefined) {
    if (index !== -1) routes.splice(index, 1);
  } else if (index === -1) {
    routes.push(route);
  } else {
    routes[index] = route;
  }
  return withRoutes(course.title, course.lessons, routes);
}

/** 레슨을 삭제하면 출발점 또는 목적지가 해당 ID인 분기도 함께 삭제한다. */
export function removeLesson(course: Course, id: string): Course {
  validateCourse(course);
  requireCondition(course.lessons.some((lesson) => lesson.id === id), '삭제할 레슨 ID가 존재하지 않습니다.');
  requireCondition(course.lessons.length > 1, '레슨을 한 개 이상 유지해야 합니다.');
  const lessons = course.lessons.filter((lesson) => lesson.id !== id);
  const routes = (course.routes ?? []).filter((route) => route.from !== id && route.to !== id);
  return withRoutes(course.title, lessons, routes);
}

// 편집으로 내용이 바뀌면 버전도 바뀌도록 전체 레슨을 일정한 키 순서로 직렬화한다.
export function lessonVersion(lesson: Lesson): string {
  return canonicalLesson(validateLesson(lesson).lesson);
}

interface ActionSummary {
  hints: number;
  moves: number;
  answer: string | null;
  observed: number[];
  last: unknown;
}

function validateActions(lesson: Lesson, actions: unknown): ActionSummary {
  list(actions, 0, MAX_ACTIONS, '행동');
  const available: readonly string[] =
    lesson.kind === 'grid' ? MOVES : lesson.choices.map((_, index) => String(index));
  const trialCount = Object.hasOwn(lesson, 'trials') ? lesson.trials!.length : 0;
  let hints = 0;
  let moves = 0;
  let answer: string | null = null;
  const observed: number[] = [];
  for (const action of actions) {
    requireCondition(typeof action === 'string', '레슨에서 허용한 행동 문자열을 입력하세요.');
    requireCondition(answer === null, '퀴즈에는 마지막 행동으로 한 번만 답할 수 있습니다.');
    if (action === 'hint') {
      hints++;
    } else if (available.includes(action)) {
      if (lesson.kind === 'grid') {
        moves++;
      } else {
        requireCondition(
          trialCount === 0 || observed.length > 0,
          '답하기 전에 실험 결과를 한 개 이상 관찰하세요.',
        );
        answer = action;
      }
    } else if (trialCount && action.length === 5 && /^try:[0-5]$/.test(action)) {
      const index = Number(action.slice(4));
      requireCondition(
        index < trialCount && !observed.includes(index),
        '범위 안의 관찰 실험을 한 번씩만 선택하세요.',
      );
      observed.push(index);
    } else {
      throw new Error('레슨에서 허용한 행동 문자열을 입력하세요.');
    }
  }
  requireCondition(hints <= 2, '힌트는 두 번까지 사용할 수 있습니다.');
  return { hints, moves, answer, observed, last: actions.at(-1) };
}

export function makeRequest(lesson: Lesson, actions: string[]): LearningRequest {
  validateLesson(lesson);
  validateActions(lesson, actions);
  const request: LearningRequest = {
    rules: 'learning-v1',
    strict: true,
    seed: lesson.seed,
    params: {
      kind: lesson.kind,
      level: lesson.level,
      choices: [...lesson.choices],
      correct: lesson.correct,
      grid: [...lesson.grid],
    },
    choices: [...actions],
  };
  if (Object.hasOwn(lesson, 'trials')) request.params.trials = lesson.trials!.length;
  requireCondition(bytes(JSON.stringify(request)) < 65536, '시뮬레이션 요청이 너무 큽니다.');
  return request;
}

export function newProgress(): Progress {
  return { version: 'progress-v1', attempts: [] };
}

function checkCounters(value: Counters | Record<string, unknown>): asserts value is Counters {
  integer(value.hints, 0, 2, '힌트 사용 횟수');
  integer(value.moves, 0, MAX_ACTIONS, '이동 횟수');
  integer(value.blocked, 0, MAX_ACTIONS, '이동 실패 횟수');
  integer(value.score, 0, 100, '점수');
  requireCondition(value.blocked <= value.moves, '이동 실패 횟수가 이동 횟수보다 많습니다.');
}

// ABI 응답을 unknown으로 받아 요청과 대응하는 단계만 화면에 전달한다.
function checkState(value: unknown): asserts value is LearningState {
  requireCondition(isObject(value), '시뮬레이션 상태를 확인하세요.');
  checkCounters(value);
  requireCondition(
    value.status === 'active' || value.status === 'correct' || value.status === 'wrong',
    '시뮬레이션 상태가 올바르지 않습니다.',
  );
  integer(value.x, -1, 9, '가로 좌표');
  integer(value.y, -1, 9, '세로 좌표');
  integer(value.optimal, 0, MAX_ACTIONS, '최단 경로');
  integer(value.remaining, 0, 99, '남은 거리');
  requireCondition(value.next === '' || MOVES.some((d) => d === value.next), '다음 방향을 확인하세요.');
  if (Object.hasOwn(value, 'observed')) {
    list(value.observed, 0, 6, '관찰 순서');
    for (const index of value.observed) integer(index, 0, 5, '관찰 번호');
  }
}

export function parseReplay(request: LearningRequest, raw: string): LearningReplay {
  const result: unknown = JSON.parse(raw);
  requireCondition(
    isObject(result) &&
      result.rules === request.rules &&
      result.strict === true &&
      result.seed === request.seed,
    '요청과 일치하지 않는 시뮬레이션 응답입니다.',
  );
  checkState(result.initial);
  checkState(result.finalState);
  list(result.ticks, request.choices.length, request.choices.length, '리플레이 단계');
  const ticks = result.ticks.map((entry, index) => {
    const choice = request.choices[index];
    requireCondition(
      isObject(entry) && entry.tick === index + 1 && entry.choice === choice,
      '요청과 리플레이의 선택 순서가 다릅니다.',
    );
    checkState(entry.state);
    return { tick: index + 1, choice, state: entry.state };
  });
  const last = ticks.at(-1)?.state ?? result.initial;
  requireCondition(
    JSON.stringify(last) === JSON.stringify(result.finalState),
    '마지막 단계와 최종 상태가 다릅니다.',
  );
  return {
    rules: result.rules,
    seed: request.seed,
    strict: true,
    initial: result.initial,
    ticks,
    finalState: result.finalState,
  };
}

// Check implications of the learning-v1 outcome and counters. The WASM
// runtime remains responsible for verifying which grid moves actually occur.
function validateOutcome(
  lesson: Lesson,
  optimal: number,
  { hints, moves, answer, last }: ActionSummary,
  outcome: (Counters & { status: Status }) | Record<string, unknown>,
): void {
  checkCounters(outcome);
  requireCondition(outcome.hints === hints, '행동 기록과 힌트 사용 횟수가 일치하지 않습니다.');
  let expectedScore = 0;
  if (lesson.kind === 'quiz') {
    requireCondition(outcome.moves === 0 && outcome.blocked === 0, '퀴즈에는 이동 기록이 없어야 합니다.');
    const status = answer === null ? 'active' : answer === String(lesson.correct) ? 'correct' : 'wrong';
    requireCondition(outcome.status === status, '선택한 답과 퀴즈 완료 상태가 일치하지 않습니다.');
    if (status === 'correct') expectedScore = 100 - 15 * hints;
  } else {
    requireCondition(outcome.moves === moves, '행동 기록과 이동 횟수가 일치하지 않습니다.');
    requireCondition(outcome.status !== 'wrong', '격자 퍼즐은 오답으로 완료되지 않습니다.');
    if (outcome.status === 'correct') {
      requireCondition(last !== 'hint', '격자 퍼즐은 이동으로 완료해야 합니다.');
      const extra = moves - outcome.blocked - optimal;
      requireCondition(
        extra >= 0 && extra % 2 === 0,
        '이동 기록이 격자의 최단 경로 조건과 일치하지 않습니다.',
      );
      expectedScore = Math.max(0, 100 - 15 * hints - 5 * outcome.blocked - 2 * extra);
    }
  }
  requireCondition(outcome.score === expectedScore, '행동 기록과 점수가 일치하지 않습니다.');
}

function validateObserved(state: LearningState, observed: number[]): void {
  if (observed.length === 0 && !Object.hasOwn(state, 'observed')) return;
  const received = state.observed;
  requireCondition(
    Array.isArray(received) &&
      received.length === observed.length &&
      observed.every((index, position) => received[position] === index),
    '리플레이의 관찰 기록이 행동의 순서와 일치하지 않습니다.',
  );
}

export function validateProgress(progress: unknown): Progress {
  fields(progress, ['version', 'attempts'], '진행 기록');
  requireCondition(progress.version === 'progress-v1', '지원하지 않는 진행 기록 버전입니다.');
  list(progress.attempts, 0, MAX_ATTEMPTS, '완료한 학습 기록');
  const versions = new Map<string, { lesson: Lesson; optimal: number }>();
  for (const attempt of progress.attempts) {
    fields(attempt, ATTEMPT_FIELDS, '학습 기록');
    text(attempt.lessonVersion, MAX_VERSION_BYTES, '레슨 버전');
    let entry = versions.get(attempt.lessonVersion);
    if (entry === undefined) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(attempt.lessonVersion);
      } catch {
        throw new Error('학습 기록의 레슨 버전이 손상되었습니다.');
      }
      const { lesson, optimal } = validateLesson(parsed);
      requireCondition(
        canonicalLesson(lesson) === attempt.lessonVersion,
        '학습 기록의 레슨 버전이 일치하지 않습니다.',
      );
      entry = { lesson, optimal };
      versions.set(attempt.lessonVersion, entry);
    }
    const { lesson, optimal } = entry;
    requireCondition(attempt.lessonId === lesson.id, '학습 기록의 레슨 ID가 일치하지 않습니다.');
    const actions = validateActions(lesson, attempt.choices);
    requireCondition(
      actions.last !== undefined && TERMINAL.some((status) => status === attempt.status),
      '완료된 레슨의 기록만 저장할 수 있습니다.',
    );
    validateOutcome(lesson, optimal, actions, attempt);
  }
  return progress as unknown as Progress;
}

export function record(progress: Progress, lesson: Lesson, replay: LearningReplay): Progress {
  validateProgress(progress);
  const { optimal } = validateLesson(lesson);
  const version = canonicalLesson(lesson);
  requireCondition(
    isObject(replay) &&
      replay.rules === 'learning-v1' &&
      replay.strict === true &&
      replay.seed === lesson.seed &&
      isObject(replay.initial) &&
      isObject(replay.finalState),
    '레슨과 리플레이의 규칙 또는 시드가 일치하지 않습니다.',
  );
  requireCondition(
    replay.initial.status === 'active' &&
      (['hints', 'moves', 'blocked', 'score'] as const).every((key) => replay.initial[key] === 0),
    '리플레이의 초기 상태와 횟수를 확인하세요.',
  );
  validateObserved(replay.initial, []);
  const final = replay.finalState;
  requireCondition(
    final.status === 'active' || TERMINAL.includes(final.status),
    '리플레이의 완료 상태를 확인하세요.',
  );
  list(replay.ticks, 0, MAX_ACTIONS, '리플레이 단계');
  const choices: string[] = [];
  for (const tick of replay.ticks) {
    requireCondition(
      isObject(tick) && tick.tick === choices.length + 1 && isObject(tick.state),
      '리플레이의 단계 순서를 확인하세요.',
    );
    choices.push(tick.choice);
    requireCondition(
      tick.tick === replay.ticks.length || tick.state.status === 'active',
      '완료된 리플레이의 뒤에 행동이 있습니다.',
    );
  }
  const actions = validateActions(lesson, choices);
  const lastState = replay.ticks.length ? replay.ticks[replay.ticks.length - 1].state : replay.initial;
  requireCondition(
    (['status', 'hints', 'moves', 'blocked', 'score'] as const).every((key) => lastState[key] === final[key]),
    '리플레이의 마지막 단계와 최종 상태가 일치하지 않습니다.',
  );
  validateObserved(lastState, actions.observed);
  validateObserved(final, actions.observed);
  validateOutcome(lesson, optimal, actions, final);
  if (final.status === 'active') return progress;
  requireCondition(choices.length > 0, '완료된 레슨에 행동 기록이 없습니다.');
  const attempt: Attempt = {
    lessonId: lesson.id,
    lessonVersion: version,
    choices,
    status: final.status,
    hints: final.hints,
    moves: final.moves,
    blocked: final.blocked,
    score: final.score,
  };
  return { version: 'progress-v1', attempts: [...progress.attempts, attempt].slice(-MAX_ATTEMPTS) };
}

interface Stats {
  attempts: number;
  correct: number;
  best: number;
  last: Attempt['status'] | null;
  mistakes: number;
}

export function stats(progress: Progress, lesson: Lesson): Stats {
  const version = lessonVersion(lesson);
  const matching = progress.attempts.filter(
    (attempt) => attempt.lessonId === lesson.id && attempt.lessonVersion === version,
  );
  return matching.reduce<Stats>(
    (summary, attempt) => ({
      attempts: summary.attempts + 1,
      correct: summary.correct + Number(attempt.status === 'correct'),
      best: Math.max(summary.best, attempt.score),
      last: attempt.status,
      mistakes: summary.mistakes + Number(attempt.status === 'wrong') + attempt.blocked,
    }),
    { attempts: 0, correct: 0, best: 0, last: null, mistakes: 0 },
  );
}

export interface WrongReview {
  lessonId: string;
  lessonVersion: string;
  wrongAttempts: number;
  lastWrongIndex: number;
}

// 현재 문제 버전에서 마지막 정답 이후 남은 오답을 모으고 연속 오답 횟수와 기록 순서로 정렬함
export function wrongReviewQueue(progress: Progress, course: Course): WrongReview[] {
  validateCourse(course);
  const versions = new Map(course.lessons.map((lesson) => [lesson.id, canonicalLesson(lesson)]));
  const pending = new Map<string, WrongReview>();
  for (const [index, attempt] of progress.attempts.entries()) {
    if (versions.get(attempt.lessonId) !== attempt.lessonVersion) continue;
    if (attempt.status === 'correct') {
      pending.delete(attempt.lessonVersion);
      continue;
    }
    const previous = pending.get(attempt.lessonVersion);
    pending.set(attempt.lessonVersion, {
      lessonId: attempt.lessonId,
      lessonVersion: attempt.lessonVersion,
      wrongAttempts: (previous?.wrongAttempts ?? 0) + 1,
      lastWrongIndex: index,
    });
  }
  return [...pending.values()].sort(
    (a, b) => b.wrongAttempts - a.wrongAttempts || a.lastWrongIndex - b.lastWrongIndex,
  );
}

export function recommend(progress: Progress, course: Course, currentLessonId: string): string {
  validateCourse(course);
  const lessons = course.lessons;
  const versions = new Map(lessons.map((lesson) => [lesson.id, canonicalLesson(lesson)]));
  const matching = progress.attempts.filter(
    (attempt) => versions.get(attempt.lessonId) === attempt.lessonVersion,
  );
  const counts = new Map(lessons.map((lesson) => [lesson.id, 0]));
  for (const attempt of matching) counts.set(attempt.lessonId, counts.get(attempt.lessonId)! + 1);
  const current = lessons.find((lesson) => lesson.id === currentLessonId);
  if (!current) return (lessons.find((lesson) => counts.get(lesson.id) === 0) ?? lessons[0]).id;
  const others = lessons.filter((lesson) => lesson.id !== current.id);
  if (!others.length) return current.id;
  const last = matching.filter((attempt) => attempt.lessonId === current.id).at(-1);
  const mastered = last && last.status === 'correct' && last.hints === 0 && last.blocked === 0;
  const adjustment = last?.status === 'wrong' ? -1 : mastered ? 1 : 0;
  const target = Math.min(5, Math.max(1, current.level + adjustment));
  const unseen = others.filter((lesson) => counts.get(lesson.id) === 0);
  const unseenOtherSubjects = unseen.filter((lesson) => lesson.subject !== current.subject);
  const subjects = new Map(lessons.map((lesson) => [lesson.id, lesson.subject]));
  const recent = matching.slice(-3);
  const prioritizeExposure =
    recent.length === 3 && recent.every((attempt) => subjects.get(attempt.lessonId) === current.subject);
  const pool =
    prioritizeExposure && unseenOtherSubjects.length ? unseenOtherSubjects : unseen.length ? unseen : others;
  const order = new Map(lessons.map((lesson, index) => [lesson.id, index]));
  return [...pool].sort(
    (a, b) =>
      Number(a.subject !== current.subject) - Number(b.subject !== current.subject) ||
      Math.abs(a.level - target) - Math.abs(b.level - target) ||
      counts.get(a.id)! - counts.get(b.id)! ||
      order.get(a.id)! - order.get(b.id)!,
  )[0].id;
}
