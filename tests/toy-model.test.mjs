// 파일명: toy-model.test.mjs
// 경로: tests/toy-model.test.mjs
// 목적: 손그림과 몸짓의 저장, 방 전환, 고정 틱 재생을 검사함
// 작성일: 2026-12-27

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apply, danceAt, danceFrom, dancePath, decode, encode, initial, replay,
  TICK_MS, MAX_DANCE_MS, MAX_DANCE_FRAMES, MAX_SAMPLES,
  MAX_STROKES, MAX_INK_POINTS, MAX_STROKE_POINTS,
  MIN_X, MAX_X, MIN_Y, MAX_Y,
} from '../target/ts/studio/toy/model.js';

const neutral = { x: 0, y: 0, angle: 0 };

function ink() {
  return [
    { color: '#ef8f2b', width: 12, points: [
      { x: 86.3, y: 130 }, { x: 207, y: 252 }, { x: 271, y: 140 },
    ] },
    { color: '#674a34', width: 8, points: [{ x: 110, y: 170 }] },
  ];
}

function samples() {
  return [
    { x: 500, y: 400, ms: 1000 },
    { x: 540, y: 360, ms: 1100 },
    { x: 540, y: 400, ms: 1130 },
  ];
}

test('한 번 펼쳐 둔 춤의 모든 좌표가 고정 틱 재생과 같다', () => {
  const frames = danceFrom([...samples(), { x: 650, y: 480, ms: 1000 + MAX_DANCE_MS }]);
  assert.equal(frames.length, MAX_DANCE_FRAMES);
  for (const origin of [{ x: 500, y: 230 }, { x: MIN_X, y: MIN_Y }, { x: MAX_X, y: MAX_Y }]) {
    const path = dancePath(frames, origin);
    assert.equal(path.length, frames.length);
    path.forEach((pose, tick) => assert.deepEqual(pose, danceAt(frames, origin, tick)));
    path[0].x += 60;
    assert.deepEqual(frames[0], neutral);
    assert.deepEqual(dancePath(frames, origin)[0], { ...origin, angle: 0 });
  }
  for (const bad of [[], [...frames, neutral], [neutral, { ...neutral, x: Infinity }], [{ ...neutral, angle: 1 }]]) {
    assert.throws(() => dancePath(bad, { x: 600, y: 300 }));
  }
  assert.throws(() => dancePath(frames, { x: 550, y: NaN }));
});

test('기본 친구와 짧은 춤을 첫 실행에서 다시 동일하게 얻음', () => {
  const before = initial();
  const after = initial();
  assert.deepEqual(before, after);
  assert.equal(before.version, 1);
  assert.equal(before.room, 'bedroom');
  assert.deepEqual(before.position, { x: 530, y: 445 });
  assert.deepEqual(before.ink, []);
  assert.deepEqual(before.dance[0], neutral);
  assert.equal(before.dance.at(-1).x, 0);
  assert.equal(before.dance.at(-1).y, 0);
  assert.ok(before.dance.some((frame) => frame.y < -50));
  before.dance[0].angle = 300;
  before.position.x = 800;
  assert.deepEqual(after, initial());
});

test('아이의 그림을 바꾸거나 두 방을 오가도 배운 몸짓을 그대로 기억함', () => {
  let state = apply(initial(), { type: 'teach', dance: danceFrom(samples()) });
  const learned = structuredClone(state.dance);
  state = apply(state, { type: 'draw', ink: ink() });
  assert.deepEqual(state.ink, ink());
  assert.deepEqual(state.dance, learned);

  state = apply(state, { type: 'move', position: { x: 850.23, y: 477.11 } });
  const garden = apply(state, { type: 'turn' });
  assert.equal(garden.room, 'garden');
  assert.deepEqual(garden.position, { x: 349.77, y: 477.11 });
  assert.deepEqual(garden.ink, state.ink);
  assert.deepEqual(garden.dance, learned);
  assert.deepEqual(apply(garden, { type: 'turn' }), state);

  const reopened = decode(encode(garden));
  assert.deepEqual(reopened, garden);
  const cleared = apply(reopened, { type: 'draw', ink: [] });
  assert.deepEqual(cleared.ink, []);
  assert.deepEqual(cleared.dance, learned);
  assert.deepEqual(cleared.position, garden.position);
});

test('수집한 시각과 입력 이벤트 간격에 대해 고정 틱 보간을 재현함', () => {
  assert.equal(TICK_MS, 40);
  const frames = danceFrom(samples());
  // 0, 40, 80, 120, 130ms의 경로. 130ms의 끝은 4번째 틱에서 보존.
  assert.equal(frames.length, 5);
  assert.deepEqual(frames.map(({ x, y }) => [x, y]), [
    [0, 0], [16, -16], [32, -32], [40, -13.33], [40, 0],
  ]);
  assert.equal(frames[0].angle, 0);
  assert.ok(frames[1].angle > 0);

  // 녹화한 날이나 녹화 시작 시각이 달라도 같은 상대 경로를 저장함.
  assert.deepEqual(danceFrom(samples().map((point) => ({ ...point, ms: point.ms + 100000 }))), frames);
  assert.deepEqual(danceFrom(samples().map((point) => ({ ...point, x: point.x + 70, y: point.y + 30 }))), frames);

  // 첫 선분에 중간 입력이 추가되어도 같은 직선 경로를 생성함.
  const dense = samples();
  dense.splice(1, 0, { x: 520, y: 380, ms: 1050 });
  assert.deepEqual(danceFrom(dense), frames);
});

test('샘플이 없거나 아주 짧아도 유효한 중립 자세와 끝점을 기억함', () => {
  assert.deepEqual(danceFrom([]), [neutral]);
  const start = { x: 500, y: 430, ms: 50 };
  assert.deepEqual(danceFrom([start]), [neutral]);
  assert.deepEqual(danceFrom([start, { ...start }]), [neutral]);

  const flick = danceFrom([start, { x: 550, y: 410, ms: 50 }]);
  assert.equal(flick.length, 2);
  assert.deepEqual(flick[0], neutral);
  assert.deepEqual(flick[1], { x: 50, y: -20, angle: 24 });
  assert.deepEqual(danceFrom([start, { x: 550, y: 410, ms: 51 }]), flick);

  const tied = danceFrom([
    start,
    { x: 550, y: 410, ms: 90 },
    { x: 510, y: 420, ms: 90 },
    { x: 520, y: 410, ms: 130 },
  ]);
  assert.equal(tied[1].x, 10);
  assert.equal(tied[1].y, -10);
  assert.deepEqual(tied.at(-1), { x: 20, y: -20, angle: 4.8 });
});

test('최대 녹화 시간과 방의 이동 범위를 고정함', () => {
  const long = danceFrom([
    { x: 200, y: 300, ms: 0 },
    { x: 1000, y: 400, ms: MAX_DANCE_MS + 2000 },
  ]);
  assert.equal(long.length, MAX_DANCE_FRAMES);
  assert.deepEqual({ x: long.at(-1).x, y: long.at(-1).y }, { x: 640, y: 80 });

  const state = apply(initial(), { type: 'move', position: { x: -100, y: 1200 } });
  assert.deepEqual(state.position, { x: MIN_X, y: MAX_Y });
  assert.deepEqual(apply(state, { type: 'turn' }).position, { x: MAX_X, y: MAX_Y });

  const across = danceFrom([
    { x: -500, y: 1000, ms: 10 },
    { x: 2000, y: -100, ms: 50 },
  ]);
  assert.deepEqual(across.at(-1), { x: MAX_X - MIN_X, y: MIN_Y - MAX_Y, angle: 24 });

  for (const position of [
    { x: MIN_X, y: MIN_Y }, { x: MAX_X, y: MAX_Y }, { x: 530, y: 445 },
  ]) {
    for (let tick = 0; tick < long.length; tick++) {
      const frame = danceAt(long, position, tick);
      assert.ok(frame.x >= MIN_X && frame.x <= MAX_X);
      assert.ok(frame.y >= MIN_Y && frame.y <= MAX_Y);
    }
  }
});

test('새 방의 현재 좌표에서 동일한 틱별 몸짓을 재생함', () => {
  const frames = danceFrom(samples());
  const origin = { x: 800, y: 400 };
  assert.deepEqual(danceAt(frames, origin, -1), { ...origin, angle: 0 });
  assert.deepEqual(danceAt(frames, origin, 0), { ...origin, angle: 0 });
  assert.deepEqual(danceAt(frames, origin, 2), { x: 832, y: 368, angle: frames[2].angle });
  assert.deepEqual(danceAt(frames, origin, 10000), { x: 840, y: 400, angle: frames.at(-1).angle });
  for (const tick of [NaN, Infinity, 0.5, '2', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => danceAt(frames, origin, tick));
  }
});

test('같은 판본과 선택 순서로 리플레이하고 다른 선택 순서를 구별함', () => {
  const actions = [
    { type: 'draw', ink: ink() },
    { type: 'teach', dance: danceFrom(samples()) },
    { type: 'move', position: { x: 900, y: 444 } },
    { type: 'turn' },
  ];
  const expected = actions.reduce(apply, initial());
  assert.deepEqual(replay(actions), expected);
  for (let attempt = 0; attempt < 12; attempt++) {
    assert.equal(encode(replay(actions)), encode(expected));
    assert.deepEqual(decode(encode(replay(actions))), expected);
  }
  const reordered = [actions[0], actions[1], actions[3], actions[2]];
  assert.notDeepEqual(replay(reordered), expected);
  assert.deepEqual(replay([]), initial());
});

test('기억과 동작의 중첩 객체를 복사해 입력을 변경하지 않음', () => {
  const original = initial();
  const drawing = { type: 'draw', ink: ink() };
  const withDrawing = apply(original, drawing);
  drawing.ink[0].points[0].x = 400;
  assert.deepEqual(withDrawing.ink, ink());
  assert.deepEqual(original.ink, []);

  const moved = apply(withDrawing, { type: 'move', position: { x: 777, y: 480 } });
  moved.ink[0].points[0].x = 300;
  moved.dance[0].angle = 45;
  assert.deepEqual(withDrawing.ink, ink());
  assert.deepEqual(withDrawing.dance[0], neutral);

  const teach = { type: 'teach', dance: danceFrom(samples()) };
  const taught = apply(original, teach);
  teach.dance[1].x = -100;
  assert.deepEqual(taught.dance, danceFrom(samples()));
});

test('저장 데이터의 판본, 필드, 그림, 좌표와 몸짓 범위를 엄격히 검증함', () => {
  const good = apply(initial(), { type: 'draw', ink: ink() });
  for (const mutate of [
    (data) => { data.version = 2; },
    (data) => { data.room = 'kitchen'; },
    (data) => { data.unknown = true; },
    (data) => { delete data.position; },
    (data) => { data.position.x = MIN_X - 1; },
    (data) => { data.position.y = NaN; },
    (data) => { data.ink[0].color = 'url(javascript:alert(1))'; },
    (data) => { data.ink[0].width = 0; },
    (data) => { data.ink[0].points[0].x = 401; },
    (data) => { data.ink[0].points = []; },
    (data) => { data.ink[0].points[0].unknown = false; },
    (data) => { data.ink[1].points = new Array(1); },
    (data) => { data.dance = []; },
    (data) => { data.dance[0].angle = 90; },
    (data) => { data.dance[1].angle = 361; },
    (data) => { data.dance[1].x = MAX_X - MIN_X + 1; },
    (data) => { data.dance[1].y = MIN_Y - MAX_Y - 1; },
    (data) => { data.dance[2].angle = Infinity; },
    (data) => { delete data.dance[3]; },
  ]) {
    const bad = structuredClone(good);
    mutate(bad);
    assert.throws(() => decode(JSON.stringify(bad)));
    assert.throws(() => encode(bad));
    assert.throws(() => apply(bad, { type: 'turn' }));
  }
  for (const bad of ['{', 'null', '[]', '0', ' '.repeat(1500001)]) {
    assert.throws(() => decode(bad));
  }
  assert.equal(encode(decode(encode(good))), encode(good));
});

test('잘못된 동작, 기록 시각, 희소 배열과 계산된 필드를 거부함', () => {
  for (const action of [
    { type: 'turn', position: { x: 100, y: 100 } },
    { type: 'unknown' },
    { type: 'move', position: { x: Infinity, y: 200 } },
    { type: 'move', position: { x: '100', y: 200 } },
    { type: 'teach', dance: [] },
    { type: 'draw', ink: {} },
    { get type() { throw new Error('unexpected getter'); } },
    null,
  ]) {
    assert.throws(() => apply(initial(), action));
    assert.throws(() => replay([action]));
  }
  assert.throws(() => replay(new Array(2)));
  const start = { x: 500, y: 400, ms: 500 };
  for (const invalid of [
    [{ ...start, ms: -1 }],
    [{ ...start, ms: Infinity }],
    [{ ...start, ms: NaN }],
    [start, { ...start, ms: 499 }],
    [start, { ...start, x: NaN }],
    [Object.defineProperty({ ...start }, 'x', { get() { return 500; } })],
    Array(MAX_SAMPLES + 1).fill(start),
    [start, , start],
    [start, { ...start, angle: 0 }],
  ]) {
    assert.throws(() => danceFrom(invalid));
  }
});

test('그림과 몸짓의 최대 항목 수를 적용하면서 점 하나의 그림도 저장함', () => {
  const dot = { x: 1, y: 400 };
  const stroke = { color: '#010203', width: 40, points: [dot] };
  const valid = apply(initial(), { type: 'draw', ink: Array(MAX_STROKES).fill(stroke) });
  assert.deepEqual(decode(encode(valid)), valid);
  assert.throws(() => apply(valid, { type: 'draw', ink: Array(MAX_STROKES + 1).fill(stroke) }));
  assert.throws(() => apply(valid, {
    type: 'draw',
    ink: [{ ...stroke, points: Array(MAX_STROKE_POINTS + 1).fill(dot) }],
  }));

  const manyStrokes = Array(Math.floor(MAX_INK_POINTS / MAX_STROKE_POINTS))
    .fill({ ...stroke, points: Array(MAX_STROKE_POINTS).fill(dot) });
  const tail = MAX_INK_POINTS % MAX_STROKE_POINTS;
  if (tail) manyStrokes.push({ ...stroke, points: Array(tail).fill(dot) });
  const full = apply(valid, { type: 'draw', ink: manyStrokes });
  assert.equal(full.ink.reduce((count, line) => count + line.points.length, 0), MAX_INK_POINTS);
  assert.deepEqual(decode(encode(full)), full);
  assert.throws(() => apply(full, { type: 'draw', ink: [...manyStrokes, stroke] }));
  assert.throws(() => apply(full, { type: 'teach', dance: Array(MAX_DANCE_FRAMES + 1).fill(neutral) }));
});
