// 모든 입력을 열거해 힌트의 보존 범위·최단 거리·동률 처리와 대조한다.
// npm test 뒤 node tests/check-trail-hints.mjs 로 별도 실행한다.
import assert from 'node:assert/strict';
import { walk, PATH_LIMIT, trails } from '../target/ts/studio/toy/adventure.js';
import { trailHint } from '../target/ts/studio/toy/trail-hint.js';

const directions = ['right', 'up', 'down', 'left'];

function* programs(moves = []) {
  yield moves;
  if (moves.length === PATH_LIMIT) return;
  for (const move of directions) yield* programs([...moves, move]);
}

for (const level of trails.keys()) {
  // Enumerate complete solutions first. At equal lengths, the first solution
  // in rule order wins. This oracle uses no graph search or hint helper.
  const shortest = new Map();
  let solved = 0;
  for (const moves of programs()) {
    if (!walk(level, moves).solved) continue;
    solved++;
    for (let i = 0; i <= moves.length; ++i) {
      const prefix = moves.slice(0, i).join();
      const previous = shortest.get(prefix);
      if (!previous || previous.length > moves.length) shortest.set(prefix, moves);
    }
  }
  assert.ok(solved > 0);
  let checked = 0;
  for (const moves of programs()) {
    const hint = trailHint(level, Object.freeze(moves));
    if (walk(level, moves).solved) assert.equal(hint, null);
    else {
      let expected;
      for (let keep = moves.length; keep >= 0; --keep) {
        const route = shortest.get(moves.slice(0, keep).join());
        if (!route) continue;
        if (route.length === keep) {
          expected = { keep, move: null };
          break;
        }
        expected ??= { keep, move: route[keep] };
      }
      assert.deepEqual(hint, expected, JSON.stringify({ level, moves, hint, expected }));
    }
    checked++;
  }
  assert.equal(checked, (4 ** (PATH_LIMIT + 1) - 1) / 3);
  console.log(`길 ${level + 1} · ${checked}가지 입력 일치 · 완성 경로 ${solved}개`);
}
