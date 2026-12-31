import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const { previewStep } = await import(pathToFileURL(resolve(output, 'studio/toy/trail-step.js')).href);

const deltas = { up: -4, right: 1, down: 4, left: -1 };
const moves = ['up', 'right', 'down', 'left'];

function reference(grid, input, index, replacement) {
  const edited = [...input];
  if (replacement !== undefined) edited[index] = replacement;
  const path = [8];
  let stop = null;
  for (let at = 0; at <= index; at++) {
    if (stop) continue;
    const tile = path.at(-1);
    const next = tile + deltas[edited[at]];
    if (next < 0 || next >= 12 || Math.abs(tile % 4 - next % 4) > 1) stop = 'edge';
    else if (grid.rocks.includes(next)) stop = 'rock';
    else path.push(next);
  }
  return {
    moves: edited,
    path,
    stop,
    solved: stop === null && path.at(-1) === grid.goal,
  };
}

test('한 칸 교체는 해당 칸까지의 경로만 실행하고 뒤 명령을 보존한다', () => {
  const grid = { goal: 10, rocks: [] };
  const input = ['right', 'left', 'up', 'left'];
  const before = [...input];
  assert.deepEqual(previewStep(grid, input, 2, 'up'), {
    moves: ['right', 'left', 'up', 'left'],
    path: [8, 9, 8, 4],
    stop: null,
    solved: false,
  });
  assert.deepEqual(input, before);
  assert.deepEqual(previewStep(grid, input, 2), reference(grid, input, 2));
});

test('미리보기 칸에서 도착하면 뒤 명령이 남아 있어도 해결로 표시한다', () => {
  const grid = { goal: 9, rocks: [] };
  assert.deepEqual(previewStep(grid, ['right', 'left', 'down'], 0), {
    moves: ['right', 'left', 'down'],
    path: [8, 9],
    stop: null,
    solved: true,
  });
});

test('앞선 가장자리 충돌과 돌 충돌은 교체 칸 뒤까지 재생하지 않는다', () => {
  assert.deepEqual(previewStep({ goal: 3, rocks: [] }, ['up', 'left', 'right'], 2, 'down'), {
    moves: ['up', 'left', 'down'],
    path: [8, 4],
    stop: 'edge',
    solved: false,
  });
  assert.deepEqual(previewStep({ goal: 9, rocks: [4] }, ['up', 'right', 'down'], 2, 'left'), {
    moves: ['up', 'right', 'left'],
    path: [8],
    stop: 'rock',
    solved: false,
  });
});

test('반복과 출발칸 도착은 평소 replay 규칙으로 계산한다', () => {
  assert.deepEqual(previewStep({ goal: 8, rocks: [] }, ['right', 'left', 'down'], 1), {
    moves: ['right', 'left', 'down'],
    path: [8, 9, 8],
    stop: null,
    solved: true,
  });
  assert.deepEqual(previewStep({ goal: 10, rocks: [] }, ['right', 'left', 'right', 'down'], 3, 'right'), {
    moves: ['right', 'left', 'right', 'right'],
    path: [8, 9, 8, 9, 10],
    stop: null,
    solved: true,
  });
});

test('잘못된 칸, 빈 칸과 입력·교체 명령을 거절한다', () => {
  const grid = { goal: 9, rocks: [] };
  for (const index of [-1, 0.5, NaN, Infinity, 2]) {
    assert.throws(() => previewStep(grid, ['right'], index));
  }
  for (const input of [[], ['right', 'north'], ['right', undefined], new Array(1)]) {
    assert.throws(() => previewStep(grid, input, 0));
  }
  for (const replacement of ['north', null, {}, undefined]) {
    if (replacement === undefined) continue;
    assert.throws(() => previewStep(grid, ['right'], 0, replacement));
  }
});

test('모든 작은 격자 배치와 결정적 명령 사례를 독립 기준과 대조한다', () => {
  let checked = 0;
  for (let goal = 0; goal < 12; goal++) {
    const free = Array.from({ length: 12 }, (_, tile) => tile).filter(tile => tile !== 8 && tile !== goal);
    for (let mask = 0; mask < 1 << free.length; mask++) {
      const rocks = free.filter((_, bit) => mask & (1 << bit));
      const grid = { goal, rocks };
      const serial = goal * (1 << free.length) + mask;
      const length = serial % 8 + 1;
      const input = Array.from({ length }, (_, at) => moves[(serial * 19 + at * 7 + at * at) % moves.length]);
      const indices = [...new Set([0, Math.floor(length / 2), length - 1])];
      for (const index of indices) {
        const replacement = moves[(serial + index * 3 + 1) % moves.length];
        const expected = reference(grid, input, index, replacement);
        const actual = previewStep(grid, input, index, replacement);
        assert.deepEqual(actual, expected);
        checked++;
      }
    }
  }
  assert.equal(checked, 34_944);
});

