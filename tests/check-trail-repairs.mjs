// 저장 불가 배치까지 포함해, 지도에서 반복 없는 모든 8칸 이내 길을 독립적으로 열거한다.
import assert from 'node:assert/strict';
import { rockHint } from '../target/ts/studio/toy/trail-repair.js';

const start = 8;
const cells = Array.from({ length: 12 }, (_, i) => i).filter(i => i !== start);
const paths = Array.from({ length: 12 }, () => []);
function enumerate(tile, visits) {
  paths[tile].push(visits);
  if (visits.length === 8) return;
  for (const next of [tile + 1, tile - 4, tile + 4, tile - 1]) {
    if (next < 0 || next >= 12 || Math.abs(tile % 4 - next % 4) > 1 ||
        next === start || visits.includes(next)) continue;
    enumerate(next, [...visits, next]);
  }
}
enumerate(start, []);
let total = 0, fixed = 0, max = 0;
for (const goal of cells) {
  // DFS visits right, up, down and left in order. Stable sort breaks ties by move count.
  const routes = paths[goal].sort((a, b) => a.length - b.length);
  const hints = new Map();
  for (let mask = 0; mask < 2 ** cells.length; mask++) {
    const rocks = cells.filter((_, i) => mask & (1 << i));
    const board = { version: 1, goal, rocks };
    let best;
    for (const path of routes) {
      const removed = path.filter(cell => rocks.includes(cell));
      if (!best || best.length > removed.length) best = removed;
      if (!best.length) break;
    }
    const hint = rockHint(board);
    assert.deepEqual(hint, best.length ? { cell: best[0], count: best.length } : null, JSON.stringify(board));
    assert.deepEqual(rockHint({ ...board, rocks: rocks.slice().reverse() }), hint);
    hints.set(mask, hint);
    total++;
    if (hint) {
      assert.ok(rocks.includes(hint.cell));
      const reduced = mask & ~(1 << cells.indexOf(hint.cell));
      assert.equal(hints.get(reduced)?.count ?? 0, hint.count - 1);
      max = Math.max(max, hint.count);
      fixed++;
    }
  }
}
console.log('배치', total, '도움이 필요한 길', fixed, '가장 많은 돌 빼기', max, '개, 한 번에 한 돌씩 대조 통과');
