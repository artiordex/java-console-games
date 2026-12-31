// 파일명: app.ts
// 경로: studio/kit/app.ts
// 목적: 친구와 함께하는 종이 헬리콥터 비행과 별등 실험을 연결함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-29

import { getExplorer, playDance, rememberDiscovery, returnHome } from '../explorer.js';
import { trialFlight } from './experiment.js';
import type { Rotation } from './experiment.js';
import { kitInstructions, kitStyles } from './kit.js';
import { mountLantern } from './lantern.js';
import { defaultDesign, mountWorkshop, rotor, workshopStyles } from './workshop.js';

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('필요한 실험 요소가 없습니다: ' + id);
  return node as T;
}

const style = document.createElement('style');
style.textContent = kitStyles + workshopStyles;
document.head.append(style);

const instructions = element<HTMLDialogElement>('instructions');
element('kit-content').innerHTML = kitInstructions;
for (const id of ['open-kit', 'record-kit']) {
  element<HTMLButtonElement>(id).addEventListener('click', () => instructions.showModal());
}
element<HTMLButtonElement>('close-kit').addEventListener('click', () => instructions.close());

let design = defaultDesign();
const craft = element('craft');
const motion = element<HTMLButtonElement>('motion');
const motionText = motion.querySelector('span')!;
const motionIcon = motion.querySelector('svg')!;
const flightStatus = element('flight-status');
const explorer = getExplorer('kit');
const helicopter = element('rotor-kit');
const lantern = element('circuit-kit');
const rotorTab = element<HTMLButtonElement>('show-rotor');
const circuitTab = element<HTMLButtonElement>('show-circuit');
const intro = document.querySelector<HTMLElement>('.intro p')!;
const rotorIntro = intro.textContent;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let motionStopped = reduce.matches;
let lastFlight: Rotation | undefined;

function friendPicture() {
  if (!explorer) return;
  const image = new Image();
  image.src = explorer.image;
  image.alt = explorer.name;
  image.dataset.explorerFriend = '';
  image.draggable = false;
  return image;
}

const passenger = friendPicture();
const dancer = friendPicture();
if (explorer) {
  document.body.classList.add('with-friend');
  const home = document.querySelector<HTMLButtonElement>('[data-explorer-home]')!;
  home.hidden = false;
  home.onclick = () => returnHome(explorer);
  const flight = helicopter.querySelector<HTMLElement>('.flight-panel')!;
  // 세로 화면에서도 친구가 탄 실제 날개를 먼저 보여 줌
  helicopter.querySelector('.bench')!.prepend(flight);
  flight.querySelector('.section-title span')!.textContent = '1';
  helicopter.querySelector('.drawing-panel .section-title span')!.textContent = '2';
  flight.querySelector('.stage-label')!.textContent = explorer.name + ' 탑승!';
}

function discover(id: 'circuit' | 'rotor') {
  if (!explorer) return;
  const notice = element('kit-notice');
  notice.hidden = rememberDiscovery(explorer, id);
  notice.textContent = notice.hidden ? '' : '이번 발견을 기억하지 못했어. 여기에서 계속 놀 수 있어.';
}

const stopDance = mountLantern(lantern, dancer, () => discover('circuit'), () => {
  if (explorer && dancer) playDance(dancer, explorer);
});

function chooseGame(circuit: boolean) {
  stopDance();
  helicopter.hidden = circuit;
  lantern.hidden = !circuit;
  rotorTab.setAttribute('aria-pressed', String(!circuit));
  circuitTab.setAttribute('aria-pressed', String(circuit));
  element('open-kit').hidden = circuit;
  element('title').textContent = circuit ? '별등을 켜자!' : '내 종이 헬리콥터';
  const friend = explorer?.name ?? '반딧불이';
  intro.textContent = circuit ? `불이 켜지면 ${friend}의 춤이 시작돼. 막히면 물음표를 톡!` :
    explorer ? `${friend}의 날개를 뒤집으면 어느 쪽으로 돌까?` : rotorIntro;
}

rotorTab.onclick = () => chooseGame(false);
circuitTab.onclick = () => chooseGame(true);
chooseGame(explorer?.topic === 'circuit');

function setMotion(stopped: boolean) {
  motionStopped = stopped;
  if (stopped) stopDance();
  document.body.dataset.motion = stopped ? 'off' : 'on';
  motion.setAttribute('aria-pressed', String(stopped));
  motionText.textContent = stopped ? '동작 켜기' : '동작 멈추기';
  motionIcon.innerHTML = stopped
    ? '<path d="M8 5l11 7-11 7z" fill="currentColor"/>'
    : '<path d="M8 5v14m8-14v14"/>';
}

const turnArrow = `<svg class="turn-arrow" viewBox="0 0 48 48" aria-hidden="true">
  <circle cx="24" cy="24" r="23" fill="#fff9dc" stroke="#b68856" stroke-width="1.7"/>
  <g stroke-width="4" fill="none" stroke="#295f50" stroke-linecap="round" stroke-linejoin="round">
    <path d="M14 36a16 16 0 1 1 25-7m-6-7 6 8 6-8"/>
    <path d="M24 15v9l5 3" stroke-width="2.8"/>
  </g>
</svg>`;

function drawCraft() {
  craft.innerHTML = rotor(design) + (lastFlight ? turnArrow : '');
  if (passenger) craft.append(passenger);
}

function fly(reverse = false, prediction?: Rotation) {
  const direction = trialFlight(lastFlight, reverse);
  const compared = lastFlight && lastFlight !== direction;
  lastFlight = direction;
  helicopter.dataset.rotation = direction;
  craft.classList.remove('is-flying');
  drawCraft();
  // 새 무늬를 반영한 뒤 매번 같은 첫 위치에서 화면 비행을 시작함
  void craft.offsetWidth;
  craft.classList.add('is-flying');
  const arrow = direction === 'cw' ? '↻ 시계 방향' : '↺ 반시계 방향';
  const result = prediction ? (prediction === direction ? '예상대로야! ' : '예상과 달라! ') :
    compared ? '반대로 바뀌었어! ' : '';
  flightStatus.textContent = result + arrow;
  element('flight-predict').hidden = false;
  element('again-label').textContent = '다시 날리기';
  if (compared) discover('rotor');
}
drawCraft();
setMotion(motionStopped);
reduce.addEventListener('change', event => setMotion(event.matches));
motion.addEventListener('click', () => setMotion(!motionStopped));
element('again').addEventListener('click', () => fly());
element('reverse-wings').addEventListener('click', () => fly(true));
helicopter.querySelector<HTMLElement>('.flight-footer')!.addEventListener('keydown', event => {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
});
for (const guess of ['cw', 'ccw'] as const) {
  const button = helicopter.querySelector<HTMLButtonElement>(`[data-flight-guess="${guess}"]`)!;
  button.innerHTML = turnArrow;
  button.onclick = () => fly(true, guess);
}
mountWorkshop(element('drawing'), design, next => {
  design = next;
  fly();
  if (matchMedia('(max-width: 840px)').matches) {
    const title = element('flight-title');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    title.closest('.flight-panel')?.scrollIntoView({
      block: 'start',
      behavior: motionStopped ? 'instant' : 'smooth',
    });
  }
});

// 실제 회전 기록은 화면 애니메이션과 별개로 아이가 관찰한 값을 선택함
const directions = [
  ['cw', '시계 방향'],
  ['ccw', '반시계 방향'],
  ['still', '돌지 않음'],
  ['unsure', '잘 모르겠어'],
] as const;

const experiments = ['a', 'b'].map(id => ({
  prediction: element<HTMLSelectElement>('prediction-' + id),
  observation: element<HTMLSelectElement>('observation-' + id),
  result: element('result-' + id),
}));

for (const { prediction, observation } of experiments) {
  for (const [select, placeholder] of [
    [prediction, '어떻게 돌까?'],
    [observation, '어떻게 돌았어?'],
  ] as const) {
    select.append(new Option(placeholder, ''));
    for (const [value, label] of directions) select.append(new Option(label, value));
  }
}

const form = element<HTMLFormElement>('observations');
const compare = element('compare');

function reflectRecords() {
  for (const { prediction, observation, result } of experiments) {
    const predicted = prediction.value;
    const observed = observation.value;
    if (!predicted || !observed || predicted === 'unsure' || observed === 'unsure') {
      result.textContent = '';
      continue;
    }
    result.textContent = predicted === observed ? '예상대로 움직였구나!' : '예상과 다른 움직임을 발견했네!';
  }
  const first = experiments[0]!.observation.value;
  const second = experiments[1]!.observation.value;
  if (!first || !second) {
    compare.textContent = '두 번의 관찰 결과를 고르면 여기에 비교해서 보여 줄게.';
    return;
  }
  if (first === 'unsure' || second === 'unsure') {
    compare.textContent = '이번에는 날개에 색 하나씩 표시해서 다시 놓아 볼까? 도는 방향을 더 잘 살펴볼 수 있어.';
    return;
  }
  if (first === 'still' || second === 'still') {
    compare.textContent = '날개가 돌지 않은 때도 있었구나. 위쪽 날개 두 장이 서로 반대로 접혔는지 살펴보고 또 실험해 봐.';
    return;
  }
  const firstLabel = directions.find(([value]) => value === first)?.[1] ?? '';
  const secondLabel = directions.find(([value]) => value === second)?.[1] ?? '';
  compare.textContent = first === second
    ? '두 번 모두 ' + firstLabel + '으로 돌았구나. 날개 접는 방향을 다시 살펴볼까?'
    : '첫 번째는 ' + firstLabel + ', 두 번째는 ' + secondLabel + '으로 돌았구나. 날개를 반대로 접으니 도는 방향이 바뀌었어.';
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('change', reflectRecords);
form.addEventListener('reset', event => {
  event.preventDefault();
  for (const { prediction, observation } of experiments) {
    prediction.value = '';
    observation.value = '';
  }
  element<HTMLTextAreaElement>('note').value = '';
  reflectRecords();
});
