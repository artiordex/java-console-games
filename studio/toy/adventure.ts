// 선택한 친구와 같은 이야기를 읽고, 갈림길과 명령 순서를 다시 재생한다.
import { readMoves, replayRaw } from './trail-grid.js';
import type { Move } from './trail-grid.js';
import type { Book, Page } from '../gamebook.js';
import { sketchOf, forms, friendName, stageLabel } from './evolution.js';
import type { Member } from './family.js';

export function starBook(hero: Member): Book {
  const name = friendName(hero);
  const form = hero.id ? forms[sketchOf(hero).form] : null;
  const magic = !form ? '귤빛 손전등을 켜자 반딧불이들이 따라왔어.' :
    hero.care.length < 2 ? `별이 ${form.hint}을 따라 하며 깔깔 웃었어.` : form.magic;
  const pages: Page[] = [
    { page: 1, title: '퐁당! 별이 빠졌어', scene: 'pond',
      paragraphs: [`“${name}, 나 좀 도와줘!”`, '연못에 빠진 아기별이 손을 흔들어. 어떻게 건져 줄까?'],
      choices: [{ label: '커다란 잎을 띄워 줘', to: 4 }, { label: '연못에 비친 달을 불러', to: 7 }] },
    { page: 4, title: '나뭇잎 배', scene: 'leaf',
      paragraphs: ['살랑살랑, 별이 탄 나뭇잎 배가 물가에 닿았어.', '“고마워! 이제 어디로 갈까?”'],
      choices: [{ label: '언덕 위로 올라가자', to: 9 }, { label: '우리 집에 놀러 와', to: 12 }] },
    { page: 7, title: '달빛 미끄럼틀', scene: 'moon',
      paragraphs: ['달이 쭈욱, 빛을 내려 아기별을 끌어올렸어.', '“같이 타 볼래? 하늘까지 갈 수 있어!”'],
      choices: [{ label: '별과 하늘에 가 볼래', to: 9 }, { label: '달빛을 연못에 남길래', to: 15 }] },
    { page: 9, title: '밤하늘의 새 친구', scene: 'sky',
      paragraphs: [magic, `아기별이 하늘에 ‘${name}’ 모양의 별자리를 만들었어.`],
      choices: [], ending: '우리만의 별자리' },
    { page: 12, title: '베개 옆에서 반짝', scene: 'home',
      paragraphs: [`아기별은 ${stageLabel(hero)} 친구 옆에서 잠들었어.`, '그날 밤, 꿈속에도 작은 불이 켜졌대.'],
      choices: [], ending: '별이 자는 방' },
    { page: 15, title: '물속에 뜬 보름달', scene: 'pond',
      paragraphs: ['물고기들이 달빛을 조금씩 나눠 가졌어.', `“${name}, 저기 봐!” 연못도 밤하늘이 됐어.`],
      choices: [], ending: '두 개의 하늘' },
  ];
  return { id: 'little-star', version: '1', start: 1, pages };
}

export { arrows, directions, PATH_LIMIT, START, COLS, ROWS } from './trail-grid.js';
export type { Move } from './trail-grid.js';
export const trails = [
  { goal: 6, rocks: [1, 3], hint: '화살표를 눌러 별까지 갈 순서를 정해 봐.' },
  { goal: 3, rocks: [1, 5, 11], hint: '돌을 피해 아래쪽 길로 가 봐.' },
  { goal: 2, rocks: [0, 4, 7, 10, 11], hint: '오른쪽, 위! 두 걸음을 한 번 더 해 볼까?' },
] as const;
export const TRAIL_RULE = 'star-trail-v1';

export function walk(level: number, moves: readonly Move[]) {
  if (!Number.isInteger(level) || level < 0 || level >= trails.length) throw new Error('없는 길이에요.');
  return replayRaw(trails[level], readMoves(moves));
}
