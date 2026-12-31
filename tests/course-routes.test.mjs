// 파일명: course-routes.test.mjs
// 경로: tests/course-routes.test.mjs
// 목적: 레슨 분기 검증, 편집, 삭제와 기존 학습·진도 호환성을 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCourse,
  routeFor,
  setRoute,
  removeLesson,
  lessonVersion,
  makeRequest,
  newProgress,
  record,
  validateProgress,
  stats,
  recommend,
  wrongReviewQueue,
} from '../target/ts/studio/course.js';

const quizA = {
  id: 'quiz-a',
  subject: 'logic',
  level: 2,
  seed: 3,
  title: '수를 비교하세요',
  prompt: '큰 수를 고르세요.',
  kind: 'quiz',
  choices: ['1', '2'],
  correct: 1,
  grid: [],
  hints: ['두 수를 보세요.', '2를 보세요.'],
  explanation: '2가 1보다 큽니다.',
  feedback: ['다시 비교하세요.', '정답입니다.'],
};
const quizB = { ...quizA, id: 'quiz-b', title: '두 번째 문제' };
const grid = {
  ...quizA,
  id: 'grid-c',
  kind: 'grid',
  choices: [],
  correct: 0,
  grid: ['S..', '.#.', '..G'],
  feedback: [],
};
const quizD = { ...quizA, id: 'quiz-d', title: '마지막 문제' };
const base = { version: 'course-v1', title: '분기 코스', lessons: [quizA, quizB, grid, quizD] };
const route = (from, when, to) => ({ from, when, to });
const version2 = (routes, lessons = base.lessons) => ({ version: 'course-v2', title: base.title, lessons, routes });

test('accepts both course versions and keeps missing, end and retry distinct', () => {
  assert.equal(validateCourse(base), base);
  assert.equal(routeFor(base, quizA.id, 'correct'), undefined);
  const routed = version2([
    route(quizA.id, 'correct', quizB.id),
    route(quizA.id, 'wrong', quizA.id),
    route(grid.id, 'correct', null),
  ]);
  assert.equal(validateCourse(routed), routed);
  assert.equal(routeFor(routed, quizA.id, 'correct'), quizB.id);
  assert.equal(routeFor(routed, quizA.id, 'wrong'), quizA.id);
  assert.equal(routeFor(routed, grid.id, 'correct'), null);
  assert.equal(routeFor(routed, quizB.id, 'correct'), undefined);
  assert.equal(routeFor(routed, 'missing', 'wrong'), undefined);
  const empty = version2([]);
  assert.equal(validateCourse(empty), empty);
  assert.equal(routeFor(empty, quizA.id, 'wrong'), undefined);
});

test('rejects invalid versions, fields, references, duplicates and grid wrong routes', () => {
  const valid = route(quizA.id, 'correct', quizB.id);
  for (const invalid of [
    { ...base, routes: [] },
    { ...base, version: 'course-v2' },
    { ...version2([valid]), version: 'course-v3' },
    { ...version2([valid]), extra: true },
    version2(null),
    version2({}),
    version2([null]),
    version2([[quizA.id, 'correct', quizB.id]]),
    version2([{ ...valid, extra: 0 }]),
    version2([{ from: quizA.id, when: 'correct' }]),
    version2([route(quizA.id, 'correct', undefined)]),
    version2([route('missing', 'correct', quizA.id)]),
    version2([route(42, 'correct', quizA.id)]),
    version2([route('../quiz-a', 'correct', quizA.id)]),
    version2([route(quizA.id, 'done', quizB.id)]),
    version2([route(quizA.id, 'correct', 'missing')]),
    version2([route(quizA.id, 'correct', 42)]),
    version2([route(quizA.id, 'correct', '')]),
    version2([valid, { ...valid }]),
    version2([valid, route(quizA.id, 'correct', null)]),
    version2([route(grid.id, 'wrong', null)]),
    version2([route(grid.id, 'wrong', quizA.id)]),
    version2([valid], [quizA]),
    version2([], [quizA, quizA]),
  ]) {
    assert.throws(() => validateCourse(invalid), JSON.stringify(invalid));
  }
});

test('sets, replaces and clears routes without mutating either course version', () => {
  const original = Object.freeze({ ...base, lessons: Object.freeze([...base.lessons]) });
  const first = setRoute(original, quizA.id, 'correct', quizB.id);
  assert.equal(first.version, 'course-v2');
  assert.equal(routeFor(first, quizA.id, 'correct'), quizB.id);
  assert.equal(original.version, 'course-v1');
  assert.equal(Object.hasOwn(original, 'routes'), false);
  assert.equal(validateCourse(first), first);
  assert.equal(first.lessons, original.lessons);

  const second = setRoute(first, quizA.id, 'wrong', null);
  Object.freeze(second.routes[0]);
  Object.freeze(second.routes[1]);
  Object.freeze(second.routes);
  Object.freeze(second);
  const replaced = setRoute(second, quizA.id, 'correct', quizA.id);
  assert.deepEqual(replaced.routes, [
    route(quizA.id, 'correct', quizA.id),
    route(quizA.id, 'wrong', null),
  ]);
  assert.equal(routeFor(second, quizA.id, 'correct'), quizB.id);
  const one = setRoute(replaced, quizA.id, 'correct', undefined);
  assert.equal(one.version, 'course-v2');
  assert.deepEqual(one.routes, [route(quizA.id, 'wrong', null)]);
  const cleared = setRoute(one, quizA.id, 'wrong', undefined);
  assert.deepEqual(cleared, base);
  assert.equal(Object.hasOwn(cleared, 'routes'), false);
  assert.deepEqual(setRoute(base, quizA.id, 'wrong', undefined), base);
  assert.deepEqual(setRoute(replaced, quizB.id, 'correct', undefined), replaced);
  assert.equal(validateCourse(cleared), cleared);
  for (const args of [
    ['missing', 'correct', null],
    ['missing', 'correct', undefined],
    [quizA.id, 'other', null],
    [quizA.id, 'correct', 'missing'],
    [grid.id, 'wrong', null],
  ]) {
    assert.throws(() => setRoute(base, ...args));
  }
});

test('references survive lesson reordering and cleanup follows IDs in both directions', () => {
  const routed = version2([
    route(quizA.id, 'correct', quizB.id),
    route(quizA.id, 'wrong', null),
    route(quizB.id, 'correct', grid.id),
    route(grid.id, 'correct', quizA.id),
    route(quizD.id, 'correct', grid.id),
    route(quizD.id, 'wrong', quizD.id),
  ]);
  const reordered = { ...routed, lessons: [...routed.lessons].reverse() };
  assert.equal(validateCourse(reordered), reordered);
  assert.equal(routeFor(reordered, quizA.id, 'correct'), quizB.id);
  assert.equal(routeFor(reordered, quizD.id, 'wrong'), quizD.id);

  const deletedMiddle = removeLesson(routed, quizB.id);
  assert.deepEqual(deletedMiddle.lessons.map((lesson) => lesson.id), [quizA.id, grid.id, quizD.id]);
  assert.deepEqual(deletedMiddle.routes, [
    route(quizA.id, 'wrong', null),
    route(grid.id, 'correct', quizA.id),
    route(quizD.id, 'correct', grid.id),
    route(quizD.id, 'wrong', quizD.id),
  ]);
  assert.equal(routeFor(deletedMiddle, quizA.id, 'correct'), undefined);
  assert.equal(routeFor(deletedMiddle, quizA.id, 'wrong'), null);

  const deletedFirst = removeLesson(deletedMiddle, quizA.id);
  assert.deepEqual(deletedFirst.lessons.map((lesson) => lesson.id), [grid.id, quizD.id]);
  assert.deepEqual(deletedFirst.routes, [
    route(quizD.id, 'correct', grid.id),
    route(quizD.id, 'wrong', quizD.id),
  ]);
  const deletedLast = removeLesson(deletedFirst, quizD.id);
  assert.equal(deletedLast.version, 'course-v1');
  assert.deepEqual(deletedLast.lessons, [grid]);
  assert.equal(Object.hasOwn(deletedLast, 'routes'), false);
  assert.equal(validateCourse(deletedLast), deletedLast);
  assert.throws(() => removeLesson(deletedLast, grid.id));
  assert.throws(() => removeLesson(base, 'missing'));
  assert.deepEqual(removeLesson(base, quizA.id).lessons, [quizB, grid, quizD]);
  assert.equal(routed.lessons.length, 4);
  assert.equal(routed.routes.length, 6);
});

test('routing leaves learning request, progress, statistics and automatic recommendation compatible', () => {
  const routed = setRoute(base, quizA.id, 'wrong', quizA.id);
  const lesson = routed.lessons[0];
  assert.equal(lessonVersion(lesson), lessonVersion(quizA));
  assert.deepEqual(makeRequest(lesson, ['0']), makeRequest(quizA, ['0']));

  const initial = {
    status: 'active', x: -1, y: -1, hints: 0, moves: 0, blocked: 0,
    optimal: 0, remaining: 0, next: '', score: 0,
  };
  const finalState = { ...initial, status: 'wrong' };
  const replay = {
    rules: 'learning-v1', strict: true, seed: quizA.seed, initial,
    ticks: [{ tick: 1, choice: '0', state: finalState }], finalState,
  };
  const previousProgress = record(newProgress(), quizA, replay);
  const routedProgress = record(newProgress(), lesson, replay);
  assert.deepEqual(routedProgress, previousProgress);
  assert.equal(validateProgress(previousProgress), previousProgress);
  assert.deepEqual(stats(routedProgress, lesson), stats(previousProgress, quizA));
  assert.deepEqual(wrongReviewQueue(previousProgress, routed), wrongReviewQueue(previousProgress, base));
  assert.equal(recommend(previousProgress, routed, quizA.id), recommend(previousProgress, base, quizA.id));
});
