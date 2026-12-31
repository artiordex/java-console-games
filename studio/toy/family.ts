// 파일명: family.ts
// 경로: studio/toy/family.ts
// 목적: 친구별 그림·몸짓·위치·돌봄을 작은 저장 형식으로 기억함
// 작성일: 2026-12-27

import {
  apply, initial, MAX_DANCE_FRAMES, ROOM_WIDTH,
} from './model.js';
import type { Action, Frame, Point, Room, Stroke, ToyState } from './model.js';
import { restoreJourneyProgress, validateJourneyProgress } from './progress.js';
import type { JourneyProgress } from './progress.js';
import { packed, unpack, plainItems, encodeInk, decodeInk, checkedStrokeCount } from './ink-codec.js';
import { readCompanion, readTale, readTaleWhen } from './my-tale.js';
import type { Companion, MyTale, Place } from './my-tale.js';
import { validTrail } from './custom-trail.js';
import type { CustomTrail } from './custom-trail.js';

export type Care = 'snack' | 'hug' | 'play';
export type Member = {
  id: number;
  ink: Stroke[];
  position: Point;
  dance: Frame[];
  care: Care[];
  name?: string;
  progress?: JourneyProgress;
  tale?: MyTale;
  trail?: CustomTrail;
};

export type Family = {
  version: 2;
  room: Room;
  active: number;
  friends: Member[];
};

export type FamilyAction =
  | Action
  | { type: 'add'; ink: Stroke[] }
  | { type: 'select'; id: number }
  | { type: 'remove'; id: number }
  | { type: 'name'; name: string }
  | { type: 'care'; kind: Care }
  | { type: 'tale'; tale: MyTale }
  | { type: 'clear-tale' }
  | { type: 'trail'; trail: CustomTrail }
  | { type: 'progress'; progress: JourneyProgress };

export const FAMILY_KEY = 'ludus.toy.v2';
export const LIMIT = 100;
export const GROUP_SIZE = 5;
// A member can carry a 20,000 point drawing and a separate 20,000 point
// companion drawing in inline exports and recovery records.
export const MAX_MEMBER_SAVE_LENGTH = 650000;
export const MAX_FAMILY_SAVE_LENGTH = MAX_MEMBER_SAVE_LENGTH * (LIMIT + 1) + 1024;
const MAX_ACTIONS = 4096;
const MAX_CARE = 5;

const checked = new WeakSet<Family>();
const checkedMembers = new WeakSet<Member>();
// An optional feature from a later edition can be left out of a read-only
// preview. It must not be silently stripped by a save or storage migration.
const partialMembers = new WeakSet<Member>();
export function incompleteMember(member: Member): boolean {
  return partialMembers.has(member);
}
const danceCache = new WeakMap<Frame[], string>();
const memberCache = new WeakMap<Member, string>();
const companionChecksumCache = new WeakMap<Companion, string>();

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

function fields(
  value: unknown, required: readonly string[], label: string, optional: readonly string[] = [],
): Record<string, unknown> {
  const data = object(value, label);
  const allowed = [...required, ...optional];
  requireCondition(
    required.every(key => Object.hasOwn(data, key)) && Reflect.ownKeys(data).every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(data, key);
      return typeof key === 'string' && allowed.includes(key) &&
        descriptor?.enumerable && 'value' in descriptor;
    }),
    label + '의 필드를 확인하세요.',
  );
  return data;
}

function items(value: unknown, min: number, max: number, label: string): unknown[] {
  requireCondition(
    Array.isArray(value) && value.length >= min && value.length <= max &&
      Reflect.ownKeys(value).length === value.length + 1,
    label + '의 배열 범위를 확인하세요.',
  );
  const result: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    requireCondition(descriptor?.enumerable && 'value' in descriptor, label + '의 배열 항목을 확인하세요.');
    result.push(descriptor.value);
  }
  return result;
}

function roomOf(value: unknown): Room {
  requireCondition(value === 'bedroom' || value === 'garden', '알 수 없는 방입니다.');
  return value;
}

function idOf(value: unknown): number {
  requireCondition(typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= LIMIT, '친구 번호를 확인하세요.');
  return value || 0;
}

export function groupOf(id: number): number {
  const member = idOf(id);
  return member === 0 ? 0 : Math.floor((member - 1) / GROUP_SIZE);
}

/** 이름이 없으면 빈 문자열, 있으면 NFC의 글자·숫자·중간 공백만 허용한다. */
export function normalizeName(value: unknown): string {
  requireCondition(typeof value === 'string' && value.length <= 48, '친구 이름을 확인하세요.');
  const name = value.normalize('NFC');
  requireCondition(
    name === '' || ([...name].length <= 8 && /^[\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*$/u.test(name)),
    '이름은 글자와 숫자, 중간 공백으로 8자까지 쓸 수 있습니다.',
  );
  return name;
}

function storedName(data: Record<string, unknown>, id: number): { name?: string } {
  if (!Object.hasOwn(data, 'name')) return {};
  const name = normalizeName(data.name);
  requireCondition(id !== 0 && name !== '', '손그림 친구의 이름을 확인하세요.');
  return { name };
}

function kindOf(value: unknown): Care {
  requireCondition(value === 'snack' || value === 'hug' || value === 'play', '알 수 없는 돌봄입니다.');
  return value;
}

export function readCare(value: unknown): Care[] {
  const care = items(value, 0, MAX_CARE, '돌봄 기록').map(kindOf);
  requireCondition(care.every((kind, index) => index === 0 || kind !== care[index - 1]), '같은 돌봄은 연달아 기록하지 않습니다.');
  return care;
}

export function growth(care: readonly Care[]): { stage: 0 | 1 | 2; trait: Care | null } {
  const history = readCare(care);
  if (history.length < 2) return { stage: 0, trait: null };
  if (history.length < MAX_CARE) return { stage: 1, trait: null };
  const count: Record<Care, number> = { snack: 0, hug: 0, play: 0 };
  for (const kind of history) count[kind]++;
  let trait = history[0]!;
  for (const kind of history) {
    if (count[kind] > count[trait]) trait = kind;
  }
  return { stage: 2, trait };
}

function freezeMember(member: Member): Member {
  // model.ts에서 검증한 새 데이터와 이미 불변인 데이터만 이 함수에 전달함.
  if (!Object.isFrozen(member.ink)) {
    for (const stroke of member.ink) {
      for (const point of stroke.points) Object.freeze(point);
      Object.freeze(stroke.points);
      Object.freeze(stroke);
    }
    Object.freeze(member.ink);
  }
  if (!Object.isFrozen(member.dance)) {
    for (const frame of member.dance) Object.freeze(frame);
    Object.freeze(member.dance);
  }
  Object.freeze(member.position);
  Object.freeze(member.care);
  if (member.progress) {
    Object.freeze(member.progress.story.choices);
    Object.freeze(member.progress.story.endings);
    Object.freeze(member.progress.story);
    Object.freeze(member.progress.path.moves);
    Object.freeze(member.progress.path.solved);
    Object.freeze(member.progress.path);
    Object.freeze(member.progress);
  }
  Object.freeze(member);
  checkedMembers.add(member);
  return member;
}

function makeMember(
  id: number, state: ToyState, care: Care[] = [], name?: string, progress?: JourneyProgress,
): Member {
  return freezeMember({
    id, ink: state.ink, position: state.position, dance: state.dance, care,
    ...(name === undefined ? {} : { name }),
    ...(progress === undefined ? {} : { progress }),
  });
}

function makeFamily(room: Room, active: number, friends: Member[]): Family {
  const family: Family = { version: 2, room, active, friends };
  Object.freeze(family.friends);
  Object.freeze(family);
  checked.add(family);
  return family;
}

function memberBase(data: Record<string, unknown>, room: Room, packed: boolean) {
  const id = idOf(data.id);
  const state = apply({
    version: 1,
    room,
    ink: packed ? [] : data.ink as Stroke[],
    position: data.position as Point,
    dance: data.dance as Frame[],
  }, { type: 'move', position: data.position as Point });
  const care = Object.hasOwn(data, 'care') ? readCare(data.care) : [];
  return { id, state, care, ...storedName(data, id) };
}

function checkDrawingCount(id: number, strokes: number): void {
  requireCondition(id === 0 ? strokes === 0 : strokes > 0, '기본 친구와 손그림 친구를 확인하세요.');
}

/** 외부에서 들어온 기억은 기존 낙서책 모델의 범위와 그림 규칙으로 검사함. */
function readMember(value: unknown, room: Room, packed = false): Member {
  if (value !== null && typeof value === 'object' && checkedMembers.has(value as Member)) {
    return value as Member;
  }
  const data = fields(value, ['id', 'ink', 'position', 'dance'], '친구', ['care', 'name', 'progress', 'tale', 'trail']);
  const { id, state, care, name } = memberBase(data, room, packed);
  // JSON arrays hold integers only. Validate each pair directly into its final
  // point instead of cloning and inspecting two million temporary objects.
  if (packed) state.ink = decodeInk(data.ink);
  checkDrawingCount(id, state.ink.length);
  const member = makeMember(id, state, care, name);
  let result = member;
  const hasProgress = Object.hasOwn(data, 'progress');
  if (hasProgress) {
    const progress = restoreJourneyProgress(data.progress, member);
    if (progress) result = freezeMember({ ...result, progress });
  }
  const hasTale = Object.hasOwn(data, 'tale');
  if (hasTale) {
    try {
      result = freezeMember({ ...result, tale: readTale(data.tale) });
    } catch (error) {
      if (!packed) throw error;
    }
  }
  const hasTrail = Object.hasOwn(data, 'trail');
  if (hasTrail) {
    try {
      result = freezeMember({ ...result, trail: validTrail(data.trail) });
    } catch (error) {
      if (!packed) throw error;
    }
  }
  if ((hasProgress && !result.progress) || (hasTale && !result.tale) || (hasTrail && !result.trail)) {
    partialMembers.add(result);
  }
  return result;
}

function readFamily(value: unknown): Family {
  if (value !== null && typeof value === 'object' && checked.has(value as Family)) {
    return value as Family;
  }
  const data = fields(value, ['version', 'room', 'active', 'friends'], '친구들의 기억');
  requireCondition(data.version === 2, '지원하는 친구 기억 판본이 아닙니다.');
  const room = roomOf(data.room);
  const active = idOf(data.active);
  const friends = items(data.friends, 1, LIMIT + 1, '친구 목록')
    .map(member => readMember(member, room))
    .sort((a, b) => a.id - b.id);
  const ids = new Set(friends.map(member => member.id));
  requireCondition(ids.has(0) && ids.has(active) && ids.size === friends.length, '친구 번호 또는 선택을 확인하세요.');
  return makeFamily(room, active, friends);
}

/** 이미 검증·동결한 기억은 그대로 사용한다. */
export function validateFamily(value: unknown): Family {
  return readFamily(value);
}

function memberAt(family: Family, id: number): Member {
  const member = family.friends.find(friend => friend.id === id);
  requireCondition(member, '없는 친구입니다.');
  return member;
}

/** 화면 아래쪽의 여러 후보 중 다른 손그림 친구들과 가장 넓게 떨어진 위치를 고름. */
function vacantPosition(room: Room, friends: readonly Member[]): Point {
  if (friends.length === 0) return { x: room === 'garden' ? 670 : 530, y: 445 };
  const candidates: Point[] = [
    { x: 240, y: 445 }, { x: 960, y: 445 },
    { x: 420, y: 305 }, { x: 780, y: 305 },
    { x: 200, y: 285 }, { x: 1000, y: 285 },
    { x: 600, y: 495 }, { x: 600, y: 250 },
    { x: 365, y: 505 }, { x: 835, y: 505 },
  ];
  let chosen = candidates[0]!;
  let best = -1;
  for (const candidate of candidates) {
    const x = room === 'garden' ? ROOM_WIDTH - candidate.x : candidate.x;
    const point = { x, y: candidate.y };
    const distance = Math.min(...friends.map(friend => (
      (point.x - friend.position.x) ** 2 + (point.y - friend.position.y) ** 2
    )));
    if (distance > best) {
      best = distance;
      chosen = point;
    }
  }
  return chosen;
}

/** v1의 손그림과 몸짓은 id1에, 기본 친구의 기억은 id0에 그대로 이어짐. */
export function createFamily(legacy?: ToyState): Family {
  const base = initial();
  if (legacy === undefined) return makeFamily(base.room, 0, [makeMember(0, base)]);
  const data = fields(legacy, ['version', 'room', 'ink', 'position', 'dance'], '이전 기억');
  // 동일 위치로 이동하는 전이에서 v1의 전체 기억을 검사하고 복사함.
  const saved = apply(legacy, { type: 'move', position: data.position as Point });
  if (saved.ink.length === 0) return makeFamily(saved.room, 0, [makeMember(0, saved)]);

  const own = makeMember(1, saved);
  const orange = makeMember(0, saved.room === 'garden' ? apply(base, { type: 'turn' }) : base);
  return makeFamily(saved.room, own.id, [orange, own]);
}

/** 기존 한 친구 모델과 동일한 읽기 형태. 중첩된 데이터는 불변 객체를 공유함. */
export function current(family: Family): ToyState {
  const state = readFamily(family);
  const active = memberAt(state, state.active);
  return {
    version: 1,
    room: state.room,
    ink: active.ink,
    position: active.position,
    dance: active.dance,
  };
}

function replace(family: Family, member: Member): Family {
  const updated = freezeMember(member);
  return makeFamily(
    family.room,
    family.active,
    family.friends.map(friend => friend.id === updated.id ? updated : friend),
  );
}

function emptyState(room: Room, position: Point): ToyState {
  return { version: 1, room, position, ink: [], dance: [{ x: 0, y: 0, angle: 0 }] };
}

// 기존 검증 규칙을 사용하면서 바뀌지 않는 큰 그림은 재검사하지 않음.
function changeActive(family: Family, action: Action): Family {
  const active = memberAt(family, family.active);
  const validated = apply(emptyState(family.room, active.position), action);
  switch (action.type) {
    case 'draw':
      requireCondition(active.id > 0 && validated.ink.length > 0, '손그림 친구의 그림이 필요합니다.');
      return replace(family, { ...active, ink: validated.ink });
    case 'move':
      if (active.position.x === validated.position.x && active.position.y === validated.position.y) return family;
      return replace(family, { ...active, position: validated.position });
    case 'teach':
      return replace(family, { ...active, dance: validated.dance });
    case 'turn':
      return makeFamily(validated.room, family.active, family.friends.map(friend => (
        freezeMember({
          ...friend,
          position: apply(emptyState(family.room, friend.position), action).position,
        })
      )));
  }
}

function nextSlot(family: Family): number {
  for (let id = 1; id <= LIMIT; id++) {
    if (!family.friends.some(friend => friend.id === id)) return id;
  }
  throw new Error('친구를 최대 ' + LIMIT + '명까지 그릴 수 있습니다.');
}

function add(family: Family, value: unknown): Family {
  const data = fields(value, ['type', 'ink'], '새 친구');
  const id = nextSlot(family);
  const orange = memberAt(family, 0);
  const painted = apply(emptyState(family.room, orange.position), { type: 'draw', ink: data.ink as Stroke[] });
  requireCondition(painted.ink.length > 0, '새 친구를 먼저 그려 주세요.');
  const drawn = family.friends.filter(friend => friend.id > 0);
  const first = drawn.length === 0;
  const member = freezeMember({
    id,
    ink: painted.ink,
    position: first ? orange.position : vacantPosition(family.room, drawn.filter(friend => groupOf(friend.id) === groupOf(id))),
    dance: first ? orange.dance : initial().dance,
    care: [],
  });
  const friends = [...family.friends, member].sort((a, b) => a.id - b.id);
  return makeFamily(family.room, id, friends);
}

function selection(family: Family, id: number): Family {
  memberAt(family, id);
  if (family.active === id) return family;
  return makeFamily(family.room, id, family.friends.slice());
}

function progressFor(family: Family, value: unknown): Family {
  const active = memberAt(family, family.active);
  const progress = validateJourneyProgress(value, active);
  if (active.progress && JSON.stringify(active.progress) === JSON.stringify(progress)) return family;
  return replace(family, { ...active, progress });
}

function remove(family: Family, id: number): Family {
  requireCondition(id !== 0, '기본 친구는 지울 수 없습니다.');
  memberAt(family, id);
  const friends = family.friends.filter(friend => friend.id !== id);
  const next = friends.find(friend => friend.id !== 0 && groupOf(friend.id) === groupOf(id))?.id
    ?? friends.find(friend => friend.id !== 0)?.id ?? 0;
  return makeFamily(family.room, family.active === id ? next : family.active, friends);
}

function careFor(family: Family, kind: Care): Family {
  const active = memberAt(family, family.active);
  if (active.care.length === MAX_CARE || active.care.at(-1) === kind) return family;
  return replace(family, { ...active, care: [...active.care, kind] });
}

function rename(family: Family, value: unknown): Family {
  const active = memberAt(family, family.active);
  requireCondition(active.id !== 0, '귤이의 이름은 그대로 둡니다.');
  const name = normalizeName(value);
  if ((active.name ?? '') === name) return family;
  return replace(family, {
    id: active.id, ink: active.ink, position: active.position,
    dance: active.dance, care: active.care,
    ...(name === '' ? {} : { name }),
    ...(active.progress === undefined ? {} : { progress: active.progress }),
    ...(active.tale === undefined ? {} : { tale: active.tale }),
    ...(active.trail === undefined ? {} : { trail: active.trail }),
  });
}

function step(family: Family, value: unknown): Family {
  const data = object(value, '놀이 동작');
  const type: unknown = Object.getOwnPropertyDescriptor(data, 'type')?.value;
  switch (type) {
    case 'add':
      return add(family, data);
    case 'select':
      return selection(family, idOf(fields(data, ['type', 'id'], '친구 선택').id));
    case 'remove':
      return remove(family, idOf(fields(data, ['type', 'id'], '친구 지우기').id));
    case 'name':
      return rename(family, fields(data, ['type', 'name'], '친구 이름').name);
    case 'care':
      return careFor(family, kindOf(fields(data, ['type', 'kind'], '돌봄').kind));
    case 'progress':
      return progressFor(family, fields(data, ['type', 'progress'], '모험 진도').progress);
    case 'tale': {
      const active = memberAt(family, family.active);
      const tale = readTale(fields(data, ['type', 'tale'], '내 동화').tale);
      if (active.tale && JSON.stringify(active.tale) === JSON.stringify(tale)) return family;
      return replace(family, { ...active, tale });
    }
    case 'clear-tale': {
      fields(data, ['type'], '동화 되돌리기');
      const active = memberAt(family, family.active);
      if (!active.tale) return family;
      const next = { ...active };
      delete next.tale;
      return replace(family, next);
    }
    case 'trail': {
      const active = memberAt(family, family.active);
      const trail = validTrail(fields(data, ['type', 'trail'], '내 길').trail);
      if (active.trail && JSON.stringify(active.trail) === JSON.stringify(trail)) return family;
      return replace(family, { ...active, trail });
    }
    case 'draw':
    case 'move':
    case 'teach':
    case 'turn':
      return changeActive(family, data as Action);
    default:
      throw new Error('알 수 없는 놀이 동작입니다.');
  }
}

export function change(family: Family, action: FamilyAction): Family {
  return step(readFamily(family), action);
}

export function replayFamily(actions: readonly FamilyAction[]): Family {
  let family = createFamily();
  for (const action of items(actions, 0, MAX_ACTIONS, '놀이 기록')) {
    family = step(family, action);
  }
  return family;
}

function encodeDance(dance: Frame[]): string {
  const cached = danceCache.get(dance);
  if (cached !== undefined) return cached;
  const data: number[] = [];
  for (const frame of dance) data.push(packed(frame.x), packed(frame.y), packed(frame.angle));
  const text = JSON.stringify(data);
  danceCache.set(dance, text);
  return text;
}

function encodeMember(member: Member): string {
  const cached = memberCache.get(member);
  if (cached !== undefined) return cached;
  const position = JSON.stringify([packed(member.position.x), packed(member.position.y)]);
  const text = '{"id":' + member.id +
    ',"ink":' + encodeInk(member.ink) +
    ',"position":' + position +
    ',"dance":' + encodeDance(member.dance) +
    ',"care":' + JSON.stringify(member.care) +
    (member.name === undefined ? '' : ',"name":' + JSON.stringify(member.name)) +
    (member.progress === undefined ? '' : ',"progress":' + JSON.stringify(member.progress)) +
    (member.tale === undefined ? '' : ',"tale":' + JSON.stringify(member.tale)) +
    (member.trail === undefined ? '' : ',"trail":' + JSON.stringify(member.trail)) + '}';
  memberCache.set(member, text);
  return text;
}

/** 그림과 작은 변경 가능 자료를 나누어 같은 트랜잭션으로 보관한다. */
export function encodeDrawingRecord(member: Member): string {
  const text = encodeInk(readMember(member, 'bedroom').ink);
  requireCondition(text.length <= MAX_MEMBER_SAVE_LENGTH, '그림의 기억이 너무 큽니다.');
  return text;
}

export function encodeMemberMetadata(member: Member, companionMode: 'inline' | 'reference' = 'inline'): string {
  const state = readMember(member, 'bedroom');
  requireCondition(companionMode === 'inline' || companionMode === 'reference', '동화 그림 저장 방식을 확인하세요.');
  const tale = state.tale?.companion && companionMode === 'reference'
    ? JSON.stringify({ ...state.tale, companion: companionReference(state.tale.companion) })
    : state.tale === undefined ? undefined : JSON.stringify(state.tale);
  return '{"id":' + state.id +
    ',"position":' + JSON.stringify([packed(state.position.x), packed(state.position.y)]) +
    ',"dance":' + encodeDance(state.dance) +
    ',"care":' + JSON.stringify(state.care) +
    (state.name === undefined ? '' : ',"name":' + JSON.stringify(state.name)) +
    (state.progress === undefined ? '' : ',"progress":' + JSON.stringify(state.progress)) +
    (tale === undefined ? '' : ',"tale":' + tale) +
    (state.trail === undefined ? '' : ',"trail":' + JSON.stringify(state.trail)) + '}';
}

function companionChecksum(drawing: string): string {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < drawing.length; index++) {
    const code = drawing.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return (first >>> 0).toString(16).padStart(8, '0') + (second >>> 0).toString(16).padStart(8, '0');
}

function companionReference(companion: Companion): { version: 1; length: number; checksum: string } {
  const valid = readCompanion(companion);
  let checksum = companionChecksumCache.get(valid);
  if (checksum === undefined) {
    checksum = companionChecksum(valid.drawing);
    companionChecksumCache.set(valid, checksum);
  }
  return { version: 1, length: valid.drawing.length, checksum };
}

/** True only for the strict, compact IndexedDB form of a companion reference. */
export function metadataUsesCompanionReference(metadata: string): boolean {
  try {
    const data = fields(JSON.parse(metadata), ['id', 'position', 'dance'], '친구의 기본 정보',
      ['care', 'name', 'progress', 'tale', 'trail']);
    if (!Object.hasOwn(data, 'tale')) return false;
    const tale = fields(data.tale, ['version', 'title', 'pages', 'companion'], '동화', []);
    if (tale.version !== 1) return false;
    const ref = fields(tale.companion, ['version', 'length', 'checksum'], '짝꿍 그림 참조');
    return ref.version === 1 && typeof ref.length === 'number' && Number.isInteger(ref.length) &&
      ref.length >= 2 && ref.length <= 250000 && typeof ref.checksum === 'string' && /^[0-9a-f]{16}$/.test(ref.checksum);
  } catch {
    return false;
  }
}

/**
 * 기존 v2의 단일 문서 형식. 브라우저에서는 같은 친구 레코드를
 * IndexedDB에서 각각 보관해 모든 그림을 다시 합치는 비용을 피한다.
 */
export function encodeFamily(family: Family): string {
  const state = readFamily(family);
  const text = '{"version":2,"room":' + JSON.stringify(state.room) +
    ',"active":' + state.active +
    ',"friends":[' + state.friends.map(encodeMember).join(',') + ']}';
  requireCondition(text.length <= MAX_FAMILY_SAVE_LENGTH, '친구 기억의 크기를 확인하세요.');
  return text;
}

export function encodeMemberRecord(member: Member): string {
  const text = encodeMember(readMember(member, 'bedroom'));
  requireCondition(text.length <= MAX_MEMBER_SAVE_LENGTH, '친구 한 명의 기억이 너무 큽니다.');
  return text;
}

function decodeDance(value: unknown): Frame[] {
  const flat = plainItems(value, 3, MAX_DANCE_FRAMES * 3, '저장한 몸짓');
  requireCondition(flat.length % 3 === 0, '몸짓 틱의 좌표가 빠져 있습니다.');
  const frames: Frame[] = [];
  for (let i = 0; i < flat.length; i += 3) {
    frames.push({ x: unpack(flat[i]), y: unpack(flat[i + 1]), angle: unpack(flat[i + 2]) });
  }
  return frames;
}

function decodePosition(value: unknown): Point {
  const [x, y] = plainItems(value, 2, 2, '저장한 위치');
  return { x: unpack(x), y: unpack(y) };
}

function unpackMember(value: unknown) {
  const data = fields(value, ['id', 'ink', 'position', 'dance'], '저장한 친구', ['care', 'name', 'progress', 'tale', 'trail']);
  return { ...data, position: decodePosition(data.position), dance: decodeDance(data.dance) };
}

function decodeMember(value: unknown, room: Room): Member {
  return readMember(unpackMember(value), room, true);
}

type InspectedTale = Pick<Member, 'id' | 'name'> & { tale: MyTale };
type AcceptTale = (id: number, name: string | undefined, title: string, place: Place) => boolean;

/** Search and reading share the same position, dance, ink, care and story rules. */
export function inspectTaleRecord(text: string): InspectedTale;
export function inspectTaleRecord(text: string, keep: AcceptTale): InspectedTale | null;
export function inspectTaleRecord(text: string, keep?: AcceptTale): InspectedTale | null {
  requireCondition(typeof text === 'string' && text.length <= MAX_MEMBER_SAVE_LENGTH, '친구 한 명의 기억이 너무 큽니다.');
  const data: Record<string, unknown> = unpackMember(JSON.parse(text));
  if (Object.hasOwn(data, 'progress') || Object.hasOwn(data, 'trail')) {
    // Older editions may contain a private journey or puzzle. Validate it
    // against the actual hero without exposing those fields in search.
    const hero = readMember(data, 'bedroom', true);
    requireCondition(hero.tale && !incompleteMember(hero), '이 동화는 열 수 없습니다.');
    if (keep && !keep(hero.id, hero.name, hero.tale.title, hero.tale.pages[0]!.place)) return null;
    return { id: hero.id, ...(hero.name ? { name: hero.name } : {}), tale: hero.tale };
  }
  const { id, name } = memberBase(data, 'bedroom', true);
  const tale = keep
    ? readTaleWhen(data.tale, (title, place) => keep(id, name, title, place))
    : readTale(data.tale);
  if (!tale) return null;
  checkDrawingCount(id, checkedStrokeCount(data.ink));
  return { id, ...(name ? { name } : {}), tale };
}

/** 단일 레코드를 검증하며 원본 좌표를 복원한다. */
export function decodeMemberRecord(text: string, room: Room): Member {
  requireCondition(typeof text === 'string' && text.length <= MAX_MEMBER_SAVE_LENGTH, '친구 한 명의 기억이 너무 큽니다.');
  return decodeMember(JSON.parse(text), roomOf(room));
}

export function decodeMemberParts(metadata: string, drawing: string, room: Room, companionDrawing?: string): Member {
  requireCondition(
    typeof metadata === 'string' && metadata.length <= MAX_MEMBER_SAVE_LENGTH &&
      typeof drawing === 'string' && drawing.length <= MAX_MEMBER_SAVE_LENGTH,
    '친구의 기억 크기를 확인하세요.',
  );
  const data = fields(JSON.parse(metadata), ['id', 'position', 'dance'], '친구의 기본 정보', ['care', 'name', 'progress', 'tale', 'trail']);
  let tale = data.tale;
  if (companionDrawing !== undefined) {
    requireCondition(typeof companionDrawing === 'string' && companionDrawing.length <= 250000, '짝꿍 그림의 크기를 확인하세요.');
    const source = fields(tale, ['version', 'title', 'pages', 'companion'], '동화', []);
    const ref = fields(source.companion, ['version', 'length', 'checksum'], '짝꿍 그림 참조');
    requireCondition(ref.version === 1 && ref.length === companionDrawing.length &&
      typeof ref.checksum === 'string' && ref.checksum === companionChecksum(companionDrawing), '짝꿍 그림 참조가 맞지 않습니다.');
    tale = { ...source, companion: { version: 1, drawing: companionDrawing } };
  }
  return decodeMember({ ...data, ...(tale === undefined ? {} : { tale }), ink: JSON.parse(drawing) as unknown }, roomOf(room));
}

export function decodeFamily(text: string): Family {
  return decodeStoredFamily(text).family;
}

// Older browsers keep the generation of any reused slot in the same
// localStorage write as the drawings. It never enters deterministic replays.
export function decodeStoredFamily(text: string): { family: Family; slots: string[] } {
  requireCondition(typeof text === 'string' && text.length <= MAX_FAMILY_SAVE_LENGTH, '친구 기억의 크기를 확인하세요.');
  const value: unknown = JSON.parse(text);
  const data = fields(value, ['version', 'room', 'active', 'friends'], '친구들의 기억', ['slots']);
  requireCondition(data.version === 2, '지원하는 친구 기억 판본이 아닙니다.');
  const slots = Object.hasOwn(data, 'slots') ? plainItems(data.slots, 0, LIMIT + 1, '친구 자리').map(token => {
    requireCondition(typeof token === 'string' && (!token || /^[0-9a-f]{32}$/.test(token)), '친구 자리 표시를 확인하세요.');
    return token;
  }) : [];
  const room = roomOf(data.room);
  // 한 사람의 그림을 검증하고 동결한 뒤 다음 사람을 읽는다.
  // 100명의 모든 복제본을 동시에 만들지 않는다.
  const family = readFamily({
    version: 2,
    room,
    active: idOf(data.active),
    friends: plainItems(data.friends, 1, LIMIT + 1, '저장한 친구 목록')
      .map(value => decodeMember(value, room)),
  });
  return { family, slots };
}
