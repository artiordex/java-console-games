// 파일명: course.test.mjs
// 경로: tests/course.test.mjs
// 목적: 학습 문제와 진도, 관찰, 추천 규칙의 일관성을 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCourse,
  makeRequest,
  parseReplay,
  lessonVersion,
  newProgress,
  record,
  stats,
  recommend,
  wrongReviewQueue,
  validateProgress,
  MAX_ATTEMPTS,
} from '../target/ts/studio/course.js';

const quiz = {
  id: 'logic-1',
  subject: 'logic',
  level: 2,
  seed: 42,
  title: '순서 찾기',
  prompt: '다음 수를 선택하세요.',
  kind: 'quiz',
  choices: ['3', '4', '5'],
  correct: 1,
  grid: [],
  hints: ['숫자의 차이를 보세요.', '차이는 1입니다.'],
  explanation: '1씩 증가합니다.',
  feedback: ['한 번 더 살펴보세요.', '정답입니다.', '1만 증가합니다.'],
};
const grid = {
  ...quiz,
  id: 'grid-1',
  kind: 'grid',
  choices: [],
  correct: 0,
  grid: ['S..', '##.', '..G'],
  feedback: [],
};
const trialQuiz = {
  ...quiz,
  id: 'trial-1',
  trials: [
    { label: '조건 A', result: '기록 3' },
    { label: '조건 B', result: '기록 4' },
    { label: '조건 C', result: '기록 5' },
  ],
};
const course = { version: 'course-v1', title: '테스트 코스', lessons: [quiz, grid] };

function replay(lesson, choices, overrides = {}) {
  const initial = {
    status: 'active',
    x: 0,
    y: 0,
    hints: 0,
    moves: 0,
    blocked: 0,
    optimal: 0,
    remaining: 0,
    next: '',
    score: 0,
  };
  const final = {
    ...initial,
    status: 'correct',
    hints: choices.filter((choice) => choice === 'hint').length,
    score: 100,
    ...overrides,
  };
  return {
    rules: 'learning-v1',
    strict: true,
    seed: lesson.seed,
    initial,
    ticks: choices.map((choice, index) => ({
      tick: index + 1,
      choice,
      state: index === choices.length - 1 ? final : initial,
    })),
    finalState: choices.length ? final : initial,
  };
}

test('checks WASM fields, input order and final state before rendering a replay', () => {
  const request = makeRequest(quiz, ['hint', '1']);
  const expected = replay(quiz, request.choices, { score: 85 });
  const parse = (value) => parseReplay(request, JSON.stringify(value));
  assert.deepEqual(parse(expected), expected);
  for (const mutate of [
    (r) => r.seed++,
    (r) => (r.strict = false),
    (r) => r.ticks.pop(),
    (r) => (r.ticks[0].choice = '2'),
    (r) => (r.ticks[0].tick = 0),
    (r) => (r.ticks[0].state.next = 'invalid'),
    (r) => (r.finalState = { ...r.finalState, score: 55 }),
    (r) => (r.finalState.observed = [6]),
    (r) => (r.initial.x = '0'),
  ]) {
    const value = structuredClone(expected);
    mutate(value);
    assert.throws(() => parse(value));
  }
});

test('validates the exact course schema and quiz choices', () => {
  assert.equal(validateCourse(course), course);
  for (const modified of [
    { ...course, version: 'unknown' },
    { ...course, extra: true },
    { ...course, lessons: [] },
    { ...course, lessons: [quiz, quiz] },
    { ...course, lessons: [null] },
  ])
    assert.throws(() => validateCourse(modified));
  for (const modified of [
    { id: '../quiz' },
    { id: 'quiz\n' },
    { subject: 'unknown' },
    { level: 6 },
    { seed: 4294967296 },
    { prompt: ' ' },
    { title: '\ud800' },
    { correct: -1 },
    { choices: ['same', ' same ', '5'] },
    { choices: ['3', '4', 'x'.repeat(385)] },
    { choices: ['3'] },
    { feedback: [] },
    { hints: ['one'] },
    { grid: ['S.G'] },
    { extra: 'unexpected' },
  ])
    assert.throws(() => validateCourse({ ...course, lessons: [{ ...quiz, ...modified }] }));
  assert.doesNotThrow(() =>
    validateCourse({ ...course, lessons: [{ ...quiz, level: 5, seed: 4294967295 }] }),
  );
});

test('matches Rust Unicode whitespace handling for quiz choices', () => {
  for (const choices of [
    ['\u0085', '4', '5'],
    ['3\u0085', '3', '5'],
    ['\u0085  \t', '4', '5'],
    ['3\u00a0', '3', '5'],
    ['\u2003', '4', '5'],
  ])
    assert.throws(() => validateCourse({ ...course, lessons: [{ ...quiz, choices }] }));
  assert.doesNotThrow(() =>
    validateCourse({ ...course, lessons: [{ ...quiz, choices: ['3\uFEFF', '3', '5'] }] }),
  );
});

test('validates optional observation trials and includes their content in canonical versions', () => {
  assert.equal(validateCourse({ ...course, lessons: [trialQuiz] }).lessons[0], trialQuiz);
  for (const trials of [
    [],
    undefined,
    null,
    {},
    Array(7).fill({ label: 'A', result: '1' }),
    [{ label: 'A', result: '1', extra: true }],
    [{ label: 'A' }],
    [{ label: ' ', result: '1' }],
    [{ label: '\u0085', result: '1' }],
    [{ label: 'A', result: '' }],
    [
      { label: 'A', result: '1' },
      { label: 'A\u0085', result: '2' },
    ],
    [{ label: '한'.repeat(86), result: '1' }],
    [{ label: 'A', result: '한'.repeat(342) }],
  ])
    assert.throws(() => validateCourse({ ...course, lessons: [{ ...trialQuiz, trials }] }));
  assert.throws(() => validateCourse({ ...course, lessons: [{ ...trialQuiz, extra: 1 }] }));
  assert.throws(() => validateCourse({ ...course, lessons: [{ ...grid, trials: trialQuiz.trials }] }));
  assert.doesNotThrow(() =>
    validateCourse({
      ...course,
      lessons: [
        {
          ...trialQuiz,
          trials: [{ label: 'A'.repeat(256), result: 'B'.repeat(1024) }],
        },
      ],
    }),
  );
  const reversed = { ...trialQuiz, trials: trialQuiz.trials.map(({ label, result }) => ({ result, label })) };
  assert.equal(lessonVersion(trialQuiz), lessonVersion(reversed));
  assert.notEqual(
    lessonVersion(trialQuiz),
    lessonVersion({ ...trialQuiz, trials: [...trialQuiz.trials].reverse() }),
  );
  assert.notEqual(
    lessonVersion(trialQuiz),
    lessonVersion({
      ...trialQuiz,
      trials: [{ label: '조건 A', result: '변경된 결과' }, ...trialQuiz.trials.slice(1)],
    }),
  );
});

test('sends observation counts only and requires unique valid observations before answering', () => {
  const actions = ['try:2', 'hint', 'try:0', '1'];
  const request = makeRequest(trialQuiz, actions);
  assert.deepEqual(request.params, {
    kind: 'quiz',
    level: 2,
    choices: ['3', '4', '5'],
    correct: 1,
    grid: [],
    trials: 3,
  });
  assert.deepEqual(request.choices, actions);
  assert(!Object.hasOwn(makeRequest(quiz, ['1']).params, 'trials'));
  assert(!Object.hasOwn(makeRequest(grid, []).params, 'trials'));
  for (const accepted of [[], ['hint'], ['try:0'], ['try:1', 'try:2'], ['hint', 'try:0', '0']]) {
    assert.doesNotThrow(() => makeRequest(trialQuiz, accepted));
  }
  for (const rejected of [
    ['1'],
    ['hint', '1'],
    ['1', 'try:0'],
    ['try:0', 'try:0'],
    ['try:3'],
    ['try:-1'],
    ['try:6'],
    ['try:00'],
    ['try:0\n'],
    ['try:01'],
    ['try:0', '1', 'try:1'],
    ['try:0', '1', 'hint'],
    ['try:0', '1', '1'],
  ])
    assert.throws(() => makeRequest(trialQuiz, rejected));
  assert.throws(() => makeRequest(quiz, ['try:0']));
  assert.throws(() => makeRequest(grid, ['try:0']));
  const sixTrials = {
    ...trialQuiz,
    trials: Array.from({ length: 6 }, (_, i) => ({ label: String(i), result: '결과' })),
  };
  assert.doesNotThrow(() => makeRequest(sixTrials, ['try:5', '1']));
});

test('checks grid dimensions, exact markers, and reachable goal', () => {
  for (const malformed of [
    ['S.G', '...'],
    ['S..', '.', '..G'],
    ['S..', '###', '..G'],
    ['SS.', '...', '..G'],
    ['S..', '...', '...'],
    ['S?.', '...', '..G'],
    ['S.\n', '...', '..G'],
    ['S.........G', '...........', '...........'],
  ])
    assert.throws(() => validateCourse({ ...course, lessons: [{ ...grid, grid: malformed }] }));
  assert.doesNotThrow(() =>
    validateCourse({ ...course, lessons: [{ ...grid, grid: ['S..', '.#.', '..G'] }] }),
  );
});

test('builds strict typed requests with copied arrays and bounded actions', () => {
  const actions = ['hint', '1'];
  const request = makeRequest(quiz, actions);
  assert.deepEqual(request, {
    rules: 'learning-v1',
    strict: true,
    seed: 42,
    params: { kind: 'quiz', level: 2, choices: ['3', '4', '5'], correct: 1, grid: [] },
    choices: ['hint', '1'],
  });
  actions.push('0');
  request.params.choices[0] = 'changed';
  assert.deepEqual(request.choices, ['hint', '1']);
  assert.equal(quiz.choices[0], '3');
  assert.deepEqual(makeRequest(grid, ['right', 'hint', 'down']).params.grid, grid.grid);
  for (const invalid of [[1], ['3'], ['right'], ['hint', 'hint', 'hint'], Array(65).fill('1')]) {
    assert.throws(() => makeRequest(quiz, invalid));
  }
  assert.throws(() => makeRequest(grid, ['0']));
  assert.doesNotThrow(() => makeRequest(grid, Array(64).fill('right')));
});

test('records only completed runs, preserving typed actions and metrics', () => {
  const empty = newProgress();
  assert.equal(record(empty, quiz, replay(quiz, [])), empty);
  const wrong = record(empty, quiz, replay(quiz, ['0'], { status: 'wrong', score: 0 }));
  const correct = record(wrong, quiz, replay(quiz, ['hint', '1'], { score: 85 }));
  assert.deepEqual(empty.attempts, []);
  assert.equal(wrong.attempts.length, 1);
  assert.equal(correct.attempts.length, 2);
  assert.deepEqual(correct.attempts[1].choices, ['hint', '1']);
  assert.equal(correct.attempts[1].lessonVersion, lessonVersion(quiz));
  assert.deepEqual(stats(correct, quiz), { attempts: 2, correct: 1, best: 85, last: 'correct', mistakes: 1 });
  const blocked = record(
    correct,
    grid,
    replay(grid, ['down', 'hint', 'right', 'right', 'down', 'down'], {
      moves: 5,
      blocked: 1,
      score: 80,
    }),
  );
  assert.deepEqual(stats(blocked, grid), { attempts: 1, correct: 1, best: 80, last: 'correct', mistakes: 1 });
  assert.equal(validateProgress(blocked), blocked);
  assert.deepEqual(validateProgress(JSON.parse(JSON.stringify(blocked))), blocked);
  assert.throws(() => record(empty, quiz, { ...replay(quiz, ['1']), seed: 11 }));
  assert.throws(() =>
    record(empty, quiz, {
      ...replay(quiz, ['1']),
      finalState: { status: 'correct', hints: 2, moves: 0, blocked: 0, score: 50 },
    }),
  );
});

test('rejects impossible quiz results and mismatched replay metrics', () => {
  const empty = newProgress();
  const correct = record(empty, quiz, replay(quiz, ['hint', '1'], { score: 85 }));
  const attempt = correct.attempts[0];
  for (const edited of [
    { choices: ['hint'] },
    { choices: ['0'] },
    { choices: ['1', 'hint'] },
    { choices: ['1', '1'] },
    { hints: 0 },
    { moves: 1 },
    { blocked: 1 },
    { score: 100 },
    { score: 4294967295 },
    { status: 'wrong', score: 0 },
  ]) {
    assert.throws(() => validateProgress({ ...correct, attempts: [{ ...attempt, ...edited }] }));
  }
  assert.equal(record(empty, quiz, replay(quiz, ['hint'], { status: 'active', score: 0 })), empty);
  assert.throws(() => record(empty, quiz, replay(quiz, ['hint'], { status: 'correct', score: 85 })));
  assert.throws(() => record(empty, { ...quiz, correct: 0 }, replay(quiz, ['1'])));
  assert.throws(() => record(empty, quiz, replay(quiz, ['hint', '1'], { score: 100 })));
});

test('records trial quizzes without adding progress fields and verifies observation order', () => {
  const empty = newProgress();
  const choices = ['try:2', 'hint', 'try:0', '1'];
  const data = replay(trialQuiz, choices, { observed: [2, 0], score: 85 });
  const progress = record(empty, trialQuiz, data);
  assert.deepEqual(progress.attempts[0], {
    lessonId: trialQuiz.id,
    lessonVersion: lessonVersion(trialQuiz),
    choices,
    status: 'correct',
    hints: 1,
    moves: 0,
    blocked: 0,
    score: 85,
  });
  assert.equal(validateProgress(progress), progress);
  assert.equal(
    record(
      empty,
      trialQuiz,
      replay(trialQuiz, ['try:1'], {
        status: 'active',
        observed: [1],
        score: 0,
      }),
    ),
    empty,
  );
  const wrong = record(
    empty,
    trialQuiz,
    replay(trialQuiz, ['try:0', '2'], {
      status: 'wrong',
      observed: [0],
      score: 0,
    }),
  );
  assert.equal(wrong.attempts[0].score, 0);
  const noHints = record(
    empty,
    trialQuiz,
    replay(trialQuiz, ['try:0', 'try:1', 'try:2', '1'], {
      observed: [0, 1, 2],
    }),
  );
  assert.equal(noHints.attempts[0].score, 100);
  for (const observed of [undefined, [], [0, 2], [2], [2, 0, 1], ['2', 0], null]) {
    assert.throws(() => record(empty, trialQuiz, replay(trialQuiz, choices, { observed, score: 85 })));
  }
  assert.throws(() =>
    record(empty, trialQuiz, {
      ...data,
      finalState: { ...data.finalState, observed: [0, 2] },
    }),
  );
  assert.throws(() => record(empty, trialQuiz, replay(trialQuiz, ['1'], { observed: [] })));
  assert.throws(() => record(empty, quiz, replay(quiz, ['1'], { observed: [0] })));
  for (const changed of [
    { choices: ['hint', '1'] },
    { choices: ['try:2', 'try:2', 'hint', '1'] },
    { choices: ['try:2', 'hint'] },
    { moves: 2 },
    { score: 55 },
    { observed: [2, 0] },
  ]) {
    assert.throws(() =>
      validateProgress({ ...progress, attempts: [{ ...progress.attempts[0], ...changed }] }),
    );
  }
  const edited = {
    ...trialQuiz,
    trials: [{ label: '조건 A', result: '새 결과' }, ...trialQuiz.trials.slice(1)],
  };
  assert.equal(stats(progress, edited).attempts, 0);
});

test('checks grid progress against action counts, optimal length and scoring bounds', () => {
  const empty = newProgress();
  const path = ['right', 'right', 'down', 'down'];
  const completed = record(
    empty,
    grid,
    replay(grid, ['down', 'hint', ...path], { moves: 5, blocked: 1, score: 80 }),
  );
  const attempt = completed.attempts[0];
  for (const edited of [
    { choices: ['down', 'hint'] },
    { choices: ['down', ...path, 'hint'] },
    { moves: 4 },
    { moves: 65 },
    { blocked: 6 },
    { hints: 0 },
    { blocked: 2 },
    { blocked: 0 },
    { status: 'wrong', score: 0 },
    { score: 79 },
    { score: 101 },
  ]) {
    assert.throws(() => validateProgress({ ...completed, attempts: [{ ...attempt, ...edited }] }));
  }
  const detour = record(empty, grid, replay(grid, ['right', 'left', ...path], { moves: 6, score: 96 }));
  assert.doesNotThrow(() => validateProgress(detour));
  const saturated = record(
    empty,
    grid,
    replay(grid, [...Array(20).fill('down'), ...path], {
      moves: 24,
      blocked: 20,
      score: 0,
    }),
  );
  assert.doesNotThrow(() => validateProgress(saturated));
  assert.equal(
    record(
      empty,
      grid,
      replay(grid, ['down'], {
        status: 'active',
        moves: 1,
        blocked: 1,
        score: 0,
      }),
    ),
    empty,
  );
  assert.throws(() => record(empty, grid, replay(grid, path, { moves: 4, score: 99 })));
  assert.throws(() => record(empty, grid, replay(grid, ['right', 'right'], { moves: 2, score: 100 })));
});

test('uses canonical content versions and ignores obsolete attempt statistics', () => {
  const progress = record(newProgress(), quiz, replay(quiz, ['1']));
  const reordered = Object.fromEntries(Object.entries(quiz).reverse());
  assert.equal(lessonVersion(quiz), lessonVersion(reordered));
  assert.equal(stats(progress, reordered).correct, 1);
  for (const changed of [{ title: '새 제목' }, { correct: 2 }, { seed: 0 }, { explanation: '새 해설' }]) {
    const edited = { ...quiz, ...changed };
    assert.notEqual(lessonVersion(quiz), lessonVersion(edited));
    assert.deepEqual(stats(progress, edited), { attempts: 0, correct: 0, best: 0, last: null, mistakes: 0 });
  }
});

test('prioritizes unanswered mistakes by count and then by earlier record', () => {
  const a = quiz;
  const b = { ...quiz, id: 'quiz-b' };
  const c = trialQuiz;
  const d = { ...quiz, id: 'quiz-d' };
  const plan = { ...course, lessons: [d, a, b, c, grid] };
  let progress = newProgress();
  assert.deepEqual(wrongReviewQueue(progress, plan), []);
  const addWrong = (lesson, actions = ['0']) => {
    const observed = lesson.trials ? { observed: [0] } : {};
    progress = record(progress, lesson, replay(lesson, actions, { status: 'wrong', score: 0, ...observed }));
  };
  addWrong(a);
  addWrong(b);
  addWrong(c, ['try:0', '2']);
  addWrong(b);
  addWrong(d);
  addWrong(d);
  const before = structuredClone(progress);
  const queue = wrongReviewQueue(progress, plan);
  assert.deepEqual(queue.map(({ lessonId, wrongAttempts, lastWrongIndex }) =>
    [lessonId, wrongAttempts, lastWrongIndex]), [
    [b.id, 2, 3],
    [d.id, 2, 5],
    [a.id, 1, 0],
    [c.id, 1, 2],
  ]);
  assert.equal(queue[0].lessonVersion, lessonVersion(b));
  assert.deepEqual(progress, before);
  assert.deepEqual(wrongReviewQueue(validateProgress(JSON.parse(JSON.stringify(progress))), plan), queue);
  assert.deepEqual(wrongReviewQueue(progress, { ...plan, lessons: [...plan.lessons].reverse() }), queue);

  // 정답이 나오면 해당 버전의 오답을 모두 해결한 것으로 처리하고 새 오답부터 다시 집계함
  progress = record(progress, b, replay(b, ['hint', '1'], { score: 85 }));
  assert.deepEqual(wrongReviewQueue(progress, plan).map((item) => item.lessonId), [d.id, a.id, c.id]);
  addWrong(b);
  assert.deepEqual(wrongReviewQueue(progress, plan).map((item) => [item.lessonId, item.wrongAttempts]), [
    [d.id, 2], [a.id, 1], [c.id, 1], [b.id, 1],
  ]);
  assert.equal(stats(progress, b).mistakes, 3);
});

test('keeps the wrong review list scoped to current, retained lesson versions', () => {
  const removed = { ...quiz, id: 'removed' };
  const revised = { ...quiz, prompt: '수정한 질문' };
  let progress = record(newProgress(), quiz, replay(quiz, ['0'], { status: 'wrong', score: 0 }));
  progress = record(progress, removed, replay(removed, ['0'], { status: 'wrong', score: 0 }));
  progress = record(progress, grid, replay(grid, ['down', 'right', 'right', 'down', 'down'], {
    moves: 5, blocked: 1, score: 95,
  }));
  const plan = { ...course, lessons: [revised, grid] };
  assert.deepEqual(wrongReviewQueue(progress, plan), []);
  progress = record(progress, revised, replay(revised, ['0'], { status: 'wrong', score: 0 }));
  assert.deepEqual(wrongReviewQueue(progress, plan).map(({ lessonVersion, wrongAttempts }) =>
    [lessonVersion, wrongAttempts]), [[lessonVersion(revised), 1]]);
  progress = record(progress, revised, replay(revised, ['1']));
  assert.deepEqual(wrongReviewQueue(progress, plan), []);
  // 이전 문제 버전의 성공으로 현재 버전의 오답을 제거하지 않음
  progress = record(progress, revised, replay(revised, ['0'], { status: 'wrong', score: 0 }));
  progress = record(progress, quiz, replay(quiz, ['1']));
  assert.equal(wrongReviewQueue(progress, plan).length, 1);
  const last = progress.attempts.at(-1);
  const rolled = { version: 'progress-v1', attempts: Array(MAX_ATTEMPTS).fill(last) };
  assert.deepEqual(wrongReviewQueue(validateProgress(rolled), plan), []);
});

test('rejects corrupt progress and retains the most recent bounded history', () => {
  const progress = record(newProgress(), quiz, replay(quiz, ['1']));
  for (const edited of [
    { lessonId: 'unknown' },
    { lessonVersion: '{}' },
    { lessonVersion: 'broken' },
    { choices: [1] },
    { status: 'active' },
    { hints: 3 },
    { score: -1 },
    { extra: 'field' },
  ])
    assert.throws(() =>
      validateProgress({ ...progress, attempts: [{ ...progress.attempts[0], ...edited }] }),
    );
  assert.throws(() => validateProgress({ ...progress, version: 'unknown' }));
  assert.throws(() =>
    validateProgress({ ...progress, attempts: Array(MAX_ATTEMPTS + 1).fill(progress.attempts[0]) }),
  );
  const full = { ...progress, attempts: Array(MAX_ATTEMPTS).fill(progress.attempts[0]) };
  const updated = record(full, quiz, replay(quiz, ['0'], { status: 'wrong', score: 0 }));
  assert.equal(updated.attempts.length, MAX_ATTEMPTS);
  assert.equal(updated.attempts.at(-1).status, 'wrong');
  assert.equal(full.attempts.at(-1).status, 'correct');
});

test('recommends adjacent levels by mastery and ensures subject exposure', () => {
  const lower = { ...quiz, id: 'lower', level: 1 };
  const same = { ...quiz, id: 'same' };
  const higher = { ...quiz, id: 'higher', level: 3 };
  const other = { ...quiz, id: 'other', subject: 'math' };
  const plan = { ...course, lessons: [quiz, lower, same, higher, other] };
  const mastered = record(newProgress(), quiz, replay(quiz, ['1']));
  const wrong = record(newProgress(), quiz, replay(quiz, ['0'], { status: 'wrong', score: 0 }));
  const hinted = record(newProgress(), quiz, replay(quiz, ['hint', '1'], { score: 85 }));
  assert.equal(recommend(mastered, plan, quiz.id), higher.id);
  assert.equal(recommend(wrong, plan, quiz.id), lower.id);
  assert.equal(recommend(hinted, plan, quiz.id), same.id);
  const three = record(record(mastered, lower, replay(lower, ['1'])), same, replay(same, ['1']));
  assert.equal(recommend(three, plan, same.id), other.id);
  assert.equal(recommend(three, plan, same.id), recommend(three, plan, same.id));
  assert.equal(recommend(newProgress(), plan, 'unknown'), quiz.id);
  assert.equal(recommend(newProgress(), { ...plan, lessons: [quiz] }, quiz.id), quiz.id);
});
