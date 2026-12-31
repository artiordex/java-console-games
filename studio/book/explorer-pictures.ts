// 파일명: explorer-pictures.ts
// 경로: studio/book/explorer-pictures.ts
// 목적: 그림 단추에서 고른 선물과 결말의 별을 같은 그림으로 연결함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

const bubble = `<circle r="26" cx="32" cy="32" fill="#91ddeb" fill-opacity=".52" stroke="#568491"/>
  <path d="M13 35A20 20 0 0 1 32 12M49 23l2 4" fill="none" stroke="#fff" stroke-width="5"/>
  <path d="M24 51Q41 57 51 39" stroke="#f8dedc" stroke-width="4" fill="none"/>
  <circle cx="19" cy="42" r="3" fill="#fff" stroke="none"/>`;
const kite = `<path d="M32 43Q43 64 17 56" stroke="#81462e" fill="none"/>
  <path d="M34 50l-6-3 1 6 6-3 5 3v-7z" fill="#62c2ad"/>
  <path d="M31 3L56 18 32 44 8 18Z" fill="#ee8459"/>
  <path d="M31 3L8 18H32V44L56 18H32Z" fill="#ffdc75" stroke="none"/>
  <path d="M31 3l1 41M8 18h48" stroke="#955343"/>`;
const whale = `<path d="M49 39Q54 26 46 23Q52 20 56 25Q59 20 63 20Q64 27 59 30
  C60 53 21 66 7 45C-5 24 30 11 40 32Q45 43 49 39Z" fill="#65adce"/>
  <path d="M8 45Q29 51 47 42Q22 62 8 45" fill="#fff8d7" stroke="none"/>
  <path d="M14 37v1" stroke-width="4"/><path d="M28 40Q43 54 42 42" fill="#65adce"/>
  <path d="M21 16Q16 5 11 13M25 16Q26 2 33 10" fill="none" stroke="#4198bc" stroke-width="4"/>`;
const cloud = `<path d="M15 48C-1 47 0 25 14 25C15 10 36 4 42 19
  C53 15 58 26 55 30C67 32 62 48 52 48Z" fill="#fffaf0"/>
  <path d="M19 32v1M34 32v1" stroke-width="4"/><circle cx="29" cy="39" r="2" fill="#9b5141"/>
  <path d="M37 38h17q8 0 8-6M35 43q26 3 14 12" fill="none" stroke="#4d9bac" stroke-width="3"/>`;
const beacon = `<path d="M14 14L1 8v17l13-5M50 14l13-6v17l-13-5" fill="#ffdb61" stroke="none"/>
  <path d="M20 58l5-32h14l6 32Z" fill="#fff5c9"/><path d="M23 35h18l1 9H22Z" fill="#d8624b"/>
  <path d="M22 27V14h20v13Z" fill="#ffd65c"/><path d="M16 14L32 3l16 11Z" fill="#eb805f"/>
  <path d="M18 27h28M18 58h28M32 50v7" stroke-width="4"/>`;
const star = `<path d="M28 7Q32-1 36 7L43 20L57 23Q65 25 59 31L49 41L51 54
  Q52 62 44 58L32 52L19 58Q11 62 13 53L15 41L5 31Q-1 25 7 23L21 20Z" fill="#ffda58" stroke="#ac5826"/>
  <path d="M11 27l11-2 6-10" stroke="#fffbcc" fill="none" stroke-width="4"/>
  <path d="M24 32v2M40 32v2" stroke-width="4"/><path d="M28 39q4 5 8 0" fill="none"/>
  <path d="M19 38h3m20 0h3" stroke="#ff946c" stroke-width="4"/>`;
const key = `<path d="M22 33L49 6l9 10-7 7-6-4-3 4 4 5-6 6-5-4-6 8" fill="#f2b854"/>
  <circle cx="19" cy="44" r="15" fill="#ffe28b"/><circle cx="19" cy="44" r="6" fill="#fffce9"/>`;
const log = `<rect x="10" y="7" width="44" height="50" rx="5" fill="#ad7043"/>
  <path d="M19 8v48M26 20h22v12H26z" fill="#ffefbe"/><path d="M15 18v26" stroke="#efc788"/>`;
const name = `<rect x="5" y="12" width="54" height="40" rx="6" fill="#fff2bc"/>
  <circle cx="21" cy="26" r="6" fill="#da9961"/><path d="M11 43q10-19 20 0Z" fill="#75b7b6"/>
  <path d="M36 27h16M36 35h13" stroke-width="4"/>`;
const shell = `<path d="M24 53Q-6 37 9 22Q7 13 19 14Q31 1 43 14Q56 11 55 25Q69 36 39 53Z" fill="#ffc6b5"/>
  <path d="M10 24l17 23M20 15l10 31M43 15L33 46M54 25L36 47" stroke="#c97768"/>
  <circle cx="32" cy="46" r="10" fill="#f5fbff" stroke="#7d6579"/>`;
const echo = `<path d="M4 25h11L32 11v42L15 39H4Z" fill="#f4c060"/>
  <path d="M42 24q6 8 0 16M50 15q16 17 0 34" fill="none" stroke="#387c95" stroke-width="5"/>`;
const acorn = `<path d="M15 25Q13 51 32 58Q52 51 49 25Z" fill="#e2a460"/>
  <path d="M32 10l6-7" stroke-width="5"/><path d="M9 25Q12 10 32 11Q50 11 55 25L51 30H13Z" fill="#986643"/>
  <path d="M24 36v3M40 36v3M30 43l2 1 2-1" stroke-width="3.5"/>`;
const heart = `<path d="M32 55C-27 17 24-4 32 20C40-4 90 17 32 55Z" fill="#ee8778"/>
  <path d="M14 25q0-5 6-6" fill="none" stroke="#fff8c9" stroke-width="4"/>`;
const glass = `<path d="M35 35l21 21" stroke-width="12"/><path d="M35 35l21 21" stroke="#cf8752" stroke-width="7"/>
  <circle cx="25" cy="25" r="20" fill="#b4dfed"/><path d="M13 24q0-9 10-10" stroke="#fff" stroke-width="5" fill="none"/>`;
const pictures = { whale, cloud, bubble, kite, beacon, star, key, log, name, shell, echo, acorn, heart, glass };
const items: Record<string, keyof typeof pictures> = {
  '고래': 'whale', '구름': 'cloud', '물방울': 'bubble', '연': 'kite', '등대': 'beacon',
  '태엽 열쇠': 'key', '운행 일지': 'log', '차장의 이름': 'name', '추리': 'glass', '유리 조개': 'shell',
  '이솔의 신뢰': 'heart', '메아리': 'echo', '도토리': 'acorn', '둘만의 인사': 'heart',
};

function sticker(key: keyof typeof pictures): string {
  return `<svg class="story-sticker ${key}" viewBox="0 0 64 64" aria-hidden="true" stroke="#55382f"
    stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2">${pictures[key]}</svg>`;
}

export function itemIcon(name: string): string {
  return Object.hasOwn(items, name) ? sticker(items[name]!) : '';
}

export function choiceIcon(to: number, item?: string): string {
  if (item) return itemIcon(item);
  return sticker(to === 2 ? 'whale' : to === 3 ? 'cloud' : 'beacon');
}

/** 마지막 장면에서 별은 태워 준 선물 또는 등대의 빛을 따라감 */
export function shootingStar(page: number): string {
  const gift = page === 5 ? sticker('bubble') : page === 6 ? sticker('kite') : '';
  return `<div class="little-star" aria-hidden="true">${gift}${sticker('star')}</div>`;
}
