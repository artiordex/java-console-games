// tests/toy-sketch.test.mjs · 원본 낙서의 기하 분석과 저장 후 재현성
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeInk } from '../target/ts/studio/toy/sketch.js';
import { hamster } from '../target/ts/studio/toy/hamster.js';
import { createFamily, change, current, encodeFamily, decodeFamily } from '../target/ts/studio/toy/family.js';
import { MAX_INK_POINTS, MAX_STROKE_POINTS } from '../target/ts/studio/toy/model.js';

function line(points, color = '#e8753e', width = 6) {
  return { color, width, points: points.map(([x, y]) => ({ x, y })) };
}

function oval(count, rx, ry = rx) {
  const points = Array.from({ length: count }, (_, i) => [
    200 + rx * Math.cos(i * 2 * Math.PI / count),
    200 + ry * Math.sin(i * 2 * Math.PI / count),
  ]);
  return line([...points, points[0]]);
}

function star() {
  const points = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 48 : 115;
    const a = i * Math.PI / 5 - Math.PI / 2;
    return [200 + r * Math.cos(a), 200 + r * Math.sin(a)];
  });
  return line([...points, points[0]]);
}

function densify(stroke, count) {
  const points = [stroke.points[0]];
  for (let i = 1; i < stroke.points.length; i++) {
    const a = stroke.points[i - 1];
    const b = stroke.points[i];
    for (let step = 1; step < count; step++) {
      const f = step / count;
      points.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    points.push(b, b);
  }
  return { ...stroke, points };
}

function appearance(sketch) {
  const { form, color, accent, colors, corners } = sketch;
  return { form, color, accent, colors, corners };
}

test('그림의 위치 범위에는 paint.ts와 동일하게 선 굵기의 절반을 포함함', () => {
  const ink = [
    line([[0, 20], [190, 80]], '#A9427B', 12),
    line([[398, 400]], '#e8753e', 40),
    line([[10, 10]], '#a9427b', 5),
  ];
  const sketch = analyzeInk(ink);
  assert.equal(sketch.left, -6);
  assert.equal(sketch.top, 7.5);
  assert.equal(sketch.right, 418);
  assert.equal(sketch.bottom, 420);
  assert.equal(sketch.color, '#a9427b');
  assert.equal(sketch.accent, '#e8753e');
  assert.equal(sketch.colors, 2);
});

test('원, 방울, 햄스터와 작은 얼굴 장식은 둥근 형태로 판단함', () => {
  const round = analyzeInk([oval(48, 100)]);
  assert.deepEqual(appearance(round), {
    form: 'round', color: '#e8753e', accent: '#e8753e', colors: 1, corners: 0,
  });
  assert.equal(analyzeInk([oval(8, 100)]).form, 'round');
  const dot = analyzeInk([line([[178, 200]], '#a9427b', 22)]);
  assert.deepEqual(dot, {
    form: 'round', color: '#a9427b', accent: '#a9427b', colors: 1, corners: 0,
    left: 167, right: 189, top: 189, bottom: 211,
  });
  const withFace = analyzeInk([
    oval(48, 100),
    line([[185, 205], [200, 218], [215, 205], [185, 205]], '#393433', 3),
    line([[165, 175]], '#393433', 8),
    line([[235, 175]], '#393433', 8),
  ]);
  assert.equal(withFace.form, 'round');
  assert.equal(withFace.corners, 0);
  const h = analyzeInk(hamster());
  assert.equal(h.form, 'round');
  assert.equal(h.corners, 0);
  assert.equal(h.color, '#e9a457');
  assert.equal(h.accent, '#fff2d5');
  assert.equal(h.colors, 7);
});

test('세로와 가로로 길쭉한 모양은 각각 다른 형태를 선택함', () => {
  for (const [stroke, form] of [
    [line([[50, 180], [350, 180]], '#ae634a', 16), 'wide'],
    [line([[180, 50], [180, 350]], '#ae634a', 16), 'tall'],
    [oval(48, 140, 54), 'wide'],
    [oval(48, 54, 140), 'tall'],
  ]) {
    const sketch = analyzeInk([stroke]);
    assert.equal(sketch.form, form);
  }
  const tracedBack = analyzeInk([line([[100, 200], [300, 200], [100, 200]])]);
  assert.equal(tracedBack.form, 'wide');
  assert.equal(tracedBack.corners, 0);
});

test('별과 삼각형의 뾰족한 꼭짓점을 파악하고 사각형과 구별함', () => {
  const pointed = analyzeInk([star()]);
  assert.equal(pointed.form, 'spike');
  assert.equal(pointed.corners, 5);
  const triangle = analyzeInk([line([[200, 80], [310, 300], [90, 300], [200, 80]])]);
  assert.equal(triangle.form, 'spike');
  assert.equal(triangle.corners, 3);
  const rightTriangle = analyzeInk([line([[90, 100], [300, 100], [90, 310], [90, 100]])]);
  assert.equal(rightTriangle.form, 'spike');
  assert.equal(rightTriangle.corners, 3);
  const square = analyzeInk([line([[100, 100], [300, 100], [300, 300], [100, 300], [100, 100]])]);
  assert.equal(square.form, 'round');
  assert.equal(square.corners, 4);
});

test('세 획으로 이어 그린 삼각형도 닫힌 삼각형과 같은 진화 형태가 됨', () => {
  const joined = [
    line([[200, 80], [310, 300]]),
    line([[308, 299], [90, 300]]),
    line([[90, 298], [201, 81]]),
  ];
  const result = analyzeInk(joined);
  assert.equal(result.form, 'spike');
  assert.equal(result.corners, 3);
  assert.equal(analyzeInk(joined.map(stroke => densify(stroke, 19))).corners, 3);
});

test('선 입력 빈도, 중복 점, 같은 윤곽 따라 그리기는 형태와 색 선택을 바꾸지 않음', () => {
  const sparse = [star(), line([[130, 220], [160, 220]], '#aa3399', 15)];
  const morePoints = sparse.map(stroke => densify(stroke, 30));
  assert.deepEqual(analyzeInk(morePoints), analyzeInk(sparse));
  const duplicated = [...sparse, ...structuredClone(sparse)];
  assert.deepEqual(analyzeInk(duplicated), analyzeInk(sparse));
  const withRepeatedPoint = line(Array.from({ length: 1000 }, () => [100, 100]), '#aa3399', 22);
  assert.deepEqual(analyzeInk([withRepeatedPoint]), analyzeInk([line([[100, 100]], '#aa3399', 22)]));
});

test('색은 입력 점 개수가 아니라 선 길이, 굵기와 점의 면적으로 결정함', () => {
  const orange = line([[80, 150], [300, 150]], '#E8753E', 6);
  const thickDot = line([[200, 200]], '#A9427B', 40);
  const littleDot = line([[200, 240]], '#A9427B', 18);
  const ink = [orange, thickDot, littleDot];
  const sketch = analyzeInk(ink);
  assert.equal(sketch.color, '#a9427b');
  assert.equal(sketch.accent, '#e8753e');
  assert.equal(sketch.colors, 2);
  assert.deepEqual(appearance(analyzeInk([densify(orange, 900), thickDot, littleDot])), appearance(sketch));

  const single = analyzeInk([line([[0, 0]], '#FFAA00', 10), line([[200, 200]], '#ffaa00', 6)]);
  assert.equal(single.color, '#ffaa00');
  assert.equal(single.accent, '#ffaa00');
  assert.equal(single.colors, 1);
});

test('면적이 같은 색의 동률은 고정된 6자리 색 코드 순서로 해결함', () => {
  const a = line([[40, 100], [340, 100]], '#FF0000', 10);
  const b = line([[40, 180], [340, 180]], '#0000FF', 10);
  assert.equal(analyzeInk([a, b]).color, '#0000ff');
  assert.equal(analyzeInk([b, a]).accent, '#ff0000');
  assert.equal(analyzeInk([densify(a, 21), b]).color, '#0000ff');
  const same = analyzeInk([a, b, line([[100, 150]], '#ff0000', 4)]);
  assert.equal(same.color, '#ff0000');
});

test('그림을 옮기거나 복제해도 위치 외 특성은 유지되며 원본을 수정하지 않음', () => {
  const ink = [star(), line([[125, 210], [145, 220]], '#393433', 9)];
  const copy = structuredClone(ink);
  const base = analyzeInk(ink);
  const moved = ink.map(stroke => ({
    ...stroke,
    points: stroke.points.map(({ x, y }) => ({ x: x + 25, y: y - 18 })),
  }));
  const next = analyzeInk(moved);
  assert.deepEqual(appearance(base), appearance(next));
  assert.ok(Math.abs(next.left - base.left - 25) < 1e-10);
  assert.ok(Math.abs(next.right - base.right - 25) < 1e-10);
  assert.ok(Math.abs(next.top - base.top + 18) < 1e-10);
  assert.ok(Math.abs(next.bottom - base.bottom + 18) < 1e-10);
  assert.deepEqual(analyzeInk(copy), base);
  assert.deepEqual(ink, copy);
});

test('모델의 친구 선택, 이동, 돌봄, 방 이동과 compact 저장 후 그림 분석을 재현함', () => {
  let family = change(createFamily(), { type: 'add', ink: hamster() });
  const original = analyzeInk(current(family).ink);
  family = change(family, { type: 'add', ink: current(family).ink });
  assert.deepEqual(analyzeInk(current(family).ink), original);
  family = change(family, { type: 'move', position: { x: 200, y: 440 } });
  family = change(family, { type: 'care', kind: 'hug' });
  family = change(family, { type: 'turn' });
  family = change(family, { type: 'select', id: 1 });
  assert.deepEqual(analyzeInk(current(family).ink), original);
  const restored = decodeFamily(encodeFamily(family));
  assert.deepEqual(analyzeInk(current(restored).ink), original);
  const second = change(restored, { type: 'select', id: 2 });
  assert.deepEqual(analyzeInk(current(second).ink), original);
});

test('최대 입력에서도 똑같이 분석하고 범위를 벗어난 그림은 거부함', () => {
  const ink = [];
  let remaining = MAX_INK_POINTS;
  while (remaining > 0) {
    const count = Math.min(remaining, MAX_STROKE_POINTS);
    const points = Array.from({ length: count }, (_, i) => [(i * 97) % 401, (i * 53) % 401]);
    ink.push(line(points));
    remaining -= count;
  }
  const result = analyzeInk(ink);
  assert.deepEqual(analyzeInk(ink), result);
  assert.ok(result.corners <= 64);
  assert.throws(() => analyzeInk([]));
  assert.throws(() => analyzeInk([...ink, line([[100, 100]])]));
  assert.throws(() => analyzeInk([line([[100, 100]], '#bad')]));
  assert.throws(() => analyzeInk([line([[100, 100]], '#000000', 0)]));
  assert.throws(() => analyzeInk([line([[401, 100]])]));
  assert.throws(() => analyzeInk([line([])]));
});
