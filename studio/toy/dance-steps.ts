// 네 방향 고정 간격의 입력을 기존 고정 틱 춤으로 바꾼다.
import { apply, danceFrom, initial } from './model.js';
import type { Frame, Point } from './model.js';
import type { Move } from './adventure.js';

export const STEP_LIMIT = 16;
const STEP_DISTANCE = 80;
const STEP_MS = 320;
const DELTA: Readonly<Record<Move, Point>> = {
  up: { x: 0, y: -STEP_DISTANCE },
  right: { x: STEP_DISTANCE, y: 0 },
  down: { x: 0, y: STEP_DISTANCE },
  left: { x: -STEP_DISTANCE, y: 0 },
};

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function readMoves(value: unknown): Move[] {
  requireCondition(
    Array.isArray(value) && value.length <= STEP_LIMIT && Reflect.ownKeys(value).length === value.length + 1,
    '화살표는 0~' + STEP_LIMIT + '개를 차례대로 입력해야 합니다.',
  );
  const moves: Move[] = [];
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    requireCondition(descriptor?.enumerable && 'value' in descriptor, '화살표 입력이 비어 있습니다.');
    const move: unknown = descriptor.value;
    requireCondition(typeof move === 'string' && Object.hasOwn(DELTA, move), '알 수 없는 화살표입니다.');
    moves.push(move as Move);
  }
  return moves;
}

/** 시작점을 포함한 80 단위 격자 경로와 같은 춤 재생 프레임을 만든다. */
export function stepDance(origin: Point, input: readonly Move[]): { points: Point[]; frames: Frame[] } {
  const moves = readMoves(input);
  let state = apply(initial(), { type: 'move', position: origin });
  const points: Point[] = [{ ...state.position }];
  for (const move of moves) {
    const delta = DELTA[move];
    state = apply(state, {
      type: 'move',
      position: { x: state.position.x + delta.x, y: state.position.y + delta.y },
    });
    points.push({ ...state.position });
  }
  const samples = points.map((point, index) => ({ ...point, ms: index * STEP_MS }));
  return { points, frames: danceFrom(samples) };
}

/** Replace one recorded arrow and replay the complete edited sequence. */
export function previewDanceStep(
  origin: Point, input: readonly Move[], index: number, direction: Move,
): { moves: Move[]; points: Point[]; frames: Frame[] } {
  const moves = readMoves(input);
  requireCondition(Number.isSafeInteger(index) && index >= 0 && index < moves.length,
    '고칠 화살표 칸을 확인해 주세요.');
  requireCondition(typeof direction === 'string' && Object.hasOwn(DELTA, direction), '알 수 없는 화살표입니다.');
  const edited = [...moves];
  edited[index] = direction;
  const { points, frames } = stepDance(origin, edited);
  return { moves: edited, points, frames };
}

