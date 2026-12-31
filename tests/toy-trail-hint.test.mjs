// 길 찾기 힌트의 최단 경로, 접두사 보존, 경계와 고정 동률을 검사함.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PATH_LIMIT, START, trails, walk } from '../target/ts/studio/toy/adventure.js';
import { trailHint } from '../target/ts/studio/toy/trail-hint.js';

function follow(level) {
  let moves = [];
  for (let count = 0; count <= PATH_LIMIT; count++) {
    const hint = trailHint(level, moves);
    if (hint === null) return moves;
    moves = [...moves.slice(0, hint.keep), ...(hint.move === null ? [] : [hint.move])];
    if (walk(level, moves).solved) return moves;
  }
  assert.fail(`길 ${level + 1}을 제한 안에 해결하지 못했습니다.`);
}

test('세 단계 모두 추천 한 칸을 반복해 결정적으로 풀리고 최단 길이를 따른다', () => {
  const expectedLengths = [3, 5, 4];
  for (const [level, trail] of trails.entries()) {
    const moves = follow(level);
    const result = walk(level, moves);
    assert.equal(result.solved, true);
    assert.equal(result.path[0], START);
    assert.equal(result.path.at(-1), trail.goal);
    assert.equal(moves.length, expectedLengths[level]);
    assert.deepEqual(moves, follow(level));
  }
});

test('같은 최단 길이면 고정 방향 순서로 고르고 첫 단계 동률은 오른쪽을 택한다', () => {
  const hint = trailHint(0, []);
  assert.deepEqual(hint, { keep: 0, move: 'right' });
  assert.deepEqual(follow(0), ['right', 'right', 'up']);
  assert.deepEqual(follow(1), ['right', 'right', 'up', 'right', 'up']);
  assert.deepEqual(follow(2), ['right', 'up', 'right', 'up']);
});

test('이미 성공한 입력은 null이고 성공 뒤 잘못 더한 명령은 버리고 끝낸다', () => {
  const route = ['right', 'right', 'up'];
  assert.equal(trailHint(0, route), null);
  assert.deepEqual(trailHint(0, [...route, 'down']), { keep: 3, move: null });
  assert.deepEqual(trailHint(1, ['right', 'right', 'up', 'up', 'right', 'left']), {
    keep: 5,
    move: null,
  });
});

test('막힌 명령은 안전한 가장 긴 접두사를 남기고 예산이 모자라면 뒤를 줄인다', () => {
  assert.deepEqual(trailHint(0, ['down', 'right']), { keep: 0, move: 'right' });
  assert.deepEqual(trailHint(1, ['right', 'right', 'right']), { keep: 2, move: 'up' });
  const repeated = ['right', 'left', 'right', 'left', 'right', 'left', 'right', 'left'];
  const hint = trailHint(0, repeated);
  assert.deepEqual(hint, { keep: 5, move: 'right' });
  const repaired = [...repeated.slice(0, hint.keep), hint.move];
  assert.ok(repaired.length <= PATH_LIMIT);
  assert.equal(walk(0, repaired).solved, false);
  const finalHint = trailHint(0, repaired);
  assert.ok(finalHint);
  assert.equal(walk(0, [...repaired.slice(0, finalHint.keep), finalHint.move]).solved, true);
});

test('경계와 돌을 넘지 않고 잘못된 단계나 화살표 입력은 거부한다', () => {
  for (const level of [-1, trails.length, 1.5]) assert.throws(() => trailHint(level, []));
  for (const bad of [
    ['back'],
    ['right', 'unknown'],
    Array(1),
    Array(PATH_LIMIT + 1).fill('up'),
  ]) assert.throws(() => trailHint(0, bad));

  const rock = trailHint(1, ['right', 'right', 'right']);
  assert.equal(rock.keep, 2);
  const repaired = ['right', 'right', rock.move];
  const result = walk(1, repaired);
  assert.equal(result.stop, null);
  assert.ok(result.path.every(tile => !trails[1].rocks.includes(tile)));
});

