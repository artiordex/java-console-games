// 검색어는 제출할 때 한 번 정규화하고, 저장 원문은 읽기 규칙으로 확인한다.
import { inspectTaleRecord } from './family.js';
import { friendName } from './evolution.js';
import { places } from './my-tale.js';
import type { Place } from './my-tale.js';

export type ShelfFilter = { text: string; place?: Place };
export type PreparedShelfFilter = Readonly<{ text: string; place?: Place }>;
export type ShelfSearchFields = Readonly<{ title: string; protagonist: string; place: Place }>;

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('책장 검색을 확인해 주세요.');
}

function exactFields(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  requireValid(value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null));
  const data = value as Record<string, unknown>;
  const allowed = [...required, ...optional];
  requireValid(required.every(key => Object.hasOwn(data, key)) &&
    Reflect.ownKeys(data).every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(data, key);
      return typeof key === 'string' && allowed.includes(key) && descriptor?.enumerable && 'value' in descriptor;
    }));
  return data;
}

export function normalizeShelfText(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s/gu, '');
}

export function prepareShelfFilter(value?: ShelfFilter): PreparedShelfFilter | undefined {
  if (value === undefined) return undefined;
  const hasPlace = !!value && typeof value === 'object' && Object.hasOwn(value, 'place');
  const data = exactFields(value, ['text'], hasPlace ? ['place'] : []);
  requireValid(typeof data.text === 'string' && data.text.length <= 32);
  const text = normalizeShelfText(data.text);
  let place: Place | undefined;
  if (hasPlace) {
    requireValid(typeof data.place === 'string' && Object.hasOwn(places, data.place));
    place = data.place as Place;
  }
  if (!text && place === undefined) return undefined;
  return Object.freeze({ text, ...(place === undefined ? {} : { place }) });
}

function cover(id: number, name: string | undefined, title: string, place: Place): ShelfSearchFields {
  const protagonist = friendName(name ? { id, name } : { id });
  return Object.freeze({ title: title.trim() || protagonist + '의 동화', protagonist, place });
}

export function shelfSearchFields(raw: unknown, filter?: PreparedShelfFilter): ShelfSearchFields | null {
  if (typeof raw !== 'string') return null;
  try {
    let result: ShelfSearchFields | null = null;
    const hero = inspectTaleRecord(raw, (id, name, title, place) => {
      result = cover(id, name, title, place);
      return !filter || matchesShelfFilter(filter, result);
    });
    return hero ? result : null;
  } catch {
    return null;
  }
}

export function matchesShelfFilter(filter: PreparedShelfFilter, fields: ShelfSearchFields): boolean {
  if (filter.place !== undefined && filter.place !== fields.place) return false;
  return !filter.text || normalizeShelfText(fields.title).includes(filter.text) ||
    normalizeShelfText(fields.protagonist).includes(filter.text);
}
