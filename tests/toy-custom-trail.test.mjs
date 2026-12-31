// 직접 만든 길의 배치 검사, BFS 선택, 재생과 기존 세 길 호환성을 확인함.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PATH_LIMIT, START, trails, walk } from '../target/ts/studio/toy/adventure.js';
import { trailHint } from '../target/ts/studio/toy/trail-hint.js';
import {
  CUSTOM_TRAIL_VERSION, reviewCustomTrail, nextCustomTrailMoves, replayCustomTrail,
} from '../target/ts/studio/toy/custom-trail.js';

const first = { version: CUSTOM_TRAIL_VERSION, goal: 6, rocks: [1, 3] };

test('별과 돌의 유효한 배치를 BFS로 검사하고 가능한 첫 행동과 최단 해답을 낸다', () => {
  const reviewed = reviewCustomTrail(first);
  assert.equal(reviewed.valid, true);
  assert.deepEqual(reviewed.solution, ['right', 'right', 'up']);
  assert.deepEqual(reviewed.firstMoves, ['right', 'up']);
  assert.deepEqual(reviewed.reachable, reviewCustomTrail(first).reachable);
  assert.equal(reviewed.reachable.includes(START), true);
  assert.equal(reviewed.reachable.includes(1), false);
  assert.equal(replayCustomTrail(first, reviewed.solution).solved, true);
  assert.deepEqual(nextCustomTrailMoves(first, []), reviewed.firstMoves);
});

test('가능한 다음 화살표는 남은 8칸 안에 이어서 별에 닿는 선택만 고른다', () => {
  const prefix = ['right', 'right'];
  const next = nextCustomTrailMoves(first, prefix);
  assert.deepEqual(next, ['right', 'up', 'left']);
  for (const move of next) {
    const outcome = replayCustomTrail(first, [...prefix, move]);
    assert.equal(outcome.stop, null);
  }
  assert.deepEqual(nextCustomTrailMoves(first, ['right', 'right', 'up']), []);
  assert.deepEqual(nextCustomTrailMoves(first, ['down']), []);
  assert.deepEqual(nextCustomTrailMoves(first, Array(PATH_LIMIT).fill('right')), []);
});

test('출발 칸의 별은 0칸 해답이고 막힌 배치는 아이에게 이유와 닿은 칸을 알려준다', () => {
  const atStart = { version: 1, goal: START, rocks: [] };
  const ready = reviewCustomTrail(atStart);
  assert.equal(ready.valid, true);
  assert.deepEqual(ready.solution, []);
  assert.deepEqual(ready.firstMoves, []);
  assert.deepEqual(replayCustomTrail(atStart, []), { path: [START], stop: null, solved: true });

  const blocked = reviewCustomTrail({ version: 1, goal: 0, rocks: [4, 7, 9] });
  assert.equal(blocked.valid, false);
  assert.equal(blocked.code, 'no-route');
  assert.match(blocked.message, /8칸 안에 별까지 갈 수 없어요/);
  assert.deepEqual(blocked.reachable, [START]);
});

test('배치별 판본, 칸, 겹침, 중복과 객체 형태를 strict하게 거부한다', () => {
  const invalid = [
    [{ goal: 6, rocks: [] }, 'shape'],
    [{ version: 2, goal: 6, rocks: [] }, 'version'],
    [{ version: 1, goal: 12, rocks: [] }, 'goal'],
    [{ version: 1, goal: 6, rocks: [12] }, 'rock-index'],
    [{ version: 1, goal: 6, rocks: [2, 2] }, 'duplicate-rock'],
    [{ version: 1, goal: 6, rocks: [6] }, 'goal-blocked'],
    [{ version: 1, goal: 6, rocks: [START] }, 'start-blocked'],
    [{ version: 1, goal: 6, rocks: [], extra: true }, 'shape'],
    [{ version: 1, goal: 6, rocks: Array(1) }, 'rocks'],
  ];
  for (const [input, code] of invalid) {
    const result = reviewCustomTrail(input);
    assert.equal(result.valid, false);
    assert.equal(result.code, code);
    assert.ok(result.message.length > 0);
    assert.deepEqual(result, reviewCustomTrail(input));
  }
});

test('재생은 기존 4×3 길의 경계·돌·성공 판정을 그대로 따른다', () => {
  const solutions = [
    ['right', 'right', 'up'],
    ['right', 'right', 'up', 'right', 'up'],
    ['right', 'up', 'right', 'up'],
  ];
  for (const [level, legacy] of trails.entries()) {
    const board = { version: 1, goal: legacy.goal, rocks: [...legacy.rocks] };
    const reviewed = reviewCustomTrail(board);
    assert.equal(reviewed.valid, true);
    assert.equal(reviewed.solution[0], trailHint(level, []).move);
    assert.deepEqual(replayCustomTrail(board, solutions[level]), walk(level, solutions[level]));
    assert.equal(replayCustomTrail(board, solutions[level]).solved, true);
  }
  const board = { version: 1, goal: 6, rocks: [1, 3] };
  assert.deepEqual(replayCustomTrail(board, ['down']), { path: [START], stop: 'edge', solved: false });
  assert.deepEqual(replayCustomTrail({ version: 1, goal: 3, rocks: [1, 5, 11] }, ['right', 'right', 'right']), {
    path: [START, 9, 10], stop: 'rock', solved: false,
  });
});

test('경로도 8칸, 배열 빈칸과 잘못된 화살표를 strict하게 거부한다', () => {
  for (const bad of [
    ['north'],
    ['right', 'unknown'],
    Array(1),
    Array(PATH_LIMIT + 1).fill('up'),
  ]) {
    assert.throws(() => replayCustomTrail(first, bad));
    assert.throws(() => nextCustomTrailMoves(first, bad));
  }
});

