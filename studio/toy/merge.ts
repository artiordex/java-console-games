// 한 창에서 고친 친구 기억을 최신 친구첩에 안전하게 합친다.
import { encodeInk } from './ink-codec.js';
import { incompleteMember, validateFamily } from './family.js';
import type { Family, Member } from './family.js';

export type SlotOrigin = (id: number) => string | undefined;

export type MergePlan = Readonly<{
  ids: readonly number[];
  labels: readonly string[];
}>;

type MergeField = 'ink' | 'name' | 'dance' | 'care' | 'progress' | 'tale' | 'trail';
type PlannedMember = Readonly<{ id: number; fields: readonly MergeField[] }>;
type PlanData = Readonly<{
  base: Family;
  mine: Family;
  members: readonly PlannedMember[];
}>;

const plans = new WeakMap<MergePlan, PlanData>();
const fieldOrder: readonly MergeField[] = ['ink', 'name', 'dance', 'care', 'progress', 'tale', 'trail'];
const fieldLabels: Record<MergeField, string> = {
  ink: '그림', name: '이름', dance: '춤', care: '돌봄',
  progress: '모험 기록', tale: '동화', trail: '길',
};
const fieldObjects: Record<MergeField, string> = {
  ink: '그림을', name: '이름을', dance: '춤을', care: '돌봄을',
  progress: '모험 기록을', tale: '동화를', trail: '길을',
};

function memberAt(family: Family, id: number): Member | undefined {
  return family.friends.find(member => member.id === id);
}

function sameValue(field: MergeField, left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left === undefined || right === undefined) return false;
  if (field === 'ink') {
    try {
      return encodeInk(left as Member['ink']) === encodeInk(right as Member['ink']);
    } catch {
      return false;
    }
  }
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function fieldValue(member: Member, field: MergeField): unknown {
  return member[field];
}

function friendlyName(id: number): string {
  return id === 0 ? '귤이' : id + '번 친구';
}

/** 계획할 수 있는 변경은 기존 친구의 개별 기억에 한정한다. */
export function planMerge(baseInput: Family, mineInput: Family): MergePlan | null {
  try {
    const base = validateFamily(baseInput);
    const mine = validateFamily(mineInput);
    if (base.room !== mine.room || base.friends.length !== mine.friends.length) return null;
    if (base.friends.some((member, index) => member.id !== mine.friends[index]?.id)) return null;

    const members: PlannedMember[] = [];
    const labels: string[] = [];
    for (let index = 0; index < base.friends.length; index++) {
      const before = base.friends[index]!;
      const local = mine.friends[index]!;
      if (before.position.x !== local.position.x || before.position.y !== local.position.y) return null;
      const fields = fieldOrder.filter(field => !sameValue(field, fieldValue(before, field), fieldValue(local, field)));
      if (!fields.length) continue;
      if (incompleteMember(before) || incompleteMember(local)) return null;
      members.push(Object.freeze({ id: before.id, fields: Object.freeze(fields) }));
      for (const field of fields) labels.push(friendlyName(before.id) + '의 ' + fieldLabels[field]);
    }
    if (!members.length) return null;

    const ids = Object.freeze(members.map(member => member.id));
    const plan: MergePlan = Object.freeze({ ids, labels: Object.freeze(labels) });
    plans.set(plan, Object.freeze({ base, mine, members: Object.freeze(members) }));
    return plan;
  } catch {
    return null;
  }
}

function invalidMerge(message: string): never {
  throw new Error(message);
}

function assignField(member: Member, field: MergeField, source: Member): Member {
  const next = { ...member };
  switch (field) {
    case 'ink':
      next.ink = source.ink;
      break;
    case 'name':
      if (source.name === undefined) delete next.name;
      else next.name = source.name;
      break;
    case 'dance':
      next.dance = source.dance;
      break;
    case 'care':
      next.care = source.care;
      break;
    case 'progress':
      if (source.progress === undefined) delete next.progress;
      else next.progress = source.progress;
      break;
    case 'tale':
      if (source.tale === undefined) delete next.tale;
      else next.tale = source.tale;
      break;
    case 'trail':
      if (source.trail === undefined) delete next.trail;
      else next.trail = source.trail;
      break;
  }
  return next;
}

/**
 * Apply every planned field or none. Latest positions, room, selection and
 * unrelated friends come from the latest family and remain untouched.
 */
export function applyMerge(
  plan: MergePlan, latestInput: Family, beforeOrigin: SlotOrigin, latestOrigin: SlotOrigin,
): Family {
  const data = plan && typeof plan === 'object' ? plans.get(plan) : undefined;
  if (!data) return invalidMerge('이 변경 계획을 확인할 수 없어. 친구첩을 다시 열고 다시 골라 줘.');

  let latest: Family;
  try {
    latest = validateFamily(latestInput);
  } catch {
    return invalidMerge('최신 친구첩을 확인하지 못했어. 원래 기억은 그대로야. 다시 열어 줘.');
  }

  const updates = new Map<number, Member>();
  for (const planned of data.members) {
    const before = memberAt(data.base, planned.id);
    const mine = memberAt(data.mine, planned.id);
    const current = memberAt(latest, planned.id);
    if (!before || !mine || !current || incompleteMember(current)) {
      return invalidMerge('친구 자리가 바뀌었어. 최신 친구첩을 열어 다시 확인해 줘.');
    }

    let oldOrigin: string | undefined;
    let currentOrigin: string | undefined;
    try {
      oldOrigin = beforeOrigin(planned.id);
      currentOrigin = latestOrigin(planned.id);
    } catch {
      return invalidMerge('친구 번호를 확인하지 못했어. 최신 친구첩을 다시 열어 줘.');
    }
    if (typeof oldOrigin !== 'string' || typeof currentOrigin !== 'string') {
      return invalidMerge('친구 번호를 확인하지 못했어. 최신 친구첩을 다시 열어 줘.');
    }
    if (oldOrigin !== currentOrigin) {
      return invalidMerge('친구 번호가 다른 친구에게 쓰였어. 최신 친구첩을 다시 열어 줘.');
    }

    const beforeInk = fieldValue(before, 'ink');
    const mineInk = fieldValue(mine, 'ink');
    const currentInk = fieldValue(current, 'ink');
    if (!sameValue('ink', currentInk, beforeInk) && !sameValue('ink', currentInk, mineInk)) {
      return invalidMerge('그림이 다른 창에서 바뀌었어. 두 그림을 살펴보고 다시 골라 줘.');
    }

    let merged = current;
    let changed = false;
    for (const field of planned.fields) {
      const oldValue = fieldValue(before, field);
      const localValue = fieldValue(mine, field);
      const currentValue = fieldValue(current, field);
      if (sameValue(field, currentValue, localValue)) continue;
      if (!sameValue(field, currentValue, oldValue)) {
        return invalidMerge('두 창에서 ' + friendlyName(planned.id) + '의 ' + fieldObjects[field] +
          ' 다르게 고쳤어. 최신 내용을 확인하고 다시 골라 줘.');
      }
      merged = assignField(merged, field, mine);
      changed = true;
    }
    if (changed) updates.set(planned.id, merged);
  }

  if (!updates.size) return latest;
  try {
    return validateFamily({
      version: 2,
      room: latest.room,
      active: latest.active,
      friends: latest.friends.map(member => updates.get(member.id) ?? member),
    });
  } catch {
    return invalidMerge('바뀐 기억을 안전하게 합치지 못했어. 원래 친구첩은 그대로야.');
  }
}
