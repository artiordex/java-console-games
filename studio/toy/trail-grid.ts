// 친구의 이야기나 저장소에 의존하지 않는 공통 이동 규칙.
export const arrows = { up: '↑', down: '↓', left: '←', right: '→' };
export type Move = keyof typeof arrows;
export const directions = { up: '위', down: '아래', left: '왼쪽', right: '오른쪽' };
export const PATH_LIMIT = 8;
export const START = 8;
export const COLS = 4;
export const ROWS = 3;
const DELTA: Readonly<Record<Move, number>> = {
  up: -COLS,
  right: 1,
  down: COLS,
  left: -1,
};

type Grid = { goal: number; rocks: readonly number[] };
export type TrailReplay = {
  path: number[];
  stop: 'edge' | 'rock' | null;
  solved: boolean;
};

export function readMoves(value: unknown): Move[] {
  if (!Array.isArray(value) || value.length > PATH_LIMIT ||
      Reflect.ownKeys(value).length !== value.length + 1) {
    throw new Error(`화살표는 0~${PATH_LIMIT}개를 차례대로 입력해야 해요.`);
  }
  const moves: Move[] = [];
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor?.enumerable || !('value' in descriptor)) throw new Error('화살표 입력이 비어 있어요.');
    const move: unknown = descriptor.value;
    if (typeof move !== 'string' || !Object.hasOwn(DELTA, move)) throw new Error('알 수 없는 화살표예요.');
    moves.push(move as Move);
  }
  return moves;
}

export function transition(
  trail: Grid,
  tile: number,
  move: Move,
): { tile: number; stop: null } | { tile: number; stop: 'edge' | 'rock' } {
  const next = tile + DELTA[move];
  if (next < 0 || next >= COLS * ROWS || Math.abs(tile % COLS - next % COLS) > 1) {
    return { tile, stop: 'edge' };
  }
  if (trail.rocks.includes(next)) return { tile, stop: 'rock' };
  return { tile: next, stop: null };
}

export function replayRaw(trail: Grid, moves: readonly Move[]): TrailReplay {
  const path = [START];
  let stop: TrailReplay['stop'] = null;
  for (const move of moves) {
    if (stop) continue;
    const result = transition(trail, path.at(-1)!, move);
    if (result.stop) stop = result.stop;
    else path.push(result.tile);
  }
  return { path, stop, solved: stop === null && path.at(-1) === trail.goal };
}

// Fixed tie-breaking belongs to the rule, independently of screen layout.
export const TIE_ORDER: readonly Move[] = Object.freeze(['right', 'up', 'down', 'left'] as const);
export const PAD_ORDER: readonly Move[] = Object.freeze(['left', 'up', 'down', 'right'] as const);

export function distancesToGoal(trail: Grid): Map<number, number> {
  const distance = new Map<number, number>([[trail.goal, 0]]);
  const queue = [trail.goal];
  for (let index = 0; index < queue.length; index++) {
    const tile = queue[index]!;
    for (const move of TIE_ORDER) {
      const result = transition(trail, tile, move);
      if (result.stop || distance.has(result.tile)) continue;
      distance.set(result.tile, distance.get(tile)! + 1);
      queue.push(result.tile);
    }
  }
  return distance;
}

export type TrailHint = { keep: number; move: Move | null };

/** Choose the longest usable prefix. Reaching the star takes priority over
 * keeping a detour. Traverse the grid backwards only once for all prefixes. */
export function hintForReplay(trail: Grid, result: TrailReplay): TrailHint | null {
  if (result.solved) return null;
  const goalAt = result.path.lastIndexOf(trail.goal);
  if (goalAt >= 0) return { keep: goalAt, move: null };
  const distance = distancesToGoal(trail);
  for (let keep = result.path.length - 1; keep >= 0; keep--) {
    const tile = result.path[keep]!;
    const steps = distance.get(tile);
    if (steps === undefined || keep + steps > PATH_LIMIT) continue;
    for (const move of TIE_ORDER) {
      const next = transition(trail, tile, move);
      if (!next.stop && distance.get(next.tile) === steps - 1) return { keep, move };
    }
  }
  return null;
}
