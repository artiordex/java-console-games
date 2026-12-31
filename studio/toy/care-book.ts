// 지금까지의 돌봄으로 시작해 다른 순서를 시험한다. 동화에는 고른 모습만 보낸다.
import { previewCare } from './care-preview.js';
import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack, returnFocus, watchBookFocus } from './dialog-focus.js';
import type { Care, Member } from './family.js';
import { actions, portraitOf, stageLabel, symbols } from './growth.js';
import { landscape } from './illustration.js';
import type { TaleLook } from './my-tale.js';

const kinds: readonly Care[] = ['snack', 'hug', 'play'];
const noun = { snack: '간식', hug: '안기', play: '놀이' };

function describe(state: ReturnType<typeof previewCare>): string {
  const { care, leaders, counts } = state;
  if (care.length < 2) return care.length ? '하나 더 고르면 모습이 달라져!' : '어떤 순서로 돌볼까?';
  if (care.length < 5) return `${5 - care.length}칸 더 채우면 다 자라!`;
  const [first, next] = leaders;
  if (!first) return '';
  return next ? `${noun[first]}, ${noun[next]} 두 번씩! 둘 중 ${noun[first]}${first === 'snack' ? '이' : '가'} 먼저야.`
    : `${noun[first]} ${counts[first]}번이 가장 많아!`;
}

export function openCareBook(
  hero: Member, opener: HTMLButtonElement, opening: MouseEvent,
  take?: (look: TaleLook, event: MouseEvent) => void,
) {
  if (document.querySelector('dialog.care-preview[open]')) return;
  let state = previewCare(hero.care);
  const dialog = document.createElement('dialog');
  dialog.className = 'journey care-preview';
  dialog.setAttribute('aria-labelledby', 'care-heading');
  dialog.setAttribute('aria-describedby', 'care-note');
  dialog.innerHTML = `<section class="care-paper">
    <header><h2 id="care-heading">다르게 키워 보기</h2>
      <p id="care-note" aria-live="polite"></p></header>
    <div class="care-face" aria-hidden="true"></div>
    <div class="care-trial">
      <ol aria-label="돌봄 순서"></ol>
      <p role="status" aria-live="polite" aria-atomic="true"></p>
      <div class="care-treats" role="group" aria-label="다음 돌봄 고르기">
        ${kinds.map(kind => `<button data-try="${kind}">${symbols[kind]}${actions[kind]}</button>`).join('')}
      </div>
      <div class="care-actions">
        <button data-try="undo">↶ 한 칸 전</button>
        <button data-try="reset">아기부터</button>
      </div>
    </div>
    <footer><button data-try="close">돌아가기</button>
      ${take ? '<button data-try="apply" class="go">이 모습 넣기</button>' : ''}</footer>
  </section>`;
  const face = dialog.querySelector<HTMLElement>('.care-face')!;
  const note = dialog.querySelector<HTMLElement>('#care-note')!;
  const strip = dialog.querySelector('ol')!;
  const status = dialog.querySelector<HTMLElement>('[role=status]')!;
  const control = (key: string) => dialog.querySelector<HTMLButtonElement>(`[data-try="${key}"]`)!;
  function render() {
    const { care, look } = state;
    note.textContent = '방에 있는 친구는 그대로야.';
    const label = stageLabel(hero, look);
    if (face.dataset.tryStage !== look) {
      face.dataset.tryStage = look;
      const scene = look === 'baby' ? 'dawn' : look === 'bud' ? 'meadow' : 'sky';
      face.innerHTML = landscape(scene, portraitOf(hero, 'care-trial', look), 'care-trial') + `<b>${label}</b>`;
    }
    strip.innerHTML = Array.from({ length: 5 }, (_, i) => {
      const kind = care[i];
      const extra = kind === look ? ' class="favorite"' : '';
      return `<li${extra} aria-label="${i + 1}번째, ${kind ? actions[kind] : '빈칸'}">${kind ? symbols[kind] : i + 1}</li>`;
    }).join('');
    status.innerHTML = `<span>${label} 모습. </span>${describe(state)}`;
    control('undo').disabled = control('reset').disabled = !care.length;
    if (take) control('apply').setAttribute('aria-label', `이 모습 넣기, ${label} 모습`);
  }
  function change(next: readonly Care[]) {
    state = previewCare(next);
    render();
    if (!state.care.length) returnFocus(control('snack'));
  }
  function close(event?: MouseEvent) {
    dialog.close();
    dialog.remove();
    const book = opener.closest<HTMLElement>('.journey');
    if (book) protectConfirmation(book, event);
    returnFocus(opener);
  }
  for (const kind of kinds) {
    control(kind).onclick = () => {
      if (state.care.length === 5) {
        note.textContent = '한 칸 전으로 가 볼까?';
      } else if (state.care.at(-1) === kind) {
        note.textContent = '이번엔 다른 걸 해 볼까?';
      } else change([...state.care, kind]);
    };
  }
  control('undo').onclick = () => change(state.care.slice(0, -1));
  control('reset').onclick = () => change([]);
  control('close').onclick = close;
  if (take) control('apply').onclick = event => {
    if (!dialog.open || !opener.isConnected) return;
    close(event);
    take(state.look, event);
  };
  handleDialogBack(dialog, () => close());
  render();
  document.body.append(dialog);
  protectConfirmation(dialog, opening);
  dialog.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('button')) protectConfirmation(dialog);
  });
  dialog.showModal();
  watchBookFocus(dialog, dialog);
  control(state.care.length === 5 ? 'undo' : kinds.find(kind => kind !== state.care.at(-1))!).focus({ preventScroll: true });
}
