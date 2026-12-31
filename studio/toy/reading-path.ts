/*
=============================================================================
파일명: reading-path.ts
경로: studio/toy/reading-path.ts
목적: 이번에 읽은 갈래와 다시 펼칠 결말의 경로를 계산함
작성자: AI전략팀
작성일: 2026-12-27
수정일: 2026-12-29
=============================================================================
*/
import { pageAt, readTale } from './my-tale.js';
import type { MyTale } from './my-tale.js';

export type ReadingOption = Readonly<{
  no: number;
  state: 'new' | 'more' | 'read';
}>;

export type ReadingFork = Readonly<{
  no: number;
  next: number;
  route: readonly number[];
}>;

export type TaleExploration = Readonly<{
  endings: number;
  found: readonly number[];
  options: readonly ReadingOption[];
  nextFork?: ReadingFork;
}>;

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('동화의 쪽수와 읽은 결말을 확인해 주세요.');
}

function routeTo(page: number): number[] {
  const route: number[] = [];
  for (let at = page; at !== 1; at = Math.floor(at / 2)) route.push(at);
  return route.reverse();
}

/** 이번에 발견한 결말만 쪽수 순으로 모음 · 재생 경로에는 첫 쪽을 넣지 않음 */
export function endingAlbum(value: MyTale, found: readonly number[]) {
  const tale = readTale(value);
  const trip = exploreTale(tale, 1, found);
  const cards = trip.endings > 1 ? trip.found.map(no => {
    const { place, motion, look } = pageAt(tale, no);
    return Object.freeze({ no, place, motion, look, route: Object.freeze(routeTo(no)) });
  }) : [];
  return Object.freeze({ endings: trip.endings, cards: Object.freeze(cards) });
}

/** Summarize the nearby branches without selecting or changing the current route. */
export function exploreTale(
  value: MyTale,
  page: number,
  found: readonly number[],
): TaleExploration {
  const tale = readTale(value);
  pageAt(tale, page);
  check(Array.isArray(found) && Object.getPrototypeOf(found) === Array.prototype &&
    Reflect.ownKeys(found).length === found.length + 1);

  const children = new Map<number, number[]>();
  for (const item of tale.pages) {
    const parent = Math.floor(item.no / 2);
    if (item.no === 1) continue;
    const list = children.get(parent) ?? [];
    list.push(item.no);
    children.set(parent, list);
  }

  const subtreeEndings = new Map<number, readonly number[]>();
  for (const item of [...tale.pages].reverse()) {
    const next = children.get(item.no) ?? [];
    const endings = next.length
      ? next.flatMap(child => [...subtreeEndings.get(child)!])
      : [item.no];
    subtreeEndings.set(item.no, Object.freeze(endings));
  }
  const endings = subtreeEndings.get(1)!;
  const endingSet = new Set(endings);
  const readSet = new Set<number>();
  for (let index = 0; index < found.length; index++) {
    const field = Object.getOwnPropertyDescriptor(found, String(index));
    check(field?.enumerable && 'value' in field && typeof field.value === 'number' &&
      Number.isSafeInteger(field.value) && endingSet.has(field.value));
    readSet.add(field.value);
  }
  if (!(children.get(page)?.length)) readSet.add(page);

  const options = Object.freeze((children.get(page) ?? []).map(no => {
    const branch = subtreeEndings.get(no)!;
    const count = branch.reduce((sum, ending) => sum + Number(readSet.has(ending)), 0);
    const state = count === 0 ? 'new' : count === branch.length ? 'read' : 'more';
    return Object.freeze({ no, state }) as ReadingOption;
  }));

  let nextFork: ReadingFork | undefined;
  if (!(children.get(page)?.length) && readSet.size < endings.length) {
    let at = page;
    while (at !== 1) {
      const no = Math.floor(at / 2);
      const sibling = at % 2 === 0 ? no * 2 + 1 : no * 2;
      const branch = subtreeEndings.get(sibling) ?? [];
      if (branch.some(ending => !readSet.has(ending))) {
        nextFork = Object.freeze({ no, next: sibling, route: Object.freeze(routeTo(no)) });
        break;
      }
      at = no;
    }
  }

  const result = {
    endings: endings.length,
    found: Object.freeze([...readSet].sort((left, right) => left - right)),
    options,
    ...(nextFork ? { nextFork } : {}),
  };
  return Object.freeze(result);
}
