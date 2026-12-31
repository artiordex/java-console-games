// A page turn starts only on a paper surface or its folded page-ear controls.
import { pullPage } from './page-pull.js';

type Turn = 'back' | 'forward' | 'choose';
type Drag = {
  pointerId: number;
  capture: HTMLElement;
  ear?: HTMLButtonElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  turn: 'stay' | Turn;
  fraction: number;
  cleanup: () => void;
};

type Binding = {
  picture: HTMLElement;
  dispose: () => void;
  cancel: () => void;
};

const bindings = new WeakMap<HTMLElement, Binding>();
let activeBinding: Binding | undefined;
type EarGuard = { arm(pointerId: number): void };
const earGuards = new WeakMap<HTMLButtonElement, EarGuard>();

function guardEarClick(ear: HTMLButtonElement): EarGuard {
  const known = earGuards.get(ear);
  if (known) return known;
  let canceledPointer: number | undefined;
  ear.addEventListener('pointerdown', event => {
    if (event.pointerId === canceledPointer) canceledPointer = undefined;
  }, true);
  ear.addEventListener('click', event => {
    if (event.detail === 0 || canceledPointer === undefined) return;
    const pointerId = (event as PointerEvent).pointerId;
    if (Number.isInteger(pointerId) && pointerId >= 0 && pointerId !== canceledPointer) return;
    canceledPointer = undefined;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  const guard: EarGuard = { arm: pointerId => { canceledPointer = pointerId; } };
  earGuards.set(ear, guard);
  return guard;
}

function clearPull(picture: HTMLElement): void {
  delete picture.dataset.pull;
  picture.style.removeProperty('--pull');
}

function earTurn(dx: number, hasParent: boolean, children: number): Turn | undefined {
  if (dx < 0) {
    if (children > 1) return 'choose';
    if (children === 1) return 'forward';
  } else if (dx > 0 && hasParent) return 'back';
  return undefined;
}

function interactionAt(
  picture: HTMLElement,
  target: EventTarget | null,
): { capture: HTMLElement; ear?: HTMLButtonElement } | undefined {
  if (!(target instanceof Element) || !picture.contains(target)) return undefined;
  const ear = target.closest<HTMLButtonElement>('button.page-ear');
  if (ear && picture.contains(ear) && !ear.disabled) return { capture: ear, ear };
  if (target.closest('button,a[href],input,select,textarea,[role="button"],[contenteditable="true"],.my-bubble')) {
    return undefined;
  }
  return { capture: picture };
}

/** Bind one freshly rendered picture. A later bind replaces this element's old listeners. */
export function bindPageGesture(
  picture: HTMLElement,
  hasParent: boolean,
  children: number,
  onTurn: (direction: Turn) => void,
): void {
  if (!picture.isConnected) return;
  if (activeBinding && activeBinding.picture !== picture) activeBinding.cancel();
  bindings.get(picture)?.dispose();

  let drag: Drag | undefined;
  let disposed = false;

  function cancelDrag(suppressOnRelease = true): void {
    const active = drag;
    if (!active) return;
    drag = undefined;
    if (suppressOnRelease && active.ear) guardEarClick(active.ear).arm(active.pointerId);
    active.cleanup();
    clearPull(picture);
    try {
      if (active.capture.hasPointerCapture(active.pointerId)) active.capture.releasePointerCapture(active.pointerId);
    } catch {
      // The pointer can be canceled by the browser while a page is being replaced.
    }
    if (activeBinding?.picture === picture) activeBinding = undefined;
  }

  function start(event: PointerEvent): void {
    if (disposed || !picture.isConnected || drag) return;
    if (!event.isPrimary || (event.pointerType !== 'mouse' && event.pointerType !== 'touch' && event.pointerType !== 'pen') ||
        (event.pointerType === 'mouse' && event.button !== 0)) return;
    const surface = interactionAt(picture, event.target);
    if (!surface) return;
    const rect = picture.getBoundingClientRect();
    if (rect.width <= 0) return;
    const capture = surface.capture;
    try {
      capture.setPointerCapture(event.pointerId);
    } catch {
      return;
    }

    let observer: MutationObserver | undefined;
    const extraPointer = (other: PointerEvent) => {
      if (other.pointerId !== event.pointerId) cancelDrag();
    };
    const blur = () => cancelDrag();
    const resize = () => cancelDrag();
    const visibility = () => {
      if (document.visibilityState !== 'visible') cancelDrag();
    };
    const cleanup = () => {
      document.removeEventListener('pointerdown', extraPointer, true);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      observer?.disconnect();
    };
    const state: Drag = {
      pointerId: event.pointerId,
      capture,
      ...(surface.ear ? { ear: surface.ear } : {}),
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      turn: 'stay',
      fraction: 0,
      cleanup,
    };
    drag = state;
    activeBinding = binding;
    document.addEventListener('pointerdown', extraPointer, true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    observer = new MutationObserver(() => {
      if (!picture.isConnected) cancelDrag();
    });
    const root = picture.closest('#journey-panel') ?? picture.parentElement ?? picture;
    observer.observe(root, { childList: true, subtree: true });
  }

  function move(event: PointerEvent): void {
    const state = drag;
    if (!state || state.pointerId !== event.pointerId) return;
    state.x = event.clientX;
    state.y = event.clientY;
    const dx = state.x - state.startX;
    const dy = state.y - state.startY;
    if (Math.hypot(dx, dy) >= 10) state.moved = true;
    let result: ReturnType<typeof pullPage>;
    try {
      result = pullPage(picture.getBoundingClientRect().width, dx, dy, hasParent, children);
    } catch {
      cancelDrag();
      return;
    }
    state.turn = result.turn;
    state.fraction = Math.max(0, Math.min(1, result.fraction));
    if (state.fraction === 0) {
      clearPull(picture);
      return;
    }
    const marker = result.turn === 'stay' ? earTurn(dx, hasParent, children) : result.turn;
    if (!marker) {
      clearPull(picture);
      return;
    }
    picture.dataset.pull = marker;
    picture.style.setProperty('--pull', String(state.fraction));
  }

  function end(event: PointerEvent): void {
    const state = drag;
    if (!state || state.pointerId !== event.pointerId) return;
    // pointerup can carry the last position without a separate pointermove.
    move(event);
    if (drag !== state) return;
    const turn = state.turn;
    const shouldTurn = picture.isConnected && state.fraction > 0 && turn !== 'stay';
    const moved = state.moved;
    cancelDrag(false);
    if (moved && state.ear) guardEarClick(state.ear).arm(state.pointerId);
    if (shouldTurn) onTurn(turn);
  }

  function pointerCanceled(event: PointerEvent): void {
    if (drag?.pointerId === event.pointerId) cancelDrag();
  }

  const lostCapture = (event: PointerEvent) => {
    if (drag?.pointerId === event.pointerId) cancelDrag();
  };
  picture.addEventListener('pointerdown', start);
  picture.addEventListener('pointermove', move);
  picture.addEventListener('pointerup', end);
  picture.addEventListener('pointercancel', pointerCanceled);
  picture.addEventListener('lostpointercapture', lostCapture);

  const binding: Binding = {
    picture,
    cancel: cancelDrag,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelDrag();
      picture.removeEventListener('pointerdown', start);
      picture.removeEventListener('pointermove', move);
      picture.removeEventListener('pointerup', end);
      picture.removeEventListener('pointercancel', pointerCanceled);
      picture.removeEventListener('lostpointercapture', lostCapture);
      if (bindings.get(picture) === binding) bindings.delete(picture);
    },
  };
  bindings.set(picture, binding);
}
