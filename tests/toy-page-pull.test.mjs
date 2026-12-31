import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const { pullPage } = await import(pathToFileURL(resolve(output, 'studio/toy/page-pull.js')).href);

test('왼쪽은 한 자식이면 넘기고 둘이면 선택 화면을 열며 결말에서는 머문다', () => {
  assert.deepEqual(pullPage(400, -92, 0, true, 1), { turn: 'forward', fraction: 1 });
  assert.deepEqual(pullPage(400, -92, 0, true, 2), { turn: 'choose', fraction: 1 });
  assert.deepEqual(pullPage(400, -200, 0, true, 0), { turn: 'stay', fraction: 0 });
});

test('오른쪽은 부모가 있을 때만 뒤로 가고 첫 쪽에서는 머문다', () => {
  assert.deepEqual(pullPage(400, 92, 0, true, 2), { turn: 'back', fraction: 1 });
  assert.deepEqual(pullPage(400, 92, 0, false, 2), { turn: 'stay', fraction: 0 });
});

test('거리 기준은 너비의 23%를 48~100 사이로 제한하고 fraction은 연속이다', () => {
  assert.deepEqual(pullPage(100, -12, 0, false, 1), { turn: 'stay', fraction: 0.25 });
  assert.deepEqual(pullPage(100, -47, 0, false, 1), { turn: 'stay', fraction: 47 / 48 });
  assert.deepEqual(pullPage(100, -48, 0, false, 1), { turn: 'forward', fraction: 1 });
  assert.deepEqual(pullPage(400, 46, 0, true, 0), { turn: 'stay', fraction: 0.5 });
  assert.deepEqual(pullPage(1000, 50, 0, true, 0), { turn: 'stay', fraction: 0.5 });
});

test('가로가 세로의 1.5배 이상일 때만 밀기를 인식하며 수직 손짓은 0이다', () => {
  assert.deepEqual(pullPage(400, -60, 40, false, 1), { turn: 'stay', fraction: 60 / 92 });
  assert.deepEqual(pullPage(400, -60, 40.01, false, 1), { turn: 'stay', fraction: 0 });
  assert.deepEqual(pullPage(400, 0, -200, true, 2), { turn: 'stay', fraction: 0 });
});

test('갈 수 없는 방향은 fraction을 보이지 않고 결과는 고정·불변이다', () => {
  const result = pullPage(400, -50, 2, false, 0);
  assert.deepEqual(result, { turn: 'stay', fraction: 0 });
  assert.ok(Object.isFrozen(result));
  const repeated = pullPage(400, -200, 2, false, 2);
  assert.deepEqual(repeated, { turn: 'choose', fraction: 1 });
  assert.deepEqual(pullPage(400, -200, 2, false, 2), repeated);
  assert.ok(Object.isFrozen(repeated));
});

test('잘못된 너비·이동·페이지 정보는 거절한다', () => {
  for (const width of [0, -1, NaN, Infinity, -Infinity, '400', null]) {
    assert.throws(() => pullPage(width, 0, 0, false, 0));
  }
  for (const [dx, dy] of [[NaN, 0], [0, Infinity], [-Infinity, 0], [0, '1']]) {
    assert.throws(() => pullPage(400, dx, dy, false, 0));
  }
  for (const hasParent of [0, 1, null, 'true']) assert.throws(() => pullPage(400, 0, 0, hasParent, 0));
  for (const children of [-1, 3, 1.5, NaN, Infinity, '1', null]) {
    assert.throws(() => pullPage(400, 0, 0, false, children));
  }
});
