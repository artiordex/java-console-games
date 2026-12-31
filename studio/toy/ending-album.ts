/*
=============================================================================
파일명: ending-album.ts
경로: studio/toy/ending-album.ts
목적: 이번에 찾은 결말의 장면을 보여 주고 고른 쪽으로 돌아가게 함
작성자: AI전략팀
작성일: 2026-12-29
수정일: 2026-12-29
=============================================================================
*/
import { icon } from './art.js';
import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack, returnFocus } from './dialog-focus.js';
import type { Member } from './family.js';
import { previewPortraits, stageLabel } from './growth.js';
import { landscape, star } from './illustration.js';
import { motions, places } from './my-tale.js';
import type { endingAlbum } from './reading-path.js';
import { motionIcon } from './tap-editor.js';

type Album = ReturnType<typeof endingAlbum>;

/** 고른 그림의 경로만 읽기 화면으로 보냄 · 닫을 때는 펼쳐 둔 쪽과 동작을 유지함 */
export function openEndingAlbum(
  hero: Member, { cards, endings }: Album, current: number,
  opener: HTMLButtonElement, opening: MouseEvent, select: (card: Album['cards'][number]) => void,
) {
  const book = opener.closest<HTMLDialogElement>('dialog[open]');
  if (!book || !cards.length || document.querySelector('.ending-album[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'journey ending-album';
  dialog.setAttribute('aria-labelledby', 'ending-title');
  dialog.setAttribute('aria-describedby', 'ending-tip');
  dialog.style.setProperty('--cards', String(Math.min(4, cards.length)));
  dialog.innerHTML = `<header>${star}
    <div><h2 id="ending-title">찾은 결말 <span>${cards.length} / ${endings}</span></h2>
      <p id="ending-tip">그림을 눌러 다시 읽어 봐!</p></div>
    <button type="button" data-ending-close aria-label="찾은 결말 닫기">${icon('close')}</button>
  </header><div class="ending-grid"></div>`;
  const grid = dialog.querySelector<HTMLElement>('.ending-grid')!;
  const draw = previewPortraits('ending-ink');

  function close(event?: MouseEvent) {
    dialog.close();
    dialog.remove();
    if (book?.open) protectConfirmation(book, event);
  }
  function cancel(event?: MouseEvent) {
    close(event);
    returnFocus(opener);
  }
  const choices = cards.map(card => {
    const { no, place, look, motion } = card;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.ending = String(no);
    button.setAttribute('aria-label', `${no}쪽, ${places[place]}, ${stageLabel(hero, look)}, ${motions[motion]}, 다시 읽기`);
    if (no === current) button.setAttribute('aria-current', 'page');
    const id = 'ending-' + no;
    button.innerHTML = `${landscape(place, draw(hero, id, look), id)}
      <b>${no}쪽</b><span>${places[place]} ${motionIcon(motion)}${motions[motion]}</span>`;
    button.onclick = event => {
      if (!dialog.open) return;
      close(event);
      if (opener.isConnected && book.open) select(card);
    };
    grid.append(button);
    return button;
  });
  dialog.querySelector<HTMLButtonElement>('[data-ending-close]')!.onclick = cancel;
  handleDialogBack(dialog, () => cancel());
  dialog.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (event.key === 'Enter' && event.repeat) event.preventDefault();
    if (!(event.target instanceof HTMLButtonElement)) return;
    const at = choices.indexOf(event.target);
    if (at < 0) return;
    const columns = choices.filter(item => item.offsetTop === choices[0]!.offsetTop).length;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 :
      event.key === 'ArrowLeft' ? at - 1 : event.key === 'ArrowRight' ? at + 1 :
      event.key === 'ArrowUp' ? at - columns : event.key === 'ArrowDown' ? at + columns : undefined;
    if (next === undefined) return;
    event.preventDefault();
    returnFocus(choices[next]);
  };
  const observer = new ResizeObserver(() => {
    const active = document.activeElement;
    if (dialog.open && active && grid.contains(active)) active.scrollIntoView({ block: 'nearest' });
  });
  dialog.onclose = () => observer.disconnect();
  const focus = choices.find(item => item.hasAttribute('aria-current')) ?? choices[0]!;
  focus.autofocus = true;
  protectConfirmation(dialog, opening);
  document.body.append(dialog);
  dialog.showModal();
  returnFocus(focus);
  observer.observe(grid);
}
