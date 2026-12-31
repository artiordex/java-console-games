/*
=============================================================================
파일명: tale-editor.ts
경로: studio/toy/tale-editor.ts
목적: 친구와 짝꿍의 그림으로 갈림길 동화를 꾸미고 읽게 함
작성자: AI전략팀
작성일: 2026-12-27
수정일: 2026-12-29
=============================================================================
*/
import type { Member } from './family.js';
import { friendName, previewPortraits, stageLabel } from './growth.js';
import { encodeInk } from './ink-codec.js';
import { stamp } from './tale-stamp.js';
import { chooseLook, lookControl } from './tale-look.js';
import { openTaleMap } from './map-dialog.js';
import { appendFork } from './tale-fork.js';
import { openCareBook } from './care-book.js';
import { openForkPicker } from './fork-picker.js';
import { actorLabel, castControl, chooseDuet, showSpeech, stageActors } from './duet.js';
import { protectConfirmation } from './confirm-tap.js';
import { openTrailMaker } from './trail-maker.js';
import { landscape, star } from './illustration.js';
import { openTapEditor } from './tap-editor.js';
import { tapControls, performPage } from './tap-play.js';
import { bindPageTurn } from './page-turn.js';
import { endingAlbum, exploreTale } from './reading-path.js';
import { openEndingAlbum } from './ending-album.js';
import { returnFocus } from './dialog-focus.js';
import { archiveTales, stillOnShelf } from './tale-store.js';
import type { Receipt } from './tale-store.js';
import { appendPage, editPage, emptyStory, LAST_PAGE, limits, motions, newTale, nextPages, pageAt, places,
  playTale, readTale, removeEnding, setPageLook, setPageReply, setPageTaps, setPageTrail, readCompanion, recast, setDuet } from './my-tale.js';
import type { Companion, MyTale, Motion, Place, TaleLook, TalePage } from './my-tale.js';

type View = 'edit' | 'read' | 'append' | 'change' | 'remove' | 'duet' | 'recast' | 'looks';
type Snap = { tale: MyTale; no: number };
type Field = keyof typeof limits;

export function taleEditor(
  panel: HTMLElement, hero: () => Member, save: ((tale: MyTale | undefined) => void) | undefined,
  redraw: (focus: boolean) => void,
  openShelf?: (take?: (source: MyTale) => void) => void,
  pickFriend?: (picked: (member: Member) => void) => void,
) {
  const original = hero().tale;
  let tale = original ?? newTale();
  // Undoing the first edit must also undo creation of the manuscript.
  const unwritten = original ? undefined : tale;
  let no = 1;
  let view: View = !save || !emptyStory(tale) ? 'read' : 'edit';
  const undo: Snap[] = [];
  let editing: Field | undefined;
  let route: number[] = [];
  // Only this reading remembers the endings. Editing or reopening starts over.
  let found: readonly number[] = [];
  let archived: Member | undefined;
  let archiving: Promise<boolean> | undefined;
  let failedTale: MyTale | undefined;
  let receipt: Receipt | undefined;
  let saving = false;
  let offered: Companion | undefined;
  const prefix = save ? 'my-tale' : 'printed-tale';

  function archivedHere() {
    const current = hero();
    return !!archived && archived.tale === tale && archived.name === current.name &&
      archived.ink === current.ink && archived.dance === current.dance && archived.care === current.care;
  }

  function protectArchive(event: BeforeUnloadEvent) {
    if (!saving) return;
    event.preventDefault();
    event.returnValue = true;
  }

  function storageControls() {
    if (!save || !openShelf || no !== 1) return '';
    return `<div class="my-storage">
      ${archivedHere() ? '<button data-make="new">새 동화 쓰기</button>' :
        `<button data-make="archive" ${saving ? 'disabled' : ''}>책장에 꽂기</button>`}
      <button data-make="shelf">내 책장</button>
      <small role="status">${archivedHere() ? (receipt?.existing ? '방금 꽂은 책과 같아서 한 권만 뒀어.' : '그림과 동화를 책장에 꽂았어!') : saving ? '책장에 꽂고 있어…' :
        failedTale === tale ? '책장에 꽂지 못했어. 저장 공간을 확인하고 다시 해 봐.' : ''}</small>
    </div>`;
  }

  async function archive(opener: MouseEvent) {
    if (!save || saving || archivedHere()) return false;
    const selected = { ...hero(), tale };
    failedTale = undefined;
    const original = panel.querySelector<HTMLButtonElement>('[data-make=archive]')!;
    original.disabled = saving = true;
    panel.querySelector('.my-storage small')!.textContent = '책장에 꽂고 있어…';
    window.addEventListener('beforeunload', protectArchive);
    try {
      [receipt] = await archiveTales([selected]);
      archived = selected;
    } catch {
      failedTale = selected.tale;
    } finally {
      saving = false;
      window.removeEventListener('beforeunload', protectArchive);
    }
    const bar = panel.querySelector('.my-storage');
    if (bar) {
      bar.outerHTML = storageControls();
      const fresh = panel.querySelector<HTMLButtonElement>('[data-make=new]');
      if (fresh) protectConfirmation(fresh, opener);
      const focus = failedTale ? '[data-make=archive]' : '[data-make=shelf]';
      returnFocus(panel.querySelector<HTMLButtonElement>(focus));
    }
    return !failedTale;
  }

  async function startNew(button: HTMLButtonElement) {
    if (!receipt || !archivedHere() || saving) return;
    const before = tale;
    button.disabled = true;
    let present = false;
    try {
      present = await stillOnShelf(receipt);
    } catch {
      // A storage outage is not permission to clear the open story.
    }
    if (!button.isConnected || before !== tale || !panel.contains(button)) return;
    if (!present) {
      archived = undefined;
      receipt = undefined;
      panel.querySelector('.my-storage')!.outerHTML = storageControls();
      panel.querySelector('.my-storage small')!.textContent = '책장에서 찾지 못했어. 이 동화를 다시 꽂아 줘.';
      panel.querySelector<HTMLButtonElement>('[data-make=archive]')!.focus();
      return;
    }
    publish(newTale(), 1);
    view = 'edit';
    redraw(true);
  }

  function publish(next: MyTale, to = no, field?: Field) {
    if (!save) return;
    if (!field || editing !== field) {
      undo.push({ tale, no });
      if (undo.length > 32) undo.shift();
    }
    editing = field;
    no = to;
    found = [];
    tale = next;
    save(tale);
  }

  function heading() {
    return `<div class="my-heading">
      ${no > 1 ? `<button data-make="up" aria-label="앞쪽 ${Math.floor(no / 2)}쪽으로">← ${Math.floor(no / 2)}쪽</button>` : ''}
      <h2 tabindex="-1">${no}쪽</h2>
      ${view === 'read' ? (save ? '<button data-make="edit">꾸미기</button>' : '') :
        '<button class="go" data-make="read">처음부터 읽기</button>'}
    </div>`;
  }

  function branchButtons(children: TalePage[], trip?: ReturnType<typeof exploreTale>) {
    // Two wordless paths can lead to the same place. Let the child tell
    // them apart without supplying a sign or revealing any dialogue.
    const [left, right] = children;
    const samePlace = left && right && left.place === right.place && !left.sign.trim() && !right.sign.trim();
    const draw = samePlace && stageLabel(hero(), left.look) !== stageLabel(hero(), right.look)
      ? previewPortraits(`${prefix}-ways`) : undefined;
    const showMotion = samePlace && left.motion !== right.motion;
    return children.map(child => {
      const state = trip?.options.find(option => option.no === child.no)?.state;
      const visited = trip && trip.endings > 1 && state && state !== 'new';
      const note = state === 'read' ? '다 읽었어' : '더 있어';
      const picture = draw ? `<i class="way-look" aria-hidden="true">${draw(hero(), `${prefix}-way-${child.no}`, child.look)}</i>`
        : stamp(child.place);
      const hint = draw ? stageLabel(hero(), child.look) : showMotion ? motions[child.motion] : '';
      const label = hint ? `<strong class="way-details"><span></span><em>${hint}</em></strong>` : '<span></span>';
      return `<button class="my-way" data-to="${child.no}" ${state ? `data-state="${state}"` : ''}>
        ${picture}${label}${visited ? `<small>${note}</small>` : ''}<b>${child.no}쪽 →</b></button>`;
    }).join('');
  }

  function puzzle(page: TalePage) {
    if (page.trail) {
      return `<div class="my-trail">
        <button data-make="solve">${star}별까지 길 찾기</button>
        ${view === 'edit' ? '<button data-make="detach">길 떼기</button>' : ''}
      </div>`;
    }
    if (view !== 'edit' || !hero().trail) return '';
    return `<div class="my-trail"><button data-make="attach">${star}이 쪽에 내 길 붙이기</button></div>`;
  }

  function refreshActions() {
    const back = panel.querySelector<HTMLButtonElement>('[data-make=undo]');
    if (back) back.hidden = !undo.length;
    const borrow = panel.querySelector<HTMLButtonElement>('[data-make=borrow]');
    if (borrow) borrow.hidden = !emptyStory(tale);
  }

  function compose(page: TalePage) {
    const children = nextPages(tale, no);
    const canGrow = no * 2 <= LAST_PAGE && children.length < 2;
    const field: Field = no === 1 ? 'title' : 'sign';
    return `${heading()}
      ${canGrow ? `<div class="my-grow">
        <button data-make="append">＋ ${children.length ? '갈림길 만들기' : '다음 쪽 만들기'}</button>
        ${children.length ? '' : '<button data-make="fork" aria-haspopup="dialog">두 갈래 만들기</button>'}
      </div>` : ''}
      <label class="my-line">${field === 'title' ? '제목' : '표지판'}<input data-field="${field}" maxlength="${limits[field]}" autocomplete="off"></label>
      <label class="my-line">${page.duet ? '주인공 말' : '말풍선'}<input data-field="line" maxlength="${limits.line}" autocomplete="off" placeholder="무슨 말을 할까?"></label>
      ${page.duet ? `<label class="my-line">짝꿍 말<input data-field="reply" maxlength="${limits.reply}" autocomplete="off" placeholder="뭐라고 대답할까?"></label>` : ''}
      <div class="scene-tools">
        <button class="my-place" data-make="change" aria-label="장소 바꾸기, ${places[page.place]}">${stamp(page.place)}<span>${places[page.place]}</span><b>장소 바꾸기</b></button>
        ${lookControl(hero(), page.look)}
        ${pickFriend || tale.companion ? castControl(page) : ''}
      </div>
      <div role="group" aria-label="친구의 동작" class="my-motions">
      ${Object.entries(motions).map(([key, label]) =>
        `<button data-motion="${key}" aria-pressed="${key === page.motion}">${label}</button>`).join('')}
      </div>
      ${tapControls(page, true)}
      ${puzzle(page)}
      ${children.length ? `<div class="my-ways">${branchButtons(children)}</div>`
        : !canGrow ? '<div class="my-ways"><span>여기가 이 길의 마지막 쪽이야.</span></div>' : ''}
      <div class="my-bottom">
        ${tale.pages.length > 1 ? '<button data-make="map" aria-label="이야기 지도 펼치기" aria-haspopup="dialog">쪽 지도</button>' :
          openShelf ? `<button data-make="borrow" aria-haspopup="dialog" ${emptyStory(tale) ? '' : 'hidden'}>책장에서 가져오기</button>` : ''}
        ${no > 1 && children.length === 0 ? '<button data-make="remove">이 쪽 빼기</button>' : ''}
        <button data-make="undo" ${undo.length ? '' : 'hidden'}>↶ 되돌리기</button>
      </div>`;
  }

  function read() {
    const step = playTale(tale, route);
    const children = step.available.map(choice => pageAt(tale, choice.to));
    const trip = exploreTale(tale, no, found);
    found = trip.found;
    const fork = trip.nextFork;
    const tally = trip.endings > 1 && found.length
      ? `<button type="button" class="my-discovery" data-make="endings" aria-haspopup="dialog">
          ${star}결말 ${found.length} / ${trip.endings} 보기</button>` : '';
    const page = pageAt(tale, no);
    return `${heading()}<h3></h3><p class="my-action"></p>
      ${tapControls(page, false)}
      ${puzzle(page)}
      <div class="my-ways">
        ${children.length ? `<p>${children.length === 2 ? '어느 쪽으로 갈까?' : '다음 장을 펼쳐 봐.'}</p>${branchButtons(children, trip)}${tally}`
          : `<p class="my-end">이야기 끝${tally}</p>
            ${fork ? `<button class="go" data-make="another">← ${fork.no}쪽에서 다른 길 찾기</button>` : ''}
            ${no !== 1 ? `<button class="${fork ? '' : 'go'}" data-make="read">${trip.endings > 1 ? '처음부터 읽기' : '다시 읽기'}</button>` : ''}`}
      </div>${storageControls()}`;
  }

  function choose() {
    const adding = view === 'append';
    return `<h2 tabindex="-1">${adding ? '어디로 갈까?' : '여기는 어디일까?'}</h2>
      <div class="my-places">${(Object.keys(places) as Place[]).map(place =>
        `<button data-place="${place}">${stamp(place)}${places[place]}</button>`).join('')}</div>
      <button data-make="edit">돌아가기</button>`;
  }

  function html() {
    const p = pageAt(tale, no);
    const casting = view === 'duet' || view === 'recast';
    const actor = stageActors(hero(), casting ? { ...p, duet: 'meet' } : p,
      casting ? offered ?? tale.companion : tale.companion, prefix);
    const content = casting ? chooseDuet(tale, p, view === 'recast', !!pickFriend) :
      view === 'looks' ? chooseLook(hero(), p.look) :
      view === 'read' ? read() : view === 'edit' ? compose(p) :
      view === 'remove' ? `<h2 tabindex="-1">${no}쪽을 뺄까?</h2><p>다른 길은 그대로 남아.</p>
        <button class="go" data-make="edit">그대로 둘래</button><button data-make="cut">${no}쪽 빼기</button>` : choose();
    return `${landscape(p.place, actor, prefix)}
      <section class="tale-copy my-copy" data-view="${view}">${content}</section>`;
  }

  function afterRender() {
    editing = undefined;
    const page = pageAt(tale, no);
    const picture = panel.querySelector<HTMLElement>('.tale-picture')!;
    const dialogue = document.createElement('div');
    const words = document.createElement('div');
    words.className = 'my-bubble';
    dialogue.append(words);
    picture.append(dialogue);
    showSpeech(panel, hero(), page);
    if (view === 'read' && page.reply) {
      words.setAttribute('role', 'status');
      words.setAttribute('aria-atomic', 'true');
    }
    const title = tale.title.trim() || friendName(hero()) + '의 동화';
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-to]')) {
      const child = pageAt(tale, Number(button.dataset.to));
      button.querySelector('span')!.textContent = child.sign.trim() || places[child.place];
    }
    if (view === 'read') {
      bindPageTurn(panel, picture);
      panel.querySelector('h3')!.textContent = title;
      const action = { hop: '폴짝폴짝!', spin: '빙글빙글!', dance: '우리만의 춤을 춰!', rest: '잠깐 쉬어 가자.' };
      panel.querySelector('.my-action')!.textContent = page.reply ? '그림을 톡톡 누르면 번갈아 말해!' :
        page.duet === 'flip' ? '그림을 톡 눌러 봐. 누가 나타날까?' :
        places[page.place] + '에서 ' + (page.duet === 'meet' ? '둘이 ' : '') + action[page.motion];
    }
    if (view === 'edit') {
      for (const input of panel.querySelectorAll<HTMLInputElement>('[data-field]')) {
        const key = input.dataset.field as Field;
        input.value = key === 'title' ? tale.title : page[key] ?? '';
        if (key === 'line' || key === 'reply') input.addEventListener('focus', () => {
          const current = pageAt(tale, no);
          if (current.reply) showSpeech(panel, hero(), current, key === 'reply');
        });
        if (key === 'sign') input.placeholder = places[page.place] + ' (갈림길 이름)';
        if (key === 'title') input.placeholder = friendName(hero()) + '의 동화';
      }
    }
    if (view === 'read' || view === 'edit') performPage(panel, hero(), page, 'open');
  }

  // During composition the browser may temporarily exceed maxlength, even
  // when it will reject the insertion. Never trim the existing suffix.
  const composing = new WeakMap<HTMLInputElement, { start: number; end: number }>();
  panel.addEventListener('compositionstart', event => {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.hasAttribute('data-field')) {
      composing.set(field, { start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 });
    }
  });

  function commitText(target: HTMLInputElement, cancelled = false) {
    if (!save || !target.hasAttribute('data-field')) return;
    const key = target.dataset.field as Field;
    const before = key === 'title' ? tale.title : pageAt(tale, no)[key] ?? '';
    const range = composing.get(target);
    composing.delete(target);
    const value = target.value.replace(/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/gu, '');
    if (cancelled || value.length > limits[key]) {
      if (target.value !== before) target.value = before;
      if (range) target.setSelectionRange(range.start, range.end);
      return;
    }
    if (target.value !== value) target.value = value;
    if (value === before) return;
    if (key === 'title') publish(readTale({ ...tale, title: value }), no, key);
    else if (key === 'reply') publish(setPageReply(tale, no, value), no, key);
    else publish(editPage(tale, no, { [key]: value }), no, key);
    if (key === 'reply' || (key === 'line' && pageAt(tale, no).reply)) {
      showSpeech(panel, hero(), pageAt(tale, no), key === 'reply');
    } else if (key === 'line') panel.querySelector('.my-bubble')!.textContent = value;
    refreshActions();
  }

  panel.addEventListener('input', event => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement) || composing.has(field) ||
        (event instanceof InputEvent && event.isComposing)) return;
    commitText(field);
  });
  panel.addEventListener('compositionend', event => {
    const field = event.target;
    if (field instanceof HTMLInputElement) commitText(field, event.data === '');
  });

  function showCast(mode: 'duet' | 'recast') {
    view = mode;
    redraw(true);
  }

  function pick() {
    if (!save || !pickFriend) return;
    pickFriend(member => {
      if (!panel.isConnected) return;
      const picture = readCompanion({ version: 1, drawing: encodeInk(member.ink) });
      offered = picture;
      showCast(tale.companion && tale.companion.drawing !== picture.drawing ? 'recast' : 'duet');
    });
  }

  function castAction(action: string) {
    if (!save) return;
    const choice = offered ?? tale.companion;
    if (!choice) return;
    if (action === 'keep-pair') {
      offered = undefined;
      return showCast('duet');
    }
    if (action === 'replace-pair') {
      publish(recast(tale, choice));
      offered = undefined;
      return showCast('duet');
    }
    if (action !== 'meet' && action !== 'flip' && action !== 'solo') return;
    const mode = action === 'solo' ? null : action;
    const updated = setDuet(tale, no, mode, tale.companion ? undefined : choice);
    if (updated !== tale) publish(updated);
    offered = undefined;
    view = 'edit';
    redraw(false);
    panel.querySelector<HTMLButtonElement>('[data-make=cast]')?.focus();
  }

  function click(btn: HTMLButtonElement, opener: MouseEvent) {
    const { make, to, motion, place } = btn.dataset;
    const restarting = make === 'read' && view === 'read';
    if (make === 'solve') {
      const { trail, look } = pageAt(tale, no);
      if (trail) openTrailMaker(hero(), trail, undefined, btn, look);
      return;
    }
    if (make === 'act') {
      // After playing with the actor the reader may scroll a choice into
      // the spot previously occupied by the restart or return button.
      if (view === 'read') protectConfirmation(panel.querySelector<HTMLElement>('.my-copy')!);
      const page = pageAt(tale, no);
      if (page.reply) showSpeech(panel, hero(), page, btn.dataset.speaker !== 'companion');
      else if (btn.dataset.duet === 'flip') {
        const swapped = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(swapped));
        const drawing = swapped ? '짝꿍 그림, 주인공으로 돌아가기' : '주인공 그림, 짝꿍으로 바꾸기';
        btn.setAttribute('aria-label', drawing + (page.taps ? '와 다음 동작 보기' : ''));
      }
      return performPage(panel, hero(), page, 'tap');
    }
    if (make === 'endings' && view === 'read') {
      const before = tale;
      const current = no;
      return openEndingAlbum(hero(), endingAlbum(tale, found), current, btn, opener, card => {
        if (!panel.contains(btn) || view !== 'read' || tale !== before || no !== current) return;
        no = card.no;
        route = [...card.route];
        redraw(true);
      });
    }
    if (make === 'another' && view === 'read') {
      const fork = exploreTale(tale, no, found).nextFork;
      if (!fork) return;
      no = fork.no;
      route = [...fork.route];
      redraw(true);
      const way = panel.querySelector<HTMLButtonElement>(`[data-to="${fork.next}"]`)!;
      way.classList.add('suggested-way');
      // The return button can also land on the storage controls of page 1.
      protectConfirmation(panel.querySelector<HTMLElement>('.my-copy')!, opener);
      returnFocus(way);
      return;
    }
    if (make === 'read') {
      view = 'read';
      no = 1;
      route = [];
    } else if (make === 'up' && no > 1) {
      no = Math.floor(no / 2);
      if (view === 'read') route.pop();
    } else if (to) {
      const candidate = Number(to);
      if (!nextPages(tale, no).some(child => child.no === candidate)) return;
      if (view === 'read') route.push(candidate);
      no = candidate;
    } else if (!save) return;
    else if (make === 'looks' && view === 'edit') view = 'looks';
    else if (make === 'try-care' && view === 'looks') {
      const before = tale;
      const page = no;
      return openCareBook(hero(), btn, opener, (look, event) => {
        if (!panel.contains(btn) || view !== 'looks' || tale !== before || no !== page) return;
        const next = setPageLook(tale, no, look);
        if (next !== tale) publish(next);
        view = 'edit';
        redraw(false);
        protectConfirmation(panel.querySelector<HTMLElement>('.my-copy')!, event);
        returnFocus(panel.querySelector<HTMLButtonElement>('[data-make=looks]'));
      });
    }
    else if (view === 'looks' && (make === 'choose-look' || make === 'edit')) {
      if (make === 'choose-look') {
        const look = btn.dataset.look;
        const next = setPageLook(tale, no, look === 'now' ? undefined : look as TaleLook);
        if (next !== tale) publish(next);
      }
      view = 'edit';
      redraw(false);
      panel.querySelector<HTMLButtonElement>('[data-make=looks]')?.focus();
      return;
    }
    else if (make === 'taps' && view === 'edit') {
      const before = tale;
      const page = pageAt(tale, no);
      return openTapEditor(page, hero(), btn, taps => {
        if (!btn.isConnected || !panel.contains(btn) || view !== 'edit' || tale !== before || no !== page.no) return;
        if (taps?.length === page.taps?.length && !taps?.some((motion, i) => motion !== page.taps?.[i])) return;
        publish(setPageTaps(tale, no, taps));
        redraw(false);
      });
    }
    else if (make === 'fork' && view === 'edit' && no * 2 <= LAST_PAGE && !nextPages(tale, no).length) {
      const before = tale;
      const parent = no;
      return openForkPicker(hero(), parent, btn, opener, (left, right, event) => {
        if (!btn.isConnected || !panel.contains(btn) || view !== 'edit' || tale !== before || no !== parent) return;
        publish(appendFork(before, parent, left, right));
        redraw(false);
        protectConfirmation(panel.querySelector<HTMLElement>('.my-copy')!, event);
        returnFocus(panel.querySelector<HTMLButtonElement>('.my-way'));
      });
    }
    else if (make === 'map' && view === 'edit' && tale.pages.length > 1) {
      return openTaleMap(tale, no, hero(), btn, target => {
        no = target;
        redraw(true);
      });
    }
    else if (make === 'borrow' && view === 'edit' && emptyStory(tale)) {
      const before = tale;
      return openShelf?.(source => {
        if (!btn.isConnected || !panel.contains(btn) || view !== 'edit' || tale !== before || !emptyStory(tale)) return;
        // Copy the work only. The new hero keeps their own picture, name, care and dance.
        publish(readTale(source), 1);
        redraw(true);
      });
    }
    else if (make === 'cast' && (pickFriend || tale.companion)) {
      offered = undefined;
      if (!tale.companion) return pick();
      return showCast('duet');
    } else if (make === 'pick-pair') return pick();
    else if (make && ['meet', 'flip', 'solo', 'keep-pair', 'replace-pair'].includes(make)) return castAction(make);
    else if ((make === 'attach' || make === 'detach') && view === 'edit') {
      const board = make === 'attach' ? hero().trail : undefined;
      if (make === 'attach' && !board) return;
      publish(setPageTrail(tale, no, board));
      redraw(false);
      const target = board ? 'solve' : hero().trail ? 'attach' : 'undo';
      panel.querySelector<HTMLButtonElement>(`[data-make="${target}"]`)?.focus();
      return;
    }
    else if (make === 'archive') {
      if (!archiving) archiving = archive(opener).finally(() => { archiving = undefined; });
      return;
    }
    else if (make === 'shelf') return openShelf?.();
    else if (make === 'new' && archivedHere()) return void startNew(btn);
    else if (make === 'remove' || make === 'change' || make === 'edit' || make === 'append') {
      offered = undefined;
      view = make;
    }
    else if (make === 'undo') {
      const snap = undo.pop();
      if (!snap) return;
      found = [];
      tale = snap.tale;
      no = snap.no;
      save(tale === unwritten ? undefined : tale);
    } else if (place && view === 'append') {
      const next = appendPage(tale, no, place as Place);
      publish(next.tale, next.no);
      view = 'edit';
    } else if (place && view === 'change') {
      if (place !== pageAt(tale, no).place) publish(editPage(tale, no, { place: place as Place }));
      view = 'edit';
    } else if (motion) {
      if (motion === pageAt(tale, no).motion) return performPage(panel, hero(), pageAt(tale, no), 'open');
      publish(editPage(tale, no, { motion: motion as Motion }));
      // Only the action changed. Keep both scroll containers, the keyboard
      // target and the side of a flipped drawing under the child's finger.
      for (const option of panel.querySelectorAll<HTMLButtonElement>('[data-motion]')) {
        option.setAttribute('aria-pressed', String(option === btn));
      }
      const page = pageAt(tale, no);
      if (!page.duet) panel.querySelector('.my-actor')!.setAttribute('aria-label', actorLabel(hero(), page));
      refreshActions();
      btn.focus({ preventScroll: true });
      return performPage(panel, hero(), page, 'open');
    } else if (make === 'cut' && view === 'remove') {
      publish(removeEnding(tale, no), Math.floor(no / 2));
      view = 'edit';
    } else return;
    redraw(true);
    if (view === 'read' && (to || make === 'up')) {
      panel.querySelector('.tale-picture')!.classList.add(to ? 'from-next' : 'from-previous');
    }
    if (restarting) protectConfirmation(panel.querySelector<HTMLElement>('.my-copy')!, opener);
    if (make === 'remove') protectConfirmation(panel.querySelector<HTMLButtonElement>('[data-make=cut]')!, opener);
  }
  function backToPage() {
    if (view === 'edit' || view === 'read') return false;
    const target = view === 'remove' ? 'remove' : view === 'looks' ? 'looks' :
      view === 'duet' || view === 'recast' ? 'cast' : view;
    offered = undefined;
    view = 'edit';
    redraw(false);
    returnFocus(panel.querySelector<HTMLButtonElement>(`[data-make="${target}"]`));
    return true;
  }
  // 빈 동화의 첫 쪽에서만 열고 두 쪽을 확정하기 전까지 저장하지 않음
  function startFirstStory(event: MouseEvent) {
    if (!save || saving || !emptyStory(tale)) return redraw(false);
    no = 1;
    view = 'edit';
    offered = undefined;
    route = [];
    redraw(false);
    const fork = panel.querySelector<HTMLButtonElement>('[data-make=fork]');
    if (fork) click(fork, event);
  }
  return { html, afterRender, click, backToPage, startFirstStory, pendingArchive: () => archiving };
}
