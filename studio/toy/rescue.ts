// 이미 저장된 친구를 덮어쓰지 않는, 명시적 복구와 빌려주기.
import { change, createFamily, LIMIT, validateFamily } from './family.js';
import type { Family, Member } from './family.js';
import type { RemovedFriend } from './persistence.js';
import { ROOM_WIDTH } from './model.js';
import type { Room } from './model.js';

/** 한 친구의 놀이용 사본만 노출한다. 이름, 다른 친구와 모험 기록은 넘기지 않는다. */
export function visitingFamily(source: Family, shared?: 'tale' | 'trail'): Family {
  const active = source.friends.find(f => f.id === source.active)!;
  return playCopy(active, source.room, shared);
}

// An archived actor may no longer have a slot. Never look up a different
// friend who happens to use that number now, or borrow the owner's room.
export function visitingTale(hero: Member): Family {
  if (!hero.tale) throw new Error('빌려줄 동화가 없어요.');
  return playCopy(hero, 'bedroom', 'tale');
}

function playCopy(active: Member, room: Room, shared?: 'tale' | 'trail'): Family {
  const fresh = createFamily();
  const copy: Member = {
    id: active.id ? 1 : 0, position: fresh.friends[0]!.position,
    ink: active.ink, dance: active.dance, care: active.care,
    ...(shared === 'tale' && active.tale ? { tale: active.tale } : {}),
    ...(shared === 'trail' && active.trail ? { trail: active.trail } : {}),
  };
  return validateFamily({
    ...fresh, active: copy.id, room, friends: copy.id ? [fresh.friends[0], copy] : [copy],
  });
}

/** 빈자리가 있으면 원래 번호를 우선 사용하고 나머지 친구의 위치는 그대로 둔다. */
export function restoreFriend(family: Family, slot: RemovedFriend): Family {
  const { member } = slot;
  if (!member.id || family.friends.length > LIMIT) throw new Error('친구가 들어올 빈자리가 필요해.');
  let restored = member;
  if (family.friends.some(friend => friend.id === member.id)) {
    const candidate = change(family, { type: 'add', ink: member.ink });
    const added = candidate.friends.find(m => m.id === candidate.active)!;
    restored = { ...member, id: added.id, position: added.position };
  } else if (slot.room !== family.room) {
    restored = { ...member, position: { x: ROOM_WIDTH - member.position.x, y: member.position.y } };
  }
  return validateFamily({ ...family, active: restored.id, friends: [...family.friends, restored] });
}

// Only the child's actual creative edits should make extra copies. Room
// turns, selection and deletion in an old tab must never overwrite the new one.
export function changedDrawings(base: Family, working: Family): Member[] {
  const before = new Map(base.friends.map(member => [member.id, member]));
  return working.friends.filter(member => {
    const old = before.get(member.id);
    return member.id > 0 && (!old || old.ink !== member.ink || old.name !== member.name ||
      old.dance !== member.dance || old.care !== member.care || old.progress !== member.progress ||
      old.tale !== member.tale || old.trail !== member.trail);
  });
}

export function copyIntoFreeSlots(latest: Family, changed: readonly Member[]): Family {
  if (!changed.length || latest.friends.length + changed.length > LIMIT + 1) {
    throw new Error('빈자리가 모자라서 복사하지 않았어. 두 창의 그림은 그대로야.');
  }
  let result = latest;
  for (const member of changed) {
    if (!member.id) throw new Error('손그림 친구만 복사할 수 있어.');
    const candidate = change(result, { type: 'add', ink: member.ink });
    const added = candidate.friends.find(m => m.id === candidate.active)!;
    result = validateFamily({
      ...result, active: added.id,
      friends: [...result.friends, { ...member, id: added.id, position: added.position }],
    });
  }
  return result;
}
