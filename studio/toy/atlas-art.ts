// 파일명: atlas-art.ts
// 경로: studio/toy/atlas-art.ts
// 목적: 탐험 지도의 바다와 섬, 수첩 그림을 화면 크기에 맞게 그려 줌
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import type { Destination, Discovery } from '../explorer.js';

function art(content: string, box = '0 0 64 64') {
  return `<svg aria-hidden="true" viewBox="${box}" fill="none" stroke="#67442e" stroke-width="3"
    stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
}

export const compass = art(`<g transform="rotate(12 32 32)">
  <circle cx="32" cy="9" r="6" fill="#fff6d9"/><circle cx="32" cy="36" r="25" fill="#ffb840"/>
  <circle cx="32" cy="35" r="20" fill="#fffcdf" stroke-width="2"/>
  <path d="M32 18v3M16 35h3m26 0h3M32 49v3" stroke="#907455"/>
  <path d="M44 21L38 40L19 48L26 30Z" fill="#50b9bc"/><path d="M44 21L38 40L26 30Z" fill="#ff7257"/>
  <circle cx="32" cy="35" r="3" fill="#ffed99" stroke-width="2"/></g>`);
export const skiff = art(`<path d="M15 41Q75 55 147 39Q136 70 103 71H50Q23 68 15 41" fill="#cc7a40"/>
  <path d="M19 49Q75 61 142 47L131 59Q70 68 28 59Z" fill="#ffbd63" stroke-width="1.6"/>
  <path d="M15 39Q70 48 146 37L148 44Q77 57 15 46Z" fill="#fff2c2"/>
  <path d="M10 66q12 8 23 0q12 10 27 3m46 1q12 4 22-4q12 6 24-3" stroke="#fafce1" stroke-width="6"/>
  <path d="M118 41L138 10M80 61L20 85" stroke-width="7"/><path d="M118 41L138 10M80 61L20 85" stroke-width="3" stroke="#edb058"/>
  <path d="M21 78l14 6l-21 7l-5-6Z" fill="#edae5c"/>`, '0 0 160 93');

const bulb = `<path d="M24 44C24 37 14 37 14 24C13 2 50 1 50 24C50 35 40 38 40 44Z" fill="#ffdb4c"/>
  <path d="M26 43L24 25L32 30L40 25L36 43" stroke="#ad6629"/>
  <path d="M23 43H42V52H39Q33 63 25 53Z" fill="#87b2a7"/><path d="M24 49L40 47M20 21Q23 14 29 14" stroke="#fff"/>
  <path d="M5 11L9 15M56 12L59 8M6 33L10 30M55 30L60 33"/>`;
const say = `<path d="M8 13Q34 4 56 13L54 44L27 46L17 56L16 46H7Z" fill="#fc996c"/>
  <path d="M21 38L32 17L42 38M26 31H38" stroke="#fffcdf" stroke-width="5"/>`;
const count = `<path d="M4 12L47 6L58 16L59 50L15 58L5 47Z" fill="#efa33d"/><path d="M15 58L14 22L58 16L59 50Z" fill="#75c5ac"/>
  <path d="M6 13L14 21"/><path d="M27 31C30 24 46 25 40 34L35 36C49 34 46 50 28 45" stroke="#fff9cf" stroke-width="5"/>`;
const open = `<path fill="#e66046" d="M3 12L29 18H36L60 11L62 50L32 55L4 52Z"/>
  <path fill="#fffbe1" d="M7 9Q23 4 32 15Q46 4 57 9L56 44Q43 40 32 50Q21 42 9 46Z"/>
  <path d="M32 16V48M15 19L24 22M16 28L24 31M39 24Q44 19 50 20M39 33Q44 28 49 29" stroke-width="2.6"/>`;
const moon = `<path d="M52 42C31 46 14 26 28 6C-6 12 6 64 39 56Q49 53 52 42Z" fill="#ffde74"/>
  <path d="M46 5L50 14L59 15L52 21L53 30L45 25L37 29L39 20L33 14L42 13Z" fill="#fe9e4e"/>
  <circle cx="19" cy="37" r="3" fill="#daa34d" stroke="none"/>`;
const rotor = `<path d="M29 16L9 4L4 14L29 27L17 43L50 57L38 25L59 9L45 5L32 17Z" fill="#fffbea"/>
  <path d="M29 27L38 25L50 57M26 47L44 47" fill="#f29b59"/><circle cx="33" cy="21" r="4" fill="#a8d9bc"/>
  <path d="M16 29Q-2 25 7 20M52 23Q63 23 54 31" stroke="#367b83"/>`;

export const souvenir: Record<Discovery, string> = {
  rotor: art(rotor), circuit: art(bulb), english: art(say), number: art(count), book: art(open), jump: art(moon),
};

function tree(x: number, y: number, size: number, color: string) {
  return `<g transform="translate(${x} ${y}) scale(${size})">
    <path d="M-2-10C-43-5-30-83-4-88C23-91 41-20 5-10Z" fill="${color}" stroke="#497458"/>
    <path d="M0 0L-1-53M-1-28L12-42M-2-39L-12-48" stroke="#76533d" stroke-width="4"/>
    <path d="M-15-55L-10-66" stroke="#eaf3a1" stroke-width="5"/></g>`;
}
const clouds = `<path d="M15 64Q6 39 32 39Q40 6 66 28Q81 25 86 47Q101 53 91 61Z"
   fill="#fff9d9" opacity=".9" stroke="none"/>`;
const windmill = `<g stroke-width="2.6" stroke="#675038">
  <path d="M-22 77L-13 0H13L25 77Z" fill="#ffe9aa"/><path d="M4 76V0H14L24 76" fill="#efa462" stroke="none"/>
  <path d="M-21 9L-9-13L8-16L23 8Z" fill="#e66145"/><path d="M-7 75V60Q0 51 8 60V75" fill="#64a0a0"/>
  <path d="M-4 33h9v10h-9Z" fill="#6e98ad"/>
  <g transform="rotate(29)">${[0,90,180,270].map(angle => `<g transform="rotate(${angle})">
    <path d="M0 0L-1-56"/><path d="M-2-14L-3-58L13-56L11-25Z" fill="#fff8dc"/>
    <path d="M-3-46L13-42L12-52L-3-56" fill="#ec7e54" stroke="none"/></g>`).join('')}</g>
  <circle r="7" fill="#ffcf43"/></g>`;
const spots = {
  book: `<path d="M77 97L70 55H99V66H136V47H164L159 103Z" fill="#ffd881"/>
    <path d="M67 104L64 45H99L100 100M134 98V40H169L166 102" fill="#fff1b7"/>
    <path d="M57 46L80 9L106 44ZM126 41L150 6L177 40Z" fill="#f47358"/>
    <path d="M80 10V-5L99-1L81 5" fill="#f35c3b"/><path d="M80 56v10m70-15v11M115 84V72" stroke="#6a7281" stroke-width="7"/>
    <g transform="translate(84 57) rotate(-7 32 32)">${open}</g>`,
  kit: `<g transform="translate(105 41)">${windmill}</g>
    <g transform="translate(132 46) rotate(15 32 32) scale(.87)">${bulb}</g>`,
  learn: `<g transform="translate(79 17) rotate(-7 32 32) scale(1.15)">${say}</g>
    <g transform="translate(117 53) rotate(6 32 32)">${count}</g>
    <path d="M73 103Q77 62 121 80L124 104" fill="#ffd680"/><path d="M82 104Q89 78 117 89" fill="none" stroke="#da894d"/>`,
  jump: `<path d="M60 89C64 52 74 12 118 12C174 9 198 67 164 96Z" fill="#505478" stroke="#4e4d66"/>
    <g transform="translate(73 17) scale(1.24)">${moon}</g>
    <g transform="translate(151 77) rotate(30)">
      <path d="M-10 8Q-24 11-24 32L-8 24M11 9Q24 13 23 34L7 24" fill="#e8584e"/>
      <path d="M-12 20Q-20-12 0-33Q22-12 12 20Z" fill="#fff6da"/>
      <path d="M-10-18L0-33L10-18Z" fill="#fc6a52"/><circle r="7" fill="#69c9cd"/>
      <path d="M-7 22Q-5 41 1 46Q9 35 7 22" fill="#ffbd49"/></g>`,
};

export function island(key: Destination | 'jump') {
  const night = key === 'jump';
  return art(`<ellipse cx="119" cy="123" rx="109" ry="24" fill="#388888" stroke="#fff9da" stroke-width="6" opacity=".68"/>
    <path d="M13 111Q20 76 81 82Q180 70 219 104Q239 142 122 141Q20 142 13 111Z" fill="#e2a367" stroke="#a06840"/>
    <path d="M13 105Q28 74 78 78Q132 61 183 81Q214 80 224 110Q206 134 116 132Q24 132 13 105Z" fill="#ffe79c" stroke="#cb924d" stroke-width="2"/>
    <path d="M27 103Q39 73 88 77Q139 59 200 86Q217 102 188 111Q86 130 27 103Z"
      fill="${night ? '#b4acd0' : '#acd473'}" stroke="${night ? '#7a6596' : '#669561'}" stroke-width="2"/>
    ${night ? '' : clouds}
    ${tree(42,99,.54,'#5eb290')}${tree(62,100,.76,night ? '#77abb6' : '#84c173')}
    ${tree(188,98,.72,night ? '#8393bd' : '#6eb485')}${tree(204,103,.41,'#f8b35d')}
    ${spots[key]}
    <path d="M35 109l-6-6m9 6l3-8m154 8l3-6m2 5l4-2" stroke="#598158"/>
    <path d="M49 110h3m12-3h3m101 7h2m10-4h3" stroke="#fffbc9" stroke-width="4"/>`, '0 -18 235 177');
}

export function sea() {
  const ripples = Array.from({ length: 50 }, (_, i) => `<path transform="translate(${i * 237 % 1000} ${(i * i * 23 + 127*i) % 540})"
    d="M-15 3Q-7 7 0 2Q6 8 16 3" fill="none" stroke="${i % 3 ? '#fff8db' : '#4eacad'}"
    stroke-width="${2 + (i % 2)}" opacity=".55"/>`).join('');
  return `<svg aria-hidden="true" class="atlas-sea" viewBox="0 0 1000 540" preserveAspectRatio="none">
    <path d="M0 65Q228 209 434 85T1000 36V540H0" fill="#6fcdc8" opacity=".32"/>
    <path d="M0 388Q173 277 510 395T1000 315V540H0" fill="#4fb4b3" opacity=".29"/>
    ${ripples}
    <path d="M225 148Q438 86 500 268T812 405M237 409Q289 275 500 268T790 139" stroke="#488d87" stroke-width="5"
      stroke-dasharray="3 15" stroke-linecap="round" fill="none"/>
    <path d="M493 0L500 540M0 271L1000 269" stroke="#fdfce0" opacity=".2" stroke-width="4"/>
    <path d="M498 0L505 540M0 275L1000 273" stroke="#3f8d80" opacity=".15" stroke-width="4"/>
    </svg>`;
}
