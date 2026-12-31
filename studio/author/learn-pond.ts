// 파일명: learn-pond.ts
// 경로: studio/author/learn-pond.ts
// 목적: 내 친구가 징검돌을 건너 낱말과 수의 규칙을 발견하는 연못 놀이를 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import { loadSimulation, type Simulation } from '../../web/simulation.js';
import type { Direction } from '../course.js';
import { playDance, rememberDiscovery, returnHome, type Explorer } from '../explorer.js';
import {
  basketRequest, counts, directions, firstStep, playStep, ROCK, START, stepRequest, words, type Topic,
} from './learn-explorer.js';
import { arrow, badge, pond } from './pond-art.js';

const moves = Object.keys(directions) as Direction[];
const numbers = [1, 2, 3, 4, 5, 6];
const names = { english: '영어', number: '수 놀이' };
const keys = new Map<string, Direction>([
  ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'up'], ['ArrowDown', 'down'],
]);

function position(cell: number, topic: Topic) {
  return {
    left: 18 + 32 * (cell % 3) + '%',
    top: (topic === 'english' ? [20, 50, 79] : [31, 70])[Math.floor(cell / 3)] + '%',
  };
}

function numberCell(amount: number) {
  return amount <= 3 ? amount + 2 : 6 - amount;
}

function stones(topic: Topic) {
  const cells = topic === 'english' ? 9 : 6;
  return Array.from({ length: cells }, (_, index) => {
    const i = topic === 'english' ? index : numberCell(index + 1);
    const { left, top } = position(i, topic);
    const style = `style="left:${left};top:${top}"`;
    if (topic === 'number') {
      const n = index + 1;
      return `<button ${style} data-learn-count="${n}" aria-label="도토리 ${n}개"><b>${n}</b></button>`;
    }
    if (i === ROCK) return `<span ${style} class="pond-rock" role="img" aria-label="바위">${badge('rock')}</span>`;
    return `<button ${style} data-learn-cell="${i}"></button>`;
  }).join('');
}

/** 유효한 동행 표가 있는 학습자만 호출하며 불러오기 실패 때도 방으로 돌아갈 수 있음 */
export async function openPond(root: HTMLElement, explorer: Explorer) {
  document.title = '숲속 연못 · 내 친구와 탐험';
  root.className = 'learn-pond';
  root.innerHTML = `<section class="pond-paper" aria-label="숲속 연못">
    <header class="pond-head">
      <button data-explorer-home>${badge('house')}내 방</button>
      <button data-learn-mode="english">${badge('apple')}${names.english}</button>
      <button data-learn-mode="number">${badge('acorn')}${names.number}</button>
      <button data-learn-restart aria-label="이 놀이 처음부터">${badge('again')}</button>
    </header>
    <div class="pond-wait" role="status">연못으로 가는 중</div>
    <div class="pond-game" hidden>
      <div class="pond-scene">
        ${pond}
        <div class="pond-stones" data-board="english" role="group" aria-label="영어 그림 징검돌">${stones('english')}</div>
        <div class="pond-stones" data-board="number" role="group" aria-label="도토리 수 징검돌">${stones('number')}</div>
        <span class="pond-friend"><img draggable="false" data-explorer-friend></span>
      </div>
      <div class="pond-title"><h1></h1><div class="pond-progress" role="img"></div></div>
      <div class="pond-goal" role="img" aria-live="polite"></div>
      <p class="pond-hint" role="status" aria-atomic="true"></p>
      <div class="pond-controls" data-pad="english" role="group" aria-label="화살표를 눌러 한 칸 가기">
        ${moves.map(m => `<button data-learn-direction="${m}" aria-label="${m} ${directions[m]}">${arrow(m)}<span lang="en">${m}</span></button>`).join('')}
      </div>
      <div class="pond-controls" data-pad="number" role="group" aria-label="도토리 바구니">
        <button data-learn-less aria-label="한 개 빼기">−</button>
        <div class="pond-basket" role="img"></div>
        <button data-learn-more aria-label="한 개 더하기">+</button>
        <button data-learn-send>${badge('basket')}보내기</button>
      </div>
      <div class="pond-controls pond-end" hidden>
        <button data-learn-retry>다시 기록하기</button>
        <button data-learn-another></button>
        <button data-learn-again>또 놀기</button>
      </div>
    </div>
  </section>`;
  const get = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const img = root.querySelector('img')!;
  img.src = explorer.image;
  img.alt = explorer.name;
  get('h1').textContent = explorer.name + '의 연못';
  get('[data-explorer-home]').onclick = () => returnHome(explorer);
  const wait = get('.pond-wait');
  try {
    const [run] = await Promise.all([loadSimulation('./toolkit_simulation.wasm'), img.decode()]);
    startPond(root, explorer, run);
    wait.hidden = true;
    get('.pond-game').hidden = false;
  } catch {
    wait.innerHTML = '연못을 열 수 없어 <button>다시 열기</button>';
    get('.pond-wait button').onclick = () => location.reload();
    for (const control of root.querySelectorAll<HTMLButtonElement>('.pond-head button:not([data-explorer-home])')) {
      control.disabled = true;
    }
  }
  root.setAttribute('aria-busy', 'false');
}

function startPond(root: HTMLElement, explorer: Explorer, run: Simulation) {
  const get = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const button = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!;
  const friend = get('.pond-friend');
  const img = root.querySelector('img')!;
  const progress = get('.pond-progress');
  const goal = get('.pond-goal');
  const hint = get('.pond-hint');
  const end = get('.pond-end');
  const retry = get('[data-learn-retry]');
  const another = get('[data-learn-another]');
  const basket = get('.pond-basket');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stages = { english: 0, number: 0 };
  const size = { english: words.length, number: counts.length };
  const failed = new Set<Topic>();
  let mode: Topic = explorer.topic === 'number' ? 'number' : 'english';
  let cell = START;
  let amount = 1;
  let lastMove: Direction | undefined;
  let guide: Direction | undefined;
  let compare = false;
  const finished = () => stages[mode] === size[mode];
  const other = () => mode === 'english' ? 'number' : 'english';

  function stopMotion() {
    for (const el of [friend, img]) for (const animation of el.getAnimations()) animation.cancel();
  }
  reduced.addEventListener('change', stopMotion);

  function land(jump: boolean) {
    const from = { left: friend.style.left, top: friend.style.top };
    const to = position(mode === 'english' ? cell : numberCell(amount), mode);
    stopMotion();
    Object.assign(friend.style, to);
    if (!jump || reduced.matches) return;
    friend.animate([from, to], { duration: 240, easing: 'ease-in-out' });
    if (finished()) return playDance(img, explorer);
    img.animate([{ transform: 'none' }, { transform: 'translateY(-19%) rotate(-6deg)' },
      { transform: 'none' }], { duration: 240 });
  }

  function showWords() {
    const word = words[stages.english];
    for (const stone of root.querySelectorAll<HTMLButtonElement>('[data-learn-cell]')) {
      const index = Number(stone.dataset.learnCell);
      const item = words.slice(stages.english).find(w => w.cell === index);
      const title = item ? item.key + ' ' + item.name : '징검돌';
      stone.setAttribute('aria-label', index === cell ? explorer.name + ' 춤 보기' :
        `${Math.floor(index / 3) + 1}줄 ${index % 3 + 1}칸 ${title}`);
      stone.setAttribute('aria-current', String(index === cell));
      stone.disabled = !word && index !== cell;
      stone.innerHTML = item && index !== cell ? badge(item.key) : '';
    }
    if (!word) return;
    goal.innerHTML = `${badge(word.key)}<strong lang="en">${word.key}</strong><span>${word.name}</span>`;
    goal.setAttribute('aria-label', word.key + ' ' + word.name);
    hint.textContent = guide ? `${guide} · ${directions[guide]} 가 볼까?` :
      lastMove ? `${lastMove} · ${directions[lastMove]} 한 칸` : '그림이나 화살표를 눌러 봐';
    for (const move of moves) {
      get(`[data-learn-direction="${move}"]`).toggleAttribute('data-hint', move === guide);
    }
  }

  function showCount() {
    const count = counts[stages.number];
    for (const n of numbers) {
      const stone = button(`[data-learn-count="${n}"]`);
      stone.setAttribute('aria-pressed', String(amount === n));
      stone.disabled = !count && amount !== n;
    }
    basket.innerHTML = numbers.map(n => `<i>${n <= amount ? badge('acorn') : ''}</i>`).join('');
    basket.setAttribute('aria-label', `바구니에 도토리 ${amount}개`);
    if (!count) return;
    goal.innerHTML = count.sequence.length
      ? [...count.sequence, '?'].map(n => `<b>${n}</b>`).join('')
      : badge('acorn').repeat(count.amount);
    goal.setAttribute('aria-label', count.sequence.length
      ? count.sequence.join(', ') + ', 다음 수' : '도토리 ' + count.amount + '개');
    button('[data-learn-less]').disabled = amount === 1;
    button('[data-learn-more]').disabled = amount === 6;
    const difference = count.amount - amount;
    hint.textContent = compare
      ? difference > 0 ? '도토리를 더 담아 봐' : difference < 0 ? '조금 빼 볼까?' : '바구니를 보내 봐'
      : count.sequence.length ? '다음 수로 건너가 볼까?' : '같은 수만큼 담아 보내 봐';
    get('[data-learn-less]').toggleAttribute('data-hint', compare && difference < 0);
    get('[data-learn-more]').toggleAttribute('data-hint', compare && difference > 0);
    get('[data-learn-send]').toggleAttribute('data-hint', compare && !difference);
  }

  function render(jump = false) {
    root.dataset.topic = mode;
    const found = explorer.findings;
    for (const topic of ['english', 'number'] as const) {
      const tab = get(`[data-learn-mode="${topic}"]`);
      tab.setAttribute('aria-pressed', String(topic === mode));
      tab.toggleAttribute('data-found', found.includes(topic));
      get(`[data-board="${topic}"]`).hidden = topic !== mode;
      get(`[data-pad="${topic}"]`).hidden = topic !== mode;
    }
    // 마지막 입력 자리에는 다른 동작을 놓지 않아 연타해도 처음으로 돌아가지 않음
    for (const control of get(`[data-pad="${mode}"]`).querySelectorAll('button')) {
      control.disabled = finished();
      if (finished()) control.removeAttribute('data-hint');
    }
    progress.setAttribute('aria-label', `${size[mode]}개 중 ${stages[mode]}개 발견`);
    progress.innerHTML = Array.from({ length: size[mode] }, (_, i) =>
      `<i>${i < stages[mode] ? badge(mode === 'english' ? words[i].key : 'acorn') : ''}</i>`).join('');
    end.hidden = !finished();
    goal.hidden = finished();
    if (mode === 'english') showWords();
    else showCount();
    if (finished()) {
      end.dataset.learnFinished = mode;
      const pending = failed.has(mode);
      retry.hidden = !pending;
      another.hidden = pending;
      another.textContent = names[other()] + '로 가기';
      hint.textContent = pending ? '찾은 걸 남기지 못했어' :
        mode === 'english' ? '그림 낱말을 모두 찾았어!' : '도토리 네 바구니를 보냈어!';
    } else delete end.dataset.learnFinished;
    land(jump);
  }

  function collect() {
    if (rememberDiscovery(explorer, mode)) failed.delete(mode);
    else failed.add(mode);
  }

  function advance() {
    stages[mode]++;
    if (finished()) collect();
    render(true);
    if (finished()) (failed.has(mode) ? retry : another).focus();
  }

  function walk(move: Direction) {
    if (mode !== 'english' || finished()) return;
    const step = playStep(run, stepRequest(stages.english, cell, move));
    cell = step.y * 3 + step.x;
    lastMove = move;
    const blocked = step.blocked > 0;
    guide = blocked || step.remaining >= step.optimal ? step.next || undefined : undefined;
    if (step.status === 'correct') advance();
    else render(!blocked);
  }

  function gather(n: number) {
    if (mode !== 'number' || finished() || n < 1 || n > 6) return;
    const active = document.activeElement;
    amount = n;
    render(true);
    if (active instanceof HTMLButtonElement && active.disabled) get('[data-learn-send]').focus();
  }

  function restart() {
    stages[mode] = 0;
    if (mode === 'english') {
      cell = START;
      lastMove = undefined;
      guide = undefined;
    } else {
      amount = 1;
      compare = false;
    }
    render();
  }

  function change(topic: Topic) {
    mode = topic;
    render();
  }

  for (const topic of ['english', 'number'] as const) {
    get(`[data-learn-mode="${topic}"]`).onclick = () => change(topic);
  }
  for (const move of moves) get(`[data-learn-direction="${move}"]`).onclick = () => walk(move);
  for (const stone of root.querySelectorAll<HTMLButtonElement>('[data-learn-cell]')) {
    const next = Number(stone.dataset.learnCell);
    stone.onclick = () => {
      if (next === cell) return playDance(img, explorer);
      if (!finished()) walk(firstStep(cell, next));
    };
  }
  for (const n of numbers) {
    get(`[data-learn-count="${n}"]`).onclick = () => {
      if (amount === n) return playDance(img, explorer);
      gather(n);
    };
  }
  get('[data-learn-less]').onclick = () => gather(amount - 1);
  get('[data-learn-more]').onclick = () => gather(amount + 1);
  get('[data-learn-send]').onclick = () => {
    if (mode !== 'number' || finished()) return;
    const result = playStep(run, basketRequest(stages.number, amount));
    compare = result.status === 'wrong';
    if (compare) render(true);
    else advance();
  };
  get('[data-learn-restart]').onclick = restart;
  get('[data-learn-again]').onclick = () => {
    restart();
    get(`[data-learn-mode="${mode}"]`).focus();
  };
  retry.onclick = () => {
    collect();
    render();
    if (!failed.has(mode)) another.focus();
  };
  another.onclick = () => {
    change(other());
    get(`[data-learn-mode="${mode}"]`).focus();
  };
  window.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === 'Enter' && e.repeat) e.preventDefault();
    const direction = keys.get(e.key);
    if (!direction || finished()) return;
    e.preventDefault();
    if (e.repeat) return;
    if (mode === 'english') walk(direction);
    else gather(amount + (direction === 'up' || direction === 'right' ? 1 : -1));
  });
  render();
}
