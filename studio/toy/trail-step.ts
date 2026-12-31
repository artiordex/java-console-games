// Preview one edited command without executing the commands that follow it.
import { readMoves, replayRaw } from './trail-grid.js';
import type { Move } from './trail-grid.js';

export type TrailStepGrid = Readonly<{
  goal: number;
  rocks: readonly number[];
}>;

export type TrailStepPreview = {
  moves: Move[];
  path: number[];
  stop: 'edge' | 'rock' | null;
  solved: boolean;
};

export function previewStep(
  grid: TrailStepGrid,
  input: readonly Move[],
  index: number,
  replacement?: Move,
): TrailStepPreview {
  const moves = readMoves(input);
  if (!Number.isSafeInteger(index) || index < 0 || index >= moves.length) {
    throw new Error('고칠 화살표 칸을 골라 주세요.');
  }
  if (replacement !== undefined) moves[index] = readMoves([replacement])[0]!;

  const preview = replayRaw(grid, moves.slice(0, index + 1));
  return {
    moves,
    path: preview.path,
    stop: preview.stop,
    solved: preview.solved,
  };
}
