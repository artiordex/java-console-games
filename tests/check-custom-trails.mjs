// npm test 후 실행. 모든 출발점 밖의 별과 나머지 열 칸의 돌 배치를 독립적으로 대조한다.
import assert from 'node:assert/strict';
import { reviewCustomTrail, nextCustomTrailMoves, replayCustomTrail } from '../target/ts/studio/toy/custom-trail.js';
import { hintForReplay } from '../target/ts/studio/toy/trail-grid.js';

const start = 8, size = 12, budget = 8;
const cells = Array.from({ length: size }, (_, i) => i);
const byCell = cells.map(i => [
  ['right', i % 4 < 3 ? i + 1 : -1],
  ['up', i >= 4 ? i - 4 : -1],
  ['down', i < 8 ? i + 4 : -1],
  ['left', i % 4 > 0 ? i - 1 : -1],
].filter(([, next]) => next >= 0));

let trials = 0, solved = 0, states = 0;
for (const goal of cells) {
  if (goal === start) continue;
  const allowed = cells.filter(i => i !== start && i !== goal);
  for (let mask = 0; mask < 2 ** allowed.length; mask++) {
    const rocks = allowed.filter((_, index) => mask & (1 << index));
    const board = { version: 1, goal, rocks };
    const review = reviewCustomTrail(board);
    trials++;
    // Synchronous relaxation reads only the previous layer. It is independent
    // from the production queue, its visited set, and its move implementation.
    const edges = byCell.map(neighbors => neighbors.filter(([, target]) => !rocks.includes(target)));
    let distance = cells.map(i => i === goal ? 0 : Infinity);
    for (let i = 0; i < budget; i++) {
      distance = distance.map((d, cell) => Math.min(d, ...edges[cell].map(([, next]) => distance[next] + 1)));
    }
    assert.equal(review.valid, distance[start] <= budget, JSON.stringify(board));
    if (review.valid) {
      solved++;
      const canonical = [];
      let at = start;
      while (at !== goal) {
        const [move, next] = edges[at].find(([, i]) => distance[i] === distance[at] - 1);
        canonical.push(move);
        at = next;
      }
      assert.deepEqual(review.solution, canonical);
      assert.equal(replayCustomTrail(board, canonical).solved, true);
    } else {
      assert.equal(review.code, 'no-route');
    }
    // For a fixed board, only (cell, used steps) affects the next moves.
    const reached = new Set();
    let layer = new Map([[start, []]]);
    for (let tick = 0; tick <= budget; tick++) {
      const following = new Map();
      for (const [cell, prefix] of layer) {
        reached.add(cell);
        const candidates = cell === goal ? [] : edges[cell]
          .filter(([, target]) => distance[target] + tick + 1 <= budget)
          .map(([direction]) => direction);
        assert.deepEqual(nextCustomTrailMoves(board, prefix), candidates);
        if (review.valid) {
          // Include routes that passed the star and routes with too few
          // remaining arrows. Pick a prefix using the independent distance table.
          const path = [start];
          for (const move of prefix) path.push(edges[path.at(-1)].find(([dir]) => dir === move)[1]);
          let expected = null;
          if (cell !== goal) {
            const reached = path.lastIndexOf(goal);
            if (reached >= 0) expected = { keep: reached, move: null };
            else {
              let keep = tick;
              while (distance[path[keep]] + keep > budget) keep--;
              const here = path[keep];
              const [move] = edges[here].find(([, to]) => distance[to] + 1 === distance[here]);
              expected = { keep, move };
            }
          }
          assert.deepEqual(hintForReplay(board, { path, stop: null, solved: cell === goal }), expected);
        }
        states++;
        for (const [direction, next] of edges[cell]) {
          if (!following.has(next)) following.set(next, [...prefix, direction]);
        }
      }
      layer = following;
    }
    assert.deepEqual(review.reachable, [...reached].sort((a,b) => a - b));
  }
}
assert.equal(trials, 11264);
console.log(`별·돌 배치 ${trials}개, 완성 가능 ${solved}개, 막힌 길 ${trials - solved}개, 위치와 사용 칸 수 ${states}가지 대조 통과`);
