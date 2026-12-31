// 동화 꾸미기와 이야기 지도에서 같은 장소 그림을 쓴다.
import type { Place } from './my-tale.js';

const stampArt: Record<Place, string> = {
  meadow: '<path d="M24 19v15m0-5-9-4m9 6 8-4" stroke="#36694a"/><path d="M20 11C20 2 31 4 29 12C38 9 38 22 30 19C34 27 23 29 23 22C15 28 10 17 18 16C11 11 16 6 20 11Z" fill="#ff9984"/><circle cx="24" cy="16" r="4" fill="#ffe379"/>',
  dawn: '<circle cx="29" cy="14" r="9" fill="#ffbf46"/><path d="M1 29Q16 9 32 25Q39 17 47 19V39H1Z" fill="#a8d48a" stroke="#417965"/><path d="M2 34Q16 26 27 32" stroke="white"/>',
  leaf: '<path d="M3 28Q11 24 20 28T36 27T49 27M9 33Q15 31 23 33T39 32" stroke="#d9f5ff"/><path d="M6 13Q15 20 41 7Q37 24 14 23Z" stroke="#34604c" fill="#9add89"/><path d="m12 19 19-4" stroke="#34604c"/>',
  moon: '<path d="M30 5C20 16 29 22 36 18C24 35 7 13 30 5Z" fill="#ffe395" stroke="#ffe395"/><path d="M7 29H37M14 33H30" stroke="#9ddef0"/>',
  sky: '<path d="M2 27Q6 19 13 23Q16 13 22 21Q29 18 30 30H2Z" stroke="white" fill="#fff6ed"/><path d="m32 4 3 7 7 1-6 5 2 7-6-4-6 4 1-7-5-5 7-1Z" fill="#ffe88e" stroke="#ffe88e"/>',
  home: '<path d="M10 18 25 7 39 18V33H10Z" fill="#ffebba"/><path d="M6 18 24 4 43 18" stroke="#cc5d48" stroke-width="5"/><path d="M21 33V22H29V33Z" fill="#ec9a62"/>',
};
const tones: Record<Place, string> = {
  meadow: '#d4f2c2', dawn: '#ffdbb2', leaf: '#72bccc', moon: '#564e82', sky: '#595d94', home: '#b5d3da',
};
export function stamp(place: Place): string {
  return `<svg aria-hidden="true" class="tale-stamp" viewBox="0 0 48 38" fill="none" stroke="#825137" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect width="48" height="38" rx="10" stroke="none" fill="${tones[place]}"/>${stampArt[place]}</svg>`;
}
