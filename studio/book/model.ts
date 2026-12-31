// 파일명: model.ts
// 경로: studio/book/model.ts
// 목적: 서재 원고의 검증과 쪽 편집, 책 버전별 읽기 기록 복원을 처리함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { replay, validateBook, type Book, type Page } from '../gamebook.js';
import type { Volume } from './catalog.js';

export const scenes = {
  station: '밤의 승강장', clock: '시계탑', archive: '기록실', dawn: '새벽 열차',
  whale: '고래', ruins: '수중 도시', beacon: '등대', lagoon: '산호섬',
  hill: '언덕', river: '개울', forest: '도토리', door: '작은 문', post: '우체부',
  night: '달빛', stars: '밤하늘', home: '집', cloud: '구름', baby: '아기 구름', plain: '무지',
};
export type SceneName = keyof typeof scenes;

function line(value: unknown, max: number, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`${label}을 1~${max}자로 입력해 주세요.`);
  }
  return value.trim();
}

// 저장, 원고 가져오기, 미리 읽기 모두 같은 검증을 거침
export function checked(value: unknown): Volume {
  if (!value || typeof value !== 'object') throw new Error('원고 형식을 확인해 주세요.');
  const v = value as Volume;
  const title = line(v.title, 60, '책 제목');
  const genre = line(v.genre, 18, '장르명');
  const author = line(v.author, 32, '지은이 이름');
  const book = validateBook(v.book);
  const images: Volume['images'] = {};
  let size = 0;
  for (const p of book.pages) {
    if (Object.hasOwn(scenes, p.scene) || Object.hasOwn(images, p.scene)) continue;
    const image = v.images?.[p.scene];
    if (!/^art-[a-z0-9-]+$/.test(p.scene) || typeof image !== 'string' ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
      throw new Error(`${p.page}쪽 삽화를 다시 골라 주세요.`);
    }
    size += image.length;
    if (size > 3_000_000) throw new Error('삽화 용량이 커요. 일부 쪽에 기본 그림을 써 주세요.');
    images[p.scene] = image;
  }
  return { title, genre, author, book, images };
}

export function renumber(book: Book, from: number, to: number) {
  const page = book.pages.find(p => p.page === from);
  if (!page || !Number.isInteger(to) || to < 1 || to > 999) throw new Error('쪽수는 1~999 중에서 골라 주세요.');
  if (from === to) return;
  if (book.pages.some(p => p.page === to)) throw new Error(`${to}쪽은 이미 있어요.`);
  if (book.start === from) book.start = to;
  page.page = to;
  for (const p of book.pages) {
    for (const choice of p.choices) if (choice.to === from) choice.to = to;
  }
}

export function nextNumber(book: Book): number {
  const taken = new Set(book.pages.map(p => p.page));
  const last = Math.max(...taken);
  if (last < 999) return last + 1;
  for (let i = 1; i < 999; i++) if (!taken.has(i)) return i;
  throw new Error('쪽은 999개까지 만들 수 있어요.');
}

export function freshPage(page: number, scene: string): Page {
  return { page, scene, title: '', paragraphs: [''], ending: '', choices: [] };
}

export type Log = {
  version: string;
  route: number[];
  bookmarks: number[][];
  endings: number[][];
  notes: Record<number, string>;
};
export function emptyLog(book: Book): Log {
  return { version: book.version, route: [], bookmarks: [], endings: [], notes: {} };
}

export function readLog(book: Book, data: unknown): Log {
  const result = emptyLog(book);
  if (!data || typeof data !== 'object') return result;
  const log = data as Log;
  if (log.version !== book.version) return result;
  function valid(path: unknown, ending = false): path is number[] {
    if (!Array.isArray(path)) return false;
    try {
      const page = replay(book, path).page;
      return !ending || page.ending !== undefined;
    } catch { return false; }
  }
  if (valid(log.route)) result.route = log.route;
  if (Array.isArray(log.bookmarks)) result.bookmarks = log.bookmarks.slice(0, 20).filter(path => valid(path));
  if (Array.isArray(log.endings)) result.endings = log.endings.slice(0, book.pages.length).filter(path => valid(path, true));
  for (const { page, ending } of book.pages) {
    const note = log.notes?.[page];
    if (ending && typeof note === 'string' && note.length <= 600) result.notes[page] = note;
  }
  return result;
}

/** Only canonically written, complete logs may be replaced by an editor tab. */
export function canonicalLog(book: Book, value: unknown): Log | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const log = readLog(book, value);
  return JSON.stringify(log) === JSON.stringify(value) ? log : null;
}

const key = 'ludus:books:2:';
export const legacyLogKey = (book: Book) => key + 'reading:' + book.id;
export const logKey = (book: Book) => key + 'reading:' + book.id + ':' + encodeURIComponent(book.version);
export const volumeKey = (id: string) => key + 'work:' + id;
export const draftKey = (id: string) => key + 'draft:' + id;

export function load(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); }
  catch { return null; }
}

export function ownBooks(): Volume[] {
  const result: Volume[] = [];
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(volumeKey('user-'))) continue;
      try {
        const volume = checked(load(k));
        if (volumeKey(volume.book.id) === k) result.push(volume);
      } catch { /* 손상된 책은 보관하고 정상 원고만 진열함 */ }
    }
  } catch { return []; }
  return result.sort((a, b) => b.book.id.localeCompare(a.book.id));
}
