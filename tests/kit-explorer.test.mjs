// 파일명: kit-explorer.test.mjs
// 경로: tests/kit-explorer.test.mjs
// 목적: 종이 날개 방향과 별등 숲 회로를 같은 입력 순서로 재현함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import test from 'node:test';
import assert from 'node:assert/strict';
import { changeCircuit, initialCircuit, observeCircuit, trialFlight } from '../target/ts/studio/kit/experiment.js';

test('같은 날개는 같은 방향으로 돌고 반대로 접을 때만 방향이 바뀜', () => {
  const actions = [false, false, true, false, true, true];
  const replay = () => {
    let previous;
    return actions.map(reverse => previous = trialFlight(previous, reverse));
  };
  assert.deepEqual(replay(), ['cw', 'cw', 'ccw', 'ccw', 'cw', 'ccw']);
  assert.deepEqual(replay(), replay());
  assert.equal(trialFlight(undefined, true), 'ccw');
  assert.throws(() => trialFlight('clockwise', true));
  assert.throws(() => trialFlight('cw', 1));
});

test('하늘과 센서를 포함한 16가지 조합에서 경로가 모두 이어질 때만 켜짐', () => {
  let powered = 0;
  const reached = new Set();
  const controls = ['wire', 'switch', 'sensor', 'sky'];
  for (let bits = 0; bits < 16; ++bits) {
    const inputs = controls.filter((_, i) => bits & (1 << i));
    const state = inputs.reduce(changeCircuit, initialCircuit);
    const result = observeCircuit(state);
    reached.add(JSON.stringify(state));
    assert.ok(Object.isFrozen(state));
    assert.deepEqual(inputs.toReversed().reduce(changeCircuit, initialCircuit), state);
    assert.equal(result.lit, bits === 7 || bits === 11);
    assert.equal(result.sensing, state.sensor === state.sky);
    assert.equal(result.gap === undefined, result.lit);
    if (result.lit) ++powered;
    for (const key of controls) {
      const changed = changeCircuit(state, key);
      assert.deepEqual(controls.filter(k => changed[k] !== state[k]), [key]);
      assert.deepEqual(changeCircuit(changed, key), state);
    }
    assert.equal(changeCircuit(state, 'reset'), initialCircuit);
  }
  assert.equal(reached.size, 16);
  assert.equal(powered, 2);
});

test('현재 끊긴 곳을 순서대로 찾고 잘못된 입력 뒤에는 빈 실험으로 돌아감', () => {
  const moves = ['wire', 'switch', 'sky', 'sensor', 'sky', 'wire', 'reset'];
  function replay() {
    let state = initialCircuit;
    return moves.map(action => observeCircuit(state = changeCircuit(state, action)));
  }
  assert.deepEqual(replay().map(r => r.gap), ['switch', 'sensor', undefined, 'sensor', undefined, 'wire', 'wire']);
  assert.deepEqual(replay(), replay());
  for (const damaged of [{...initialCircuit, wire: 1}, {...initialCircuit, sky:'rain'}, null]) {
    assert.throws(() => observeCircuit(damaged));
    assert.throws(() => changeCircuit(damaged, 'switch'));
    assert.equal(changeCircuit(damaged, 'reset'), initialCircuit);
  }
  assert.throws(() => changeCircuit(initialCircuit, 'unknown'));
});
