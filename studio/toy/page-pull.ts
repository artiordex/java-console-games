export type PagePull = Readonly<{
  turn: 'stay' | 'back' | 'forward' | 'choose';
  fraction: number;
}>;

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('쪽을 넘기는 손짓을 확인해 주세요.');
}

/** Read a horizontal page pull without depending on frame time or input order. */
export function pullPage(
  width: number, dx: number, dy: number, hasParent: boolean, children: number,
): PagePull {
  requireValid(typeof width === 'number' && Number.isFinite(width) && width > 0);
  requireValid(typeof dx === 'number' && Number.isFinite(dx));
  requireValid(typeof dy === 'number' && Number.isFinite(dy));
  requireValid(typeof hasParent === 'boolean');
  requireValid(typeof children === 'number' && Number.isSafeInteger(children) && children >= 0 && children <= 2);

  const distance = Math.min(100, Math.max(48, width * 0.23));
  const horizontal = Math.abs(dx);
  if (!horizontal || horizontal < Math.abs(dy) * 1.5) {
    return Object.freeze({ turn: 'stay', fraction: 0 });
  }

  if (dx < 0) {
    if (!children) return Object.freeze({ turn: 'stay', fraction: 0 });
    const fraction = Math.min(1, horizontal / distance);
    const turn = horizontal >= distance ? children === 1 ? 'forward' : 'choose' : 'stay';
    return Object.freeze({ turn, fraction });
  }

  if (!hasParent) return Object.freeze({ turn: 'stay', fraction: 0 });
  const fraction = Math.min(1, horizontal / distance);
  return Object.freeze({ turn: horizontal >= distance ? 'back' : 'stay', fraction });
}
