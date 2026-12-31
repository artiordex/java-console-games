// 점을 누르면 그 아래 가장 위에 있는 한 획만 지우는 지오메트리 도구.
import { apply, initial } from './model.js';
import type { Point, Stroke } from './model.js';

export const ERASER_HIT_RADIUS = 14;

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function pointDistanceSquared(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / length,
  ));
  const x = start.x + t * dx;
  const y = start.y + t * dy;
  return (point.x - x) ** 2 + (point.y - y) ** 2;
}

/** Remove the topmost stroke hit by one eraser tap; return null when it misses. */
export function eraseTopStrokeAt(
  ink: readonly Stroke[],
  point: Point,
  radius = ERASER_HIT_RADIUS,
): Stroke[] | null {
  requireCondition(typeof radius === 'number' && Number.isFinite(radius) && radius >= 0 && radius <= 100,
    '지우개 범위를 확인하세요.');
  const checkedInk = apply(initial(), { type: 'draw', ink: ink as Stroke[] }).ink;
  const checkedPoint = apply(initial(), {
    type: 'draw',
    ink: [{ color: '#000000', width: 1, points: [point] }],
  }).ink[0]!.points[0]!;

  for (let index = checkedInk.length - 1; index >= 0; index--) {
    const stroke = checkedInk[index]!;
    const hitRadius = radius + stroke.width / 2;
    const limit = hitRadius * hitRadius;
    const points = stroke.points;
    const hit = points.length === 1
      ? pointDistanceSquared(checkedPoint, points[0]!, points[0]!) <= limit
      : points.slice(1).some((end, pointIndex) =>
          pointDistanceSquared(checkedPoint, points[pointIndex]!, end) <= limit,
        );
    if (hit) return checkedInk.filter((_, candidate) => candidate !== index);
  }
  return null;
}

