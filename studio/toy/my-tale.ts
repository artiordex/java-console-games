// 두 갈래 쪽수를 고정해 한쪽을 고쳐도 다른 길의 주소는 바뀌지 않는다.
import { replay } from '../gamebook.js';
import type { Book } from '../gamebook.js';
import { validTrail } from './custom-trail.js';
import type { CustomTrail } from './custom-trail.js';
import type { Stroke } from './model.js';
import { checkPackedInk, decodeInk } from './ink-codec.js';

export const places = {
  meadow: '꽃밭', dawn: '아침 언덕', leaf: '나뭇잎 배',
  moon: '달빛 연못', sky: '구름 위', home: '우리 집',
};
export const motions = { hop: '폴짝', spin: '빙글', dance: '내 춤', rest: '가만히' };
export type Place = keyof typeof places;
export type Motion = keyof typeof motions;
export type TaleLook = 'baby' | 'bud' | 'snack' | 'hug' | 'play';
export type Companion = { version: 1; drawing: string };
export type Duet = 'meet' | 'flip';
export type TalePage = {
  no: number;
  place: Place;
  motion: Motion;
  line: string;
  sign: string;
  trail?: CustomTrail;
  duet?: Duet;
  reply?: string;
  look?: TaleLook;
  taps?: readonly Motion[];
};
export type MyTale = {
  version: 1;
  title: string;
  pages: readonly TalePage[];
  companion?: Companion;
};
export const limits = { title: 20, line: 48, sign: 14, reply: 48 } as const;
export const LAST_PAGE = 15;
export const TAP_LIMIT = 6 as const;
const known = new WeakSet<MyTale>();
// Consecutive editions often invite the same drawing. Reuse only a frozen,
// fully checked stamp after exact string equality. Do not retain an album.
let recentStamp: WeakRef<Companion> | undefined;
const checkedArt = new WeakSet<Companion>();
const drawings = new WeakMap<Companion, WeakRef<Stroke[]>>();

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('동화의 쪽수, 장면과 글을 확인해 주세요.');
}

function fields(value: unknown, names: string[]): Record<string, unknown> {
  check(value && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Reflect.ownKeys(value).length === names.length &&
    names.every(key => {
      const field = Object.getOwnPropertyDescriptor(value, key);
      return field?.enumerable && 'value' in field;
    }));
  return value as Record<string, unknown>;
}

function text(value: unknown, limit: number): string {
  check(typeof value === 'string' && value.length <= limit &&
    !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value));
  return value;
}

function readPage(value: unknown): TalePage {
  const hasTrail = !!value && Object.hasOwn(value, 'trail');
  const hasDuet = !!value && Object.hasOwn(value, 'duet');
  const hasReply = !!value && Object.hasOwn(value, 'reply');
  const hasLook = !!value && Object.hasOwn(value, 'look');
  const hasTaps = !!value && Object.hasOwn(value, 'taps');
  const { no, place, motion, line, sign, trail, duet, reply, look, taps } = fields(value,
    ['no', 'place', 'motion', 'line', 'sign', ...(hasTrail ? ['trail'] : []),
      ...(hasDuet ? ['duet'] : []), ...(hasReply ? ['reply'] : []),
      ...(hasLook ? ['look'] : []), ...(hasTaps ? ['taps'] : [])]);
  check(typeof no === 'number' && Number.isInteger(no) && no >= 1 && no <= LAST_PAGE);
  check(typeof place === 'string' && Object.hasOwn(places, place));
  check(typeof motion === 'string' && Object.hasOwn(motions, motion));
  check(no !== 1 || sign === '');
  check(!hasDuet || duet === 'meet' || duet === 'flip');
  check(!hasReply || (hasDuet && reply !== '' && text(reply, limits.reply) === reply));
  check(!hasLook || look === 'baby' || look === 'bud' || look === 'snack' || look === 'hug' || look === 'play');
  let tapList: readonly Motion[] | undefined;
  if (hasTaps) {
    check(Array.isArray(taps) && Object.getPrototypeOf(taps) === Array.prototype &&
      taps.length >= 1 && taps.length <= TAP_LIMIT && Reflect.ownKeys(taps).length === taps.length + 1);
    const copy: Motion[] = [];
    for (let index = 0; index < taps.length; index++) {
      const item = Object.getOwnPropertyDescriptor(taps, index);
      check(item?.enumerable && 'value' in item && typeof item.value === 'string' &&
        Object.hasOwn(motions, item.value));
      copy.push(item.value as Motion);
    }
    tapList = Object.freeze(copy);
  }
  return Object.freeze({
    no, place: place as Place, motion: motion as Motion, line: text(line, limits.line), sign: text(sign, limits.sign),
    ...(hasTrail ? { trail: validTrail(trail) } : {}),
    ...(hasDuet ? { duet: duet as Duet } : {}),
    ...(hasReply ? { reply: reply as string } : {}),
    ...(hasLook ? { look: look as TaleLook } : {}),
    ...(hasTaps ? { taps: tapList! } : {}),
  });
}

// Keep a single copy of the invited drawing. It has no reference to a
// mutable album slot, and never carries the other child's name or history.
export function readCompanion(value: unknown): Companion {
  if (checkedArt.has(value as Companion)) return value as Companion;
  const { version, drawing } = fields(value, ['version', 'drawing']);
  check(version === 1 && typeof drawing === 'string' && drawing.length <= 250_000);
  const recent = recentStamp?.deref();
  if (recent?.drawing === drawing) return recent;
  checkPackedInk(drawing);
  const copy = Object.freeze({ version, drawing });
  checkedArt.add(copy);
  recentStamp = new WeakRef(copy);
  return copy;
}

export function companionInk(companion: Companion): readonly Stroke[] {
  const stamp = readCompanion(companion);
  const cached = drawings.get(stamp)?.deref();
  if (cached) return cached;
  const ink = decodeInk(JSON.parse(stamp.drawing));
  for (const stroke of ink) {
    for (const point of stroke.points) Object.freeze(point);
    Object.freeze(stroke.points);
    Object.freeze(stroke);
  }
  Object.freeze(ink);
  drawings.set(stamp, new WeakRef(ink));
  return ink;
}

export function readTale(source: unknown): MyTale {
  if (known.has(source as MyTale)) return source as MyTale;
  return readTaleWhen(source, () => true)!;
}

/** A search can reject an unrelated title before decoding the guest drawing.
 * The predicate sees only checked values, never the mutable input object. */
export function readTaleWhen(source: unknown, keep: (title: string, first: Place) => boolean): MyTale | null {
  const hasCompanion = !!source && Object.hasOwn(source, 'companion');
  const data = fields(source, ['version', 'title', 'pages', ...(hasCompanion ? ['companion'] : [])]);
  const { pages } = data;
  check(data.version === 1 && Array.isArray(pages) && pages.length >= 1 && pages.length <= LAST_PAGE &&
    Reflect.ownKeys(pages).length === pages.length + 1);
  const numbers = new Set<number>();
  const copies: TalePage[] = [];
  for (let index = 0; index < pages.length; index++) {
    const item = Object.getOwnPropertyDescriptor(pages, index);
    check(item?.enumerable && 'value' in item);
    const page = readPage(item.value);
    check(!numbers.has(page.no));
    copies.push(page);
    numbers.add(page.no);
  }
  check(copies.every(page => page.no === 1 || numbers.has(Math.floor(page.no / 2))));
  check(hasCompanion === copies.some(page => page.duet !== undefined));
  const title = text(data.title, limits.title);
  copies.sort((a,b) => a.no - b.no);
  if (!keep(title, copies[0]!.place)) return null;
  const result: MyTale = Object.freeze({
    version: 1, title, pages: Object.freeze(copies),
    ...(hasCompanion ? { companion: readCompanion(data.companion) } : {}),
  });
  known.add(result);
  return result;
}

function blankPage(no: number, place: Place): TalePage {
  return { no, place, motion: 'hop', line: '', sign: '' };
}

export function newTale(): MyTale {
  return readTale({ version: 1, title: '', pages: [blankPage(1, 'meadow')] });
}

// A fresh sheet should not appear as a finished activity in the album.
export function emptyStory(tale: MyTale): boolean {
  const first = tale.pages[0]!;
  return tale.pages.length === 1 && !tale.title && !first.line && !first.trail &&
    !first.look && !first.duet && !first.taps && first.place === 'meadow' && first.motion === 'hop';
}

export function pageAt(tale: MyTale, no: number): TalePage {
  const selected = tale.pages.find(p => p.no === no);
  check(selected);
  return selected;
}

export function nextPages(tale: MyTale, no: number): TalePage[] {
  return tale.pages.filter(p => Math.floor(p.no / 2) === no);
}

export function appendPage(tale: MyTale, parent: number, place: Place): { tale: MyTale; no: number } {
  pageAt(tale, parent);
  const no = parent * 2 + Number(tale.pages.some(p => p.no === parent * 2));
  const next = readTale({ ...tale, pages: [...tale.pages, blankPage(no, place)] });
  return { tale: next, no };
}

export function editPage(tale: MyTale, no: number, change: Partial<Omit<TalePage, 'no'>>): MyTale {
  const page = pageAt(tale, no);
  const edited = { ...page, ...change, no };
  return readTale({ ...tale, pages: tale.pages.map(p => p === page ? edited : p) });
}

export function removeEnding(tale: MyTale, no: number): MyTale {
  pageAt(tale, no);
  check(no > 1 && !nextPages(tale, no).length);
  return withCast(tale, tale.pages.filter(page => page.no !== no));
}

function withCast(tale: MyTale, pages: readonly TalePage[], companion = tale.companion) {
  return readTale({
    version: tale.version, title: tale.title, pages,
    ...(pages.some(page => page.duet) ? { companion } : {}),
  });
}

/** A different drawing for all scenes requires a separate explicit choice. */
export function setDuet(tale: MyTale, no: number, mode: Duet | null, first?: Companion): MyTale {
  const { duet: before, ...page } = pageAt(tale, no);
  check(!first || (mode !== null && !tale.companion));
  if ((before ?? null) === mode) return tale;
  let changed: Omit<TalePage, 'no'> & { no: number };
  if (mode === null) {
    changed = { ...page };
    delete changed.reply;
  } else {
    changed = { ...page, duet: mode };
  }
  return withCast(tale, tale.pages.map(item => item.no === no ? changed : item), first);
}

export function recast(tale: MyTale, companion: Companion): MyTale {
  check(tale.companion);
  return readTale({ ...tale, companion });
}

/** A reply belongs to the paired scene; an empty input removes the optional field. */
export function setPageReply(tale: MyTale, no: number, value: string): MyTale {
  const checked = readTale(tale);
  const old = pageAt(checked, no);
  if (value === '') {
    if (!Object.hasOwn(old, 'reply')) return checked;
    const page = { ...old };
    delete page.reply;
    return readTale({ ...checked, pages: checked.pages.map(item => item === old ? page : item) });
  }
  check(old.duet !== undefined);
  const reply = text(value, limits.reply);
  if (old.reply === reply) return checked;
  return readTale({ ...checked, pages: checked.pages.map(item => item === old ? { ...old, reply } : item) });
}

/** A page's imagined look is saved in the story and never changes real care. */
export function setPageLook(tale: MyTale, no: number, look?: TaleLook): MyTale {
  const checked = readTale(tale);
  const old = pageAt(checked, no);
  if (look === undefined) {
    if (!Object.hasOwn(old, 'look')) return checked;
    const page = { ...old };
    delete page.look;
    return readTale({ ...checked, pages: checked.pages.map(item => item === old ? page : item) });
  }
  check(look === 'baby' || look === 'bud' || look === 'snack' || look === 'hug' || look === 'play');
  if (old.look === look) return checked;
  return readTale({ ...checked, pages: checked.pages.map(item => item === old ? { ...old, look } : item) });
}

/** The first turn is always the hero; a saved reply alternates on odd turns. */
export function speechAt(page: TalePage, count: number): { speaker: 'hero' | 'companion'; text: string } {
  check(Number.isSafeInteger(count) && count >= 0);
  const checked = readPage(page);
  const companion = checked.reply !== undefined && count % 2 === 1;
  return Object.freeze({
    speaker: companion ? 'companion' : 'hero',
    text: companion ? checked.reply! : checked.line,
  });
}

/** A page owns its puzzle. Replacing a friend's board cannot rewrite the story. */
export function setPageTrail(tale: MyTale, no: number, trail?: CustomTrail): MyTale {
  const { trail: old, ...page } = pageAt(tale, no);
  if (trail === undefined && old === undefined) return tale;
  const next = trail === undefined ? page : { ...page, trail };
  return readTale({ ...tale, pages: tale.pages.map(item => item.no === no ? next : item) });
}

/** A planned tap dance is separate from the motion shown when the page opens. */
export function setPageTaps(tale: MyTale, no: number, taps?: readonly Motion[]): MyTale {
  const checked = readTale(tale);
  const old = pageAt(checked, no);
  if (taps === undefined && !Object.hasOwn(old, 'taps')) return checked;
  const { taps: previous, ...page } = old;
  const next = taps === undefined ? page : { ...old, taps };
  return readTale({ ...checked, pages: checked.pages.map(item => item === old ? next : item) });
}

/** Return the action for this tap count; a missing plan repeats the page motion. */
export function tapStep(page: TalePage, count: number): { motion: Motion; index: number; length: number } {
  check(Number.isSafeInteger(count) && count >= 0);
  const checked = readPage(page);
  const list = checked.taps ?? [checked.motion];
  const index = count % list.length;
  return Object.freeze({ motion: list[index]!, index, length: list.length });
}

// 말풍선이나 표지판에 글을 쓰지 않아도 그림만으로 읽을 수 있다.
export function playTale(value: MyTale, route: readonly number[]) {
  const tale = readTale(value);
  const book: Book = {
    id: 'my-tale', version: '1', start: 1,
    pages: tale.pages.map(p => {
      const choices = nextPages(tale, p.no).map(child => ({
        label: child.sign.trim() || places[child.place], to: child.no,
      }));
      return {
        page: p.no, title: places[p.place], scene: p.place,
        paragraphs: [p.line.trim() || motions[p.motion]], choices,
        ...(choices.length ? {} : { ending: p.no + '쪽' }),
      };
    }),
  };
  return replay(book, route);
}
