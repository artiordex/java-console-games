// 저장된 길과 이 탭에서 만들던 배치를 아이가 직접 비교하고 고른다.
import { star } from './illustration.js';
import { protectConfirmation } from './confirm-tap.js';
import { START, COLS, ROWS } from './trail-grid.js';
import type { CustomTrail } from './custom-trail.js';
import type { TrailDraft } from './trail-draft.js';

function map(board: CustomTrail, title: string) {
  const cell = (n: number) => `${Math.floor(n / COLS) + 1}줄 ${n % COLS + 1}칸`;
  const label = '별 ' + cell(board.goal) +
    (board.rocks.length ? ', 돌 ' + board.rocks.map(cell).join(', ') : ', 돌 없음');
  const tiles = Array.from({ length: COLS * ROWS }, (_, n) =>
    `<div class="trail-tile${board.rocks.includes(n) ? ' rock' : ''}">${n === board.goal ? star : n === START ? '출발' : ''}</div>`);
  return `<figure><figcaption>${title}</figcaption>
    <div class="trail-map" role="img" aria-label="${label}">${tiles.join('')}</div></figure>`;
}

export function offerTrailDraft(
  dialog: HTMLDialogElement, draft: TrailDraft, name: string,
  current: CustomTrail, saved: boolean, enter: (board?: CustomTrail) => void,
) {
  const pending = draft.found;
  if (!pending) return;
  const shell = dialog.querySelector<HTMLElement>('.tm-shell')!;
  const title = dialog.getAttribute('aria-labelledby')!;
  const choice = document.createElement('section');
  choice.className = 'tm-draft-choice';
  const changed = JSON.stringify(saved ? current : null) !== JSON.stringify(pending.base);
  const note = changed && JSON.stringify(current) === JSON.stringify(pending.board)
    ? '두 길이 같아 보여도 저장한 길이 바뀌었을 수 있어. 새로고침해서 확인해 줘.'
    : changed ? '그사이 친구의 길이 바뀌었어. ‘내 길 저장’을 눌러야 바꿀 수 있어.'
    : '이어서 만들어도 ‘내 길 저장’을 누를 때까지 친구첩은 그대로야.';
  choice.innerHTML = `<header class="tm-head"><h2 id="${title}-resume" tabindex="-1"></h2>
    <button type="button" data-draft="close">닫기</button></header>
    <div class="tm-versions">${map(pending.board, '만들던 길')}${map(current, saved ? '저장한 길' : '처음 길')}</div>
    <p role="status">${note}</p>
    <div class="tm-confirm-actions">
      <button type="button" data-draft="resume" class="tm-primary">이어서 만들기</button>
      <button type="button" data-draft="discard">임시 길 지우기</button>
    </div>`;
  const heading = choice.querySelector('h2')!;
  heading.textContent = name + '의 길을 이어 만들까?';
  const control = (action: string) => choice.querySelector<HTMLButtonElement>(`[data-draft="${action}"]`)!;
  function choose(resume: boolean, event: MouseEvent) {
    if (!resume && !window.confirm('만들던 임시 길을 지울까? 친구첩은 그대로야.')) return;
    if (!(resume ? draft.matches() : draft.clear())) {
      choice.querySelector('p')!.textContent = '임시 길을 다시 확인해야 해. 닫고 다시 열어 줘.';
      control('close').focus();
      return;
    }
    choice.remove();
    shell.inert = false;
    protectConfirmation(shell, event);
    dialog.setAttribute('aria-labelledby', title);
    enter(resume ? pending!.board : undefined);
  }
  control('close').onclick = () => dialog.close();
  control('resume').onclick = event => choose(true, event);
  control('discard').onclick = event => choose(false, event);
  // The same tap must not reach the layout below the choice.
  choice.onclick = event => event.stopPropagation();
  shell.inert = true;
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(choice);
  return heading;
}
