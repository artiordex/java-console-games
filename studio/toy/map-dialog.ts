// 쪽을 고치기 전에 갈림길 전체를 살펴본다. 읽기와 편집 기록은 바뀌지 않는다.
import { icon } from './art.js';
import { friendName, portraitOf } from './growth.js';
import type { Member } from './family.js';
import { pageAt, places } from './my-tale.js';
import type { MyTale } from './my-tale.js';
import { mapTarget, taleMap } from './tale-map.js';
import { stamp } from './tale-stamp.js';
import { restoreDialogFocus } from './dialog-focus.js';

export function openTaleMap(
  tale: MyTale, current: number, hero: Member, opener: HTMLButtonElement, jump: (no: number) => void,
) {
  if (location.hash === '#visit' || document.querySelector('.tale-map[open]')) return;
  const map = taleMap(tale);
  const { nodes, rows } = map;
  const columns = 1 + Math.max(...nodes.map(node => node.depth));
  const dialog = document.createElement('dialog');
  dialog.className = 'tale-map';
  dialog.setAttribute('aria-labelledby', 'tale-map-label');
  dialog.setAttribute('aria-describedby', 'tale-map-hint');
  dialog.style.setProperty('--columns', String(columns));
  const stops = new Map(nodes.map(node => [node.no, {
    x: 100 * (node.depth + .5), y: 100 * (node.row + .5),
  }]));
  const paths = nodes.filter(node => node.no !== 1).map(node => {
    const from = stops.get(Math.floor(node.no / 2))!;
    const to = stops.get(node.no)!;
    const mid = (from.x + to.x) / 2;
    return `<path d="M${from.x} ${from.y} H${mid-9} C${mid+6} ${from.y} ${mid-6} ${to.y} ${mid+9} ${to.y} H${to.x}"
      vector-effect="non-scaling-stroke"/>`;
  }).join('');
  dialog.innerHTML = `<header>
      <span class="map-friend">${portraitOf(hero, 'tale-guide', pageAt(tale, current).look)}</span>
      <div><h2 id="tale-map-label">이야기 지도</h2><small>${nodes.length}쪽 · 결말 ${rows}개</small></div>
      <button type="button" aria-label="지도 닫기" data-map-close>${icon('close')}</button>
    </header>
    <p id="tale-map-hint">꾸밀 쪽을 골라 봐. <b>★</b>은 이야기의 끝이야.</p>
    <div class="map-scroll">
      <div class="map-paper" style="--rows:${rows}">
        <svg aria-hidden="true" viewBox="0 0 ${columns*100} ${rows*100}" preserveAspectRatio="none">${paths}</svg>
      </div>
    </div>`;

  const paper = dialog.querySelector<HTMLElement>('.map-paper')!;
  const choices = new Map<number, HTMLButtonElement>();
  for (const node of nodes) {
    const page = pageAt(tale, node.no);
    const point = stops.get(node.no)!;
    const name = node.no === 1 ? tale.title.trim() || friendName(hero) + '의 동화'
      : page.sign.trim() || places[page.place];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.left = point.x / columns + '%';
    btn.style.top = point.y / rows + '%';
    btn.dataset.mapPage = String(node.no);
    if (node.no === current) {
      btn.setAttribute('aria-current', 'page');
      btn.autofocus = true;
    }
    const tags = [node.no + '쪽', name, places[page.place], node.ending ? '결말' : '',
      page.trail ? '길 찾기' : '', page.duet === 'flip' ? '변신' : page.duet ? '짝꿍' : ''];
    btn.setAttribute('aria-label', [...new Set(tags.filter(Boolean))].join(', '));
    btn.title = name;
    btn.innerHTML = `${stamp(page.place)}<strong>${node.no}쪽</strong><span></span>
      ${node.ending ? '<b aria-hidden="true">★</b>' : ''}`;
    btn.querySelector('span')!.textContent = name;
    btn.onclick = () => {
      if (!dialog.open) return;
      dialog.close();
      if (opener.isConnected) jump(node.no);
    };
    choices.set(node.no, btn);
    paper.append(btn);
  }

  dialog.querySelector<HTMLButtonElement>('[data-map-close]')!.onclick = () => dialog.close();
  dialog.addEventListener('keydown', event => {
    const button = event.target;
    if (!(button instanceof HTMLButtonElement) || !button.dataset.mapPage ||
        event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
        !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = mapTarget(map, Number(button.dataset.mapPage), event.key);
    choices.get(next)?.focus();
  });
  const keepInView = () => {
    const selected = document.activeElement;
    if (dialog.open && selected && paper.contains(selected)) {
      selected.scrollIntoView({ block:'center', inline:'nearest' });
    }
  };
  dialog.onclose = () => {
    window.removeEventListener('resize', keepInView);
    dialog.remove();
    if (!document.querySelector('.tale-map[open]')) restoreDialogFocus(opener);
  };
  document.body.append(dialog);
  dialog.showModal();
  const selected = choices.get(current)!;
  selected.focus({ preventScroll:true });
  keepInView();
  window.addEventListener('resize', keepInView);
}
