// 손가락을 오래 누르기 어려울 때도 한 번씩 눌러 같은 몸짓을 가르친다.
import { ROOM_HEIGHT, ROOM_WIDTH } from './model.js';
import type { Frame } from './model.js';
import type { Member } from './family.js';
import { arrows, directions } from './adventure.js';
import type { Move } from './adventure.js';
import { STEP_LIMIT, previewDanceStep, stepDance } from './dance-steps.js';
import { friendName, portraitOf } from './growth.js';
import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack } from './dialog-focus.js';

const buttons: Move[] = ['left', 'up', 'down', 'right'];
const toward: Record<Move, string> = { left: '왼쪽으로', right: '오른쪽으로', up: '위로', down: '아래로' };
const keys = new Map<string, Move>([
  ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'up'], ['ArrowDown', 'down'],
]);

export function openStepEditor(
  member: Member, play: (frames: Frame[], moves: readonly Move[]) => void,
  opener: HTMLElement, original: readonly Move[] = [], openingEvent?: MouseEvent,
) {
  if (document.querySelector('dialog[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'step-editor';
  dialog.setAttribute('aria-labelledby', 'step-title');
  dialog.innerHTML = `
    <header><h2 id="step-title"></h2><button data-step="close" aria-label="춤 만들기 닫기">닫기</button></header>
    <div class="step-stage" aria-hidden="true">
      <svg viewBox="0 0 ${ROOM_WIDTH} ${ROOM_HEIGHT}">
        <polyline fill="none" stroke="#497f67" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="11 21" stroke-width="10"/>
        <polyline class="step-prefix" fill="none" stroke="#1b634c" stroke-linejoin="round" stroke-linecap="round" stroke-width="12"/>
        <circle cx="${member.position.x}" cy="${member.position.y}" r="18" fill="#ffbd54" stroke="#8a5133" stroke-width="5"/>
      </svg>
      <span>${portraitOf(member, 'dance-card')}</span>
    </div>
    <p aria-live="polite" role="status"></p>
    <div class="step-sequence" role="group" aria-label="내가 만든 춤 순서"></div>
    <div class="step-pad">${buttons.map(move => `<button data-step="${move}" aria-label="${toward[move]} 한 칸">${arrows[move]}</button>`).join('')}</div>
    <footer><button data-step="undo">한 칸 지우기</button><button data-step="repeat">두 칸 반복</button>
      <button data-step="play">춤춰 보기</button></footer>
    <footer hidden><button data-step="cancel">그대로 두기</button>
      <button data-step="apply">이 칸 바꾸기</button></footer>`;
  const moves = [...original];
  let picked: { index: number; move: Move } | undefined;
  const button = (id: string) => dialog.querySelector<HTMLButtonElement>(`[data-step="${id}"]`)!;
  const name = friendName(member);
  dialog.querySelector('h2')!.textContent = name + '의 춤';
  const stage = dialog.querySelector<HTMLElement>('.step-stage span')!;
  const status = dialog.querySelector('p')!;
  const sequence = dialog.querySelector<HTMLElement>('.step-sequence')!;
  const preview = button('play');
  const normalActions = preview.closest('footer')!;
  const changeActions = button('apply').closest('footer')!;

  function render() {
    const plan = picked
      ? previewDanceStep(member.position, moves, picked.index, picked.move)
      : { ...stepDance(member.position, moves), moves };
    const { points, frames } = plan;
    const index = picked?.index ?? moves.length - 1;
    const end = points[index + 1]!;
    const previous = points[index];
    const stopped = previous && previous.x === end.x && previous.y === end.y;
    const full = moves.length === STEP_LIMIT;
    const route = points.map(point => `${point.x},${point.y}`);
    dialog.querySelector('polyline')!.setAttribute('points', route.join(' '));
    dialog.querySelector('.step-prefix')!.setAttribute('points', picked ? route.slice(0, index + 2).join(' ') : '');
    stage.style.left = (100 * end.x / ROOM_WIDTH) + '%';
    stage.style.top = (100 * end.y / ROOM_HEIGHT) + '%';
    sequence.innerHTML = Array.from({length: STEP_LIMIT}, (_, i) => {
      const move = plan.moves[i];
      if (!move) return '<span aria-hidden="true"></span>';
      return `<button type="button" data-slot="${i}" aria-label="${i + 1}번째 ${directions[move]} 바꾸기"
        aria-pressed="${picked?.index === i}"><span aria-hidden="true">${arrows[move]}</span></button>`;
    }).join('');
    sequence.setAttribute('aria-label', '내가 만든 춤 순서 ' + (plan.moves.map(move => directions[move]).join(', ') || '빈칸'));
    normalActions.hidden = !!picked;
    changeActions.hidden = !picked;
    button('apply').disabled = !picked || moves[index] === picked.move;
    preview.disabled = !frames.some(frame => frame.x || frame.y);
    status.textContent = picked
      ? `${index + 1}번째 ${arrows[moves[index]!]} · ${stopped ? '여기서 잠깐 쉬어.' : toward[picked.move] + ' 한 걸음!'}`
      : !moves.length ? '노란 화살표로 춤을 만들어 봐.'
      : full && preview.disabled ? '제자리야. 화살표 하나를 바꿔 봐.'
      : full ? '다 만들었어! 고칠 칸이 있으면 눌러 봐.'
      : stopped ? '가장자리야. 잠깐 쉬는 동작이 됐어.'
      : `${moves.length} / ${STEP_LIMIT}칸 · 고칠 칸이 있으면 눌러 봐.`;
    for (const move of buttons) {
      const key = button(move);
      key.disabled = full && !picked;
      if (picked) key.setAttribute('aria-pressed', String(picked.move === move));
      else key.removeAttribute('aria-pressed');
    }
    button('undo').disabled = moves.length === 0;
    button('repeat').disabled = moves.length < 2 || moves.length > STEP_LIMIT - 2;
    if (full && !picked) (preview.disabled ? button('undo') : preview).focus();
  }
  function step(move: Move) {
    protectConfirmation(dialog);
    if (picked) picked.move = move;
    else if (moves.length < STEP_LIMIT) moves.push(move);
    else return;
    if (picked || sequence.contains(document.activeElement)) button(move).focus();
    render();
  }

  sequence.onclick = event => {
    const slot = event.target instanceof Element && event.target.closest<HTMLButtonElement>('button[data-slot]');
    if (!slot) return;
    const index = Number(slot.dataset.slot);
    const move = moves[index];
    if (!move) return;
    picked = { index, move };
    render();
    button(move).focus({ preventScroll: true });
  };
  function finishChange(apply: boolean, event?: MouseEvent) {
    if (!picked) return;
    const { index, move } = picked;
    if (apply) moves[index] = move;
    picked = undefined;
    render();
    protectConfirmation(normalActions, event);
    sequence.querySelector<HTMLButtonElement>(`[data-slot="${index}"]`)!.focus({ preventScroll: true });
  }
  button('cancel').onclick = event => finishChange(false, event);
  button('apply').onclick = event => finishChange(true, event);
  handleDialogBack(dialog, () => {
    if (picked) finishChange(false);
    else leave();
  });
  for (const move of buttons) button(move).onclick = () => step(move);
  button('undo').onclick = () => {
    const undo = button('undo');
    const undoHadFocus = document.activeElement === undo;
    const removed = moves.pop();
    render();
    // Removing the last move disables this button. Leave focus on the arrow
    // that was removed so the child can replace it without finding the pad.
    if (undoHadFocus && removed) button(removed).focus();
  };
  button('repeat').onclick = () => {
    if (moves.length >= 2 && moves.length <= STEP_LIMIT - 2) moves.push(...moves.slice(-2));
    render();
  };
  function leave(event?: MouseEvent, result = '') {
    const room = opener.closest('main');
    if (room) protectConfirmation(room, event);
    dialog.close(result);
    // 'close' arrives on a later task. Revising in the meantime must not
    // leave two step titles or two sets of drawing IDs in the same document.
    detach();
  }
  button('close').onclick = event => leave(event, '');
  preview.onclick = event => {
    const { frames } = stepDance(member.position, moves);
    leave(event, 'play');
    play(frames, [...moves]);
  };
  dialog.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const move = keys.get(event.key);
    if (!move && event.key !== 'Backspace') return;
    event.preventDefault();
    if (event.repeat) return;
    if (move) step(move);
    else if (picked) finishChange(false);
    else button('undo').click();
  };
  function detach() {
    if (!dialog.isConnected) return;
    dialog.remove();
    if (dialog.returnValue !== 'play') opener.focus({preventScroll: true});
  }
  dialog.onclose = detach;
  render();
  document.body.append(dialog);
  protectConfirmation(dialog, openingEvent);
  dialog.showModal();
  (moves.length === STEP_LIMIT ? button('undo') : button('left')).focus({ preventScroll: true });
}
