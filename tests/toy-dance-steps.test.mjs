// 화살표 춤의 고정 간격, 경계, 검증과 replay 동등성을 확인함.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const {
  apply, danceFrom, danceAt, initial, replay, TICK_MS,
  MIN_X, MAX_X, MIN_Y, MAX_Y,
} = await toy('model');
const { STEP_LIMIT, stepDance, previewDanceStep } = await toy('dance-steps');

const origin = { x: 530, y: 445 };

function record(points) {
  return points.map((point, index) => ({ ...point, ms: index * 320 }));
}

test('한 칸은 80이고 한 단계는 320ms 고정 틱으로 danceFrom과 같은 프레임을 만든다', () => {
  assert.equal(STEP_LIMIT, 16);
  assert.equal(TICK_MS, 40);
  const result = stepDance(origin, ['right', 'down', 'left', 'up']);
  assert.deepEqual(result.points, [
    origin,
    { x: 610, y: 445 },
    { x: 610, y: 525 },
    { x: 530, y: 525 },
    origin,
  ]);
  assert.equal(result.frames.length, 1 + 4 * (320 / TICK_MS));
  assert.deepEqual(result.frames, danceFrom(record(result.points)));
  const saved = replay([
    { type: 'move', position: origin },
    { type: 'teach', dance: result.frames },
  ]);
  assert.deepEqual(saved.position, origin);
  assert.deepEqual(saved.dance, result.frames);
  assert.deepEqual(apply(initial(), { type: 'teach', dance: result.frames }).dance, result.frames);
});

test('입력이 없으면 시작점과 중립 프레임 하나만 돌려준다', () => {
  const result = stepDance(origin, []);
  assert.deepEqual(result.points, [origin]);
  assert.deepEqual(result.frames, [{ x: 0, y: 0, angle: 0 }]);
});

test('벽에서 같은 자리를 가리켜도 각각 한 걸음으로 보존한다', () => {
  const result = stepDance({ x: MAX_X, y: MIN_Y }, ['right', 'right', 'up', 'up']);
  assert.deepEqual(result.points, [
    { x: MAX_X, y: MIN_Y },
    { x: MAX_X, y: MIN_Y },
    { x: MAX_X, y: MIN_Y },
    { x: MAX_X, y: MIN_Y },
    { x: MAX_X, y: MIN_Y },
  ]);
  assert.equal(result.frames.length, 1 + 4 * (320 / TICK_MS));
  assert.ok(result.frames.every(frame => frame.x === 0 && frame.y === 0));
});

test('시작점과 모든 이동을 방 안 범위에 가두고 왕복 16단계도 재현한다', () => {
  const clamped = stepDance({ x: MAX_X + 500, y: MIN_Y - 30 }, ['right', 'down']);
  assert.deepEqual(clamped.points, [
    { x: MAX_X, y: MIN_Y },
    { x: MAX_X, y: MIN_Y },
    { x: MAX_X, y: MIN_Y + 80 },
  ]);

  const moves = Array.from({ length: STEP_LIMIT / 2 }, () => ['right', 'left']).flat();
  const roundTrip = stepDance(origin, moves);
  assert.equal(roundTrip.points.length, STEP_LIMIT + 1);
  assert.deepEqual(roundTrip.points.at(-1), origin);
  assert.equal(roundTrip.frames.length, 1 + STEP_LIMIT * (320 / TICK_MS));
  assert.deepEqual(roundTrip.frames, danceFrom(record(roundTrip.points)));
  for (const point of roundTrip.points) {
    assert.ok(point.x >= MIN_X && point.x <= MAX_X);
    assert.ok(point.y >= MIN_Y && point.y <= MAX_Y);
  }
  for (let tick = 0; tick < roundTrip.frames.length; tick++) {
    const frame = danceAt(roundTrip.frames, origin, tick);
    assert.ok(frame.x >= MIN_X && frame.x <= MAX_X);
    assert.ok(frame.y >= MIN_Y && frame.y <= MAX_Y);
  }
});

test('잘못된 친구 위치, 빈 슬롯, 알 수 없는 화살표와 16단계 초과는 거부한다', () => {
  for (const bad of [null, undefined, ['north'], ['left', 'diagonal'], Array(1), Array(STEP_LIMIT + 1).fill('up')]) {
    assert.throws(() => stepDance(origin, bad));
  }
  const extra = ['right'];
  extra.note = true;
  assert.throws(() => stepDance(origin, extra));
  for (const bad of [
    { x: NaN, y: 300 },
    { x: 400, y: Infinity },
    { x: 400, y: 300, z: 1 },
  ]) assert.throws(() => stepDance(bad, []));
});

test('가운데 화살표 한 칸만 바꾸고 남은 순서를 같은 규칙으로 다시 계산한다', () => {
  const input = ['right', 'down', 'left', 'up'];
  const before = [...input];
  const preview = previewDanceStep(origin, input, 1, 'right');

  assert.deepEqual(preview.moves, ['right', 'right', 'left', 'up']);
  assert.deepEqual(preview.points, [
    origin,
    { x: 610, y: 445 },
    { x: 690, y: 445 },
    { x: 610, y: 445 },
    { x: 610, y: 365 },
  ]);
  assert.deepEqual(preview.frames, stepDance(origin, preview.moves).frames);
  assert.notEqual(preview.moves, input);
  assert.deepEqual(input, before);
});

test('처음과 마지막 칸을 바꿔도 단계 수와 원래 자리의 나머지 명령이 유지된다', () => {
  const input = Array.from({ length: STEP_LIMIT / 2 }, () => ['right', 'left']).flat();
  const first = previewDanceStep(origin, input, 0, 'up');
  assert.equal(first.moves.length, STEP_LIMIT);
  assert.equal(first.moves[0], 'up');
  assert.deepEqual(first.moves.slice(1), input.slice(1));
  assert.deepEqual(first.points, stepDance(origin, first.moves).points);
  assert.deepEqual(first.frames, stepDance(origin, first.moves).frames);

  const last = previewDanceStep(origin, input, STEP_LIMIT - 1, 'down');
  assert.equal(last.moves.length, STEP_LIMIT);
  assert.deepEqual(last.moves.slice(0, -1), input.slice(0, -1));
  assert.equal(last.moves.at(-1), 'down');
  assert.deepEqual(last.points, stepDance(origin, last.moves).points);
});

test('고친 화살표도 가장자리 고정과 동일한 고정 틱 replay 규칙을 따른다', () => {
  const input = ['right', 'down', 'left'];
  const preview = previewDanceStep({ x: MAX_X, y: MAX_Y }, input, 1, 'right');
  assert.deepEqual(preview.moves, ['right', 'right', 'left']);
  assert.deepEqual(preview.points, stepDance({ x: MAX_X, y: MAX_Y }, preview.moves).points);
  assert.deepEqual(preview.frames, stepDance({ x: MAX_X, y: MAX_Y }, preview.moves).frames);
  assert.equal(preview.frames.length, 1 + 3 * (320 / TICK_MS));
  assert.deepEqual(replay([
    { type: 'move', position: { x: MAX_X, y: MAX_Y } },
    { type: 'teach', dance: preview.frames },
  ]).dance, preview.frames);
});

test('잘못된 칸, 비어 있는 입력, 잘못된 화살표와 입력 스키마는 거부한다', () => {
  const input = ['right', 'down'];
  for (const index of [-1, 2, 0.5, NaN, Infinity, '0']) {
    assert.throws(() => previewDanceStep(origin, input, index, 'left'));
  }
  assert.throws(() => previewDanceStep(origin, [], 0, 'left'));
  for (const direction of ['north', '', null, {}, undefined]) {
    assert.throws(() => previewDanceStep(origin, input, 0, direction));
  }
  for (const bad of [null, undefined, ['up', 'north'], Array(1), Array(STEP_LIMIT + 1).fill('up')]) {
    assert.throws(() => previewDanceStep(origin, bad, 0, 'left'));
  }
  const extra = ['right'];
  extra.note = true;
  assert.throws(() => previewDanceStep(origin, extra, 0, 'left'));
  for (const badOrigin of [
    { x: NaN, y: 300 }, { x: 400, y: Infinity }, { x: 400, y: 300, z: 1 },
  ]) assert.throws(() => previewDanceStep(badOrigin, input, 0, 'left'));
});

