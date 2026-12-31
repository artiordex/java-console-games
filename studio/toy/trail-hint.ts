// 현재 명령을 최대한 보존하면서 가장 짧은 결정적 보완 한 칸을 고른다.
import { trails, walk } from './adventure.js';
import { hintForReplay } from './trail-grid.js';
import type { Move, TrailHint } from './trail-grid.js';

export function trailHint(level: number, moves: readonly Move[]): TrailHint | null {
  const result = walk(level, moves);
  return hintForReplay(trails[level]!, result);
}
