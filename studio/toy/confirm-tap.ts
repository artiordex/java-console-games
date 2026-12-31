// 한 번 더 누른 곳에 새로 뜬 확인 단추가 있어도 바로 지우지 않는다.
// 화면 좌표와 시간은 입력 처리에만 쓰고 친구 상태와 재생 기록에 넣지 않는다.
type Tap = { x: number; y: number; at: number };
const openings = new WeakMap<HTMLElement, Tap>();
const held = new WeakMap<HTMLElement, number>();

function repeated(scope: HTMLElement, event: MouseEvent, tap?: Tap) {
  const id = (event as PointerEvent).pointerId;
  const blocked = held.get(scope);
  if (event.type === 'pointerdown' || event.type === 'pointercancel') held.delete(scope);
  if (event.type === 'pointercancel') return false;
  // Keyboard and assistive activation do not specify pointer coordinates.
  if (event.type === 'click' && event.detail === 0) return false;
  // A second press may start inside the guard and be released after it expires.
  const release = event.type === 'click' && blocked !== undefined && (id === undefined || blocked === id);
  if (release) held.delete(scope);
  else if (!tap || performance.now() - tap.at >= 700 ||
      Math.hypot(event.clientX - tap.x, event.clientY - tap.y) >= 24) return false;
  if (event.type === 'pointerdown') held.set(scope, id);
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

function guard(event: MouseEvent) {
  const control = event.currentTarget as HTMLElement;
  repeated(control, event, openings.get(control));
}

// 지도, 친구첩, 동작 창을 닫는 터치도 다음 편집 화면의 단추와 겹칠 수 있다.
// 방금 누른 면이 달라졌을 때만 저장을 일으키는 두 번째 터치를 막는다.
export function protectPageEdits(book: HTMLDialogElement) {
  let previous: Tap | undefined;
  let source: WeakRef<Element> | undefined;
  const changes = '[data-motion],[data-place],[data-make=choose-look],[data-make=undo],' +
    '[data-make=new],[data-make=archive],[data-make=append],[data-make=fork],' +
    '[data-make=detach],[data-make=attach],[data-make=meet],[data-make=flip],' +
    '[data-make=solo],[data-make=replace-pair],[data-make=keep-pair]';
  function check(event: MouseEvent) {
    if (!book.open) return;
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    const page = button?.closest('.my-copy');
    const changed = page && book.contains(page) && button?.matches(changes) && source?.deref() !== page;
    if (repeated(book, event, changed ? previous : undefined)) return;
    if (event.type !== 'click') return;
    previous = button && event.detail ? { x: event.clientX, y: event.clientY, at: performance.now() } : undefined;
    source = page ? new WeakRef(page) : undefined;
  }
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  document.addEventListener('pointerdown', check, options);
  document.addEventListener('pointercancel', check, options);
  document.addEventListener('click', check, options);
  book.addEventListener('close', () => controller.abort(), { once: true });
}

/** Reused dialogs keep one set of listeners, with no reference to the opening DOM. */
export function protectConfirmation(button: HTMLElement, event?: MouseEvent): void {
  held.delete(button);
  if (!event || !event.detail) {
    openings.delete(button);
    return;
  }
  openings.set(button, { x: event.clientX, y: event.clientY, at: performance.now() });
  button.addEventListener('pointerdown', guard, true);
  button.addEventListener('pointercancel', guard, true);
  button.addEventListener('click', guard, true);
}
