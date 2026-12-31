// 저장 중·실패·충돌을 모달 안에서도 확인한다. 저장 상태는 재생 입력에 포함하지 않는다.
import { openPersistentBook } from './saves.js';
import type { SaveIssue, PersistentBook } from './saves.js';
import { LIMIT } from './family.js';
import type { Family } from './family.js';
import { changedDrawings, copyIntoFreeSlots, restoreFriend } from './rescue.js';
import { applyMerge, planMerge } from './merge.js';
import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack } from './dialog-focus.js';
import { taleDrafts } from './tale-draft.js';
import { mountTaleRecovery } from './tale-recovery.js';
import type { MyTale } from './my-tale.js';
import { friendName, portraitOf } from './growth.js';
import { archiveTales } from './tale-store.js';

const messages = {
  conflict: '다른 창에서 책이 바뀌었어. 이 창의 변경은 아직 저장되지 않았어.',
  unreadable: '친구첩을 읽지 못해서 저장을 멈췄어. 원래 기록은 그대로야.',
  unavailable: '아직 저장하지 못했어. 저장 공간을 확인하고 다시 해 봐.',
};

const get = (id: string) => document.getElementById(id)!;
const button = (id: string) => get(id) as HTMLButtonElement;

export async function mountSavePanel(
  fresh: Family,
  guest: boolean,
  working: () => Family,
  restored: (family: Family) => void,
  canSwitch: () => boolean,
) {
  const main = document.querySelector('main')!;
  const warning = get('warning');
  const retry = button('retry-save');
  const reopen = button('reopen-book');
  const restore = button('restore-last');
  const album = button('album');
  const status = get('save-status');
  const confirm = get('save-dialog') as HTMLDialogElement;
  const lend = button('lend');
  let issue: SaveIssue = null;
  let pending = 0;
  let serial = 0;
  let dirty = false;
  let goingAway = false;
  let longWait = 0;
  let book: PersistentBook | undefined;
  let committed = fresh;
  let lastResult = Promise.resolve(true);
  let retryPaint: (() => void) | undefined;
  let retryRestore = false;
  let undoInk: Family['friends'][number]['ink'] | undefined;
  const drafts = guest ? undefined : taleDrafts(() => window.sessionStorage);
  const rescued = new WeakSet<MyTale>();
  let draftFailed = false;

  // Ordinary typing stays on the database queue. Take a synchronous snapshot
  // only when a save fails, stalls, or the tab is leaving with changes pending.
  function keepTales() {
    if (!drafts || guest || goingAway || book?.readOnly || (!dirty && !pending)) return;
    const before = new Map(committed.friends.map(member => [member.id, member.tale]));
    const unsaved = working().friends.filter(member =>
      member.tale && member.tale !== before.get(member.id) && !rescued.has(member.tale));
    if (unsaved.length) draftFailed = !drafts.keep(unsaved);
    else {
      drafts.clear();
      draftFailed = false;
    }
  }

  function beforeLeave(event: BeforeUnloadEvent) {
    if (goingAway || (!dirty && !pending)) return;
    keepTales();
    event.preventDefault();
    event.returnValue = true;
  }

  function report() {
    const top = confirm.open ? confirm : Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
    const painting = !!top?.classList.contains('toy-paint');
    const visible = !!issue && top !== confirm && !guest;
    const parent = visible && top ? top : main;
    // A closed dialog can have been removed together with its status line.
    if (warning.parentElement !== parent) parent.append(warning);
    warning.hidden = !visible;
    if (visible) {
      const message = book?.readOnly
        ? `친구첩을 다 읽지 못했어. ${committed.friends.length > 1 ? '읽을 수 있는 친구 ' + (committed.friends.length - 1) + '마리와 ' : ''}지금은 저장 없이 놀 수 있어. 원본은 그대로야.`
        : issue === 'unavailable' && retryPaint
        ? painting ? '공간을 확인하고 ‘완성!’을 다시 눌러 줘.' : '그림을 친구첩에 넣지 못했어. 그림을 다시 열어 봐.'
        : messages[issue!];
      const text = warning.querySelector('span')!;
      const detail = draftFailed ? message + ' 동화 임시본도 남기지 못했어. 이 창을 닫지 말아 줘.' : message;
      if (text.textContent !== detail) text.textContent = detail;
    }
    retry.textContent = retryPaint ? '그림 다시 열기' : retryRestore ? '복원 다시 하기' : '다시 저장';
    retry.hidden = issue !== 'unavailable' || painting || (!!retryPaint && !!top)
      || (retryRestore && !!top && top.id !== 'help') || !!top?.classList.contains('toy-album-confirm');
    retry.disabled = !!pending;
    // Uncommitted layouts live in the editor. Only its own save can include
    // those cells when offering a merge or a copy.
    reopen.hidden = issue === 'unavailable' || painting ||
      !!document.querySelector('.trail-maker[open] [data-tm="save"]');
    reopen.disabled = !!pending;
    if (visible && top) revealControl();
    const last = book?.removed?.();
    restore.hidden = guest || !last;
    const unavailable = !!issue || !!pending || (get('help').hasAttribute('open') && !canSwitch());
    restore.disabled = unavailable;
    lend.disabled = guest || unavailable;
    button('lend-tale').disabled = lend.disabled;
    button('lend-trail').disabled = lend.disabled;
    album.setAttribute('aria-busy', String(!!pending));
    if (pending || dirty) window.addEventListener('beforeunload', beforeLeave);
    else window.removeEventListener('beforeunload', beforeLeave);
  }

  warning.addEventListener('click', event => event.stopPropagation());

  // A sticky notice can cover a button the browser considers scrolled into
  // view. Recheck on keyboard focus and when a late failure changes its size.
  function revealControl() {
    const dialog = warning.parentElement;
    const active = document.activeElement;
    if (warning.hidden || !(dialog instanceof HTMLDialogElement) || !dialog.open ||
        !(active instanceof HTMLElement) || active === dialog || !dialog.contains(active) ||
        warning.contains(active) || !active.matches(':focus-visible') ||
        getComputedStyle(warning).position !== 'sticky') return;
    const box = active.getBoundingClientRect();
    const floor = warning.getBoundingClientRect().top - 5;
    if (box.bottom > floor) dialog.scrollTop += Math.ceil(box.bottom - floor);
  }
  document.addEventListener('focusin', revealControl);
  new ResizeObserver(revealControl).observe(warning);
  const watch = new MutationObserver(changes => {
    if (changes.some(item => item.type === 'attributes' || item.target === document.body)) report();
  });
  watch.observe(document.body, { childList: true, attributes: true, attributeFilter: ['open'], subtree: true });
  function notice(value: SaveIssue) {
    // The write queue reports results in order. Defer showing a success
    // until the last pending transaction has actually completed.
    if (value || pending <= 1) issue = value;
    if (!pending) report();
  }
  if (!guest) {
    book = await openPersistentBook(() => window.localStorage, () => window.indexedDB, notice);
    committed = book.initial;
  }
  const hideDrafts = drafts ? mountTaleRecovery(drafts) : undefined;
  const onHidden = () => { if (document.hidden) keepTales(); };
  if (drafts) {
    window.addEventListener('pagehide', keepTales);
    document.addEventListener('visibilitychange', onHidden);
  }
  report();

  function save(next: Family, options: { workingBeforeUndo?: Family; retryPaint?: () => void; restoring?: boolean; deferred?: boolean } = {}): Promise<boolean> {
    if (guest || !book) return Promise.resolve(false);
    const ticket = ++serial;
    if (!pending++) {
      longWait = window.setTimeout(() => { status.hidden = false; keepTales(); }, 350);
    }
    if (!options.retryPaint && !options.restoring && !options.deferred) dirty = true;
    const before = options.workingBeforeUndo;
    if (before) {
      undoInk = next.friends.find(m => !before.friends.some(f => f.id === m.id))?.ink;
    }
    const consume = !!options.restoring || (!!undoInk && next.friends.some(m => m.ink === undoInk));
    report();
    lastResult = book.save(next, consume).catch(() => {
      issue = 'unavailable';
      return false;
    }).then(success => {
      if (success) committed = next;
      --pending;
      if (ticket === serial) {
        retryPaint = success ? undefined : options.retryPaint;
        retryRestore = !success && !!options.restoring;
        if (!success && options.deferred && issue === 'unavailable' && !dirty) issue = null;
        if (success) {
          undoInk = undefined;
          issue = null;
          dirty = false;
          draftFailed = false;
          drafts?.clear();
        } else keepTales();
        clearTimeout(longWait);
        status.hidden = true;
      }
      report();
      return success;
    });
    return lastResult;
  }

  function reload() {
    goingAway = true;
    drafts?.clear();
    window.location.reload();
  }
  function prompt(title: string, message: string) {
    get('save-prompt').textContent = title;
    get('save-detail').textContent = message;
    get('save-feedback').textContent = '';
    get('save-portrait').replaceChildren();
    for (const id of ['restore-confirm', 'discard-changes', 'rescue-changes', 'rescue-tale', 'merge-changes']) {
      button(id).hidden = true;
    }
  }
  function busy(on: boolean) {
    for (const control of confirm.querySelectorAll('button')) control.disabled = on;
    confirm.setAttribute('aria-busy', String(on));
  }
  handleDialogBack(confirm, () => {
    if (confirm.getAttribute('aria-busy') !== 'true') confirm.close();
  });
  button('save-cancel').onclick = () => confirm.close();
  retry.onclick = async event => {
    if (guest || pending || issue !== 'unavailable' || retry.hidden) return;
    if (retryPaint) return retryPaint();
    if (retryRestore) {
      issue = null;
      report();
      restore.click();
      return;
    }
    const hadFocus = document.activeElement === retry;
    const dialog = retry.closest('dialog');
    if (await save(working())) {
      // The notice just disappeared. Another tap in the same spot must not
      // confirm a pending edit exposed beneath the retry button.
      if (dialog?.open) protectConfirmation(dialog, event);
      if (hadFocus) {
        const top = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
        (top?.querySelector<HTMLElement>('[role=tab][aria-selected=true]') ??
          top?.querySelector<HTMLElement>('button:enabled:not([hidden])') ?? album).focus();
      }
    }
  };
  function offerCopy(candidate: Family, onCopied?: () => void, opener?: MouseEvent) {
    if (guest || pending || !issue) return;
    const changed = changedDrawings(committed, candidate);
    const canCopy = issue === 'conflict' && changed.length > 0;
    const plan = issue === 'conflict' && book?.origin ? planMerge(committed, candidate) : null;
    const prior = new Map(committed.friends.map(m => [m.id, m]));
    const stories = candidate.friends.filter(m => m.tale && m.tale !== prior.get(m.id)?.tale);
    const storiesOnly = candidate.room === committed.room && candidate.active === committed.active &&
      candidate.friends.length === prior.size && candidate.friends.every(m => {
        const old = prior.get(m.id);
        return old && old.position === m.position && old.ink === m.ink && old.name === m.name &&
          old.care === m.care && old.progress === m.progress && old.dance === m.dance && old.trail === m.trail;
      });
    const summary = plan && plan.labels.length > 2
      ? `${plan.labels[0]} 외 ${plan.labels.length - 1}곳` : plan?.labels.join(', ');
    prompt(plan ? '두 창에서 고쳤어' : '저장된 책을 다시 열까?', plan
      ? `이 창에서는 ${summary} 부분을 바꿨어. 고친 곳이 다르면 두 쪽 다 살릴 수 있어. 합치면 저장된 방과 친구가 열려.`
      : canCopy
      ? `바뀐 손그림 친구 ${changed.length}마리를 새 번호로 복사할 수 있어. 귤이와 방, 삭제한 기록은 옮기지 않아. 변경을 버리면 마지막으로 저장된 책을 열어.`
      : '이 창에만 남은 변경은 사라져. 마지막으로 저장된 책을 다시 열어도 될까?');
    const merge = button('merge-changes');
    merge.hidden = !plan;
    merge.onclick = async () => {
      if (!plan || !book?.origin || guest || pending || issue !== 'conflict' || merge.hidden ||
          merge.disabled || !confirm.open) return;
      const feedback = get('save-feedback');
      busy(true);
      feedback.textContent = '두 창의 친구를 확인하고 있어…';
      try {
        let problem: SaveIssue = null;
        const latest = await openPersistentBook(() => window.localStorage, () => window.indexedDB, v => { problem = v; });
        if (problem || latest.readOnly || !latest.origin) throw new Error('저장된 친구첩을 확인할 수 없어. 두 창 모두 그대로 뒀어.');
        // The second store is tied to the revision just read. A third tab can
        // still win the race, so accept only a committed transaction.
        const combined = applyMerge(plan, latest.initial, book.origin, latest.origin);
        if (combined !== latest.initial && !await latest.save(combined)) {
          throw new Error('합치지 못했어. 다른 창과 저장 공간을 확인하고 다시 해 봐.');
        }
        onCopied?.();
        reload();
      } catch (error) {
        feedback.textContent = error instanceof Error ? error.message : '합치지 못했어. 두 창 모두 그대로 뒀어.';
        busy(false);
        merge.focus({ preventScroll: true });
        feedback.scrollIntoView({ block:'nearest' });
      }
    };
    button('discard-changes').hidden = false;
    protectConfirmation(button('discard-changes'), opener);
    protectConfirmation(merge, opener);
    const keep = button('rescue-tale');
    keep.hidden = !stories.length;
    if (stories.length) get('save-detail').textContent += ' 바꾼 동화는 내 동화 책장에 따로 꽂을 수 있어.';
    keep.onclick = async () => {
      if (guest || pending || !stories.length || keep.hidden) return;
      busy(true);
      try {
        await archiveTales(stories);
        for (const member of stories) rescued.add(member.tale!);
        keepTales();
        if (storiesOnly) return reload();
        keep.hidden = true;
        get('save-feedback').textContent = '바꾼 동화는 책장에 꽂았어. 다른 변경은 아직 저장하지 않았어.';
      } catch {
        get('save-feedback').textContent = '동화를 보관하지 못했어. 저장 공간을 확인하고 다시 해 봐.';
      } finally {
        busy(false);
      }
    };
    button('discard-changes').onclick = () => {
      onCopied?.();
      reload();
    };
    button('rescue-changes').hidden = !canCopy;
    button('rescue-changes').onclick = async () => {
      if (!canCopy || guest || pending) return;
      busy(true);
      try {
        let problem: SaveIssue = null;
        const latest = await openPersistentBook(() => window.localStorage, () => window.indexedDB, v => { problem = v; });
        if (problem) throw new Error('저장된 책에 접근할 수 없어. 아직 복사하지 않았어.');
        const next = copyIntoFreeSlots(latest.initial, changed);
        if (!await latest.save(next)) throw new Error('책이 바뀌었거나 저장 공간이 부족해. 다시 해 봐.');
        onCopied?.();
        reload();
      } catch (error) {
        get('save-feedback').textContent = error instanceof Error ? error.message : '다시 해 봐.';
        busy(false);
      }
    };
    confirm.showModal();
  }
  reopen.onclick = event => offerCopy(working(), undefined, event);

  restore.onclick = () => {
    const slot = book?.removed?.();
    if (guest || !slot || pending || issue || !canSwitch() || document.querySelector('dialog[open]:not(#help)')) return;
    const full = working().friends.length > LIMIT;
    prompt('친구를 다시 데려올까?', full
      ? '친구첩이 꽉 찼어. 지금은 복원할 수 없어. 다른 친구를 지우면 보관한 친구가 바뀌어.'
      : `${friendName(slot.member)}의 그림, 춤, 돌봄과 모험을 빈자리에 되돌려 놓을게.`);
    get('save-portrait').innerHTML = portraitOf(slot.member, 'recently-removed');
    const yes = button('restore-confirm');
    yes.hidden = full;
    yes.onclick = async () => {
      if (guest || full || pending || issue) return;
      busy(true);
      const next = restoreFriend(working(), slot);
      const ok = await save(next, { restoring: true });
      busy(false);
      confirm.close();
      if (ok) {
        (get('help') as HTMLDialogElement).close();
        restored(next);
      }
    };
    confirm.showModal();
  };

  return {
    initial: committed, readOnly: !!book?.readOnly, save, report,
    previousDrawing: (member: Family['friends'][number]) => book?.previousDrawing?.(member),
    origin: (id: number) => book?.origin?.(id) ?? '',
    rescueEdits(candidate: Family, onCopied?: () => void) {
      if (issue === 'conflict') offerCopy(candidate, onCopied);
    },
    pendingSave: () => pending ? lastResult : undefined,
    last: () => lastResult,
    available: () => !pending && !issue && !guest,
    visit() {
      if (guest || issue || pending) return false;
      guest = true;
      window.removeEventListener('pagehide', keepTales);
      document.removeEventListener('visibilitychange', onHidden);
      hideDrafts?.();
      book = undefined;
      committed = fresh;
      prompt('', '');
      for (const id of ['restore-confirm', 'rescue-changes', 'rescue-tale', 'merge-changes', 'discard-changes']) {
        button(id).onclick = null;
      }
      report();
      return true;
    },
  };
}
