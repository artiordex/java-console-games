// 파일명: lantern.ts
// 경로: studio/kit/lantern.ts
// 목적: 별등 숲의 하늘과 센서, 전선, 스위치를 그림 단추로 실험함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import { changeCircuit, initialCircuit, observeCircuit } from './experiment.js';
import type { CircuitControl } from './experiment.js';

const sun = '<circle cx="24" cy="24" r="12" fill="#ffcf54"/><path d="M24 2v5m0 34v5M2 24h5m34 0h5M9 9l3 3m24 24 3 3M9 39l3-3m24-24 3-3" stroke="#c47824" stroke-width="4"/>';
const moon = '<path d="M21 5C9 26 27 34 42 25A19 19 0 1 1 21 5Z" fill="#ffe180"/><path d="M35 5l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#ffeda8" stroke-width="1"/>';
const lightIcon = (night: boolean) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" stroke="#82512c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${night ? moon : sun}</svg>`;

const woods = `<svg class="woods" viewBox="0 0 1000 580" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="sky-color" x2="0" y2="1">
      <stop stop-color="var(--zenith)"/><stop offset="1" stop-color="var(--horizon)"/>
    </linearGradient>
    <g id="pine"><path d="M-5 0V-38H5V0Z"/><path d="M0-185Q-13-143-45-114L-26-117-63-69-38-73-78-25Q-14-12 78-25L38-75 63-70 29-117 45-114Q12-153 0-185"/></g>
    <path id="glint" d="M0-10Q1-1 9 0 1 1 0 10-1 1-9 0-1-1 0-10Z" fill="#ffed9d"/>
  </defs>
  <path d="M0 0H1000V580H0Z" fill="url(#sky-color)"/>
  <g class="day-art" fill="#fffdf0">
    <path d="M180 89q4-20 28-19 7-33 38-26 26-9 37 20 28-1 30 21Z"/>
    <path d="M590 193q4-19 27-19 22-54 70-14 35-6 41 27Z"/>
  </g>
  <g class="night-art">
    <use href="#glint" x="280" y="80"/><use href="#glint" x="580" y="80"/>
    <use href="#glint" x="630" y="174"/><use href="#glint" x="376" y="151"/>
    <use href="#glint" x="335" y="260"/><use href="#glint" x="534" y="205"/>
    <use href="#glint" x="642" y="262"/><use href="#glint" x="750" y="57"/>
    <path d="M240 215h1m118-176h1m-50 97h1m116 96h1m190-195h1m-35 231h1m122-135h1" fill="none" stroke="#fff7d2" stroke-width="5" stroke-linecap="round"/>
  </g>
  <path d="M0 235Q126 166 349 289T791 214Q913 106 1000 155V580H0Z" fill="var(--hill)"/>
  <g fill="var(--pine)">
    <use href="#pine" x="87" y="330"/><use href="#pine" x="180" y="395"/>
    <use href="#pine" x="326" y="415"/><use href="#pine" x="688" y="386"/>
    <use href="#pine" x="786" y="324"/><use href="#pine" x="945" y="320"/>
    <path d="M0 312Q142 297 346 385T811 311Q920 262 1000 302V580H0Z"/>
  </g>
  <path d="M0 362Q103 336 279 395T630 395Q821 340 1000 394V580H0Z" fill="var(--meadow)"/>
  <g stroke="var(--pine)" stroke-width="5" stroke-linecap="round" fill="none">
    <path d="M133 521l-21-20m26 15 1-32m8 26 11-15m608 39-16-24m28 20 2-22m7 20 14-16"/>
  </g>
</svg>`;

// 왼쪽 전지의 위쪽에서 출발해 시계 방향으로 돌아오는 한 줄짜리 길임
const wire = `<svg class="power-loop" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
  <path id="loop" d="M110 286V164Q110 120 159 120H841Q890 120 890 164V430Q890 480 841 480H159Q110 480 110 430V314"/>
  <use href="#loop" stroke="#eea567" stroke-width="6"/>
  <use class="current" href="#loop" stroke="#fff397" stroke-width="6"/>
</svg>`;

const cell = `<svg class="cell" viewBox="0 0 68 110" aria-hidden="true" stroke="#42392f" stroke-width="3.8" stroke-linejoin="round">
  <rect x="22" y="4" width="24" height="19" rx="4" fill="#ffdea4"/>
  <rect x="8" y="14" width="52" height="91" rx="11" fill="#397766"/>
  <path d="M8 45V25q0-11 11-11h30q11 0 11 11v20z" fill="#ffb46e"/>
  <path d="M25 30h18m-9-9v18" stroke-linecap="round"/>
  <path d="M26 88h16" stroke="#fffbea" stroke-width="5" stroke-linecap="round"/>
  <path d="M32 53l-9 13h9l-1 12 14-17H35l4-8Z" fill="#ffd466" stroke="none"/>
</svg>`;

const lamp = `<svg class="star-lamp" viewBox="0 0 120 120" aria-hidden="true" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round">
  <g class="rays" stroke="#fff89a"><path d="M60 5v8m0 94v8M5 60h8m94 0h8M20 20l7 7m66 66 7 7M20 100l7-7m66-66 7-7"/></g>
  <circle cx="60" cy="60" r="42" fill="#a58164" stroke="#65472e"/>
  <path class="glass" d="M60 16Q63 16 75 42L103 47Q108 48 87 72L92 98Q91 102 60 86L31 100Q25 100 33 71L13 50Q10 46 45 42Z" stroke="#714332"/>
  <path d="M42 60v4m36-4v4m-24 5q6 9 12 0" stroke="#673b2e" fill="none"/>
  <path d="M36 69h6m36 0h6" stroke="#ec8f65" stroke-width="6"/>
</svg>`;

const bridge = `<svg viewBox="0 0 100 44" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
  <g stroke="#713d24" stroke-width="4.5" fill="#f8cc84">
    <path d="M2 28h19m58 0h19"/>
    <path class="open-gap" d="M19 28Q32 29 45 10M80 28Q68 28 61 36" stroke-width="9"/>
    <path class="closed-gap" d="M19 28h62" stroke-width="9"/>
    <path class="open-gap" d="M19 28Q32 29 45 10M80 28Q68 28 61 36" stroke="#ef8464" stroke-width="4"/>
    <path class="closed-gap" d="M19 28h62" stroke="#fdb67b" stroke-width="4"/>
    <circle cx="20" cy="28" r="6"/><circle cx="80" cy="28" r="6"/>
  </g>
</svg>`;

const lever = `<svg viewBox="0 0 100 48" aria-hidden="true" stroke="#574430" stroke-width="4" stroke-linejoin="round">
  <path d="M3 33h20m54 0h20" stroke-linecap="round"/>
  <path d="M21 28h59v10H21Z" fill="#f38961" class="arm"/>
  <circle cx="21" cy="33" r="7" fill="#ffdb7d"/><circle cx="79" cy="33" r="7" fill="#ffdb7d"/>
</svg>`;

const firefly = `<svg viewBox="0 0 120 120" aria-hidden="true" stroke="#47392d" stroke-width="4" stroke-linecap="round">
  <path d="M49 30Q42 15 30 14M71 30Q78 15 90 14" fill="none"/>
  <circle cx="29" cy="14" r="5" fill="#ffba63"/><circle cx="91" cy="14" r="5" fill="#ffba63"/>
  <path d="M55 72Q9 27 7 65Q8 89 47 88M65 72Q111 27 113 65Q112 89 73 88" fill="#bcefea"/>
  <ellipse cx="60" cy="82" rx="26" ry="29" fill="#ffdf70"/>
  <circle cx="60" cy="52" r="34" fill="#f7a46b"/>
  <path d="M45 47v6m30-6v6m-21 7q6 9 12 0" fill="none"/>
</svg>`;

function starGuess(lit: boolean) {
  return `<svg viewBox="0 0 48 48" aria-hidden="true" stroke="#66402e" stroke-width="2.5" stroke-linejoin="round">
    ${lit ? '<path d="M24 2v3M5 34l4-2m30 0 4 2M9 5l3 4m24 0 3-4" stroke="#ba6426" stroke-width="3.4" stroke-linecap="round"/>' : ''}
    <path d="M24 8l6 11 13 2-10 10 3 12-12-6-12 6 3-12L5 21l13-2Z" fill="${lit ? '#ffca39' : '#d1cfca'}"/>
  </svg>`;
}

const controls = `<div class="lantern-field">
    ${woods}${wire}${cell}${lamp}
    <button type="button" data-circuit="wire">${bridge}<span>전선</span></button>
    <button type="button" data-circuit="switch">${lever}<span>스위치</span></button>
    <button type="button" data-circuit="sensor"><i></i><span></span></button>
    <button type="button" data-circuit="sky"><i></i><span></span></button>
    <button type="button" id="lantern-dancer">${firefly}</button>
  </div>
  <footer class="lantern-footer">
    <p role="status" aria-live="polite" id="lamp-status"></p>
    <div class="predict" role="group" aria-label="별등을 예상하고 하늘 바꾸기">
      <strong></strong>
      <button type="button" data-lamp-guess="off">${starGuess(false)}</button>
      <button type="button" data-lamp-guess="on">${starGuess(true)}</button>
    </div>
    <button type="button" data-circuit="reset">처음처럼</button>
  </footer>`;

/** 고른 장치만 바꾸며 불이 새로 켜질 때만 발견을 알림 */
export function mountLantern(
  container: HTMLElement,
  friend: HTMLImageElement | undefined,
  discover: () => void,
  dance: () => void,
) {
  container.innerHTML = controls;
  const get = (id: CircuitControl) =>
    container.querySelector<HTMLButtonElement>(`[data-circuit="${id}"]`)!;
  const dancer = container.querySelector<HTMLButtonElement>('#lantern-dancer')!;
  if (friend) dancer.replaceChildren(friend);
  const status = container.querySelector<HTMLElement>('#lamp-status')!;
  const question = container.querySelector<HTMLElement>('.predict strong')!;
  const guessOff = container.querySelector<HTMLButtonElement>('[data-lamp-guess=off]')!;
  const guessOn = container.querySelector<HTMLButtonElement>('[data-lamp-guess=on]')!;
  const name = friend?.alt || '반딧불이';
  let state = initialCircuit;
  let observed = observeCircuit(state);

  function stop() {
    dancer.classList.remove('dancing');
    delete dancer.dataset.pose;
    for (const animation of dancer.getAnimations({ subtree: true })) animation.cancel();
  }

  function play() {
    if (document.body.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dancer.dataset.pose = dancer.dataset.pose === 'left' ? 'right' : 'left';
      return;
    }
    stop();
    if (friend) return dance();
    void dancer.offsetWidth;
    dancer.classList.add('dancing');
  }

  function report(kind: string, prediction?: boolean) {
    const { lit, gap } = observed;
    const result = prediction === undefined ? '' : prediction === lit ? '예상대로야! ' : '어, 예상과 달라! ';
    if (gap === 'wire') return result + '전선이 끊겨 있어.';
    if (gap === 'switch') return result + '스위치가 열려 있어.';
    if (gap === 'sensor') return result + `${kind} 센서는 ${kind}에만 길을 이어 줘.`;
    return result ? result + `${kind} 센서가 길을 이어 불이 켜졌어!` : '전류가 흘러 별등이 켜졌어!';
  }

  function render(prediction?: boolean) {
    const { lit, sensing, gap } = observed;
    container.dataset.sky = state.sky;
    container.dataset.lit = String(lit);
    container.dataset.gap = gap ?? '';
    delete container.dataset.clue;
    const line = get('wire');
    const button = get('switch');
    const sensor = get('sensor');
    const sky = get('sky');
    line.setAttribute('aria-pressed', String(state.wire));
    line.querySelector('span')!.textContent = state.wire ? '전선 빼기' : '전선 잇기';
    button.setAttribute('aria-pressed', String(state.switch));
    button.querySelector('span')!.textContent = state.switch ? '스위치 켬' : '스위치 끔';
    const time = state.sky === 'day' ? '낮' : '밤';
    const kind = state.sensor === 'day' ? '낮' : '밤';
    sensor.dataset.closed = String(sensing);
    sensor.querySelector('i')!.innerHTML = lightIcon(state.sensor === 'night');
    sensor.querySelector('span')!.textContent = kind + ' 센서';
    sensor.setAttribute('aria-label', `${kind} 센서, ${sensing ? '닫힘' : '열림'}, 센서 바꾸기`);
    sky.querySelector('i')!.innerHTML = lightIcon(state.sky === 'night');
    sky.querySelector('span')!.textContent = time;
    sky.setAttribute('aria-label', state.sky === 'day' ? '지금은 낮, 밤으로 바꾸기' : '지금은 밤, 낮으로 바꾸기');
    const next = state.sky === 'day' ? '밤' : '낮';
    question.textContent = next + '이 되면?';
    guessOff.setAttribute('aria-label', `불이 꺼져 있을 거야, ${next}으로 바꿔 보기`);
    guessOn.setAttribute('aria-label', `불이 켜져 있을 거야, ${next}으로 바꿔 보기`);
    dancer.setAttribute('aria-label', lit ? `${name} 춤 보기` : `${name}에게 끊긴 곳 물어보기`);
    if (!lit) stop();
    status.textContent = report(kind, prediction);
  }

  function change(id: CircuitControl, prediction?: boolean) {
    const wasLit = observed.lit;
    state = changeCircuit(state, id);
    observed = observeCircuit(state);
    render(prediction);
    if (!wasLit && observed.lit) {
      discover();
      play();
    }
  }

  for (const id of ['wire', 'switch', 'sensor', 'sky', 'reset'] as const) {
    get(id).onclick = () => change(id);
  }
  guessOff.onclick = () => change('sky', false);
  guessOn.onclick = () => change('sky', true);
  dancer.onclick = () => {
    const { gap } = observed;
    if (!gap) return play();
    container.dataset.clue = gap;
    status.textContent = gap === 'wire' ? '여기야! 전선 두 끝을 이어 봐.' :
      gap === 'switch' ? '여기야! 스위치를 눌러 봐.' : '하늘과 센서의 그림을 맞춰 봐!';
    get(gap).focus();
  };
  container.addEventListener('keydown', event => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  });
  render();
  return stop;
}
