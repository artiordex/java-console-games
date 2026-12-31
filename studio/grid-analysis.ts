// 파일명: grid-analysis.ts
// 경로: studio/grid-analysis.ts
// 목적: 격자 퍼즐의 최단 경로 분석과 다중 칸 편집을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

export type Point = { x: number; y: number };
export type GridAnalysis = {
  distance: number | null;
  path: Point[];
  visited: Point[];
  distances: (number | null)[][];
  shortestPaths: number;
  reachable: number;
};
type Brush = '#' | '.' | 'G' | 'S';

// src/algorithms.rs의 GRID_DIRECTIONS와 같은 순서로 동점 경로를 선택함
const DIRECTIONS: readonly Point[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function gridShape(grid: readonly string[]) {
  if (!Array.isArray(grid) || grid.length < 3 || grid.length > 10) {
    throw new RangeError('격자는 세로 3~10칸이어야 합니다');
  }
  const width = typeof grid[0] === 'string' ? grid[0].length : 0;
  if (width < 3 || width > 10) throw new RangeError('격자는 가로 3~10칸이어야 합니다');
  for (const row of grid) {
    if (typeof row !== 'string' || row.length !== width || /[^.#SG]/.test(row)) {
      throw new Error('격자는 같은 길이의 행과 . # S G 문자로 구성해야 합니다');
    }
  }
  const cells = grid.join('');
  if (cells.split('S').length !== 2 || cells.split('G').length !== 2) {
    throw new Error('출발점 S와 도착점 G가 각각 하나 있어야 합니다');
  }
  return { width, height: grid.length, start: cells.indexOf('S'), goal: cells.indexOf('G'), cells };
}

function indexOf(point: Point, width: number, height: number): number {
  if (
    !point ||
    typeof point !== 'object' ||
    !Number.isInteger(point.x) ||
    !Number.isInteger(point.y) ||
    point.x < 0 ||
    point.x >= width ||
    point.y < 0 ||
    point.y >= height
  ) {
    throw new RangeError('좌표가 격자 범위를 벗어났습니다');
  }
  return point.y * width + point.x;
}

function pointOf(index: number, width: number): Point {
  return { x: index % width, y: Math.floor(index / width) };
}

// 제작 중 길이 끊기거나 실행 예산을 초과해도 거리와 탐색 상태 자체는 계산함
export function analyzeGrid(grid: readonly string[], origin?: Point): GridAnalysis {
  const { width, height, start, goal, cells } = gridShape(grid);
  const source = origin === undefined ? start : indexOf(origin, width, height);
  if (cells[source] === '#') throw new Error('벽에서는 탐색을 시작할 수 없습니다');

  const distances = Array<number | null>(cells.length).fill(null);
  const predecessors = Array<number>(cells.length).fill(-1);
  const ways = Array<number>(cells.length).fill(0);
  const queue = [source];
  const visited: Point[] = [];
  let reachedGoal = false;
  distances[source] = 0;
  ways[source] = 1;
  for (let index = 0; index < queue.length; index++) {
    const cell = queue[index];
    const { x, y } = pointOf(cell, width);
    if (!reachedGoal) visited.push({ x, y });
    if (cell === goal) reachedGoal = true;
    const distance = distances[cell]! + 1;
    for (const direction of DIRECTIONS) {
      const nx = x + direction.x;
      const ny = y + direction.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const next = ny * width + nx;
      if (cells[next] === '#') continue;
      if (distances[next] === null) {
        distances[next] = distance;
        predecessors[next] = cell;
        ways[next] = ways[cell];
        queue.push(next);
      } else if (distances[next] === distance) {
        ways[next] += ways[cell];
      }
    }
  }

  const path: Point[] = [];
  if (reachedGoal) {
    // 최초 발견된 전임자만 기록하여 방향 우선순위에 따른 최단 경로를 복원함
    for (let cell = goal; cell !== -1; cell = predecessors[cell]) path.push(pointOf(cell, width));
    path.reverse();
  }
  return {
    distance: distances[goal],
    path,
    visited,
    distances: Array.from({ length: height }, (_, y) => distances.slice(y * width, (y + 1) * width)),
    shortestPaths: ways[goal],
    reachable: queue.length,
  };
}

// 드래그한 칸 모두를 먼저 검증해 잘못된 좌표가 포함된 편집은 거부함
export function gridAfterStroke(grid: readonly string[], points: readonly Point[], brush: Brush): string[] {
  const { width, height, start, goal, cells } = gridShape(grid);
  if (!Array.isArray(points) || (brush !== '#' && brush !== '.' && brush !== 'S' && brush !== 'G')) {
    throw new Error('편집 도구 또는 좌표 목록이 올바르지 않습니다');
  }
  const targets = Array.from(points, (point) => indexOf(point, width, height));
  if (targets.length === 0) return [...grid];
  const result = [...cells];
  if (brush === 'S' || brush === 'G') {
    const source = brush === 'S' ? start : goal;
    const target = targets[targets.length - 1];
    if (source !== target) {
      const oldCell = result[target];
      result[source] = oldCell === 'S' || oldCell === 'G' ? oldCell : '.';
      result[target] = brush;
    }
  } else {
    for (const target of targets) {
      if (result[target] !== 'S' && result[target] !== 'G') result[target] = brush;
    }
  }
  return Array.from({ length: height }, (_, y) => result.slice(y * width, (y + 1) * width).join(''));
}
