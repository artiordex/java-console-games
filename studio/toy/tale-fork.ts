// 파일명: tale-fork.ts
// 경로: studio/toy/tale-fork.ts
// 목적: 두 갈래의 장소와 모습, 처음 몸짓을 함께 검증해 동화에 넣음
// 작성자: AI전략팀
// 작성일: 2026-12-27
// 수정일: 2026-12-29

import { LAST_PAGE, nextPages, pageAt, readTale } from './my-tale.js';
import type { Motion, MyTale, Place, TaleLook, TalePage } from './my-tale.js';

export type ForkChoice = Readonly<{ place: Place; look?: TaleLook; motion?: Motion }>;

function forkPage(no: number, value: unknown): TalePage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('두 장면을 다시 골라 주세요.');
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new Error('두 장면을 다시 골라 주세요.');
  }

  const keys = Reflect.ownKeys(value);
  if (keys.length < 1 || keys.length > 3) throw new Error('두 장면을 다시 골라 주세요.');
  let hasPlace = false;
  let place: unknown;
  let hasLook = false;
  let look: unknown;
  // 생략한 경우에만 이전 판본과 같은 폴짝을 쓰고 명시한 값은 readTale에서 검증함
  let motion: unknown = 'hop';
  for (const key of keys) {
    if (key !== 'place' && key !== 'look' && key !== 'motion') throw new Error('두 장면을 다시 골라 주세요.');
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !('value' in descriptor)) {
      throw new Error('두 장면을 다시 골라 주세요.');
    }
    if (key === 'place') {
      hasPlace = true;
      place = descriptor.value;
    } else if (key === 'look') {
      hasLook = true;
      look = descriptor.value;
    } else {
      motion = descriptor.value;
    }
  }
  if (!hasPlace) throw new Error('두 장면을 다시 골라 주세요.');

  return {
    no, place: place as Place, motion: motion as Motion, line: '', sign: '',
    ...(hasLook ? { look: look as TaleLook } : {}),
  };
}

/** 다음 쪽이 없는 1~7쪽에 새 장면 두 개를 고정 번호로 한 번에 추가함 */
export function appendFork(source: MyTale, parent: number, left: ForkChoice, right: ForkChoice): MyTale {
  const tale = readTale(source);
  if (!Number.isInteger(parent) || parent < 1 || parent * 2 > LAST_PAGE) {
    throw new Error('다음 쪽이 없는 1~7쪽에서만 두 갈래를 만들 수 있어요.');
  }
  pageAt(tale, parent);
  if (nextPages(tale, parent).length !== 0) {
    throw new Error('다음 쪽이 없는 1~7쪽에서만 두 갈래를 만들 수 있어요.');
  }

  const leftPage = forkPage(parent * 2, left);
  const rightPage = forkPage(parent * 2 + 1, right);
  return readTale({ ...tale, pages: [...tale.pages, leftPage, rightPage] });
}
