// 파일명: model.ts
// 경로: studio/toy/model.ts
// 목적: 낙서의 원본 선과 가르친 몸짓을 저장하고 고정 틱으로 재생함
// 작성일: 2026-12-27

export type Room = 'bedroom' | 'garden';
export type Point = { x: number; y: number };
export type Stroke = { color: string; width: number; points: Point[] };
export type Sample = Point & { ms: number };
export type Frame = Point & { angle: number };

export type ToyState = {
  version: 1;
  room: Room;
  ink: Stroke[];
  position: Point;
  dance: Frame[];
};

export type Action =
  | { type: 'draw'; ink: Stroke[] }
  | { type: 'move'; position: Point }
  | { type: 'teach'; dance: Frame[] }
  | { type: 'turn' };

export const STORAGE_KEY = 'ludus.toy.v1';
export const TICK_MS = 40;
export const ROOM_WIDTH = 1200;
export const ROOM_HEIGHT = 660;
export const DRAW_SIZE = 400;
export const MIN_X = 88;
export const MAX_X = 1112;
export const MIN_Y = 90;
export const MAX_Y = 552;
export const MAX_DANCE_MS = 8000;
export const MAX_DANCE_FRAMES = MAX_DANCE_MS / TICK_MS + 1;
export const MAX_SAMPLES = 4096;
export const MAX_STROKES = 180;
export const MAX_INK_POINTS = 20000;
export const MAX_STROKE_POINTS = 4096;

const MAX_ACTIONS = 4096;
const MAX_SAVE_LENGTH = 1500000;
const MAX_ANGLE = 360;
const PRECISION = 100;

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function object(value: unknown, label: string): Record<string, unknown> {
  requireCondition(
    value !== null && typeof value === 'object' &&
      (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null),
    label + '은(는) 객체여야 합니다.',
  );
  return value as Record<string, unknown>;
}

function fields(value: unknown, required: readonly string[], label: string): Record<string, unknown> {
  const data = object(value, label);
  requireCondition(
    Reflect.ownKeys(data).length === required.length && required.every((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(data, key);
      return descriptor?.enumerable && 'value' in descriptor;
    }),
    label + '의 필드를 확인하세요.',
  );
  return data;
}

function items(value: unknown, min: number, max: number, label: string): unknown[] {
  requireCondition(
    Array.isArray(value) && value.length >= min && value.length <= max,
    label + '은(는) ' + min + '~' + max + '개의 항목이 필요합니다.',
  );
  requireCondition(
    Reflect.ownKeys(value).length === value.length + 1,
    label + '의 배열 항목을 확인하세요.',
  );
  const result: unknown[] = [];
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    requireCondition(
      descriptor?.enumerable && 'value' in descriptor,
      label + '의 배열 항목이 비어 있습니다.',
    );
    result.push(descriptor.value);
  }
  return result;
}

function snap(value: number): number {
  return Math.round(value * PRECISION) / PRECISION || 0;
}

function limit(value: number, min: number, max: number): number {
  return snap(Math.max(min, Math.min(max, value)));
}

function finite(value: unknown, label: string): number {
  requireCondition(typeof value === 'number' && Number.isFinite(value), label + '은(는) 숫자여야 합니다.');
  return value;
}

function bounded(value: unknown, min: number, max: number, label: string): number {
  const number = finite(value, label);
  requireCondition(number >= min && number <= max, label + '의 범위를 확인하세요.');
  return snap(number);
}

function readPosition(value: unknown, clamp = false): Point {
  const data = fields(value, ['x', 'y'], '친구의 위치');
  if (clamp) {
    return {
      x: limit(finite(data.x, '가로 위치'), MIN_X, MAX_X),
      y: limit(finite(data.y, '세로 위치'), MIN_Y, MAX_Y),
    };
  }
  return {
    x: bounded(data.x, MIN_X, MAX_X, '가로 위치'),
    y: bounded(data.y, MIN_Y, MAX_Y, '세로 위치'),
  };
}

export function inkBrush(color: unknown, width: unknown): Pick<Stroke, 'color' | 'width'> {
  requireCondition(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color), '선의 색을 확인하세요.');
  return { color, width: bounded(width, 1, 40, '선의 굵기') };
}

export function inkPoint(x: unknown, y: unknown): Point {
  return {
    x: bounded(x, 0, DRAW_SIZE, '그림의 가로 위치'),
    y: bounded(y, 0, DRAW_SIZE, '그림의 세로 위치'),
  };
}

function readInk(value: unknown): Stroke[] {
  let pointsLeft = MAX_INK_POINTS;
  return items(value, 0, MAX_STROKES, '낙서').map((stroke) => {
    const data = fields(stroke, ['color', 'width', 'points'], '낙서 선');
    const brush = inkBrush(data.color, data.width);
    const points = items(data.points, 1, Math.min(pointsLeft, MAX_STROKE_POINTS), '선의 좌표').map((point) => {
      const coordinate = fields(point, ['x', 'y'], '그림 좌표');
      return inkPoint(coordinate.x, coordinate.y);
    });
    pointsLeft -= points.length;
    return { ...brush, points };
  });
}

function neutral(): Frame {
  return { x: 0, y: 0, angle: 0 };
}

function readDance(value: unknown): Frame[] {
  const frames = items(value, 1, MAX_DANCE_FRAMES, '몸짓').map((frame) => {
    const data = fields(frame, ['x', 'y', 'angle'], '몸짓 틱');
    return {
      x: bounded(data.x, MIN_X - MAX_X, MAX_X - MIN_X, '몸짓의 가로 이동량'),
      y: bounded(data.y, MIN_Y - MAX_Y, MAX_Y - MIN_Y, '몸짓의 세로 이동량'),
      angle: bounded(data.angle, -MAX_ANGLE, MAX_ANGLE, '몸짓의 회전'),
    };
  });
  requireCondition(frames[0]!.x === 0 && frames[0]!.y === 0 && frames[0]!.angle === 0, '몸짓은 원래 자세에서 시작해야 합니다.');
  return frames;
}

function readState(value: unknown): ToyState {
  const data = fields(value, ['version', 'room', 'ink', 'position', 'dance'], '완구의 기억');
  requireCondition(data.version === 1, '지원하는 기억 판본이 아닙니다.');
  requireCondition(data.room === 'bedroom' || data.room === 'garden', '알 수 없는 방입니다.');
  return {
    version: 1,
    room: data.room,
    ink: readInk(data.ink),
    position: readPosition(data.position),
    dance: readDance(data.dance),
  };
}

function readAction(value: unknown): Action {
  const data = object(value, '놀이 동작');
  const type: unknown = Object.getOwnPropertyDescriptor(data, 'type')?.value;
  switch (type) {
    case 'draw':
      return { type, ink: readInk(fields(data, ['type', 'ink'], '그리기').ink) };
    case 'move':
      return { type, position: readPosition(fields(data, ['type', 'position'], '옮기기').position, true) };
    case 'teach':
      return { type, dance: readDance(fields(data, ['type', 'dance'], '가르치기').dance) };
    case 'turn':
      fields(data, ['type'], '책장 넘기기');
      return { type };
    default:
      throw new Error('알 수 없는 놀이 동작입니다.');
  }
}

/** 기본 친구가 보여 주는 짧은 두 번의 도약. */
export function initial(): ToyState {
  return {
    version: 1,
    room: 'bedroom',
    ink: [],
    position: { x: 530, y: 445 },
    dance: danceFrom([
      { x: 530, y: 445, ms: 0 },
      { x: 498, y: 391, ms: 160 },
      { x: 491, y: 445, ms: 320 },
      { x: 491, y: 445, ms: 440 },
      { x: 530, y: 365, ms: 620 },
      { x: 556, y: 393, ms: 760 },
      { x: 530, y: 445, ms: 1000 },
    ]),
  };
}

function step(state: ToyState, action: Action): ToyState {
  switch (action.type) {
    case 'draw':
      return { ...state, ink: action.ink };
    case 'move':
      return { ...state, position: action.position };
    case 'teach':
      return { ...state, dance: action.dance };
    case 'turn':
      return {
        ...state,
        room: state.room === 'bedroom' ? 'garden' : 'bedroom',
        position: { x: snap(ROOM_WIDTH - state.position.x), y: state.position.y },
      };
  }
}

/** 입력 객체를 변경하거나 저장된 객체를 공유하지 않는 상태 전이. */
export function apply(state: ToyState, action: Action): ToyState {
  return step(readState(state), readAction(action));
}

/** 같은 판본과 놀이 동작 순서에서 항상 같은 기억을 생성함. */
export function replay(actions: readonly Action[]): ToyState {
  let state = initial();
  for (const action of items(actions, 0, MAX_ACTIONS, '놀이 기록')) {
    state = step(state, readAction(action));
  }
  return state;
}

function readSample(value: unknown): Sample {
  const data = fields(value, ['x', 'y', 'ms'], '몸짓 기록');
  const ms = finite(data.ms, '기록 시간');
  requireCondition(ms >= 0 && ms <= Number.MAX_SAFE_INTEGER, '기록 시간의 범위를 확인하세요.');
  return {
    x: limit(finite(data.x, '가로 위치'), MIN_X, MAX_X),
    y: limit(finite(data.y, '세로 위치'), MIN_Y, MAX_Y),
    ms,
  };
}

function frameFrom(point: Point, origin: Point, previous: Frame): Frame {
  const x = snap(point.x - origin.x);
  const y = snap(point.y - origin.y);
  // 옆으로 빠르게 움직일수록 최대 24도까지 기울였다가 멈추면 바로 섬.
  const angle = limit((x - previous.x) * 0.48, -24, 24);
  return { x, y, angle };
}

/**
 * 손가락 경로를 최대 8초 동안 40ms 간격으로 보간하고 시작점 기준 이동량을 기록함.
 * 동일 시각의 샘플은 입력 순서상 마지막 위치를 사용함.
 */
export function danceFrom(samples: readonly Sample[]): Frame[] {
  const source = items(samples, 0, MAX_SAMPLES, '몸짓 기록').map(readSample);
  const start = source[0];
  const frames = [neutral()];
  if (!start) return frames;

  const path: Sample[] = [];
  let lastTime = 0;
  for (const sample of source) {
    const ms = sample.ms - start.ms;
    requireCondition(ms >= lastTime, '몸짓 기록의 시간 순서를 확인하세요.');
    const point = { ...sample, ms };
    if (path.length > 0 && ms === lastTime) path[path.length - 1] = point;
    else path.push(point);
    lastTime = ms;
  }

  const duration = Math.min(lastTime, MAX_DANCE_MS);
  const ticks = Math.ceil(duration / TICK_MS);
  if (ticks === 0) {
    const end = frameFrom(path[path.length - 1]!, start, frames[0]!);
    if (end.x !== 0 || end.y !== 0) frames.push(end);
    return frames;
  }

  let segment = 0;
  for (let tick = 1; tick <= ticks; tick++) {
    // 마지막 틱은 실제 기록의 끝과 일치시킴.
    const time = Math.min(tick * TICK_MS, duration);
    while (segment + 1 < path.length && path[segment + 1]!.ms <= time) segment++;
    const a = path[segment]!;
    const b = path[segment + 1];
    const ratio = b ? (time - a.ms) / (b.ms - a.ms) : 0;
    const point = b
      ? { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio }
      : a;
    frames.push(frameFrom(point, start, frames[tick - 1]!));
  }
  return frames;
}

/** 상대 몸짓의 틱을 현재 위치 기준의 가로·세로 위치와 회전으로 변환함. */
export function danceAt(frames: readonly Frame[], origin: Point, tick: number): Frame {
  const dance = readDance(frames);
  const position = readPosition(origin, true);
  requireCondition(Number.isSafeInteger(tick), '몸짓의 틱은 정수여야 합니다.');
  const frame = dance[Math.max(0, Math.min(dance.length - 1, tick))]!;
  return projectFrame(frame, position);
}

/** Validate the complete recording once when a performance starts. */
export function dancePath(frames: readonly Frame[], origin: Point): Frame[] {
  const dance = readDance(frames);
  const position = readPosition(origin, true);
  return dance.map(frame => projectFrame(frame, position));
}

function projectFrame(frame: Frame, position: Point): Frame {
  return {
    x: limit(position.x + frame.x, MIN_X, MAX_X),
    y: limit(position.y + frame.y, MIN_Y, MAX_Y),
    angle: frame.angle,
  };
}

export function encode(state: ToyState): string {
  return JSON.stringify(readState(state));
}

export function decode(text: string): ToyState {
  requireCondition(typeof text === 'string' && text.length <= MAX_SAVE_LENGTH, '기억 파일의 크기를 확인하세요.');
  const data: unknown = JSON.parse(text);
  return readState(data);
}
