// studio/toy/art.ts · 장난감과 손글씨 간판 · 2026-12-27
const line = 'stroke-linejoin="round" stroke-linecap="round"';

function picture(content: string, box = '0 0 64 64'): string {
  return `<svg aria-hidden="true" viewBox="${box}" fill="none" ${line}>${content}</svg>`;
}

// The title is lettered as individual crayon strokes so it also works offline.
export const title = picture(`
  <g transform="translate(6 8) rotate(-8 23 22)" stroke-width="3" stroke="#593b32">
    <path fill="#ffb72e" d="M1 4Q16 1 25 9Q37 1 49 6V41Q37 36 25 44Q15 37 2 40Z"/>
    <path fill="#fffff0" d="M5 0Q17 -1 25 6Q34 0 45 1L46 35Q36 32 25 39Q16 32 6 34Z"/>
    <path d="M25 8V37" stroke="#edb766"/>
    <path d="M12 13L12 19M37 13L37 19M19 22Q24 30 30 22" stroke-width="3.5"/>
    <path d="M9 24h4M36 24h4" stroke="#ff8368" stroke-width="4"/>
  </g>
  <g stroke="#543732" stroke-width="6.1">
    <path transform="translate(75 14) rotate(-5 14 16)" d="M0 4V26H11M17 2V34M17 16H26M26 0V35"/>
    <path stroke="#e66544" transform="translate(120 12) rotate(2 14 16)" d="M0 2V17H13M22 0V19M23 8H29M4 25H23V35"/>
    <path stroke="#258e82" transform="translate(159 16) rotate(-6 14 16)" d="M11 3Q9 20 0 26M8 15L16 26M17 13H25M26 0V33"/>
    <path stroke="#e7941b" transform="translate(196 11) rotate(3 14 16)" d="M0 6H14Q15 22 2 29M23 2V35M24 16H31"/>
    <path transform="translate(243 14) rotate(-2 14 16)" d="M10 4Q8 18 0 26M8 14L16 25M24 0V34M24 14H31"/>
    <path transform="translate(282 12) rotate(4 14 16)" d="M6 0V11H26M0 18H31M6 25V35H27"/>
    <path transform="translate(332 10) rotate(-4 14 16)" d="M5 0L10 1M0 7H15M8 7Q7 15 0 19M7 13L15 18M21 2V20M21 11H29M30 1V21M6 27H28V37"/>
  </g>
  <path d="M119 57Q177 50 226 54" stroke="#ffb523" stroke-width="3.4"/>
  <path d="M374 3Q371 15 364 16Q374 17 375 26Q377 16 385 14Q375 13 374 3" fill="#ffb81f"/>
`, '0 0 388 62');

const tools = {
  draw: `<path d="M12 39l16-29 7-5 2 9-16 32Z" fill="#ffbf34"/>
    <path d="M16 46 15 13l-4-8-4 9 1 34Z" fill="#66cbb2"/>
    <path d="M28 49l20-25 9-3-2 9-23 26Z" fill="#f36549"/>
    <path d="M8 29l32 6-6 24-23-4Z" fill="#65b9e9"/>
    <path d="m10 37 27 5m-25 7 22 4" stroke="#fff5cb" stroke-width="3"/>
    <path d="M18 26l3-6 8 4-3 6M43 31l5 4" stroke-width="2.5"/>`,
  steps: `<g transform="rotate(-9 20 30)">
    <rect x="4" y="7" width="32" height="34" rx="7" fill="#93c6e9"/>
    <path d="M11 24h17m-7-8 8 8-8 8" stroke="#39455d" stroke-width="4"/></g>
    <g transform="rotate(8 43 41)">
      <rect x="27" y="23" width="32" height="34" rx="7" fill="#ffe08a"/>
      <path d="M43 49V31m-8 8 8-8 8 8" stroke-width="4"/></g>`,
  dance: `<g transform="rotate(9 32 32)">
    <path d="M28 40V13L53 5v34c0 10-16 14-17 5-1-6 7-10 11-9V18l-13 4v21c0 11-17 13-17 5 0-6 5-9 11-8Z" fill="#ef755f"/>
    <path d="M7 14v12m-6-6h12M44 53v8m-4-4h8" stroke="#af592b" stroke-width="3"/>
    <path d="M4 34q4 3 11 2M8 46l2-2" stroke="#f58b41"/></g>`,
  hide: `<path d="M11 24Q0 0 23 12L35 14Q57-1 53 23Q65 53 43 54L21 55Q1 49 11 24Z" fill="#ffbb58"/>
    <path d="M11 31Q17 14 32 18Q49 16 54 32L48 47Q26 54 11 42Z" stroke="none" fill="#fff3cf"/>
    <circle cx="22" cy="29" r="3" fill="#4b3931"/><circle cx="41" cy="28" r="3" fill="#4b3931"/>
    <path d="M29 34h6l-3 3Z" fill="#4b3931"/>
    <path d="M2 36Q12 27 19 40Q34 34 33 56L9 60ZM62 37Q55 28 47 40Q33 31 33 56L56 59Z" fill="#71c3ad"/>
    <path d="M16 44l7 9M49 43l-8 9" stroke="#fff7de"/>`,
  keep: '<path d="M32 55C-18 25 15-8 31 18C47-10 81 22 32 55Z" fill="#fa6651"/><path d="M13 26q1-8 8-8" stroke="white"/>',
  again: '<path d="M9 30A23 23 0 1 1 13 48M7 12v19l18-4" stroke="#3a7361" stroke-width="7"/>',
  move: '<path d="M10 33L54 32M37 14l18 18-17 17" stroke="#4c6b90" stroke-width="7"/>',
  finish: '<path d="M15 32L27 45 53 17" stroke="#248d72" stroke-width="8"/>',
  close: '<path d="M15 15L49 49M49 15L15 49" stroke-width="6"/>',
  guide: '<path d="M17 22C17 2 53 4 47 24 44 33 31 30 31 41M31 54v.1" stroke-width="8"/>',
  on: '<path d="M6 23H16L30 11V53L16 41H6Z" fill="#f6b339" stroke-width="4.5"/><path d="M40 23q8 8 0 18M48 14q15 15 0 35" stroke-width="5"/>',
  off: '<path d="M6 23H16L30 11V53L16 41H6Z" fill="#f6b339" stroke-width="4.5"/><path d="M42 25l14 14m-14 0 14-14" stroke-width="5"/>',
  turn: '<path d="M11 33L52 32M35 13l19 19-19 19" stroke-width="8"/>',
  leaf: '<path fill="#fff9d7" d="M5 14q18-5 27 5Q45 9 59 14v39q-14-5-27 1-16-7-27-2ZM32 20v33"/><path d="M13 33H23m-5-6 5 6-5 6M46 26v13m-6-5 6 5 6-5" stroke-width="4"/>',
};
export function icon(key: keyof typeof tools): string {
  return picture(`<g stroke="#553c31" stroke-width="3.3">${tools[key]}</g>`);
}

export const orange = picture(`
  <defs>
    <radialGradient id="rind" cx=".37" cy=".3" r=".79">
      <stop stop-color="#ffbf32"/><stop offset=".7" stop-color="#ff9a12"/><stop offset="1" stop-color="#ff7315"/>
    </radialGradient>
    <filter id="wobble" x="-15%" y="-15%" width="130%" height="130%">
      <feTurbulence type="fractalNoise" baseFrequency=".14" numOctaves="2" seed="14" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="2.5" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </defs>
  <g stroke="#653623" stroke-width="5" filter="url(#wobble)">
    <g class="boots">
      <path d="M70 123L62 164M115 126L123 161" stroke-width="7"/>
      <path d="M54 148L72 151 66 175Q65 181 30 173Q27 156 51 160Z" fill="#f6503f"/>
      <path d="M111 150L131 145 135 155Q157 146 161 166Q151 174 118 176Z" fill="#419cf2"/>
      <path d="M40 167l8 1M143 161l6 1" stroke="white" stroke-width="3.5"/>
    </g>
    <path d="M30 85Q12 97 14 116M148 82Q170 84 173 60" stroke-width="7"/>
    <path d="M8 111q-6 3 1 9 10 8 13-7l-3-5M167 62q-10-8-5-10l5 2q-4-14 3-9l3 6q4-12 8-7l-2 9q9-8 7-1-2 12-14 13" fill="#ffad29" stroke-width="4"/>
    <path d="M85 30C129 17 163 48 159 89C155 134 119 145 85 142C32 142 13 110 24 68C30 44 55 27 85 30Z" fill="url(#rind)" stroke="#a34a1b"/>
    <path d="M87 36Q82 17 89 9" stroke="#68412a" stroke-width="7"/>
    <path d="M84 23Q75-4 39 8Q57 39 84 23Z" fill="#6fb639" stroke="#3f672f"/>
    <path d="M80 22l-23-8" stroke="#aecf46" stroke-width="3"/>
    <path d="M43 62Q47 51 58 48M68 45h.1" stroke="#ffe483" stroke-width="7"/>
    <path d="M35 89h.1M119 45h.1M128 51h.1M54 121h.1M133 112h.1M141 106h.1" stroke="#dc651c" stroke-width="4"/>
    <path d="M46 99l9-2M128 92l10-2" stroke="#f66138" stroke-width="11"/>
    <g class="eyes" stroke="#482719" stroke-width="11">
      <path d="M63 80v6M117 75v6"/>
    </g>
    <path d="M79 94Q93 111 106 91" stroke="#48271b" stroke-width="5.8"/>
  </g>
`, '0 -1 190 184');

export function blanket(index: number): string {
  const colors = ['#ed7864', '#63b7a1', '#78afe3'];
  const paths = [
    '<path fill="#ffe9d4" d="M0 7Q-14-3-6-6q4-2 6 3 4-7 9-2 3 5-9 12Z"/>',
    '<path fill="#fff4c5" d="M0-9L3-3 9-2 4 3 6 9 0 6-6 9-4 2-9-2-3-3Z"/>',
    '<circle fill="#fff" r="6"/>',
  ];
  return picture(`
    <defs><pattern width="32" height="32" patternUnits="userSpaceOnUse" id="quilt${index}">
      <g transform="translate(16 16) rotate(-12)">${paths[index]}</g></pattern></defs>
    <defs><path id="cloth${index}" d="M17 139Q38 26 109 20 175 14 202 139Q177 152 158 140Q139 151 121 143T81 145Q54 153 17 139Z"
      /> </defs>
    <use href="#cloth${index}" stroke="#684735" stroke-width="5" fill="${colors[index]}"/>
    <use href="#cloth${index}" fill="url(#quilt${index})" style="fill:url(#quilt${index})" opacity=".8"/>
    <path d="M29 130Q68 142 95 131T144 132Q170 140 190 130" stroke="#fff4da" stroke-width="4" stroke-dasharray="5 6"/>
    <path d="M64 143l9-31M158 140l-9-44" stroke="#623a30" stroke-width="6" opacity=".18"/>
    <text x="110" y="102" fill="#523928" stroke="#fff" paint-order="stroke" stroke-width="10" font-size="55" font-weight="bold" text-anchor="middle">?</text>
  `, '0 0 220 166');
}
