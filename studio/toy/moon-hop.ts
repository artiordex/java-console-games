// 파일명: moon-hop.ts
// 경로: studio/toy/moon-hop.ts
// 목적: 그림 친구의 같은 점프를 지구와 달에서 직접 재생하고 비교함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import { jumpTickMs, jumpVersion, replayJump } from './jump.js';
import type { Push } from './jump.js';
import { star } from './illustration.js';
import { souvenir } from './atlas-art.js';
import { effect } from './sound.js';

const ground = 290;
const start = 88;
const unit = 1.8 / 288;
const worlds = { earth: '지구', moon: '달' };
type Flight = ReturnType<typeof replayJump>['last'];
const xy = (point: { x: number; y: number }) => [start + point.x * unit, ground - point.y * unit];

function backdrop() {
  const stars = Array.from({ length: 63 }, (_, i) =>
    `<circle cx="${(233 * i + 10) % 900}" cy="${(167*i + 41*i*i + 15) % 302}" r="${i % 3 + 1}"/>`).join('');
  return `<svg class="hop-sky" viewBox="0 0 900 390" aria-hidden="true" preserveAspectRatio="none">
    <g class="on-moon">
      <g fill="#fff6c6">${stars}</g>
      <circle cx="795" cy="95" r="56" fill="#81cfdc" stroke="#cee9e0" stroke-width="5"/>
      <path d="M740 99Q749 52 789 40L813 52L798 76L811 99L779 87L759 112ZM820 144L808 112L846 91L847 115Z" fill="#a8d585"/>
      <path d="M0 285Q128 174 271 257Q364 158 550 291L720 201L806 255L900 187V360H0Z" fill="#716688"/>
      <path d="M0 266Q210 291 288 320Q524 195 671 305L900 228V340H0Z" fill="#aa93ab"/>
    </g>
    <g class="on-earth">
      <circle cx="800" cy="98" r="55" fill="#ffeb86"/>
      <path d="M595 137Q591 110 621 108Q642 61 676 99Q692 85 711 111Q761 148 595 137M66 83Q59 58 96 59Q118 21 143 63Q177 62 177 84Z"
        fill="#fffbe4" opacity=".9"/>
      <path d="M0 211Q161 135 356 298Q535 120 734 251Q808 201 900 184V340H0Z" fill="#7abcb0"/>
      <path d="M0 300Q224 213 431 308Q565 190 900 266V343H0Z" fill="#92c579"/>
    </g>
    <path d="M0 335Q168 331 489 335T901 333V390H0Z" fill="var(--soil)"/>
    <g class="on-moon" fill="#595470" opacity=".6">
      <ellipse cx="755" cy="353" rx="44" ry="8"/><ellipse cx="533" cy="379" rx="55" ry="6"/>
      <ellipse cx="290" cy="359" rx="20" ry="4"/><ellipse cx="183" cy="382" rx="34" ry="9"/>
    </g>
    <g stroke="#744637" stroke-width="4" stroke-linejoin="round">
      <path d="M48 364H119L114 374H43Z" fill="#956647"/>
      <path d="M58 365L108 358L60 352L113 346L62 340" fill="none" stroke="#4c545c" stroke-width="6"/>
      <path d="M37 331H132L126 342H41Z" fill="#fc865d"/>
      <path d="M845 334V246L881 258L845 273" fill="#ff8069"/>
    </g>
    <path data-hop-before fill="none" stroke="#68375b" stroke-width="6" stroke-dasharray="1 13" stroke-linecap="round"/>
    <path data-hop-path fill="none" stroke="#fcfae4" stroke-width="6" stroke-linecap="round"/>
  </svg>`;
}

// 포물선의 길이 비율은 시간 비율과 다름. 현재 틱에서 끝나는 곡선을 직접 그림
function curve(flight: Flight, tick = flight.frames.length - 1) {
  const [x, y] = xy(flight.frames[tick]!);
  const t = tick / (flight.frames.length - 1);
  return `M${start} ${ground}Q${(start+x)/2} ${ground - 2*flight.top.y*unit*t} ${x} ${y}`;
}

function group(label: string, key: keyof Push, choices: [string, string][]) {
  return `<div role="group" aria-label="${label}">${choices.map(([value, caption]) =>
    `<button data-${key}="${value}">${caption}</button>`).join('')}</div>`;
}

export function moonHop(root: HTMLElement, portrait: string, name: string, discover: () => boolean) {
  root.innerHTML = `<div class="hop-field" data-world-view="earth">${backdrop()}
    <span class="hop-high" hidden>${star}</span>
    <span class="hop-actor" role="img" aria-label="점프하는 ${name}">${portrait}</span>
  </div>
  <div class="hop-keys">
    ${group('뛰는 곳', 'world', [['earth','지구'], ['moon', souvenir.jump + '달']])}
    ${group('발판 기울기', 'tilt', [['low', '낮게'], ['high', '높게']])}
    ${group('미는 힘', 'power', [['1', '살짝'], ['2','보통'], ['3','힘껏']])}
    <button class="atlas-go" data-launch>폴짝!</button>
  </div>
  <div class="hop-report"><p role="status"></p>
    <div class="hop-time" hidden>
      <input aria-label="뛰는 모습 한 칸씩 보기" type="range" min="0" value="0" step="1">
      <button data-repeat>다시 보기</button>
    </div>
  </div>`;
  const get = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const field = get('.hop-field');
  const controls = get('.hop-keys');
  const actor = get('.hop-actor');
  const badge = get('.hop-high');
  const status = get('[role=status]');
  const timeline = get<HTMLInputElement>('input');
  const path = get<SVGPathElement>('[data-hop-path]');
  const prior = get<SVGPathElement>('[data-hop-before]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const picks = controls.querySelectorAll<HTMLButtonElement>('[data-world],[data-tilt],[data-power]');
  let setting: Push = { world: 'earth', tilt: 'high', power: 3 };
  let result: ReturnType<typeof replayJump> | undefined;
  let loop = 0;
  let finished = false;
  let summary = '';

  function place(element: HTMLElement, [x, y]: number[]) {
    element.style.left = x / 9 + '%';
    element.style.top = y / 3.9 + '%';
  }
  function prepare() {
    cancelAnimationFrame(loop);
    loop = 0;
    place(actor, [start, ground]);
    field.dataset.worldView = setting.world;
    for (const option of picks) {
      const key = Object.keys(option.dataset)[0]! as keyof Push;
      option.setAttribute('aria-pressed', String(String(setting[key]) === option.dataset[key]));
    }
    prior.setAttribute('d', result && finished ? curve(result.last) : '');
    path.removeAttribute('d');
    badge.hidden = get('.hop-time').hidden = true;
    status.textContent = result && finished ? '점선은 아까 뛴 길이야. 이번에는 어디까지 갈까?' :
      '어디에서 더 높이 뛸까? 지구와 달을 번갈아 눌러 봐.';
  }
  function tick(i: number) {
    const flight = result!.last;
    const frame = flight.frames[i]!;
    timeline.value = String(i);
    timeline.setAttribute('aria-valuetext', `${i + 1}번째 모습, ${i === 0 ? '출발' : frame === flight.land ? '도착' :
      frame === flight.top ? '가장 높은 곳' : frame.x < flight.top.x ? '올라가는 중' : '내려가는 중'}`);
    place(actor, xy(frame));
    path.setAttribute('d', curve(flight, i));
    badge.hidden = frame.x < flight.top.x;
  }
  function finish() {
    cancelAnimationFrame(loop);
    loop = 0;
    if (!result) return;
    tick(result.last.frames.length - 1);
    if (!finished) {
      if (result.compared) {
        summary = '달이 더 약하게 당겨서 여섯 배 높이 뛰었어!';
        summary += discover() ? ' 수첩에 달을 붙였어.' : ' 이 창에 달을 붙일 수 없어.';
      } else {
        const target = setting.world === 'moon' ? '지구' : '달';
        summary = `같은 힘, 같은 발판으로 ${target}에서도 폴짝!${result.prior ? ' 점선은 아까 뛴 길이야.' : ''}`;
      }
      finished = true;
    }
    status.textContent = summary;
  }
  function play() {
    cancelAnimationFrame(loop);
    if (reduce.matches) return finish();
    const end = result!.last.frames.length - 1;
    tick(0);
    status.textContent = `${worlds[setting.world]}에서 폴짝!`;
    let first: number | undefined;
    function animate(time: number) {
      first ??= time;
      const i = Math.floor((time - first) / jumpTickMs);
      if (i >= end) return finish();
      tick(i);
      loop = requestAnimationFrame(animate);
    }
    loop = requestAnimationFrame(animate);
  }
  const launch = get('button[data-launch]');
  launch.onclick = () => {
    if (loop) return finish();
    const before = result?.last.choice;
    result = replayJump({ version: jumpVersion, choices: before ? [before, setting] : [setting] });
    const { last } = result;
    finished = false;
    prior.setAttribute('d', result.prior ? curve(result.prior) : '');
    timeline.max = String(last.frames.length - 1);
    get('.hop-time').hidden = false;
    place(badge, xy(last.top));
    effect('paper');
    play();
  };
  for (const option of picks) option.onclick = () => {
    if (loop) finish();
    const data = option.dataset;
    if (data.world) setting = { ...setting, world: data.world as Push['world'] };
    if (data.tilt) setting = { ...setting, tilt: data.tilt as Push['tilt'] };
    if (data.power) setting = { ...setting, power: Number(data.power) as Push['power'] };
    prepare();
  };
  get('[data-repeat]').onclick = () => {
    if (!get('.hop-time').hidden) play();
  };
  timeline.oninput = () => {
    const step = timeline.valueAsNumber;
    if (loop) finish();
    tick(step);
  };
  function settle() { if (loop && (reduce.matches || document.hidden)) finish(); }
  reduce.addEventListener('change', settle);
  document.addEventListener('visibilitychange', settle);
  prepare();
  return () => {
    cancelAnimationFrame(loop);
    reduce.removeEventListener('change', settle);
    document.removeEventListener('visibilitychange', settle);
  };
}
