// 파일명: grid-analysis.test.mjs
// 경로: tests/grid-analysis.test.mjs
// 목적: 격자 탐색 결과의 결정성과 다중 칸 편집 제약을 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeGrid, gridAfterStroke } from '../target/ts/studio/grid-analysis.js';

const point = (x, y) => ({ x, y });
const points = (...coordinates) => coordinates.map(([x, y]) => point(x, y));

test('finds shortest paths in the same up/right/down/left order as the Rust rules', () => {
  const grid = ['..G', '...', 'S..'];
  const result = analyzeGrid(grid);
  assert.deepEqual(result, {
    distance: 4,
    path: points([0, 2], [0, 1], [0, 0], [1, 0], [2, 0]),
    visited: points([0, 2], [0, 1], [1, 2], [0, 0], [1, 1], [2, 2], [1, 0], [2, 1], [2, 0]),
    distances: [[2, 3, 4], [1, 2, 3], [0, 1, 2]],
    shortestPaths: 6,
    reachable: 9,
  });
  assert.deepEqual(analyzeGrid(grid), result);
  assert.deepEqual(analyzeGrid(['S..', '.G.', '...']).path, points([0, 0], [1, 0], [1, 1]));
  assert.deepEqual(analyzeGrid(['...', '.G.', '..S']).path, points([2, 2], [2, 1], [1, 1]));
});

test('stops visited at the goal dequeue while computing a complete distance map', () => {
  const result = analyzeGrid(['SG.', '...', '...']);
  assert.equal(result.distance, 1);
  assert.deepEqual(result.path, points([0, 0], [1, 0]));
  assert.deepEqual(result.visited, points([0, 0], [1, 0]));
  assert.deepEqual(result.distances, [[0, 1, 2], [1, 2, 3], [2, 3, 4]]);
  assert.equal(result.reachable, 9);
  assert.equal(result.shortestPaths, 1);
  const origin = point(1, 0);
  const atGoal = analyzeGrid(['SG.', '...', '...'], origin);
  assert.deepEqual(atGoal, {
    distance: 0, path: [origin], visited: [origin],
    distances: [[1, 0, 1], [2, 1, 2], [3, 2, 3]],
    shortestPaths: 1, reachable: 9,
  });
  assert.deepEqual(analyzeGrid(['SG.', '...', '...'], point(2, 2)).path, points([2, 2], [2, 1], [2, 0], [1, 0]));
});

test('distinguishes walls, disconnected cells and a reachable detour', () => {
  const blocked = analyzeGrid(['S#G', '.#.', '.#.']);
  assert.deepEqual(blocked, {
    distance: null, path: [], visited: points([0, 0], [0, 1], [0, 2]),
    distances: [[0, null, null], [1, null, null], [2, null, null]], shortestPaths: 0, reachable: 3,
  });
  assert.equal(analyzeGrid(['S#G', '.#.', '.#.'], point(2, 2)).distance, 2);
  const detour = analyzeGrid(['S#G', '.#.', '...']);
  assert.equal(detour.distance, 6);
  assert.equal(detour.shortestPaths, 1);
  assert.deepEqual(detour.path, points([0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0]));
  const tied = analyzeGrid(['S...', '.#..', '...G']);
  assert.equal(tied.distance, 5);
  assert.equal(tied.shortestPaths, 4);
  assert.equal(tied.reachable, 11);
  assert.equal(tied.distances[1][1], null);
});

test('counts all shortest routes on the maximum supported open grid', () => {
  const grid = ['S.........', ...Array(8).fill('..........'), '.........G'];
  const result = analyzeGrid(grid);
  assert.equal(result.distance, 18);
  assert.equal(result.path.length, 19);
  assert.equal(result.shortestPaths, 48620);
  assert.equal(result.reachable, 100);
  assert.equal(result.visited.length, 100);
});

test('paints many cells without erasing markers or mutating the input', () => {
  const grid = Object.freeze(['S..', '.#.', '..G']);
  const stroke = Object.freeze(points([0, 0], [1, 0], [1, 0], [1, 1], [2, 2]));
  const painted = gridAfterStroke(grid, stroke, '#');
  assert.deepEqual(painted, ['S#.', '.#.', '..G']);
  assert.deepEqual(gridAfterStroke(painted, stroke, '.'), ['S..', '...', '..G']);
  assert.deepEqual(grid, ['S..', '.#.', '..G']);
  const empty = gridAfterStroke(grid, [], '#');
  assert.deepEqual(empty, grid);
  assert.notEqual(empty, grid);
});

test('moves markers to the terminal stroke point and swaps when the other marker is there', () => {
  const grid = ['S..', '.#.', '..G'];
  assert.deepEqual(gridAfterStroke(grid, points([1, 0], [1, 1]), 'S'), ['...', '.S.', '..G']);
  assert.deepEqual(gridAfterStroke(grid, points([1, 0], [2, 2]), 'S'), ['G..', '.#.', '..S']);
  assert.deepEqual(gridAfterStroke(grid, points([1, 0], [0, 0]), 'G'), ['G..', '.#.', '..S']);
  assert.deepEqual(gridAfterStroke(grid, points([1, 1], [0, 0]), 'S'), grid);
  assert.deepEqual(gridAfterStroke(grid, points([1, 1]), 'G'), ['S..', '.G.', '...']);
});

test('rejects malformed grids, invalid origins, invalid strokes and tools', () => {
  const grid = ['S..', '.#.', '..G'];
  for (const invalid of [
    [], ['S.G', '...'], ['S..', '...', '.G'], ['S..', '...', '...'], ['SS.', '...', '..G'],
    ['S..', '.?.', '..G'], ['S..........', '...........', '..........G'],
    ['S..', '...', ...Array(8).fill('...'), '..G'], null,
  ]) {
    assert.throws(() => analyzeGrid(invalid));
    assert.throws(() => gridAfterStroke(invalid, [], '#'));
  }
  for (const invalid of [point(-1, 0), point(0, 3), point(1.5, 1), point(NaN, 0), null]) {
    assert.throws(() => analyzeGrid(grid, invalid));
    assert.throws(() => gridAfterStroke(grid, [point(0, 1), invalid], '#'));
  }
  assert.throws(() => analyzeGrid(grid, point(1, 1)));
  assert.throws(() => gridAfterStroke(grid, Array(1), '#'));
  assert.throws(() => gridAfterStroke(grid, null, '#'));
  assert.throws(() => gridAfterStroke(grid, [], '?'));
  assert.deepEqual(grid, ['S..', '.#.', '..G']);
});
