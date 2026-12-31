// 파일명: motion.test.mjs
// 경로: tests/motion.test.mjs
// 목적: 운동 규칙의 입력과 리플레이 계약을 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateParams,
  validateSeed,
  makeRequest,
  validateRequest,
  parseReplay,
  MAX_TICKS,
} from '../target/ts/studio/motion.js';

const params = { length: 7, start: 0, target: 3, velocity: 0, maxSpeed: 2, fuel: 2 };
const actions = ['right', 'coast', 'coast', 'left'];
const request = makeRequest(params, actions, 4294967295);
const initial = {
  status: 'active',
  position: 0,
  velocity: 0,
  fuel: 2,
  moves: 0,
  remaining: 4,
  next: 'right',
  allowed: ['coast', 'right'],
};
const first = {
  status: 'active',
  position: 1,
  velocity: 1,
  fuel: 1,
  moves: 1,
  remaining: 3,
  next: 'coast',
  allowed: ['left', 'coast', 'right'],
};
const second = { ...first, position: 2, moves: 2, remaining: 2 };
const third = { ...first, position: 3, moves: 3, remaining: 1, next: 'left' };
const arrived = {
  status: 'arrived',
  position: 3,
  velocity: 0,
  fuel: 0,
  moves: 4,
  remaining: 0,
  next: null,
  allowed: [],
};
const replay = {
  rules: 'motion-v1',
  seed: request.seed,
  strict: true,
  initial,
  ticks: [first, second, third, arrived].map((state, index) => ({
    tick: index + 1,
    choice: actions[index],
    state,
  })),
  finalState: arrived,
};

const parse = (value, input = request) => parseReplay(input, JSON.stringify(value));

test('validates exact params and permits legal boundaries, signed velocity and target equality', () => {
  assert.deepEqual(validateParams(params), params);
  assert.deepEqual(
    validateParams({ length: 31, start: 30, target: 30, velocity: -4, maxSpeed: 4, fuel: 16 }),
    {
      length: 31,
      start: 30,
      target: 30,
      velocity: -4,
      maxSpeed: 4,
      fuel: 16,
    },
  );
  assert.doesNotThrow(() =>
    validateParams({ length: 3, start: 0, target: 0, velocity: 0, maxSpeed: 1, fuel: 0 }),
  );
  const { fuel: _missing, ...incomplete } = params;
  for (const value of [null, [], {}, incomplete, { ...params, extra: 0 }, new Date()]) {
    assert.throws(() => validateParams(value));
  }
  for (const change of [
    { length: 2 },
    { length: 32 },
    { length: 7.5 },
    { start: -1 },
    { start: 7 },
    { target: 7 },
    { velocity: -3 },
    { velocity: 3 },
    { maxSpeed: 0 },
    { maxSpeed: 5 },
    { fuel: 17 },
    { fuel: -1 },
    { fuel: '1' },
    { fuel: NaN },
  ])
    assert.throws(() => validateParams({ ...params, ...change }));
});

test('builds copied requests for the default and arbitrary u32 seed and bounds action sequence', () => {
  assert.equal(validateSeed(0), 0);
  assert.equal(validateSeed(4294967295), 4294967295);
  for (const value of [-1, 4294967296, 1.5, '0', null]) {
    assert.throws(() => validateSeed(value));
  }
  assert.equal(makeRequest(params, []).seed, 0);
  assert.deepEqual(request, {
    rules: 'motion-v1',
    seed: 4294967295,
    strict: true,
    params,
    choices: actions,
  });
  assert.deepEqual(validateRequest(request), request);
  const customParams = { ...params };
  const customActions = [...actions];
  const copied = makeRequest(customParams, customActions);
  customParams.fuel = 0;
  customActions.push('coast');
  assert.equal(copied.params.fuel, 2);
  assert.deepEqual(copied.choices, actions);
  assert.doesNotThrow(() => makeRequest(params, Array(MAX_TICKS).fill('coast')));
  for (const choices of [
    [3],
    ['forward'],
    [{ right: null }],
    'right',
    Array(1),
    Array(MAX_TICKS + 1).fill('coast'),
  ]) {
    assert.throws(() => makeRequest(params, choices));
  }
  for (const changed of [{ strict: false }, { rules: 'motion-v2' }, { seed: undefined }, { extra: 0 }]) {
    assert.throws(() => validateRequest({ ...request, ...changed }));
  }
});

test('parses a complete replay at arbitrary seed and accepts initial terminal and stuck states', () => {
  assert.deepEqual(parse(replay), replay);
  const atGoal = makeRequest({ ...params, target: 0, fuel: 0 }, []);
  const goalState = { ...arrived, position: 0, moves: 0 };
  assert.equal(
    parse(
      {
        rules: 'motion-v1',
        seed: 0,
        strict: true,
        initial: goalState,
        ticks: [],
        finalState: goalState,
      },
      atGoal,
    ).finalState.status,
    'arrived',
  );

  const noFuel = makeRequest({ ...params, fuel: 0 }, []);
  const stuck = { ...goalState, status: 'stuck', remaining: null };
  assert.equal(
    parse(
      {
        rules: 'motion-v1',
        seed: 0,
        strict: true,
        initial: stuck,
        ticks: [],
        finalState: stuck,
      },
      noFuel,
    ).finalState.status,
    'stuck',
  );

  const badChoice = makeRequest(params, ['right', 'left'], request.seed);
  const stopped = { ...stuck, position: 1, moves: 2 };
  assert.equal(
    parse(
      {
        ...replay,
        ticks: [replay.ticks[0], { tick: 2, choice: 'left', state: stopped }],
        finalState: stopped,
      },
      badChoice,
    ).finalState.status,
    'stuck',
  );
});

test('rejects broken replay identity, step sequence, state shape and final snapshot', () => {
  assert.throws(() => parseReplay(request, '{'));
  for (const change of [
    (value) => {
      value.seed = 0;
    },
    (value) => {
      value.strict = false;
    },
    (value) => {
      value.rules = 'motion-v2';
    },
    (value) => {
      value.extra = 0;
    },
    (value) => {
      value.initial.position = 1;
    },
    (value) => {
      value.ticks.pop();
    },
    (value) => {
      value.ticks[0].tick = 2;
    },
    (value) => {
      value.ticks[1].choice = 'right';
    },
    (value) => {
      value.ticks[1].extra = 0;
    },
    (value) => {
      value.ticks[1].state.extra = 0;
    },
    (value) => {
      value.ticks[1].state.moves = 1;
    },
    (value) => {
      value.ticks[1].state.position = -1;
    },
    (value) => {
      value.ticks[1].state.velocity = 3;
    },
    (value) => {
      value.ticks[1].state.fuel = 3;
    },
    (value) => {
      value.ticks[1].state.position = 3;
    },
    (value) => {
      value.ticks[1].state.remaining = 3;
    },
    (value) => {
      value.ticks[1].state.remaining = 63;
    },
    (value) => {
      value.ticks[1].state.allowed = ['right', 'coast', 'left'];
    },
    (value) => {
      value.ticks[1].state.allowed = ['left', 'coast', 'coast'];
    },
    (value) => {
      value.ticks[1].state.next = 'forward';
    },
    (value) => {
      value.finalState.position = 2;
    },
    (value) => {
      value.finalState.allowed = ['coast'];
    },
    (value) => {
      value.finalState.next = 'coast';
    },
  ]) {
    const corrupted = JSON.parse(JSON.stringify(replay));
    change(corrupted);
    assert.throws(() => parse(corrupted));
  }
});

test('rejects continued motion after a terminal response', () => {
  const extended = makeRequest(params, [...actions, 'coast'], request.seed);
  const extra = { ...arrived, moves: 5 };
  assert.throws(
    () =>
      parse(
        {
          ...replay,
          ticks: [...replay.ticks, { tick: 5, choice: 'coast', state: extra }],
          finalState: extra,
        },
        extended,
      ),
    /실행할 수 없는 행동/,
  );
});
