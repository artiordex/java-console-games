// 같은 탭과 같은 친구의 미완성 배치 한 장만 다룬다. 화살표와 도전 결과는 담지 않는다.
import { editablePlacement, validTrail } from './custom-trail.js';
import type { CustomTrail } from './custom-trail.js';
import { LIMIT } from './family.js';

type Layout = { base: CustomTrail | null; board: CustomTrail };
type Issue = 'protected' | 'changed' | 'unavailable';
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function openTrailDraft(storage: () => DraftStorage, id: number, origin: string) {
  const key = 'ludus.toy.trail.draft.v1:' + id + ':' + origin;
  let issue: Issue | undefined;
  let expected: string | null = null;
  let found: Layout | undefined;

  function encode(base: CustomTrail | null, board: CustomTrail) {
    return JSON.stringify({ version: 1, id, origin, base, board });
  }

  function read() {
    if (!Number.isInteger(id) || id < 0 || id > LIMIT || typeof origin !== 'string' ||
        (origin !== '' && !/^[0-9a-f]{32}$/.test(origin))) {
      issue = 'protected';
      return;
    }
    try {
      expected = storage().getItem(key);
    } catch {
      issue = 'unavailable';
      return;
    }
    if (expected === null) return;
    try {
      if (expected.length <= 512) {
        const data = JSON.parse(expected);
        const base = data.base === null ? null : validTrail(data.base);
        const board = editablePlacement(data.board);
        if (expected === encode(base, board)) {
          found = { base, board };
          return;
        }
      }
    } catch { /* 읽을 수 없는 원문은 그대로 둔다. */ }
    issue = 'protected';
  }
  read();

  // 뒤로 가기로 다시 살아난 편집기가 더 최근의 배치를 덮거나 지우지 않게 한다.
  function compareAndSet(next?: string | null) {
    if (issue === 'protected' || issue === 'changed') return false;
    try {
      const local = storage();
      if (local.getItem(key) !== expected) {
        issue = 'changed';
        return false;
      }
      if (next !== undefined && next !== expected) {
        if (next === null) local.removeItem(key);
        else local.setItem(key, next);
        expected = next;
      }
      issue = undefined;
      return true;
    } catch {
      issue = 'unavailable';
      return false;
    }
  }

  return {
    found,
    get issue() { return issue; },
    matches: () => compareAndSet(),
    clear: () => compareAndSet(null),
    keep(base: CustomTrail | undefined, board: CustomTrail) {
      try {
        const record = encode(base === undefined ? null : validTrail(base), editablePlacement(board));
        return compareAndSet(record);
      } catch {
        return false;
      }
    },
  };
}

export type TrailDraft = ReturnType<typeof openTrailDraft>;
