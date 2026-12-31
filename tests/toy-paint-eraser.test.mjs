// 획 지우개가 가장 위의 닿은 획 하나만 지우고 입력을 바꾸지 않는지 확인함.
import test from 'node:test';
import assert from 'node:assert/strict';
import { eraseTopStrokeAt, ERASER_HIT_RADIUS } from '../target/ts/studio/toy/paint-eraser.js';

const base = [
  { color: '#338d79', width: 6, points: [{ x: 30, y: 30 }, { x: 180, y: 30 }] },
  { color: '#438ec4', width: 20, points: [{ x: 100, y: 70 }, { x: 100, y: 200 }] },
  { color: '#ce4941', width: 4, points: [{ x: 220, y: 220 }] },
];

test('누른 위치에서 가장 위의 획만 지우고 나머지 원본 순서와 입력을 보존한다', () => {
  const source = structuredClone(base);
  const result = eraseTopStrokeAt(source, { x: 101, y: 28 });
  assert.deepEqual(result, [base[1], base[2]]);
  assert.deepEqual(source, base);
  assert.deepEqual(eraseTopStrokeAt(base, { x: 101, y: 75 }), [base[0], base[2]]);
  assert.deepEqual(eraseTopStrokeAt(base, { x: 222, y: 221 }), [base[0], base[1]]);
});

test('획 굵기를 반영하고 허용 반경에서 점·선 끝과 가까운 획을 찾는다', () => {
  assert.equal(ERASER_HIT_RADIUS, 14);
  assert.deepEqual(eraseTopStrokeAt(base, { x: 100, y: 63 }), [base[0], base[2]]);
  assert.equal(eraseTopStrokeAt(base, { x: 225, y: 220 }, 0), null);
  assert.deepEqual(eraseTopStrokeAt(base, { x: 222, y: 220 }, 0), [base[0], base[1]]);
});

test('헛친 탭은 null이고 잘못된 획·점·반경은 거부한다', () => {
  assert.equal(eraseTopStrokeAt(base, { x: 390, y: 390 }), null);
  assert.throws(() => eraseTopStrokeAt(null, { x: 10, y: 10 }));
  assert.throws(() => eraseTopStrokeAt(base, { x: NaN, y: 10 }));
  assert.throws(() => eraseTopStrokeAt(base, { x: 10, y: 10, z: 1 }));
  for (const radius of [-1, 101, NaN, Infinity]) assert.throws(() => eraseTopStrokeAt(base, { x: 10, y: 10 }, radius));
});

