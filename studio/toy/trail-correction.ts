// 놓은 화살표 하나를 골라 그 칸까지만 걸어 본다. 적용 전에는 진도를 바꾸지 않는다.
import { protectConfirmation } from './confirm-tap.js';
import { returnFocus, watchBookFocus } from './dialog-focus.js';
import type { Member } from './family.js';
import { portraitOf } from './growth.js';
import { star } from './illustration.js';
import type { TaleLook } from './my-tale.js';
import { arrows, COLS, directions, PAD_ORDER, PATH_LIMIT, ROWS } from './trail-grid.js';
import type { Move } from './trail-grid.js';
import { previewStep } from './trail-step.js';
import type { TrailStepGrid } from './trail-step.js';

export function commandSlots(moves: readonly Move[], custom = false): string {
  return Array.from({ length: PATH_LIMIT }, (_, index) => {
    const move = moves[index];
    const slot = custom ? ` class="tm-step" data-step="${index}"` : '';
    const label = `${index + 1}번째, ${move ? directions[move] : '빈칸'}`;
    if (!move) return `<span${slot} role="img" aria-label="${label}"></span>`;
    return `<button type="button"${slot} data-review-step="${index}" aria-haspopup="dialog"
      aria-label="${label} 화살표 살펴보기"><span role="img" aria-label="${label}">${arrows[move]}</span></button>`;
  }).join('');
}

export function openCorrection(
  opener: HTMLElement, event: MouseEvent, hero: Member, grid: TrailStepGrid, moves: readonly Move[],
  apply: (next: Move[]) => void, look?: TaleLook,
): void {
  const index = Number(opener.dataset.reviewStep);
  const original = moves[index];
  const parent = opener.closest('dialog');
  if (!original || !parent?.open || document.querySelector('.trail-review[open]')) return;
  const selector = `[data-review-step="${index}"]`;
  const box = document.createElement('dialog');
  box.className = 'trail-review';
  box.setAttribute('aria-labelledby', 'review-heading');
  box.innerHTML = `<div class="trail-meadow" aria-hidden="true"><div class="trail-map">
    ${Array.from({ length: ROWS * COLS }, (_, tile) =>
      `<div class="trail-tile${grid.rocks.includes(tile) ? ' rock' : ''}">${tile === grid.goal ? star : ''}</div>`).join('')}
    <div class="trail-walker">${portraitOf(hero, 'trail-review', look)}</div>
    </div></div>
    <section>
      <h2 id="review-heading">${index + 1}번째 화살표 <b>${arrows[original]}</b></h2>
      <p role="status" aria-live="polite"></p>
      <div class="trail-arrows" role="group" aria-label="이 칸의 방향을 골라 봐">
        ${PAD_ORDER.map(move => `<button type="button" data-preview="${move}" aria-label="${directions[move]} 미리 보기">${arrows[move]}</button>`).join('')}
      </div>
      <footer><button data-cancel>그대로 두기</button><button data-apply>이 칸 바꾸기</button></footer>
    </section>`;
  const walker = box.querySelector<HTMLElement>('.trail-walker')!;
  const status = box.querySelector('p')!;
  const pad = box.querySelectorAll<HTMLButtonElement>('[data-preview]');
  const commit = box.querySelector<HTMLButtonElement>('[data-apply]')!;
  let next: Move[];

  function show(move: Move) {
    const result = previewStep(grid, moves, index, move);
    next = result.moves;
    const at = result.path.at(-1)!;
    const stopped = result.path.length;
    const earlier = result.stop && stopped < index + 1;
    const row = Math.floor(at / COLS);
    const col = at % COLS;
    walker.style.left = 100 * col / COLS + '%';
    walker.style.top = 100 * row / ROWS + '%';
    walker.dataset.tile = String(at);
    for (const button of pad) button.setAttribute('aria-pressed', String(button.dataset.preview === move));
    status.textContent = earlier ? `${stopped}번째에서 멈췄어. 그 칸을 먼저 살펴봐.` :
      result.stop ? `${directions[move]}에는 ${result.stop === 'rock' ? '돌이 있어.' : '길이 없어.'}` :
      result.solved ? `여기까지 가면 별에 닿아! ${index + 1 < moves.length ? '뒤에 화살표가 더 있어.' : ''}` :
      `${directions[move]} 한 칸! ${row + 1}줄 ${col + 1}칸에 왔어.`;
    commit.disabled = original === move;
  }
  for (const button of pad) button.onclick = () => show(button.dataset.preview as Move);
  box.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = close;
  function close(event: MouseEvent) {
    if (parent) protectConfirmation(parent, event);
    box.close();
  }
  commit.onclick = event => {
    if (!opener.isConnected || !parent.open || commit.disabled) return;
    close(event);
    apply(next);
  };
  box.onclose = () => {
    box.remove();
    if (parent.open) returnFocus(parent.querySelector<HTMLButtonElement>(selector));
  };
  show(original);
  protectConfirmation(box, event);
  document.body.append(box);
  box.showModal();
  watchBookFocus(box, box);
  box.querySelector<HTMLButtonElement>('[aria-pressed=true]')!.focus();
}
