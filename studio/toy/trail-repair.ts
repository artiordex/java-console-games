// 막힌 길에서 아이가 놓은 돌을 최대한 남기는 한 수만 알려 준다.
import { editablePlacement } from './custom-trail.js';
import { COLS, ROWS, PATH_LIMIT, START, TIE_ORDER, transition } from './trail-grid.js';

export type RockHint = Readonly<{ cell: number; count: number }>;
type Route = { first: number | null; cost: number; steps: number };

/**
 * 배치 판본 1의 4×3 지도에서 최대 8칸. 돌 수, 이동 칸 수, 화살표 순으로 고른다.
 * 최적 경로에는 순환이 없으므로 돌 칸을 지날 때마다 비용 1을 세어도 된다.
 * 각 층은 직전 층만 읽으며, 칸마다 네 방향을 한 번씩만 살펴본다.
 */
export function rockHint(value: unknown): RockHint | null {
  const board = editablePlacement(value);
  const empty = { goal: board.goal, rocks: [] };
  const stones = new Set(board.rocks);
  const tiles = Array.from({ length: ROWS * COLS }, (_, tile) => tile);
  const finish: Route = { first: null, cost: 0, steps: 0 };
  let routes: (Route | undefined)[] = tiles.map(tile => tile === board.goal ? finish : undefined);
  for (let budget = 1; budget <= PATH_LIMIT; budget++) {
    routes = tiles.map(tile => {
      if (tile === board.goal) return finish;
      let best: Route | undefined;
      for (const move of TIE_ORDER) {
        const next = transition(empty, tile, move);
        if (next.stop) continue;
        const tail = routes[next.tile];
        if (!tail) continue;
        const rock = stones.has(next.tile);
        const cost = tail.cost + Number(rock);
        const steps = tail.steps + 1;
        if (!best || cost < best.cost || (cost === best.cost && steps < best.steps)) {
          best = { first: rock ? next.tile : tail.first, cost, steps };
        }
      }
      return best;
    });
  }
  const route = routes[START];
  return route && route.first !== null ? Object.freeze({ cell: route.first, count: route.cost }) : null;
}
