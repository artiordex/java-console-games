// 직접 배치한 돌과 별을 같은 격자 규칙으로 검사하고 결정적으로 재생한다.
import { COLS, PATH_LIMIT, ROWS, START, TIE_ORDER, distancesToGoal, readMoves, replayRaw, transition } from './trail-grid.js';
import type { Move, TrailReplay } from './trail-grid.js';

export const CUSTOM_TRAIL_VERSION = 1 as const;
export type CustomTrail = {
  version: typeof CUSTOM_TRAIL_VERSION;
  goal: number;
  rocks: number[];
};

export type CustomTrailIssue =
  | 'shape'
  | 'version'
  | 'goal'
  | 'rocks'
  | 'rock-index'
  | 'duplicate-rock'
  | 'goal-blocked'
  | 'start-blocked'
  | 'no-route';

export type CustomTrailReview =
  | { valid: true; trail: CustomTrail; solution: Move[]; reachable: number[]; firstMoves: Move[] }
  | { valid: false; code: CustomTrailIssue; message: string; reachable: number[] };

export type CustomTrailReplay = TrailReplay;

class TrailError extends Error {
  constructor(readonly code: CustomTrailIssue, message: string) {
    super(message);
  }
}

function fail(code: CustomTrailIssue, message: string): never {
  throw new TrailError(code, message);
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return fail('shape', '길 배치는 판본, 별, 돌 목록이 있는 객체여야 해요.');
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return fail('shape', '길 배치의 항목을 확인해요.');
  }
  const data = value as Record<string, unknown>;
  const allowed = ['goal', 'rocks', 'version'];
  if (Reflect.ownKeys(data).length !== allowed.length || !allowed.every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(data, key);
    return descriptor?.enumerable && 'value' in descriptor;
  })) {
    return fail('shape', '길 배치에는 판본, 별 한 칸, 돌 목록만 있어야 해요.');
  }
  return data;
}

function readBoard(value: unknown, editing = false): CustomTrail {
  const data = object(value);
  if (data.version !== CUSTOM_TRAIL_VERSION) {
    return fail('version', '이 길 배치 판본은 아직 열 수 없어요.');
  }
  const cellCount = COLS * ROWS;
  if (typeof data.goal !== 'number' || !Number.isInteger(data.goal) || data.goal < 0 || data.goal >= cellCount) {
    return fail('goal', '별은 4×3 길 안의 칸에 놓아야 해요.');
  }
  if (!Array.isArray(data.rocks) || data.rocks.length > cellCount ||
      Reflect.ownKeys(data.rocks).length !== data.rocks.length + 1) {
    return fail('rocks', '돌 목록을 확인해요.');
  }
  const rocks: number[] = [];
  for (let index = 0; index < data.rocks.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(data.rocks, String(index));
    if (!descriptor?.enumerable || !('value' in descriptor)) {
      return fail('rocks', '돌 목록에 빈 칸이 있어요.');
    }
    const rock: unknown = descriptor.value;
    if (typeof rock !== 'number' || !Number.isInteger(rock) || rock < 0 || rock >= cellCount) {
      return fail('rock-index', '돌은 4×3 길 안의 칸에 놓아야 해요.');
    }
    if (rocks.includes(rock)) return fail('duplicate-rock', '같은 칸에 돌을 두 번 놓을 수 없어요.');
    rocks.push(rock);
  }
  if (!editing && rocks.includes(data.goal)) return fail('goal-blocked', '별과 돌은 같은 칸에 둘 수 없어요.');
  if (rocks.includes(START)) return fail('start-blocked', '친구가 서 있는 출발 칸에는 돌을 놓을 수 없어요.');
  return { version: CUSTOM_TRAIL_VERSION, goal: data.goal, rocks };
}

// 별을 돌 위로 옮긴 순간이나 길을 막은 상태도 편집 중에는 잠시 보관할 수 있다.
// 친구첩에 저장하거나 재생할 때는 계속 validTrail / reviewCustomTrail을 거친다.
export function editablePlacement(value: unknown): CustomTrail {
  const board = readBoard(value, true);
  board.rocks.sort((a, b) => a - b);
  return board;
}

function search(trail: CustomTrail): { solution: Move[] | null; reachable: number[] } {
  const queue: Array<{ tile: number; path: Move[] }> = [{ tile: START, path: [] }];
  const shortest = new Map<number, number>([[START, 0]]);
  const reachable = new Set<number>([START]);
  let solution: Move[] | null = null;
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index]!;
    if (node.tile === trail.goal && solution === null) solution = node.path;
    if (node.path.length === PATH_LIMIT) continue;
    for (const move of TIE_ORDER) {
      const result = transition(trail, node.tile, move);
      if (result.stop) continue;
      const steps = node.path.length + 1;
      reachable.add(result.tile);
      if (shortest.has(result.tile)) continue;
      shortest.set(result.tile, steps);
      queue.push({ tile: result.tile, path: [...node.path, move] });
    }
  }
  return { solution, reachable: [...reachable].sort((a, b) => a - b) };
}

/** Inspect an editable board, returning a child-readable reason when it is not playable. */
export function reviewCustomTrail(value: unknown): CustomTrailReview {
  let trail: CustomTrail;
  try {
    trail = readBoard(value);
  } catch (error) {
    if (error instanceof TrailError) return { valid: false, code: error.code, message: error.message, reachable: [] };
    throw error;
  }
  const result = search(trail);
  if (!result.solution) {
    return {
      valid: false,
      code: 'no-route',
      message: `이 배치에서는 8칸 안에 별까지 갈 수 없어요. ${result.reachable.length}칸에서 길이 막혔어요.`,
      reachable: result.reachable,
    };
  }
  return {
    valid: true,
    trail,
    solution: result.solution,
    reachable: result.reachable,
    firstMoves: nextCustomTrailMoves(trail, []),
  };
}

/** Return every next arrow that still leaves a solution within the fixed budget. */
export function nextCustomTrailMoves(value: unknown, prefixInput: readonly Move[]): Move[] {
  const trail = readBoard(value);
  const prefix = readMoves(prefixInput);
  const replay = replayRaw(trail, prefix);
  if (replay.stop || replay.solved || prefix.length >= PATH_LIMIT) return [];
  const distances = distancesToGoal(trail);
  const remaining = PATH_LIMIT - prefix.length - 1;
  const tile = replay.path.at(-1)!;
  return TIE_ORDER.filter(move => {
    const result = transition(trail, tile, move);
    if (result.stop) return false;
    return (distances.get(result.tile) ?? Infinity) <= remaining;
  });
}

/** Replay a program on a valid custom board using the same edge, rock and budget rules. */
export function replayCustomTrail(value: unknown, movesInput: readonly Move[]): CustomTrailReplay {
  const review = reviewCustomTrail(value);
  if (!review.valid) throw new Error(review.message);
  return replayRaw(review.trail, readMoves(movesInput));
}


/** Store a canonical, isolated board in a friend or an individual tale page. */
export function validTrail(value: unknown): CustomTrail {
  const result = reviewCustomTrail(value);
  if (!result.valid) throw new Error(result.message);
  const trail = result.trail;
  trail.rocks.sort((a,b) => a-b);
  Object.freeze(trail.rocks);
  return Object.freeze(trail);
}
