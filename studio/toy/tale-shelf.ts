// 같은 기기에서 보관한 내 동화의 판본을 모아 읽는다.
import { icon } from './art.js';
import type { Member } from './family.js';
import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack, returnFocus, watchBookFocus } from './dialog-focus.js';
import { friendName, portraitOf } from './growth.js';
import { places } from './my-tale.js';
import { taleEditor } from './tale-editor.js';
import { listTales, readLastRemovedTale, removeVolume, restoreRemovedVolume, stillOnShelf, VOLUMES_PER_PAGE } from './tale-store.js';
import type { RemovedTale, ShelfFilter, Volume } from './tale-store.js';
import type { MyTale, Place } from './my-tale.js';
import { stamp } from './tale-stamp.js';

const PLACE_ORDER: readonly Place[] = ['meadow', 'dawn', 'leaf', 'moon', 'sky', 'home'];

function coverDetails(volume: Volume) {
  const { hero } = volume;
  const tale = hero.tale!;
  const first = tale.pages[0]!;
  const owner = friendName(hero);
  return {
    title: tale.title.trim() || owner + '의 동화',
    number: volume.key + '번',
    details: [owner, places[first.place], tale.pages.length + '쪽'].join(' · '),
    first,
  };
}

// 같은 이름의 판본을 가져오거나 뺄 때 첫 장면과 책 번호를 다시 확인한다.
function labelVolume(section: Element, volume: Volume) {
  const { title, number, details } = coverDetails(volume);
  const heading = section.querySelector('.restore-title') ?? section.querySelector('h2')!;
  heading.textContent = title;
  if (!heading.id) heading.id = 'shelf-volume-title';
  const line = document.createElement('div');
  line.className = 'volume-details';
  line.id = 'shelf-volume-details';
  const tag = document.createElement('span');
  tag.className = 'volume-number';
  tag.textContent = number;
  line.append(tag, ' ', details);
  section.prepend(line);
  // Focus goes straight to Cancel. Keep the consequence, including which
  // words and drawings will be shared, in both buttons' spoken descriptions.
  const note = section.querySelector('p:not(.restore-title):not([role])')!;
  note.id = 'shelf-action-note';
  for (const button of section.querySelectorAll('button')) {
    button.setAttribute('aria-describedby', [heading.id, line.id, note.id].join(' '));
  }
}

// The shortcut from the growth book only reads existing stories. Copying
// into a blank manuscript and managing saved editions are separate actions.
export function openTaleShelf(
  use: 'read' | 'manage' | ((tale: MyTale) => void) = 'manage',
  lendEdition?: (hero: Member, dismiss: () => void, event: MouseEvent) => boolean,
): void {
  if (location.hash === '#visit') return;
  if (document.querySelector('.tale-shelf[open]')) return;
  const lend = use === 'manage' ? lendEdition : undefined;
  const readOnly = use === 'read';
  const deliver = typeof use === 'function' ? use : undefined;
  const choosing = !!deliver;
  const scans = new AbortController();
  const box = document.createElement('dialog');
  box.className = 'tale-shelf journey';
  box.setAttribute('aria-label', choosing ? '어떤 동화로 시작할까?' : '내 동화 책장');
  box.innerHTML = `<div class="journey-bar"><button data-shelf="list" hidden>← 책장</button>
    <strong>${choosing ? '어떤 동화로 시작할까?' : '내 동화 책장'}</strong>
    <button data-do="close" aria-label="책장 닫기">${icon('close')}</button></div>
    <div class="shelf-body"></div>`;
  const body = box.querySelector<HTMLElement>('.shelf-body')!;
  const back = box.querySelector<HTMLButtonElement>('[data-shelf=list]')!;
  const close = box.querySelector<HTMLButtonElement>('[data-do=close]')!;
  const openNumber = document.createElement('span');
  openNumber.className = 'volume-number';
  openNumber.hidden = true;
  box.querySelector('.journey-bar strong')!.append(openNumber);
  let offset = 0;
  let current: Volume | undefined;
  let busy = false;
  let serial = 0;
  let appliedFilter: ShelfFilter | undefined;
  let fullTotal = 0;
  type ListFocus = 'restore' | 'find' | 'clear-filter' | 'first' | 'previous' | 'next' | number;

  function openSearch(event: MouseEvent) {
    // Invalidate a list request that is still waiting for the recovery card.
    serial++;
    const section = document.createElement('section');
    section.className = 'shelf-search';
    section.setAttribute('role', 'search');
    section.innerHTML = `<h2 data-search-title tabindex="-1">책 찾기</h2>
      <label for="shelf-search-input">책 제목이나 친구 이름</label>
      <input id="shelf-search-input" data-search-input type="text" inputmode="search" maxlength="32" autocomplete="off" />
      <fieldset class="shelf-search-places"><legend>첫 장면으로도 찾을 수 있어</legend></fieldset>
      <div class="shelf-search-actions">
        <button type="button" data-search="cancel">목록으로</button>
        <button type="button" data-search="reset">다 지우기</button>
        <button type="button" data-search="submit">책 찾기</button>
      </div>
      <p data-search-status role="status" aria-live="polite"></p>`;
    const input = section.querySelector<HTMLInputElement>('[data-search-input]')!;
    input.value = appliedFilter?.text ?? '';
    let selectedPlace = appliedFilter?.place;
    const choices = section.querySelector<HTMLElement>('.shelf-search-places')!;
    for (const place of PLACE_ORDER) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.searchPlace = place;
      button.setAttribute('aria-pressed', String(selectedPlace === place));
      button.setAttribute('aria-label', places[place]);
      button.innerHTML = `${stamp(place)}<span>${places[place]}</span>`;
      button.onclick = () => {
        selectedPlace = selectedPlace === place ? undefined : place;
        for (const choice of choices.querySelectorAll<HTMLButtonElement>('[data-search-place]')) {
          choice.setAttribute('aria-pressed', String(choice.dataset.searchPlace === selectedPlace));
        }
      };
      choices.append(button);
    }
    const status = section.querySelector<HTMLElement>('[data-search-status]')!;
    const submit = section.querySelector<HTMLButtonElement>('[data-search=submit]')!;
    const cancel = section.querySelector<HTMLButtonElement>('[data-search=cancel]')!;
    let composing = false;
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (composing || event.isComposing || event.keyCode === 229) return;
        void list(offset, 'find');
        return;
      }
      if (event.key !== 'Enter') return;
      // Stop the dialog's default submit even for an IME confirmation key.
      event.preventDefault();
      if (!composing && !event.isComposing && event.keyCode !== 229) submit.click();
    });
    section.querySelector<HTMLButtonElement>('[data-search=reset]')!.onclick = () => {
      input.value = '';
      selectedPlace = undefined;
      for (const choice of choices.querySelectorAll<HTMLButtonElement>('[data-search-place]')) {
        choice.setAttribute('aria-pressed', 'false');
      }
      status.textContent = '고른 조건을 지웠어.';
      input.focus();
    };
    cancel.onclick = () => void list(offset, 'find');
    submit.onclick = () => {
      if (composing) return;
      const text = input.value.normalize('NFC').trim();
      if (text.length > 32) {
        status.textContent = '제목이나 친구 이름은 32글자까지 쓸 수 있어.';
        input.focus();
        return;
      }
      appliedFilter = text || selectedPlace ? {
        text,
        ...(selectedPlace ? { place: selectedPlace } : {}),
      } : undefined;
      void list(0, 'first');
    };
    body.replaceChildren(section);
    // Keep touch keyboards out of the six illustrated choices until the
    // reader explicitly touches the text field.
    box.scrollTop = 0;
    if (event instanceof PointerEvent && ['pen', 'touch'].includes(event.pointerType)) {
      section.querySelector<HTMLHeadingElement>('h2')!.focus();
    } else input.focus();
  }

  function show(volume: Volume) {
    serial++;
    current = volume;
    back.hidden = false;
    openNumber.textContent = coverDetails(volume).number;
    openNumber.hidden = false;
    const panel = document.createElement('section');
    panel.className = 'spread my-spread';
    const editor = taleEditor(panel, () => volume.hero, undefined, render);
    function render() {
      panel.innerHTML = editor.html();
      editor.afterRender();
      panel.querySelector('h2')!.focus({ preventScroll:true });
      box.scrollTop = 0;
    }
    panel.onclick = event => {
      const button = event.target instanceof Element && event.target.closest('button');
      if (button && !button.disabled) editor.click(button, event);
    };
    if (choosing) {
      const copy = document.createElement('button');
      copy.className = 'shelf-copy go';
      copy.dataset.shelf = 'copy';
      copy.textContent = '이 동화 가져오기';
      copy.onclick = event => askTransfer(volume, event);
      body.replaceChildren(panel, copy);
    } else if (readOnly) {
      body.replaceChildren(panel);
    } else {
      const remove = document.createElement('button');
      remove.className = 'shelf-remove';
      remove.textContent = '이 책만 빼기';
      remove.onclick = event => ask(volume, event);
      if (lend) {
        const actions = document.createElement('div');
        actions.className = 'edition-actions';
        const share = document.createElement('button');
        share.type = 'button';
        share.className = 'go';
        share.dataset.shelf = 'lend';
        share.textContent = '이 책 빌려주기';
        share.onclick = event => askTransfer(volume, event);
        actions.append(share, remove);
        body.replaceChildren(panel, actions);
      } else body.replaceChildren(panel, remove);
    }
    render();
  }

  function askTransfer(volume: Volume, opener: MouseEvent) {
    if ((!deliver && !lend) || busy) return;
    openNumber.hidden = true;
    const ticket = ++serial;
    current = volume;
    const operation = lend ? 'lend' : 'copy';
    const detail = lend
      ? '이 책의 그림과 춤, 글, 짝꿍과 길을 함께 보여 줘. 글에 이름이 들어 있는지 먼저 살펴봐. 친구첩과 다른 책은 보이지 않아.'
      : '지금 친구가 새 주인공이 돼. 짝꿍 그림과 말풍선, 길도 함께 따라와. 책장에 있는 원본 동화는 그대로 남아 있어.';
    body.innerHTML = `<section class="shelf-ask shelf-copy-ask" aria-labelledby="shelf-copy-title">
      <h2 id="shelf-copy-title"></h2><p>${detail}</p>
      <button data-shelf="cancel-${operation}" class="go">아니야, 돌아갈래</button>
      <button data-shelf="confirm-${operation}">${lend ? '이 책만 빌려주기' : '이 동화 가져오기'}</button>
      <p role="status" aria-live="polite"></p></section>`;
    labelVolume(body.querySelector('.shelf-ask')!, volume);
    const cancel = body.querySelector<HTMLButtonElement>(`[data-shelf=cancel-${operation}]`)!;
    const yes = body.querySelector<HTMLButtonElement>(`[data-shelf=confirm-${operation}]`)!;
    const status = body.querySelector<HTMLElement>('[role=status]')!;
    protectConfirmation(yes, opener);
    if (lend) protectConfirmation(cancel, opener);
    cancel.onclick = () => show(volume);
    cancel.focus();
    yes.onclick = async event => {
      if (busy || (!deliver && !lend)) return;
      busy = true;
      box.setAttribute('aria-busy', 'true');
      back.disabled = close.disabled = cancel.disabled = yes.disabled = true;
      status.textContent = '책이 아직 같은 모습인지 확인하고 있어…';
      let delivered = false;
      try {
        const present = await stillOnShelf(volume);
        if (!box.open || ticket !== serial) return;
        if (!present) {
          status.textContent = '다른 창에서 이 책이 바뀌거나 빠졌어. 원본은 그대로 두었어. 최신 책장을 확인해 줘.';
          return;
        }
        if (lend) {
          delivered = lend(volume.hero, () => {
            closeShelf();
            box.remove();
          }, event);
          if (!delivered) status.textContent = '이 창에서는 아직 빌려줄 수 없어. 저장 상태를 먼저 확인해 줘.';
          return;
        }
        const tale = volume.hero.tale;
        if (!tale || !deliver) {
          status.textContent = '이 책을 가져오지 못했어. 원본은 그대로야. 책장을 다시 열어 줘.';
          return;
        }
        delivered = true;
        closeShelf();
        deliver(tale);
      } catch {
        if (!box.open || ticket !== serial) return;
        status.textContent = '책을 확인하지 못했어. 원본은 그대로야. 다시 해 볼까?';
      } finally {
        busy = false;
        box.removeAttribute('aria-busy');
        back.disabled = close.disabled = cancel.disabled = yes.disabled = false;
        if (!delivered && box.open && ticket === serial) yes.focus({ preventScroll: true });
      }
    };
  }

  function ask(volume: Volume, opener: MouseEvent) {
    if (choosing || readOnly) return;
    openNumber.hidden = true;
    serial++;
    body.innerHTML = `<section class="shelf-ask"><h2></h2>
      <p>${fullTotal === 1
        ? '이게 책장의 마지막 한 권이야. 빼면 책장이 비어. 마지막에 뺀 동화 한 권은 책장에서 확인하고 다시 꽂을 수 있어.'
        : '친구첩은 그대로 남아. 마지막에 뺀 동화 한 권은 책장에서 확인하고 다시 꽂을 수 있고, 다음 책을 빼면 복구본이 바뀌어.'}</p>
      <button data-shelf="cancel" class="go">그대로 둘래</button>
      <button data-shelf="remove">책장에서 빼기</button>
      <p role="alert"></p></section>`;
    labelVolume(body.querySelector('.shelf-ask')!, volume);
    const cancel = body.querySelector<HTMLButtonElement>('[data-shelf=cancel]')!;
    const yes = body.querySelector<HTMLButtonElement>('[data-shelf=remove]')!;
    protectConfirmation(yes, opener);
    cancel.onclick = () => show(volume);
    cancel.focus();
    yes.onclick = async () => {
      if (busy) return;
      busy = back.disabled = close.disabled = cancel.disabled = yes.disabled = true;
      try {
        const result = await removeVolume(volume);
        if (result === 'changed') {
          body.querySelector('[role=alert]')!.textContent = '다른 창에서 책이 바뀌었어. 책장을 다시 열어 봐.';
          return;
        }
        if (result === 'recovery-protected') {
          body.querySelector('[role=alert]')!.textContent = '마지막 복구본을 확인할 수 없어. 기존 책과 복구본은 그대로 뒀어.';
          return;
        }
        current = undefined;
        fullTotal = Math.max(0, fullTotal - 1);
        void list(offset);
      } catch {
        body.querySelector('[role=alert]')!.textContent = '책을 빼지 못했어. 다시 해 볼까?';
      } finally {
        busy = back.disabled = close.disabled = cancel.disabled = yes.disabled = false;
        if (box.open && cancel.isConnected) cancel.focus();
      }
    };
  }

  function askRestore(removed: RemovedTale, opener: MouseEvent) {
    if (readOnly) return;
    serial++;
    current = undefined;
    back.hidden = false;
    body.innerHTML = `<section class="shelf-restore-ask"><h2>마지막에 뺀 동화</h2>
      <p class="restore-title"></p>
      <p>이 동화를 다시 책장에 꽂을까? 취소하면 복구본은 그대로 보관돼.</p>
      <button data-restore="cancel" class="go">책장으로 돌아가기</button>
      <button data-restore="confirm">다시 책장에 꽂기</button>
      <p role="alert"></p></section>`;
    labelVolume(body.querySelector('.shelf-restore-ask')!, removed.volume);
    const cancel = body.querySelector<HTMLButtonElement>('[data-restore=cancel]')!;
    const yes = body.querySelector<HTMLButtonElement>('[data-restore=confirm]')!;
    protectConfirmation(yes, opener);
    cancel.onclick = () => void list(offset, 'restore');
    cancel.focus();
    yes.onclick = async () => {
      if (busy) return;
      busy = back.disabled = close.disabled = cancel.disabled = yes.disabled = true;
      try {
        const result = await restoreRemovedVolume(removed.receipt);
        if (result === 'restored') {
          appliedFilter = undefined;
          void list(0, removed.volume.key);
          return;
        }
        const message = result === 'changed'
          ? '다른 창에서 마지막 복구본이 바뀌었어. 최신 책장을 다시 열어 봐.'
          : result === 'occupied'
            ? '같은 책 번호에 다른 동화가 있어. 복구본은 그대로 보관했어.'
            : result === 'unsupported'
              ? '이 복구본은 아직 읽을 수 없어. 원문을 그대로 보관했어.'
              : '다른 창에서 복구본을 이미 사용했어. 책장을 다시 열어 봐.';
        body.querySelector('[role=alert]')!.textContent = message;
      } catch (error) {
        body.querySelector('[role=alert]')!.textContent = error instanceof Error && error.message
          ? error.message : '동화를 다시 꽂지 못했어. 원본은 그대로 보관했어. 다시 해 볼까?';
      } finally {
        busy = back.disabled = close.disabled = cancel.disabled = yes.disabled = false;
        if (box.open && cancel.isConnected) cancel.focus();
      }
    };
  }

  async function list(start: number, focus?: ListFocus) {
    const ticket = ++serial;
    const target = typeof focus === 'number' ? focus : current?.key;
    current = undefined;
    back.hidden = true;
    openNumber.hidden = true;
    openNumber.textContent = '';
    body.innerHTML = '<div class="shelf-list" role="status">책장을 열고 있어…</div>';
    try {
      const result = await listTales(start, target, appliedFilter, scans.signal);
      if (!box.open || ticket !== serial) return;
      offset = result.offset;
      if (!appliedFilter) fullTotal = result.total;
      const find = document.createElement('button');
      find.type = 'button';
      find.dataset.shelf = 'find';
      find.textContent = '책 찾기';
      find.onclick = openSearch;
      find.hidden = !appliedFilter && fullTotal < 6;
      const filtered = !!appliedFilter;
      const summary = document.createElement('section');
      summary.className = 'shelf-filter-summary';
      if (filtered) {
        const words = [
          appliedFilter!.text ? `“${appliedFilter!.text}”` : '',
          appliedFilter!.place ? places[appliedFilter!.place] : '',
        ].filter(Boolean);
        const note = document.createElement('p');
        note.textContent = `${words.join(' · ')} · ${result.total}권 찾았어.`;
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.dataset.shelf = 'clear-filter';
        clear.textContent = '전체 보기';
        clear.onclick = () => {
          appliedFilter = undefined;
          void list(0, 'find');
        };
        summary.append(note, clear);
      }
      const books = document.createElement('div');
      books.className = 'shelf-list';
      books.dataset.filtered = String(filtered);
      books.append(find, ...(filtered ? [summary] : []));
      body.replaceChildren(books);
      for (const volume of result.items) {
        if (!volume) {
          const note = document.createElement('p');
          note.textContent = '이 책은 읽지 못했어. 책장에 그대로 둘게.';
          books.append(note);
          continue;
        }
        const button = document.createElement('button');
        button.dataset.volume = String(volume.key);
        const { title, number, details, first } = coverDetails(volume);
        const action = choosing ? '펼치기' : '읽기';
        button.innerHTML = `<span class="shelf-cover" aria-hidden="true">
            <span data-place="${first.place}">${stamp(first.place)}</span>
            ${portraitOf(volume.hero, 'shelf-' + volume.key, first.look)}
          </span>
          <span><b></b><small></small></span>
          <span><span class="volume-number"></span>${action}<span class="volume-arrow"> →</span></span>`;
        button.setAttribute('aria-label', `${title} · ${number} · ${details} · ${action}`);
        button.querySelector('b')!.textContent = title;
        button.querySelector('small')!.textContent = details;
        button.querySelector('.volume-number')!.textContent = number;
        button.onclick = () => show(volume);
        books.append(button);
      }
      if (!result.total) {
        const empty = document.createElement('p');
        empty.textContent = filtered
          ? '이 조건에 맞는 동화가 없어. 책은 그대로 책장에 있어.'
          : choosing
            ? '아직 책장에 동화가 없어. ‘내 동화’에서 이야기를 읽고 책장에 꽂아 보자.'
            : readOnly
              ? '‘내 책 → 내 동화’에서 새 이야기를 쓴 다음 책장에 꽂아 봐.'
              : '‘내 책 → 내 동화’에서 이야기를 읽다가 ‘책장에 꽂기’를 눌러 봐.';
        books.append(empty);
      } else if (result.total > VOLUMES_PER_PAGE) {
        const nav = document.createElement('nav');
        nav.innerHTML = `<button data-shelf-page="previous">← 앞 장</button><span>${1 + offset / VOLUMES_PER_PAGE} / ${Math.ceil(result.total / VOLUMES_PER_PAGE)}</span><button data-shelf-page="next">다음 장 →</button>`;
        const controls = nav.querySelectorAll('button');
        controls[0]!.disabled = offset === 0;
        controls[1]!.disabled = offset + VOLUMES_PER_PAGE >= result.total;
        controls[0]!.onclick = () => void list(offset - VOLUMES_PER_PAGE, 'previous');
        controls[1]!.onclick = () => void list(offset + VOLUMES_PER_PAGE, 'next');
        books.append(nav);
      }
      let restoreButton: HTMLButtonElement | undefined;
      if (!choosing && !readOnly) {
        try {
          const removed = await readLastRemovedTale();
          if (!box.open || ticket !== serial) return;
          if (removed.state === 'available') {
            const card = document.createElement('section');
            card.className = 'shelf-recovery';
            card.innerHTML = '<h2>마지막에 뺀 동화</h2><p class="restore-summary"></p><button data-restore-review>동화 확인</button>';
            const { title, number, details } = coverDetails(removed.value.volume);
            card.querySelector('.restore-summary')!.textContent = [title, number, details].join(' · ');
            restoreButton = card.querySelector<HTMLButtonElement>('[data-restore-review]')!;
            restoreButton.onclick = event => askRestore(removed.value, event);
            body.append(card);
          } else if (removed.state === 'unsupported') {
            const note = document.createElement('p');
            note.className = 'shelf-recovery-note';
            note.setAttribute('role', 'status');
            note.textContent = '마지막 복구본은 읽지 못했어. 원문은 그대로 보관 중이야.';
            body.append(note);
          }
        } catch {
          if (!box.open || ticket !== serial) return;
          const note = document.createElement('p');
          note.className = 'shelf-recovery-note';
          note.setAttribute('role', 'alert');
          note.textContent = '마지막 복구본을 확인하지 못했어. 책장 원문은 그대로 두었어.';
          body.append(note);
        }
      }
      box.scrollTop = 0;
      if (focus === 'restore' && restoreButton) restoreButton.focus();
      else if (focus === 'find') {
        (find.hidden ? books.querySelector<HTMLButtonElement>('[data-volume]') ?? close : find).focus();
      }
      else if (focus === 'clear-filter') {
        (body.querySelector<HTMLButtonElement>('[data-shelf=clear-filter]') ??
          books.querySelector<HTMLButtonElement>('[data-volume]') ?? find).focus();
      } else if (focus === 'previous' || focus === 'next') {
        const direction = focus === 'previous' ? 'previous' : 'next';
        (books.querySelector<HTMLButtonElement>(`[data-shelf-page="${direction}"]:enabled`) ??
          books.querySelector<HTMLButtonElement>('[data-volume]') ?? find).focus();
      } else if (focus === 'first') {
        (books.querySelector<HTMLButtonElement>('[data-volume]') ??
          body.querySelector<HTMLButtonElement>('[data-shelf=clear-filter]') ?? find).focus();
      } else {
        const fallback = books.querySelector<HTMLButtonElement>('[data-volume]') ?? restoreButton ??
          (find.hidden ? close : find);
        (books.querySelector<HTMLButtonElement>(`[data-volume="${target}"]`) ??
          fallback).focus();
      }
    } catch (error) {
      if (!box.open || ticket !== serial) return;
      body.innerHTML = '<div class="shelf-list"><p role="alert"></p><button>다시 열기</button></div>';
      body.querySelector('[role=alert]')!.textContent = error instanceof Error && error.message
        ? error.message : '이 기기의 책장을 열 수 없어. 저장 공간과 브라우저 설정을 확인해 줘.';
      body.querySelector('button')!.onclick = () => void list(start, target ?? focus);
    }
  }

  function closeShelf() {
    scans.abort();
    box.close();
  }
  close.onclick = closeShelf;
  back.onclick = () => void list(offset);
  handleDialogBack(box, () => {
    if (busy) return;
    if (body.querySelector('.shelf-search')) {
      void list(offset, 'find');
    } else if (body.querySelector('.shelf-restore-ask')) {
      void list(offset, 'restore');
    } else if (current) {
      if (body.querySelector('.shelf-ask')) show(current);
      else void list(offset);
    } else closeShelf();
  });
  const opener = document.activeElement;
  box.onclose = () => {
    scans.abort();
    box.remove();
    // Native dialog focus restoration does not account for a resize that
    // happened while the calling book was inert. Never steal a new focus.
    if (opener instanceof HTMLButtonElement && document.activeElement === opener) returnFocus(opener);
  };
  document.body.append(box);
  box.showModal();
  watchBookFocus(box, box, body);
  void list(0);
}
