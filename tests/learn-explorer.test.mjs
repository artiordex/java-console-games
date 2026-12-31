// 파일명: learn-explorer.test.mjs
// 경로: tests/learn-explorer.test.mjs
// 목적: 연못의 모든 경로와 도토리 선택을 학습 규칙의 고정 입력으로 검증함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const { stepRequest, basketRequest, words, counts, firstStep, START, ROCK } =
  await import(pathToFileURL(resolve(output, 'studio/author/learn-explorer.js')).href);
const deltas = { up: -3, right: 1, down: 3, left: -1 };

test('각 징검돌에서 그림을 누르면 바위를 피하고 한 번에 한 칸씩 최단 거리로 간다', () => {
  const cells = [0, 1, 2, 3, 4, 5, 6, 8];
  for (const start of cells) {
    for (const end of cells) {
      if (start === end) continue;
      const length = start + end === 14 ? 4 :
        Math.abs(start % 3 - end % 3) + Math.abs(Math.floor(start / 3) - Math.floor(end / 3));
      let at = start;
      for (let n = 0; n < length; n++) {
        const next = at + deltas[firstStep(at, end)];
        assert.ok(cells.includes(next));
        assert.notEqual(next, ROCK);
        assert.equal(Math.abs(next % 3 - at % 3) + Math.abs(Math.floor(next / 3) - Math.floor(at / 3)), 1);
        at = next;
      }
      assert.equal(at, end);
    }
  }
});

test('낱말을 차례로 찾은 모든 걸음은 같은 위치와 엄격한 한 틱 요청으로 되돌릴 수 있다', () => {
  let cell = START;
  const route = [];
  for (const [index, word] of words.entries()) {
    for (let i = 0; i < 4 && cell !== word.cell; i++) {
      const direction = firstStep(cell, word.cell);
      const request = stepRequest(index, cell, direction);
      const map = request.params.grid.join('');
      assert.equal(map.indexOf('S'), cell);
      assert.equal(map.indexOf('G'), word.cell);
      assert.equal(map.indexOf('#'), ROCK);
      assert.equal(request.rules, 'learning-v1');
      assert.equal(request.strict, true);
      assert.deepEqual(request.choices, [direction]);
      assert.deepEqual(stepRequest(request.seed, map.indexOf('S'), request.choices[0]), request);
      route.push(direction);
      cell += deltas[direction];
    }
    assert.equal(cell, word.cell);
  }
  assert.deepEqual(route, ['up', 'right', 'down', 'down', 'up', 'left', 'left', 'down']);
});

test('도토리의 개수와 수의 규칙에서 각 단계에 맞는 바구니는 하나다', () => {
  assert.deepEqual(counts.map(c => c.amount), [2, 5, 4, 6]);
  for (const [index, { sequence, amount }] of counts.entries()) {
    if (sequence.length) {
      const step = sequence[1] - sequence[0];
      assert.equal(sequence.at(-1) + step, amount);
    }
    const matches = [];
    for (let n = 1; n <= 6; n++) {
      const req = basketRequest(index, n);
      assert.equal(req.strict, true);
      assert.equal(req.seed, index);
      assert.equal(req.params.kind, 'quiz');
      assert.deepEqual(req.choices, [String(n - 1)]);
      assert.deepEqual(basketRequest(index, n), req);
      if (req.params.correct === n - 1) matches.push(n);
    }
    assert.deepEqual(matches, [amount]);
  }
});

test('바위와 연못 밖, 끝난 단계, 허용하지 않는 방향과 잘못된 개수는 요청 전에 거절한다', () => {
  for (const cell of [ROCK, -1, 9, NaN, '0', .5, words[0].cell]) {
    assert.throws(() => stepRequest(0, cell, 'up'));
    assert.throws(() => firstStep(cell, words[0].cell));
  }
  for (const index of [-1, '0', .5, 4, Infinity]) {
    assert.throws(() => stepRequest(index, START, 'up'));
    assert.throws(() => basketRequest(index, 1));
  }
  for (const move of ['hint', 'toString', 'Up', '', undefined]) {
    assert.throws(() => stepRequest(0, START, move));
  }
  for (const n of [0, 7, '2', null, 1.1, NaN]) assert.throws(() => basketRequest(0, n));
});
