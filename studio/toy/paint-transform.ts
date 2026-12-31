import { apply, DRAW_SIZE, inkPoint, initial } from './model.js';
import type { Stroke } from './model.js';

/** Return an independent, validated copy mirrored across the middle of the paper. */
export function flipInkHorizontally(ink: readonly Stroke[]): Stroke[] {
  const checked = apply(initial(), { type: 'draw', ink: [...ink] }).ink;
  return checked.map(stroke => ({
    color: stroke.color,
    width: stroke.width,
    points: stroke.points.map(point => inkPoint(DRAW_SIZE - point.x, point.y)),
  }));
}
