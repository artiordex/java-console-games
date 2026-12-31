// 파일명: scene.ts
// 경로: studio/motion/scene.ts
// 목적: 운동 트랙의 원본 SVG 장면과 상태 그래프를 그린다
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import type { Params, State } from '../motion.js';

const WIDTH = 960;
const TRACK_START = 64;
const TRACK_END = 904;
const RAIL_Y = 232;
const pointX = (index: number, length: number) =>
  TRACK_START + ((TRACK_END - TRACK_START) * index) / (length - 1);

function stars(): string {
  return Array.from({ length: 108 }, (_, i) => {
    const x = (i * 173 + 37) % WIDTH;
    const y = (i * 47 + 11) % 174;
    const size = i % 13 === 0 ? 1.6 : i % 5 === 0 ? 1 : 0.55;
    const opacity = 0.22 + (i % 7) * 0.09;
    return (
      '<circle cx="' + x + '" cy="' + y + '" r="' + size + '" fill="#e0e8ff" opacity="' + opacity + '"/>'
    );
  }).join('');
}

const SKY = `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#090d24"/><stop offset=".64" stop-color="#1b1940"/><stop offset="1" stop-color="#51436b"/>
    </linearGradient>
    <radialGradient id="horizon" cx=".62" cy=".8" r=".75">
      <stop stop-color="#a67bd7" stop-opacity=".23"/><stop offset="1" stop-color="#6654b7" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="planet" cx=".29" cy=".25" r=".79">
      <stop stop-color="#d2dafa"/><stop offset=".33" stop-color="#a89bde"/><stop offset=".72" stop-color="#585297"/><stop offset="1" stop-color="#242c64"/>
    </radialGradient>
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#303553"/><stop offset="1" stop-color="#121a30"/></linearGradient>
    <linearGradient id="rail" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a5abc5"/><stop offset=".35" stop-color="#68768d"/><stop offset="1" stop-color="#233045"/></linearGradient>
    <linearGradient id="roverShell" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f0f1ff"/><stop offset=".5" stop-color="#a1aabc"/><stop offset="1" stop-color="#535d83"/></linearGradient>
    <linearGradient id="roverGlass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d2f5ff"/><stop offset=".5" stop-color="#628dc4"/><stop offset="1" stop-color="#272b6c"/></linearGradient>
    <radialGradient id="beaconGlow"><stop stop-color="#ffcf77" stop-opacity=".65"/><stop offset="1" stop-color="#ffb84b" stop-opacity="0"/></radialGradient>
    <clipPath id="planetClip"><circle cx="752" cy="76" r="52"/></clipPath>
  </defs>
  <rect width="960" height="300" fill="url(#sky)"/>
  <rect width="960" height="215" fill="url(#horizon)"/>
  <g>${stars()}</g>
  <g opacity=".53" stroke="#b7c6f4" stroke-width=".65">
    <path d="M162 37h12m-6-6v12M607 46h9m-4.5-4.5v9M873 126h12m-6-6v12"/>
  </g>
  <g>
    <ellipse cx="752" cy="77" rx="93" ry="21" transform="rotate(-23 752 77)" fill="none" stroke="#9984d2" stroke-width="7" opacity=".34"/>
    <circle cx="752" cy="76" r="57" fill="none" stroke="#b7a1ee" opacity=".12" stroke-width="3"/>
    <circle cx="752" cy="76" r="52" fill="url(#planet)" stroke="#b9c3ef" stroke-width=".8"/>
    <g clip-path="url(#planetClip)" fill="none" stroke-linecap="round">
      <path d="M689 59Q747 19 817 38M691 73Q752 39 818 55M691 88Q752 62 818 69M692 107Q752 86 816 90M698 119Q753 107 807 109" stroke="#e9c6ed" opacity=".26" stroke-width="4"/>
      <path d="M700 83Q758 52 812 63M708 105Q761 84 811 86" stroke="#323068" opacity=".31" stroke-width="5"/>
    </g>
    <path d="M666 108Q684 132 769 92T838 43" stroke="#d3c2ed" stroke-width="7" opacity=".57" fill="none"/>
    <path d="M667 108Q684 132 769 92T838 43" stroke="#eeddf7" stroke-width="1.2" opacity=".55" fill="none"/>
  </g>
  <path d="M0 164 53 128 75 140 135 89 176 125 224 110 276 151 333 99 381 115 423 75 460 119 530 138 574 101 630 131 677 95 729 145 789 126 834 144 902 101 960 137V240H0Z" fill="#34345c"/>
  <path d="M0 176 58 146 80 155 135 89 155 114 176 125 224 110 209 136 172 149 123 162 86 168ZM333 99 381 115 423 75 440 100 419 99 394 131 366 140 344 145 316 143ZM574 101 630 131 677 95 706 129 679 117 661 143 624 155 599 139Z" fill="#64618c" opacity=".55"/>
  <path d="M0 180 60 148 105 163 152 143 193 168 261 129 300 167 351 149 414 175 481 139 519 162 572 148 623 170 681 134 733 169 815 149 863 168 912 135 960 165V246H0Z" fill="#262f4a"/>
  <path d="M0 204 69 188 141 199 214 180 288 198 350 180 430 199 499 173 559 186 629 202 712 183 789 205 874 180 960 198V300H0Z" fill="url(#ground)"/>
  <path d="M0 210Q113 190 233 211T470 211Q623 201 731 215T960 203" fill="none" stroke="#596184" opacity=".24" stroke-width="1.2"/>
  <g fill="#48516d" opacity=".7">
    <path d="M116 209l7-4 11 4-3 3h-10zM400 203l12-7 16 4-5 7h-16zM841 216l13-10 18 6-3 5h-22zM921 229l7-11 16 6 4 7z"/>
  </g>
  <g transform="translate(12 152)">
    <ellipse cx="38" cy="62" rx="43" ry="8" fill="#101426" opacity=".5"/>
    <path d="M9 51V28L24 11H58L74 28V51Z" fill="#4e5680" stroke="#737fa2" stroke-width="1.1"/>
    <path d="M24 11H58L74 28H9Z" fill="#727997"/>
    <path d="M12 32h57v17H12Z" fill="#252c49"/>
    <path d="M19 35h9v8h-9zm15 0h9v8h-9zm15 0h9v8h-9z" fill="#7fe1e2" opacity=".86"/>
    <path d="M29 50V36h9v14M45 50V36h9v14" stroke="#b5d9dc" stroke-width=".7" opacity=".56"/>
    <path d="M3 51h76v5H3z" fill="#8490ad"/><path d="M9 56v5m61-5v5" stroke="#394359" stroke-width="3"/>
    <path d="M41 11V-5m-9 5h18" stroke="#8795b7" stroke-width="2"/>
    <circle cx="41" cy="-6" r="2.6" fill="#ffb56f"/>
    <path d="M84 48 92 21 112 21 115 48Z" fill="#202b49" stroke="#61769e" stroke-width="1.2"/>
    <path d="M94 25h15m-16 7h18m-20 7h21m-12-15 2 22" stroke="#718eb6" stroke-width=".8"/>
    <path d="M100 48v9m-6 0h16" stroke="#60708d" stroke-width="3"/>
  </g>
  <path d="M0 250H960V300H0Z" fill="#161e33"/>
  <path d="M0 252h960M0 286h960" stroke="#59607d" stroke-width="1" opacity=".25"/>
  <path d="M32 269l10 4m100-4 17-3m140 17 11-4m250-11 12 6m184 12 14-5m139-9 18-4" stroke="#58617d" opacity=".48" stroke-width="1.5" stroke-linecap="round"/>
  <rect x="32" y="${RAIL_Y + 5}" width="896" height="9" rx="2" fill="#111727"/>
  <rect x="32" y="${RAIL_Y}" width="896" height="4" rx="1" fill="url(#rail)"/>
  <rect x="32" y="${RAIL_Y + 10}" width="896" height="3" rx="1" fill="url(#rail)"/>
`;

const ROVER = `
  <ellipse cx="0" cy="1" rx="29" ry="5" fill="#080c1b" opacity=".72"/>
  <path d="M-24 -8h48" stroke="#68768c" stroke-width="6"/>
  <g class="rover-wheels">
    <g transform="translate(-18 -7)">
      <circle r="8.8" fill="#101522" stroke="#4f5e78" stroke-width="1.6"/>
      <circle r="5.4" fill="#66758f" stroke="#9ba6c4" stroke-width="1"/>
      <path d="M0 -4v8m-4-4h8" stroke="#303d58" stroke-width="1.3"/><circle r="1.7" fill="#d8dfec"/>
    </g>
    <g transform="translate(18 -7)">
      <circle r="8.8" fill="#101522" stroke="#4f5e78" stroke-width="1.6"/>
      <circle r="5.4" fill="#66758f" stroke="#9ba6c4" stroke-width="1"/>
      <path d="M0 -4v8m-4-4h8" stroke="#303d58" stroke-width="1.3"/><circle r="1.7" fill="#d8dfec"/>
    </g>
  </g>
  <path d="M-29 -15l4-20h14l7-9h18l13 14h6l3 15-8 6h-48Z" fill="url(#roverShell)" stroke="#d6dded" stroke-width="1"/>
  <path d="M-22 -30h12l6-10h15l12 13H-22Z" fill="url(#roverGlass)" stroke="#455976" stroke-width="1"/>
  <path d="M-5 -39 0 -28m11-12 7 12" stroke="#c0d9ec" stroke-width="1.2" opacity=".8"/>
  <path d="M-26 -23h52l4 5h-57Z" fill="#626e99"/>
  <path d="M-22 -20h21v5h-21z" fill="#283752" stroke="#90a5cc" stroke-width="1"/>
  <path d="M-18 -17h4m3 0h5" stroke="#77f4e2" stroke-width="1.3"/>
  <path d="M7 -20h12v6H7Z" fill="#dedfeb"/><path d="M9-18h8m-8 2h8" stroke="#8c96b5" stroke-width=".7"/>
  <rect x="27" y="-25" width="7" height="6" rx="1.5" fill="#c7fff5" stroke="#92e2da"/>
  <rect x="-30" y="-25" width="4" height="5" rx="1" fill="#ffb578"/>
  <path d="M-18 -35v-11l4-6" stroke="#a7b4d1" stroke-width="2" fill="none"/>
  <circle cx="-14" cy="-52" r="2.6" fill="#ffb76d"/>
  <path d="M1 -44v-5h8v5" stroke="#a6b4cb" stroke-width="2" fill="#637090"/>
  <path d="M-16 -12h32" stroke="#7785ac" stroke-width="1.3" stroke-dasharray="2 3"/>
`;

function createSvg(params: Params): string {
  const count = params.length;
  const spacing = (TRACK_END - TRACK_START) / (count - 1);
  const cells = Array.from({ length: count }, (_, index) => {
    const x = pointX(index, count);
    const width = Math.min(spacing - 3, 42);
    return `<g class="cell" data-index="${index}" transform="translate(${x} 0)">
      <rect class="rail-sleeper" x="-7" y="${RAIL_Y - 3}" width="14" height="19" rx="2"/>
      <rect class="coordinate-bg" x="${-width / 2}" y="260" width="${width}" height="24" rx="4"/>
      <text class="coordinate" x="0" y="276" text-anchor="middle">${index}</text>
    </g>`;
  }).join('');
  const goal = pointX(params.target, count);
  return `<svg class="scene-svg" viewBox="0 9 960 282" role="presentation" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    ${SKY}
    <g class="scene-cells">${cells}</g>
    <g class="target-beacon" transform="translate(${goal} ${RAIL_Y})">
      <circle cx="0" cy="-37" r="42" fill="url(#beaconGlow)" opacity=".55"/>
      <ellipse cy="1" rx="16" ry="5" fill="#0b1423" opacity=".8"/>
      <path d="M-12 0 -8-9H8L12 0Z" fill="#715a42" stroke="#bf985d"/>
      <path d="M-3 -8v-30h6v30" fill="#697a91" stroke="#c1bac4" stroke-width=".9"/>
      <path d="M-8-37h16l3-7-3-8H-8l-3 8Z" fill="#ad7a3b" stroke="#ffdc9d" stroke-width="1.2"/>
      <path d="M-5-48H5v7H-5Z" fill="#fff0bb"/>
      <ellipse cy="-45" rx="19" ry="7" fill="none" stroke="#ffd28d" stroke-width="1.3" opacity=".64"/>
      <path d="M-11-63h22" stroke="#d3a960" stroke-width="1" stroke-dasharray="2 2"/>
    </g>
    <g id="scene-rover"><g class="rover-body" transform="scale(${Math.min(1.06, Math.max(0.72, spacing / 47))})"><g class="rover-facing">${ROVER}</g></g></g>
  </svg>`;
}

export function createScene(host: HTMLElement) {
  let key = '';
  let lastPosition = -1;
  return (params: Params, state: State | null, visited: ReadonlySet<number>) => {
    const nextKey = [params.length, params.start, params.target].join(',');
    const reset = nextKey !== key;
    if (reset) {
      host.innerHTML = createSvg(params);
      key = nextKey;
      lastPosition = -1;
    }
    const position = state?.position ?? params.start;
    const velocity = state?.velocity ?? params.velocity;
    const rover = host.querySelector<SVGGElement>('#scene-rover');
    if (rover) {
      if (lastPosition === -1) rover.classList.add('instant');
      rover.style.transform = `translate(${pointX(position, params.length)}px, ${RAIL_Y}px)`;
      rover.dataset.direction = velocity < 0 ? 'left' : velocity > 0 ? 'right' : 'stopped';
      if (lastPosition === -1) requestAnimationFrame(() => rover.classList.remove('instant'));
    }
    host.querySelectorAll('.cell').forEach((cell, index) => {
      cell.classList.toggle('start', index === params.start);
      cell.classList.toggle('goal', index === params.target);
      cell.classList.toggle('current', index === position);
      cell.classList.toggle('visited', visited.has(index));
    });
    lastPosition = position;
  };
}

type Series = { values: number[]; min: number; max: number; color: string; reference: number };

function drawChart(host: HTMLElement, series: Series, cursor: number) {
  const w = 420,
    h = 94,
    x0 = 29,
    y0 = 8,
    x1 = w - 11,
    y1 = h - 20;
  const x = (index: number) => x0 + ((x1 - x0) * index) / Math.max(series.values.length - 1, 1);
  const y = (value: number) => y1 - ((y1 - y0) * (value - series.min)) / (series.max - series.min);
  const path = series.values.map((value, i) => (i === 0 ? 'M' : 'L') + x(i) + ' ' + y(value)).join(' ');
  const active = series.values[cursor];
  const horizontal = [series.min, series.max]
    .map(
      (value) =>
        `<text x="22" y="${y(value) + 3}" text-anchor="end">${value}</text><path d="M${x0} ${y(value)}H${x1}" class="graph-grid"/>`,
    )
    .join('');
  const reference =
    series.reference >= series.min && series.reference <= series.max
      ? `<path d="M${x0} ${y(series.reference)}H${x1}" class="graph-reference"/>`
      : '';
  const points =
    series.values.length <= 22
      ? series.values
          .map((value, index) => `<circle cx="${x(index)}" cy="${y(value)}" r="2" fill="${series.color}"/>`)
          .join('')
      : '';
  host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="presentation" aria-hidden="true">
    ${horizontal}${reference}
    <path d="M${x(cursor)} ${y0}V${y1}" class="graph-cursor"/>
    <path d="${path}" stroke="${series.color}" stroke-width="2.4" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
    ${points}
    ${active === undefined ? '' : `<circle cx="${x(cursor)}" cy="${y(active)}" r="4.4" fill="${series.color}" stroke="#f0f3fd" stroke-width="1.3"/>`}
    <text x="${x0}" y="${h - 5}" text-anchor="start">0</text>
    <text x="${x1}" y="${h - 5}" text-anchor="end">${series.values.length - 1}틱</text>
  </svg>`;
}

export function renderTelemetry(
  positionHost: HTMLElement,
  velocityHost: HTMLElement,
  states: State[],
  params: Params,
  cursor: number,
) {
  drawChart(
    positionHost,
    {
      values: states.map((s) => s.position),
      min: 0,
      max: params.length - 1,
      color: '#4bedd5',
      reference: params.target,
    },
    cursor,
  );
  drawChart(
    velocityHost,
    {
      values: states.map((s) => s.velocity),
      min: -params.maxSpeed,
      max: params.maxSpeed,
      color: '#a88dff',
      reference: 0,
    },
    cursor,
  );
}
