// 친구첩과 동화가 공유하는 1/100 단위 손그림 저장 형식.
import { DRAW_SIZE, inkBrush, inkPoint, MAX_STROKES, MAX_INK_POINTS, MAX_STROKE_POINTS } from './model.js';
import type { Point, Stroke } from './model.js';

const SCALE = 100;
const inkCache = new WeakMap<Stroke[], string>();

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function plainItems(value: unknown, min: number, max: number, label: string): unknown[] {
  // JSON.parse 결과에는 희소 배열이나 속성 접근자가 생기지 않음.
  requireCondition(Array.isArray(value) && value.length >= min && value.length <= max, label + '의 배열 범위를 확인하세요.');
  return value;
}

export function packed(value: number): number {
  return Math.round(value * SCALE) || 0;
}

export function encodeInk(ink: Stroke[]): string {
  const cached = inkCache.get(ink);
  if (cached !== undefined) return cached;
  const data = ink.map(stroke => {
    const points: number[] = [];
    for (const point of stroke.points) points.push(packed(point.x), packed(point.y));
    return [stroke.color, packed(stroke.width), points];
  });
  const text = JSON.stringify(data);
  if (Object.isFrozen(ink)) inkCache.set(ink, text);
  return text;
}

export function unpack(value: unknown): number {
  requireCondition(typeof value === 'number' && Number.isSafeInteger(value), '저장 좌표는 정수여야 합니다.');
  return value / SCALE || 0;
}

function readStrokes(value: unknown, materialize: boolean): Stroke[] {
  let pointsLeft = MAX_INK_POINTS;
  const ink: Stroke[] = [];
  for (const stroke of plainItems(value, 0, MAX_STROKES, '낙서')) {
    const [color, width, pointData] = plainItems(stroke, 3, 3, '저장한 선');
    const flat = plainItems(pointData, 2, Math.min(MAX_STROKE_POINTS, pointsLeft) * 2, '저장한 선의 좌표');
    requireCondition(flat.length % 2 === 0, '그림 좌표가 빠져 있습니다.');
    const brush = inkBrush(color, unpack(width));
    pointsLeft -= flat.length / 2;
    if (materialize) {
      const points: Point[] = [];
      for (let i = 0; i < flat.length; i += 2) {
        points.push(inkPoint(unpack(flat[i]), unpack(flat[i + 1])));
      }
      ink.push({ ...brush, points });
    } else {
      // A packed coordinate is an integer number of hundredths. Checking
      // its bounds here avoids allocating a temporary point for every dot.
      for (let i = 0; i < flat.length; i++) {
        const value = flat[i];
        requireCondition(typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= DRAW_SIZE * SCALE,
          '저장한 그림 좌표의 범위를 확인해 주세요.');
      }
    }
  }
  return ink;
}

export function decodeInk(value: unknown): Stroke[] {
  return readStrokes(value, true);
}

/** Inspect the already parsed JSON without building a second point array. */
export function checkedStrokeCount(value: unknown): number {
  readStrokes(value, false);
  return (value as unknown[]).length;
}

/** Validate every point up front. Keep only the packed string for unopened stories. */
export function checkPackedInk(drawing: string): void {
  const value: unknown = JSON.parse(drawing);
  readStrokes(value, false);
  requireCondition(JSON.stringify(value) === drawing, '저장된 그림의 표기 형식을 확인해 주세요.');
}
