// 파일명: pond-art.ts
// 경로: studio/author/pond-art.ts
// 목적: 숲속 연못의 길과 그림 낱말, 수 놀이 조각을 SVG로 그림
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import type { Direction } from '../course.js';

const drawings = {
  apple: `<path fill="#fc7660" d="M31 20C10 7 1 30 14 49Q21 60 32 55C51 64 68 27 48 18Q40 15 31 20Z"/>
    <path d="M32 21Q32 13 25 8" stroke-width="4"/><path d="M32 17Q33 4 50 6Q48 20 32 17Z" fill="#85d565"/>
    <path d="M16 32Q16 26 21 25" stroke="#ffecc8" stroke-width="5"/>`,
  flower: `<path d="M32 56V30M31 53Q14 55 13 41Q25 39 31 53ZM33 48Q39 35 51 39Q48 50 33 48Z" fill="#7dcc6b"/>
    <path d="M24 15C23 1 41 1 40 15C57 10 60 28 45 29C55 44 34 49 32 35C25 50 8 41 19 29C2 26 10 9 24 15Z" fill="#ffa4cc"/>
    <circle cx="32" cy="24" r="8" fill="#ffd655"/>`,
  fish: `<path fill="#ffb139" d="M43 27Q49 18 59 17Q57 32 59 45Q48 43 43 36M22 19Q34 5 39 13L37 24"/>
    <path d="M6 31Q15 12 34 20Q44 23 49 32C40 50 17 54 6 34Z" fill="#ff9360"/>
    <path d="M27 20Q36 33 25 46" stroke="#ffefb8" stroke-width="7"/><circle cx="17" cy="29" r="2.5" fill="#4a3928"/>
    <path d="M8 36Q13 39 17 36"/>`,
  leaf: `<path d="M15 47C1 17 34 15 52 6C56 34 47 58 15 47Z" fill="#88d873"/>
    <path d="M9 56Q29 32 44 19M22 41V29M33 30H43" stroke="#2e7451"/>
    <path d="M19 27Q21 23 29 20" stroke="#c8f295" stroke-width="5"/>`,
  acorn: `<g transform="rotate(22 32 32)"><path d="M31 16Q30 8 36 5" stroke-width="5"/>
    <path d="M12 27Q12 50 26 54L32 59L38 54Q54 50 52 27Z" fill="#ffb447"/>
    <path d="M19 34Q19 42 24 44" stroke="#ffe792" stroke-width="4"/>
    <path d="M7 29C7 6 57 6 57 29Q33 34 7 29Z" fill="#ae7048"/>
    <path d="M18 23L25 18M30 24L37 18M42 24L46 21" stroke="#e3ac73"/></g>`,
  rock: `<path d="M7 47L12 25L27 14L46 18L57 44Q42 57 7 47Z" fill="#83979a" stroke="#445e62"/>
    <path d="M14 26L27 15L45 19L34 31Z" fill="#bfcfcd" stroke="none"/>
    <path d="M33 30L25 44M45 18L34 30" stroke="#647c82"/>
    <path d="M13 20Q16 11 24 14Q32 4 40 14Q47 10 52 21Q40 27 13 20Z" fill="#9bc566" stroke="#47704a"/>`,
  house: `<path fill="#fff1bf" d="M11 29L32 12L53 29V55H11Z"/><path fill="#ef9a59" d="M25 55V38Q32 32 39 38V55Z"/>
    <path d="M5 30L32 7L59 30L53 36L32 18L11 36Z" fill="#ef7462"/>`,
  again: `<path d="M16 19A21 21 0 1 1 11 37M17 7L15 22L30 24" stroke-width="6" stroke="currentColor"/>`,
  basket: `<path d="M15 27C16 0 48 0 49 27" stroke-width="5"/>
    <path d="M7 25H57L50 53Q32 58 14 53Z" fill="#ffc86c"/><path d="M10 35H54M14 46H50M23 27L25 54M41 27L39 54"/>
    <rect x="5" y="21" width="54" height="9" fill="#f4a458" rx="4"/>`,
  tick: '<path d="M9 32L25 48L55 15" stroke="currentColor" stroke-width="9"/>',
};

function picture(content: string) {
  return `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="#64412c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
}

export function badge(key: keyof typeof drawings) {
  return picture(drawings[key]);
}

export function arrow(move: Direction) {
  const rotation = { up: 0, right: 90, down: 180, left: -90 }[move];
  return picture(`<path transform="rotate(${rotation} 32 32)" d="M32 5L58 32H42V57H22V32H6Z" fill="#ffcb65" stroke-width="4"/>`);
}

const grass = `<path d="M0 76Q0 12 20 4L31 64Q55 5 80 9L50 75Q82 48 99 55L74 83H10Z" stroke="#467a53" stroke-width="3" fill="#97c760"/>
  <path d="M18 32l7 36M57 33L39 70M72 67l-9 5" stroke="#daee76" stroke-width="6" stroke-linecap="round"/>`;
const bloom = `<path d="M0-7C-7-23 11-25 7-7C25-15 25 9 9 4C22 20-4 24 0 10C-11 24-26 8-9 4C-28-1-15-19 0-7Z" fill="#fffbda"/><circle r="6" fill="#e5a23a"/>`;

/** 흘러가는 물결과 징검돌의 연결은 좌표에 맞춘 고정 그림임 */
export const pond = `<svg class="pond-water" viewBox="0 0 600 480" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="pond-blue" x2="0" y2="1"><stop stop-color="#62beb2"/><stop offset=".44" stop-color="#8fdccc"/><stop offset="1" stop-color="#47b3ba"/></linearGradient>
  </defs>
  <rect width="600" height="480" fill="#bada74"/>
  <path d="M-10 61Q31 13 114 27T247 18T405 20T508 19T610 48V400Q559 453 455 442T257 454T88 439Q25 431-10 399Z" fill="#eadd9c" stroke="#83b05e" stroke-width="6"/>
  <path d="M-10 84Q36 28 114 45T247 36T405 38T508 37T610 63V378Q557 434 455 426T257 438T88 422Q25 413-10 379Z" fill="url(#pond-blue)" stroke="#ffedaa" stroke-width="6"/>
  <path d="M15 185h35m-19 14h44M233 144h26m-52 5h12M542 313h54m-36 12h17M245 352h44m-35 15h19M468 293h41M92 311h26M380 177h25M372 70h38m-18 9h45" stroke="#d0f5df" stroke-width="5" stroke-linecap="round"/>
  <path d="M20 236C-13 149 80 184 47 241L30 211Z M534 128C589 45 613 144 534 137L555 126Z M339 413C286 388 361 345 355 398L334 390Z" fill="#68b686" stroke="#479b7b" stroke-width="3"/>
  <g transform="translate(-24 -4) scale(.83)">${grass}</g><g transform="translate(617 3) scale(-.86 .7)">${grass}</g>
  <g transform="translate(605 382) scale(-1.1 1.3)">${grass}</g><g transform="translate(-20 404)">${grass}</g>
  <g transform="translate(106 450) scale(.83)">${bloom}</g><g transform="translate(58 431)">${bloom}</g>
  <g transform="translate(567 441) scale(.9)">${bloom}</g><g transform="translate(461 26) scale(.68)">${bloom}</g>
  <g stroke="#fff6c9" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 18" fill="none">
    <path class="pond-route-english" d="M108 379V96H492V379M108 240H492M300 96V240"/>
    <path class="pond-route-number" d="M108 336H492V149H108"/>
  </g>
</svg>`;
