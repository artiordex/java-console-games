// 이 탭에 남은 동화는 주인 창의 선택으로만 책장에 복사한다.
import { icon } from './art.js';
import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack } from './dialog-focus.js';
import { friendName, portraitOf } from './growth.js';
import { archiveTales } from './tale-store.js';
import { openTaleShelf } from './tale-shelf.js';
import type { taleDrafts, TaleDraft } from './tale-draft.js';

type Store = ReturnType<typeof taleDrafts>;

export function mountTaleRecovery(store: Store) {
  const bar = document.getElementById('pending-tales')!;
  const review = document.getElementById('review-drafts') as HTMLButtonElement;
  // A failed save in a live editor already has its own retry controls. Only
  // offer manuscripts left over from the previous visit to this tab.
  let earlier = store.read();
  let active = true;
  const title = (draft: TaleDraft) => draft.hero.tale!.title.trim() || friendName(draft.hero) + '의 동화';
  function refresh() {
    bar.hidden = !earlier.length;
    bar.dataset.count = String(earlier.length);
    review.textContent = earlier.length ? `저장 못 한 동화 ${earlier.length}권 살펴보기` : '';
  }
  refresh();

  review.onclick = () => {
    if (!active || location.hash === '#visit' || !earlier.length || document.querySelector('dialog[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'journey tale-recovery';
    dialog.setAttribute('aria-labelledby', 'tale-recovery-title');
    dialog.innerHTML = `<div class="journey-bar">
      <strong id="tale-recovery-title">저장 못 한 동화</strong>
      <button data-do="close" type="button" aria-label="닫기">${icon('close')}</button>
    </div><section></section>`;
    const close = dialog.querySelector<HTMLButtonElement>('[data-do=close]')!;
    const body = dialog.querySelector('section')!;
    let choice: TaleDraft | undefined;
    let saving = false;
    function list(focus?: number) {
      choice = undefined;
      body.innerHTML = '<p>이 창에 남은 동화야. 닫기 전에 책장에 꽂아 둘까?</p>';
      for (const draft of earlier) {
        const item = document.createElement('button');
        item.type = 'button';
        item.dataset.draftId = String(draft.hero.id);
        item.innerHTML = `<span>${portraitOf(draft.hero, 'draft-' + draft.hero.id)}</span><b></b><small></small>`;
        item.querySelector('b')!.textContent = title(draft);
        item.querySelector('small')!.textContent = `${friendName(draft.hero)} · ${draft.hero.tale!.pages.length}쪽`;
        item.onclick = event => detail(draft, event);
        body.append(item);
      }
      const target = body.querySelector<HTMLButtonElement>(`[data-draft-id="${focus}"]`) ??
        body.querySelector<HTMLButtonElement>('button');
      target?.focus();
    }
    function detail(draft: TaleDraft, opener: MouseEvent) {
      choice = draft;
      body.innerHTML = `<h2></h2><p>그림과 이야기를 별도 책으로 보관해. 지금 친구첩은 그대로야.</p>
        <button data-draft="cancel" class="go">돌아가기</button>
        <button data-draft="archive">책장에 꽂기</button>
        <p role="alert"></p>`;
      body.querySelector('h2')!.textContent = title(draft);
      const cancel = body.querySelector<HTMLButtonElement>('[data-draft=cancel]')!;
      const save = body.querySelector<HTMLButtonElement>('[data-draft=archive]')!;
      const message = body.querySelector<HTMLElement>('[role=alert]')!;
      cancel.onclick = () => list(draft.hero.id);
      cancel.focus();
      protectConfirmation(save, opener);
      save.onclick = async () => {
        if (saving || choice !== draft || !dialog.open || !active || location.hash === '#visit') return;
        if (!store.matches(draft)) {
          message.textContent = '임시 동화가 달라졌어. 다시 열어 확인해 줘.';
          return;
        }
        saving = close.disabled = cancel.disabled = save.disabled = true;
        message.textContent = '책장에 꽂고 있어…';
        try {
          await archiveTales([draft.hero]);
        } catch {
          save.disabled = cancel.disabled = false;
          message.textContent = '책장에 꽂지 못했어. 이 창을 닫지 말고 다시 해 봐.';
          save.focus();
          return;
        } finally {
          saving = close.disabled = false;
        }
        const removed = store.release(draft);
        earlier = earlier.filter(other => other !== draft);
        choice = undefined;
        refresh();
        body.innerHTML = `<p role="status"></p><button data-draft="shelf" class="go">내 동화 책장</button>
          ${earlier.length ? '<button data-draft="more">다른 동화 살펴보기</button>' : ''}`;
        body.querySelector('p')!.textContent = removed ? '책장에 꽂았어! 빈 동화로 가면 다시 가져와 고칠 수 있어.' :
          '책장에 꽂았어. 이 창에 남은 임시본은 지우지 못했어.';
        const shelf = body.querySelector<HTMLButtonElement>('[data-draft=shelf]')!;
        shelf.onclick = () => { dialog.close(); openTaleShelf(); };
        shelf.focus();
        const more = body.querySelector<HTMLButtonElement>('[data-draft=more]');
        if (more) more.onclick = () => list();
      };
    }
    close.onclick = () => dialog.close();
    handleDialogBack(dialog, () => {
      if (saving) return;
      if (choice) list(choice.hero.id);
      else dialog.close();
    });
    dialog.onclose = () => {
      dialog.remove();
      if (!document.querySelector('dialog[open]')) {
        (bar.hidden ? document.getElementById('journey')! : review).focus({ preventScroll:true });
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    list();
  };
  return () => {
    active = false;
    earlier = [];
    review.onclick = null;
    refresh();
  };
}
