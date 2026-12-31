// 동화 그림을 누를 때 차례로 보여 줄 동작을 여섯 칸까지 고른다.
import type { Member } from './family.js';
import { restoreDialogFocus } from './dialog-focus.js';
import { friendName, portraitOf } from './growth.js';
import { motions, TAP_LIMIT, tapStep } from './my-tale.js';
import type { Motion, TalePage } from './my-tale.js';
import { performMotion } from './tale-motion.js';

const choices: readonly Motion[] = ['hop', 'spin', 'dance', 'rest'];
let nextEditorId = 0;

const art: Record<Motion, string> = {
  hop: '<path d="M11 39q5-15 15-16 10 1 16 16" fill="#ffcf65"/><circle cx="26" cy="17" r="8" fill="#f4a36b"/><path d="M7 15l7 2m30-2-7 2M8 48l8-4m28 4-8-4" stroke="#579979" stroke-width="3"/>',
  spin: '<path d="M13 23a15 15 0 1 1-2 13M8 20l5 3 5-5" stroke="#608dbe" stroke-width="4"/><circle cx="27" cy="30" r="5" fill="#f3a25e"/>',
  dance: '<path d="M25 42V15l19-5v26" stroke="#d96463" stroke-width="4"/><ellipse cx="19" cy="43" rx="7" ry="5" fill="#e87461"/><ellipse cx="38" cy="37" rx="7" ry="5" fill="#e87461"/><path d="M8 15v8m-4-4h8M43 48v7m-4-3h8" stroke="#d5a03f" stroke-width="3"/>',
  rest: '<path d="M13 35q5-12 13 0 8-12 14 0" stroke="#7b78a5" stroke-width="4"/><path d="M11 16h13l-13 9h14M33 13h12l-12 8h13" stroke="#ddae4e" stroke-width="3"/>',
};

/** A small, language-independent picture for each story motion. */
export function motionIcon(motion: Motion): string {
  return `<svg class="tap-motion-icon" viewBox="0 0 52 52" fill="none" stroke="#654635" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${art[motion]}</svg>`;
}

export function openTapEditor(
  page: TalePage,
  hero: Member,
  opener: HTMLButtonElement,
  onSave: (taps: readonly Motion[] | undefined) => void,
): void {
  if (document.querySelector('dialog.tap-editor[open]')) return;
  const id = ++nextEditorId;
  const dialog = document.createElement('dialog');
  dialog.className = 'tap-editor';
  const titleId = `tap-editor-title-${id}`;
  dialog.setAttribute('aria-labelledby', titleId);
  dialog.innerHTML = `
    <header class="tap-editor-head">
      <h2 id="${titleId}"></h2>
      <button type="button" data-tap="close" aria-label="동작 순서 닫기">닫기</button>
    </header>
    <ol class="tap-editor-sequence" data-tap-sequence aria-label="동작 순서"></ol>
    <p class="tap-editor-status" data-tap-status role="status" aria-live="polite"></p>
    <div class="tap-editor-motions" role="group" aria-label="동작 한 칸 고르기">
      ${choices.map(motion => `<button type="button" data-tap="${motion}" aria-label="${motions[motion]} 동작 한 칸 추가">${motionIcon(motion)}<span>${motions[motion]}</span></button>`).join('')}
    </div>
    <button type="button" class="tap-editor-actor" data-tap="actor"><span></span></button>
    <footer class="tap-editor-actions">
      <button type="button" data-tap="undo">한 칸 지우기</button>
      <button type="button" data-tap="repeat">두 칸 반복</button>
      <button type="button" data-tap="clear">모두 지우기</button>
      <button type="button" data-tap="try">한 칸씩 보기</button>
      <button type="button" class="go" data-tap="save">저장</button>
    </footer>`;

  const heading = dialog.querySelector<HTMLHeadingElement>(`#${titleId}`)!;
  const sequence = dialog.querySelector<HTMLOListElement>('[data-tap-sequence]')!;
  const status = dialog.querySelector<HTMLElement>('[data-tap-status]')!;
  const actor = dialog.querySelector<HTMLButtonElement>('[data-tap=actor]')!;
  actor.querySelector('span')!.innerHTML = portraitOf(hero, `tap-editor-${id}`, page.look);
  const button = (action: string) => dialog.querySelector<HTMLButtonElement>(`[data-tap="${action}"]`)!;
  const returnRoot = document.querySelector<HTMLElement>('#journey-panel');
  const draft: Motion[] = [...(page.taps ?? [])];
  let previewing = false;
  let previewIndex = 0;
  let previewCurrent = -1;
  let saved = false;

  heading.textContent = `${friendName(hero)}의 동작 순서`;

  function stopPreview(): void {
    previewing = false;
    previewIndex = 0;
    previewCurrent = -1;
  }

  function render(message?: string): void {
    sequence.replaceChildren();
    for (let index = 0; index < TAP_LIMIT; index++) {
      const slot = document.createElement('li');
      slot.dataset.tapIndex = String(index);
      const motion = draft[index];
      if (motion) {
        slot.dataset.motion = motion;
        slot.setAttribute('aria-label', `${index + 1}칸, ${motions[motion]}`);
        slot.innerHTML = `${motionIcon(motion)}<span>${motions[motion]}</span>`;
      } else {
        slot.setAttribute('aria-label', `${index + 1}칸, 비었어`);
      }
      if (previewing && previewCurrent === index) {
        slot.setAttribute('aria-current', 'step');
      }
      sequence.append(slot);
    }
    sequence.setAttribute('aria-label', `동작 순서, ${draft.length} / ${TAP_LIMIT}칸`);
    button('undo').disabled = draft.length === 0;
    button('repeat').disabled = draft.length < 2 || draft.length > TAP_LIMIT - 2;
    button('clear').disabled = draft.length === 0;
    button('try').disabled = draft.length === 0;
    actor.disabled = draft.length === 0;
    for (const motion of choices) button(motion).disabled = draft.length >= TAP_LIMIT;
    actor.setAttribute('aria-label', draft.length
      ? `${friendName(hero)} 그림, 다음 동작 ${previewIndex + 1} / ${draft.length}칸 보기`
      : '동작을 담으면 그림을 눌러 미리볼 수 있어');
    if (message !== undefined) status.textContent = message;
    else if (!draft.length) status.textContent = `동작을 골라 봐. 그림을 누를 때마다 한 동작씩 보여줘. ${TAP_LIMIT}칸까지 담을 수 있어.`;
    else status.textContent = `${draft.length} / ${TAP_LIMIT}칸 · 그림이나 ‘한 칸씩 보기’를 누르면 다음 동작을 보여줘.`;
  }

  function focusAvailable(preferred: string): void {
    const target = button(preferred);
    if (!target.disabled) target.focus({ preventScroll: true });
    else if (!button('undo').disabled) button('undo').focus({ preventScroll: true });
    else if (!button('hop').disabled) button('hop').focus({ preventScroll: true });
    else button('save').focus({ preventScroll: true });
  }

  function changeDraft(update: () => void, message: string): void {
    stopPreview();
    update();
    render(message);
  }

  for (const motion of choices) {
    button(motion).onclick = () => {
      if (draft.length >= TAP_LIMIT) return;
      changeDraft(() => draft.push(motion), `${motions[motion]} 동작을 ${draft.length + 1}칸에 담았어.`);
      focusAvailable(motion);
    };
  }
  button('undo').onclick = () => {
    if (!draft.length) return;
    changeDraft(() => { draft.pop(); }, '끝 동작을 지웠어.');
    focusAvailable('undo');
  };
  button('repeat').onclick = () => {
    if (draft.length < 2 || draft.length > TAP_LIMIT - 2) return;
    changeDraft(() => draft.push(...draft.slice(-2)), '끝 두 동작을 한 번 더 담았어.');
    focusAvailable('repeat');
  };
  button('clear').onclick = () => {
    if (!draft.length) return;
    changeDraft(() => { draft.length = 0; }, '동작을 모두 비웠어.');
    focusAvailable('clear');
  };
  function playNext(): void {
    if (!draft.length) return;
    previewing = true;
    const selectedPage: TalePage = { ...page, taps: Object.freeze([...draft]) };
    const step = tapStep(selectedPage, previewIndex);
    previewCurrent = step.index;
    previewIndex = (step.index + 1) % step.length;
    performMotion(actor.querySelector('span')!, hero, step.motion);
    render(`${step.index + 1} / ${step.length}칸 · ${motions[step.motion]}`);
  }
  button('try').onclick = playNext;
  actor.onclick = playNext;
  button('close').onclick = () => dialog.close();
  button('save').onclick = () => {
    if (saved) return;
    const value = draft.length ? Object.freeze([...draft]) : undefined;
    try {
      saved = true;
      onSave(value);
      dialog.close('save');
    } catch {
      saved = false;
      status.textContent = '저장하지 못했어. 순서는 그대로야. 다시 해 볼까?';
      button('save').focus({ preventScroll: true });
    }
  };
  dialog.onclose = () => {
    dialog.remove();
    if (opener.isConnected) return restoreDialogFocus(opener);
    const target = returnRoot?.querySelector<HTMLButtonElement>('[data-make="taps"]') ?? returnRoot;
    restoreDialogFocus(target);
  };

  render();
  document.body.append(dialog);
  dialog.showModal();
  button(draft.length < TAP_LIMIT ? choices[0]! : 'undo').focus({ preventScroll: true });
}
