// 직전에 바꾼 그림 한 장. 이름과 돌봄, 동화는 복원 대상이 아니다.
import { LIMIT, MAX_MEMBER_SAVE_LENGTH } from './family.js';
import { checkPackedInk, decodeInk } from './ink-codec.js';
import type { Stroke } from './model.js';

export type DrawingRevision = Readonly<{
  version: 1;
  id: number;
  origin: string;
  before: string;
  after: string;
}>;

/** Accept a previous drawing only for the same occupant and exact saved picture. */
export function readDrawingRevision(
  value: unknown, current: (id: number) => { origin: string; drawing: string } | undefined,
): DrawingRevision | undefined {
  if (typeof value !== 'string' || value.length > 2 * MAX_MEMBER_SAVE_LENGTH + 1024) return;
  try {
    const data = JSON.parse(value);
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.version !== 1 ||
        Object.keys(data).sort().join(',') !== 'after,before,id,origin,version' ||
        !Number.isInteger(data.id) || data.id < 1 || data.id > LIMIT ||
        typeof data.origin !== 'string' || (data.origin !== '' && !/^[0-9a-f]{32}$/.test(data.origin)) ||
        typeof data.before !== 'string' || data.before.length > MAX_MEMBER_SAVE_LENGTH ||
        data.before === '[]' || data.before === data.after || JSON.stringify(data) !== value) return;
    const match = current(data.id);
    if (!match || match.origin !== data.origin || match.drawing !== data.after) return;
    // The after-image has already passed the book reader's validation. Avoid
    // materializing another 20,000 points until the editor needs the prior one.
    checkPackedInk(data.before);
    return Object.freeze(data) as DrawingRevision;
  } catch {
    // Keep a damaged or newer recovery record intact and open the live drawing.
    return;
  }
}

export function priorStrokes(revision: DrawingRevision): Stroke[] {
  return decodeInk(JSON.parse(revision.before));
}
