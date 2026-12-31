// studio/toy/sketch.ts · 실제 낙서의 선과 색에서 성장할 형태를 정함
import { DRAW_SIZE, MAX_INK_POINTS, MAX_STROKE_POINTS, MAX_STROKES } from './model.js';
import type { Point, Stroke } from './model.js';

export type Form = 'round' | 'wide' | 'tall' | 'spike';
export type Sketch = {
  form: Form;
  color: string;
  accent: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  colors: number;
  corners: number;
};

type Path = {
  points: Point[];
  distance: number[];
  length: number;
  closed: boolean;
};
type Corner = Point & { strength: number };
type End = { point: Point; away: Point; path: number };

const MAX_CORNERS = 64;
const CORNER_DOT = -0.342; // 약 110도 이하의 안쪽 각
const SHARP_DOT = 0.208; // 약 78도 이하의 안쪽 각
const REVERSE_DOT = 0.9998; // 같은 선을 되짚는 동작은 꼭짓점에서 제외

function gap(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function gapSquared(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function trace(stroke: Stroke, span: number, probe: number): Path | undefined {
  const points: Point[] = [];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of stroke.points) {
    if (!points.length || gapSquared(point, points[points.length - 1]!) > 0) points.push(point);
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  if (points.length < 2) return undefined;
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const closed = points.length >= 3 && gap(start, end) <= span * 0.025;
  // 작은 휜 채색선과 얼굴·발의 윤곽은 몸 전체의 형태 판정에서 영향을 줄임.
  // 열린 획은 여러 번 이어 그린 외곽선일 수 있으므로 더 짧은 길이도 고려함.
  if (Math.max(right - left, bottom - top) < span * (closed ? 0.30 : 0.18)) return undefined;
  if (closed && gapSquared(start, end) > 0) points.push(start);
  const distance = [0];
  for (let i = 1; i < points.length; i++) {
    distance.push(distance[i - 1]! + gap(points[i - 1]!, points[i]!));
  }
  const length = distance[distance.length - 1]!;
  if (length < 2 * probe) return undefined;
  return { points, distance, length, closed };
}

/** 입력 점 수와 관계없이 선을 따라 일정 거리만큼 떨어진 좌표를 보간함. */
function positionAt(path: Path, distance: number): Point {
  const t = path.closed
    ? ((distance % path.length) + path.length) % path.length
    : Math.max(0, Math.min(path.length, distance));
  let lo = 0;
  let hi = path.distance.length - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (path.distance[mid]! > t) hi = mid;
    else lo = mid;
  }
  const a = path.points[lo]!;
  const b = path.points[hi]!;
  const start = path.distance[lo]!;
  const fraction = (t - start) / (path.distance[hi]! - start);
  return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
}

/** 바깥쪽으로 뻗는 두 선의 방향이 가까울수록 각이 날카로움. */
function strength(a: Point, b: Point, probe: number): number | undefined {
  const lengthA = Math.hypot(a.x, a.y);
  const lengthB = Math.hypot(b.x, b.y);
  // 작은 고리나 떨림으로 양옆의 점이 거의 같은 곳에 오는 경우를 제외함.
  if (Math.min(lengthA, lengthB) < probe * 0.65) return undefined;
  const dot = Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / (lengthA * lengthB)));
  return dot >= CORNER_DOT && dot < REVERSE_DOT ? dot : undefined;
}

function relative(point: Point, origin: Point): Point {
  return { x: point.x - origin.x, y: point.y - origin.y };
}

function pathCorners(path: Path, probe: number): Corner[] {
  const corners: Corner[] = [];
  const start = path.closed ? 0 : 1;
  const end = path.points.length - 1;
  for (let i = start; i < end; i++) {
    const d = path.distance[i]!;
    if (!path.closed && (d < probe || d + probe > path.length)) continue;
    const point = path.points[i]!;
    const before = positionAt(path, d - probe);
    const after = positionAt(path, d + probe);
    const score = strength(relative(before, point), relative(after, point), probe);
    if (score !== undefined) corners.push({ ...point, strength: score });
  }
  return corners;
}

/** 여러 획으로 그린 외곽선은 가까운 끝점의 방향도 비교함. */
function joinedCorners(paths: readonly Path[], probe: number, span: number): Corner[] {
  const ends: End[] = [];
  paths.forEach((path, index) => {
    if (path.closed) return;
    ends.push({ point: path.points[0]!, away: positionAt(path, probe), path: index });
    ends.push({
      point: path.points[path.points.length - 1]!,
      away: positionAt(path, path.length - probe),
      path: index,
    });
  });
  const tolerance = Math.max(0.5, span * 0.025);
  const pairs: { a: number; b: number; distance: number }[] = [];
  for (let a = 0; a < ends.length; a++) {
    for (let b = a + 1; b < ends.length; b++) {
      const first = ends[a]!;
      const second = ends[b]!;
      if (first.path === second.path) continue;
      const distance = gapSquared(first.point, second.point);
      if (distance <= tolerance ** 2) pairs.push({ a, b, distance });
    }
  }
  // 가장 가까운 연결부터 선택하고 동률은 선 입력 순서로 정함.
  pairs.sort((a, b) => a.distance - b.distance || a.a - b.a || a.b - b.b);
  const used = new Set<number>();
  const corners: Corner[] = [];
  for (const { a, b } of pairs) {
    if (used.has(a) || used.has(b)) continue;
    used.add(a);
    used.add(b);
    const first = ends[a]!;
    const second = ends[b]!;
    const score = strength(relative(first.away, first.point), relative(second.away, second.point), probe);
    if (score !== undefined) {
      corners.push({
        x: (first.point.x + second.point.x) / 2,
        y: (first.point.y + second.point.y) / 2,
        strength: score,
      });
    }
  }
  return corners;
}

function distinctCorners(candidates: Corner[], span: number): Corner[] {
  // 한 꼭짓점에서 여러 번 입력된 좌표나 같은 그림을 따라 그린 선을 하나로 합침.
  candidates.sort((a, b) => b.strength - a.strength || a.x - b.x || a.y - b.y);
  const radiusSquared = Math.max(0.75, span * 0.065) ** 2;
  const corners: Corner[] = [];
  for (const candidate of candidates) {
    if (corners.some(corner => gapSquared(corner, candidate) <= radiusSquared)) continue;
    corners.push(candidate);
    if (corners.length === MAX_CORNERS) break;
  }
  return corners;
}

function shape(width: number, height: number, corners: readonly Corner[]): Form {
  const ratio = Math.max(width / height, height / width);
  const sharp = corners.filter(corner => corner.strength >= SHARP_DOT).length;
  // 직각삼각형도 두 날카로운 각과 하나의 직각으로 뾰족한 형태에 포함함.
  if (ratio <= 1.8 && sharp >= 2 && corners.length >= 3) return 'spike';
  if (width >= height * 1.5) return 'wide';
  if (height >= width * 1.5) return 'tall';
  return 'round';
}

/**
 * 모델의 선 좌표를 그대로 사용함. 같은 기하 모양은 입력 빈도나 녹화 시간에
 * 좌우되지 않도록 거리 기반의 각과 선의 면적 추정치로 분류함.
 */
export function analyzeInk(ink: readonly Stroke[]): Sketch {
  if (!ink.length || ink.length > MAX_STROKES) throw new Error('분석할 그림이 필요합니다.');
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let points = 0;
  const weights = new Map<string, number>();

  for (const stroke of ink) {
    if (!/^#[0-9a-f]{6}$/i.test(stroke.color) || !Number.isFinite(stroke.width) ||
        stroke.width < 1 || stroke.width > 40 || !stroke.points.length ||
        stroke.points.length > MAX_STROKE_POINTS) throw new Error('그림 선의 범위를 확인하세요.');
    points += stroke.points.length;
    if (points > MAX_INK_POINTS) throw new Error('그림 좌표 수를 확인하세요.');
    const radius = stroke.width / 2;
    let length = 0;
    let previous: Point | undefined;
    for (const point of stroke.points) {
      const { x, y } = point;
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > DRAW_SIZE || y < 0 || y > DRAW_SIZE) {
        throw new Error('그림 좌표의 범위를 확인하세요.');
      }
      left = Math.min(left, x - radius);
      right = Math.max(right, x + radius);
      top = Math.min(top, y - radius);
      bottom = Math.max(bottom, y + radius);
      if (previous) length += gap(previous, point);
      previous = point;
    }
    const key = stroke.color.toLowerCase();
    // 선 길이 × 굵기와 둥근 끝의 면적. 점도 원 하나의 면적을 가짐.
    const area = length * stroke.width + Math.PI * radius ** 2;
    weights.set(key, (weights.get(key) ?? 0) + area);
  }

  // 작은 부동소수점 차이는 버리고 동률은 색 코드 순서로 정함.
  const palette = [...weights.entries()].sort(([a, x], [b, y]) =>
    Math.round(y * 100) - Math.round(x * 100) || (a < b ? -1 : a > b ? 1 : 0));
  const color = palette[0]![0];
  const accent = palette[1]?.[0] ?? color;

  const width = right - left;
  const height = bottom - top;
  const span = Math.max(width, height);
  const probe = Math.max(0.75, span * 0.045);
  const paths: Path[] = [];
  for (const stroke of ink) {
    const path = trace(stroke, span, probe);
    if (path) paths.push(path);
  }
  const candidates = paths.flatMap(path => pathCorners(path, probe));
  candidates.push(...joinedCorners(paths, probe, span));
  const corners = distinctCorners(candidates, span);
  return {
    form: shape(width, height, corners),
    color, accent, left, top, right, bottom,
    colors: palette.length,
    corners: corners.length,
  };
}
