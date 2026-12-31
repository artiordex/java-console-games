import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? resolve(dirname(fileURLToPath(import.meta.url)), '../target/ts');
const { flipInkHorizontally } = await import(
  pathToFileURL(resolve(output, 'studio/toy/paint-transform.js')).href
);

const sample = [
  {
    color: '#438ec4',
    width: 12,
    points: [{ x: 0, y: 17.23 }, { x: 128.75, y: 200 }, { x: 400, y: 399.99 }],
  },
  { color: '#ce4941', width: 27, points: [{ x: 318, y: 92 }] },
];

test('좌우 뒤집기는 색·굵기·세로 위치와 점 순서를 보존한다', () => {
  assert.deepEqual(flipInkHorizontally(sample), [
    {
      color: '#438ec4',
      width: 12,
      points: [{ x: 400, y: 17.23 }, { x: 271.25, y: 200 }, { x: 0, y: 399.99 }],
    },
    { color: '#ce4941', width: 27, points: [{ x: 82, y: 92 }] },
  ]);
});

test('두 번 뒤집으면 원래 그림으로 돌아오고 원본과 결과를 공유하지 않는다', () => {
  const original = structuredClone(sample);
  const once = flipInkHorizontally(original);
  const twice = flipInkHorizontally(once);
  assert.deepEqual(twice, original);
  assert.deepEqual(original, sample);
  assert.notEqual(once, original);
  assert.notEqual(once[0], original[0]);
  assert.notEqual(once[0].points[0], original[0].points[0]);
  once[0].points[0].x = 22;
  assert.equal(original[0].points[0].x, 0);
});

test('빈 종이를 다루고, 잘못된 점·선 수를 그림판 모델처럼 거부한다', () => {
  assert.deepEqual(flipInkHorizontally([]), []);
  assert.throws(() => flipInkHorizontally([
    { color: '#438ec4', width: 12, points: [{ x: 401, y: 20 }] },
  ]));
  assert.throws(() => flipInkHorizontally(Array.from({ length: 181 }, () => ({
    color: '#438ec4', width: 12, points: [{ x: 20, y: 20 }],
  }))));
});

test('최대 점 수에서도 좌표를 끝까지 보존한다', () => {
  const full = Array.from({ length: 5 }, (_, stroke) => ({
    color: '#338d79',
    width: 5,
    points: Array.from({ length: 4_000 }, (_, index) => ({
      x: (index + stroke) % 401,
      y: Math.floor(index / 401) % 401,
    })),
  }));
  const flipped = flipInkHorizontally(full);
  assert.equal(flipped.reduce((count, stroke) => count + stroke.points.length, 0), 20_000);
  assert.equal(flipped[0].points[0].x, 400);
  assert.equal(flipped[4].points[3_999].x, 400 - full[4].points[3_999].x);
  assert.deepEqual(flipInkHorizontally(flipped), full);
});
