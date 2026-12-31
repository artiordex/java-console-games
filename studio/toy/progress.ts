// 친구별 게임북 경로와 결정적 길 찾기 입력을 검증하고 복원한다.
import { replay } from '../gamebook.js';
import { starBook, TRAIL_RULE, walk } from './adventure.js';
import type { Move } from './adventure.js';
import type { Member } from './family.js';

export const JOURNEY_PROGRESS_VERSION = 1 as const;
export const STAR_BOOK_PROGRESS_ID = 'little-star-1' as const;

export type JourneyProgress = {
  version: typeof JOURNEY_PROGRESS_VERSION;
  story: {
    book: typeof STAR_BOOK_PROGRESS_ID;
    choices: number[];
    endings: number[];
  };
  path: {
    rules: typeof TRAIL_RULE;
    level: number;
    moves: Move[];
    solved: number[];
    settled: boolean;
  };
};

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function record(value: unknown, label: string, required: readonly string[]): Record<string, unknown> {
  requireCondition(
    value !== null && typeof value === 'object' &&
      (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null),
    label + '은(는) 객체여야 합니다.',
  );
  const data = value as Record<string, unknown>;
  requireCondition(
    required.every(key => Object.hasOwn(data, key)) && Reflect.ownKeys(data).every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(data, key);
      return typeof key === 'string' && required.includes(key) &&
        descriptor?.enumerable && 'value' in descriptor;
    }),
    label + '의 필드를 확인하세요.',
  );
  return data;
}

function list(value: unknown, max: number, label: string): unknown[] {
  requireCondition(
    Array.isArray(value) && value.length <= max && Reflect.ownKeys(value).length === value.length + 1,
    label + '의 범위를 확인하세요.',
  );
  const values: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    requireCondition(descriptor?.enumerable && 'value' in descriptor, label + '의 항목을 확인하세요.');
    values.push(descriptor.value);
  }
  return values;
}

function uniqueIntegers(value: unknown, allowed: readonly number[], label: string): number[] {
  const result = list(value, allowed.length, label).map(item => {
    requireCondition(typeof item === 'number' && Number.isInteger(item) && allowed.includes(item), label + '을(를) 확인하세요.');
    return item;
  });
  requireCondition(new Set(result).size === result.length, label + '에 중복 항목이 있습니다.');
  return result;
}

function freezeProgress(progress: JourneyProgress): JourneyProgress {
  Object.freeze(progress.story.choices);
  Object.freeze(progress.story.endings);
  Object.freeze(progress.story);
  Object.freeze(progress.path.moves);
  Object.freeze(progress.path.solved);
  Object.freeze(progress.path);
  return Object.freeze(progress);
}

export function emptyJourneyProgress(): JourneyProgress {
  return freezeProgress({
    version: JOURNEY_PROGRESS_VERSION,
    story: { book: STAR_BOOK_PROGRESS_ID, choices: [], endings: [] },
    path: { rules: TRAIL_RULE, level: 0, moves: [], solved: [], settled: false },
  });
}

/** 진행 상태를 책 판본, 유효한 선택 경로, 길 규칙으로 검증해 새 불변 객체로 만든다. */
export function validateJourneyProgress(value: unknown, hero: Member): JourneyProgress {
  const data = record(value, '모험 진도', ['version', 'story', 'path']);
  requireCondition(data.version === JOURNEY_PROGRESS_VERSION, '지원하는 모험 진도 판본이 아닙니다.');

  const storyData = record(data.story, '게임북 진도', ['book', 'choices', 'endings']);
  requireCondition(storyData.book === STAR_BOOK_PROGRESS_ID, '지원하는 게임북 판본이 아닙니다.');
  const choices = list(storyData.choices, 2, '게임북 선택 경로').map(item => {
    requireCondition(typeof item === 'number' && Number.isInteger(item), '게임북 쪽수를 확인하세요.');
    return item;
  });
  const story = replay(starBook(hero), choices);
  const endings = uniqueIntegers(storyData.endings, [9, 12, 15], '발견한 결말');
  if (story.page.ending !== undefined) {
    requireCondition(endings.includes(story.page.page), '현재 결말을 발견한 결말에 기록해야 합니다.');
  }

  const pathData = record(data.path, '길 찾기 진도', ['rules', 'level', 'moves', 'solved', 'settled']);
  requireCondition(pathData.rules === TRAIL_RULE, '지원하는 길 찾기 규칙 판본이 아닙니다.');
  requireCondition(typeof pathData.level === 'number' && Number.isInteger(pathData.level), '길 찾기 단계를 확인하세요.');
  const moves = list(pathData.moves, 8, '길 찾기 명령').map(item => {
    requireCondition(item === 'up' || item === 'down' || item === 'left' || item === 'right', '화살표 명령을 확인하세요.');
    return item;
  });
  const solved = uniqueIntegers(pathData.solved, [0, 1, 2], '푼 길');
  requireCondition(solved.every((stage, index) => stage === index), '길 찾기 단계를 건너뛸 수 없습니다.');
  requireCondition(pathData.level <= solved.length, '먼저 앞 길을 풀어야 합니다.');
  requireCondition(typeof pathData.settled === 'boolean', '길 찾기 재생 상태를 확인하세요.');
  const route = walk(pathData.level, moves);
  requireCondition(!pathData.settled || (solved.includes(pathData.level) && route.solved), '재생하지 않은 길을 완료로 표시할 수 없습니다.');

  return freezeProgress({
    version: JOURNEY_PROGRESS_VERSION,
    story: { book: STAR_BOOK_PROGRESS_ID, choices, endings },
    path: { rules: TRAIL_RULE, level: pathData.level, moves, solved, settled: pathData.settled },
  });
}

/** Optional 진도 오류는 기존 친구 레코드의 읽기를 막지 않는다. */
export function restoreJourneyProgress(value: unknown, hero: Member): JourneyProgress | undefined {
  try {
    return validateJourneyProgress(value, hero);
  } catch {
    return undefined;
  }
}

