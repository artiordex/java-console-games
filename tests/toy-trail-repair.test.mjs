import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { rockHint } = await toy('trail-repair');

test('게시할 수 있는 길에는 제거 힌트를 주지 않는다', () => {
  assert.equal(rockHint({ version: 1, goal: 10, rocks: [1, 3] }), null);
  assert.equal(rockHint({ version: 1, goal: 8, rocks: [1, 3] }), null);
});

test('별이 돌 위에 있고 두 최단 길이 동률이면 고정 방향 순서를 따른다', () => {
  assert.deepEqual(rockHint({ version: 1, goal: 6, rocks: [6] }), { cell: 6, count: 1 });
  const board = Object.freeze({ version: 1, goal: 5, rocks: Object.freeze([9, 4]) });
  const before = JSON.stringify(board);
  const hint = rockHint(board);
  assert.deepEqual(hint, { cell: 9, count: 1 });
  assert.ok(Object.isFrozen(hint));
  assert.deepEqual(rockHint(board), hint);
  assert.equal(JSON.stringify(board), before);
});

test('최소 제거 힌트를 한 번씩 적용하면 개수가 하나씩 줄고 원 입력은 보존한다', () => {
  const rocks = Array.from({ length: 12 }, (_, cell) => cell).filter(cell => cell !== 8);
  const board = { version: 1, goal: 0, rocks: [...rocks] };
  const original = JSON.stringify(board);
  let current = board;
  let previous = rockHint(board);
  assert.ok(previous && previous.count > 0);
  while (previous) {
    assert.ok(current.rocks.includes(previous.cell));
    const nextBoard = { ...current, rocks: current.rocks.filter(cell => cell !== previous.cell) };
    const next = rockHint(nextBoard);
    assert.equal(next?.count ?? 0, previous.count - 1);
    current = nextBoard;
    previous = next;
  }
  assert.equal(JSON.stringify(board), original);
});

test('잘못된 객체, 판본, 정수와 돌 배치는 거절하고 getter는 실행하지 않는다', () => {
  for (const value of [
    null, [], { version: 2, goal: 5, rocks: [] },
    { version: 1, goal: 1.5, rocks: [] }, { version: 1, goal: 5, rocks: [1.2] },
    { version: 1, goal: 5, rocks: [12] }, { version: 1, goal: 5, rocks: [8] },
    { version: 1, goal: 5, rocks: [1, 1] }, { version: 1, goal: 5, rocks: [], extra: true },
  ]) assert.throws(() => rockHint(value));
  let reads = 0;
  const getter = { version: 1, rocks: [], get goal() { reads++; return 5; } };
  assert.throws(() => rockHint(getter));
  assert.equal(reads, 0);
});
