// 대화상자를 연 뒤 회전하거나 키보드를 접으면 원래 단추가 화면 밖으로 밀릴 수 있다.
function reveal(control: HTMLElement) {
  const nearest: ScrollIntoViewOptions = { block: 'nearest', inline: 'nearest', behavior: 'instant' };
  // Keep both paths together after rotation. A long sign can take more
  // than one screen, in which case the active path has priority.
  if (control.matches('.my-way')) control.closest('.my-ways')?.scrollIntoView(nearest);
  control.scrollIntoView(nearest);
}

export function returnFocus(control?: HTMLElement | null): void {
  if (!control?.isConnected) return;
  control.focus({ preventScroll: true });
  if (document.activeElement === control) reveal(control);
}

// close 도착 전에 다음 입력 칸이나 단추를 이미 골랐다면 그대로 둔다.
export function restoreDialogFocus(control?: HTMLElement | null): void {
  const active = document.activeElement;
  if (!active || active === document.body || active === control) returnFocus(control);
}

const backActions = new WeakMap<HTMLDialogElement, () => void>();

function onEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  // Tabbing past the last enabled button can temporarily leave focus on
  // body. The top modal covers the viewport, even over another open book.
  const target = event.target === document.body ? document.elementFromPoint(0, 0) : event.target;
  const active = target instanceof Element && target.closest<HTMLDialogElement>('dialog[open]');
  const back = active && backActions.get(active);
  if (!back) return;
  event.preventDefault();
  if (!event.repeat) back();
}

// Browsers can make a third native cancel event non-cancelable. Intercept
// Escape before that default action, while retaining the mobile Back path.
export function handleDialogBack(dialog: HTMLDialogElement, back: () => void): void {
  backActions.set(dialog, back);
  document.addEventListener('keydown', onEscape);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    back();
  });
}

// Keep the keyboard's next choice visible when a reader rotates the book.
// A speech bubble or a late save warning can also move a focused text field.
export function watchBookFocus(dialog: HTMLDialogElement, ...areas: HTMLElement[]): void {
  const controls = [
    'input', '.my-way', '.my-storage button', '[data-do=read-shelf]', '[data-review-step]',
    '.trail-review button', '.tale-shelf button', '.tale-fork button', '.care-preview button',
    '[data-do=try-care]', '[data-make=try-care]',
  ].join(', ');
  const observer = new ResizeObserver(() => {
    const active = document.activeElement;
    if (dialog.open && active instanceof HTMLElement && dialog.contains(active) && active.matches(controls)) {
      reveal(active);
    }
  });
  for (const area of areas) observer.observe(area);
  dialog.addEventListener('close', () => observer.disconnect(), { once: true });
}
