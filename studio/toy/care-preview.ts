import { growth, readCare } from './family.js';
import type { Care } from './family.js';
import type { TaleLook } from './my-tale.js';

/** Show a safe copy of one possible care history and its matching story look. */
export function previewCare(history: readonly Care[]): Readonly<{
  care: readonly Care[];
  look: TaleLook;
  counts: Readonly<Record<Care, number>>;
  leaders: readonly Care[];
}> {
  const copy = readCare(history);
  const { stage, trait } = growth(copy);
  const counts: Record<Care, number> = { snack: 0, hug: 0, play: 0 };
  for (const kind of copy) counts[kind]++;
  const maximum = Math.max(counts.snack, counts.hug, counts.play);
  const leaders: Care[] = [];
  for (const kind of copy) {
    if (counts[kind] === maximum && !leaders.includes(kind)) leaders.push(kind);
  }

  return Object.freeze({
    care: Object.freeze(copy),
    look: stage === 0 ? 'baby' : stage === 1 ? 'bud' : trait!,
    counts: Object.freeze(counts),
    leaders: Object.freeze(leaders),
  });
}
