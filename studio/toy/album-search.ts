import { GROUP_SIZE, growth } from './family.js';
import type { Family, Member } from './family.js';
import { friendName } from './evolution.js';
import { emptyStory } from './my-tale.js';

export type FriendFilter = 'all' | 'growing' | 'grown' | 'tale' | 'trail';
export type FriendSearchResult = {
  readonly members: readonly Member[];
  readonly pages: number;
  readonly page: number;
  readonly count: number;
  readonly hasOrange: boolean;
  readonly first?: number;
};

function matchesFilter(member: Member, filter: FriendFilter): boolean {
  switch (filter) {
    case 'all': return true;
    case 'growing': return growth(member.care).stage < 2;
    case 'grown': return growth(member.care).stage === 2;
    case 'tale': return !!member.tale && !emptyStory(member.tale);
    case 'trail': return member.trail !== undefined;
  }
}

/** Find family members by the printed name or number without changing the family. */
export function findFriends(
  family: Family,
  query: string,
  filter: FriendFilter,
  mode: 'manage' | 'companion' | 'pattern',
  page: number,
): FriendSearchResult {
  if (typeof query !== 'string') throw new Error('친구 찾기 글을 확인해 주세요.');
  if (filter !== 'all' && filter !== 'growing' && filter !== 'grown' && filter !== 'tale' && filter !== 'trail') {
    throw new Error('친구 찾기 조건을 확인해 주세요.');
  }
  if (mode !== 'manage' && mode !== 'companion' && mode !== 'pattern') {
    throw new Error('친구 고르기 방법을 확인해 주세요.');
  }
  if (!Number.isSafeInteger(page) || page < 0) throw new Error('친구첩 쪽수를 확인해 주세요.');

  const text = query.normalize('NFC').trim().toLowerCase();
  const numeric = /^(\d+)\s*(번)?$/u.exec(text);
  const requested = numeric ? Number(numeric[1]) : undefined;
  const queryRank = (member: Member): number | undefined => {
    if (!text || member.id === requested) return 0;
    if (numeric?.[2]) return undefined;
    const name = friendName(member).normalize('NFC').toLowerCase();
    if (name === text) return 1;
    return name.includes(text) ? 2 : undefined;
  };

  const matches = family.friends.flatMap(member => {
    if ((mode === 'pattern' && member.id === 0) || !matchesFilter(member, filter)) return [];
    const rank = queryRank(member);
    return rank === undefined ? [] : [{ member, rank }];
  }).sort((left, right) => left.rank - right.rank || left.member.id - right.member.id)
    .map(item => item.member);
  const drawn = matches.filter(member => member.id !== 0);
  const orange = matches.find(member => member.id === 0);
  const pages = Math.max(1, Math.ceil(drawn.length / GROUP_SIZE));
  const selectedPage = Math.min(page, pages - 1);
  // Keep the numbers ordered, but never send a child to a final sheet that
  // contains only the (disabled) protagonist. Split the last six as 4 + 2.
  const balanceLast = mode === 'companion' && pages > 1 && drawn.length % GROUP_SIZE === 1 &&
    drawn.at(-1)?.id === family.active;
  const start = (index: number) => index * GROUP_SIZE - Number(balanceLast && index === pages - 1);
  const selected = drawn.slice(start(selectedPage), start(selectedPage + 1));
  const members = Object.freeze(selectedPage === 0 && orange ? [orange, ...selected] : selected);
  const eligible = (member: Member) => mode !== 'companion' || member.id !== family.active;
  const count = matches.reduce((total, member) => total + Number(eligible(member)), 0);
  // Typing the protagonist's number must not pick a different matching name.
  const blocked = selectedPage === 0 && mode === 'companion' && requested === family.active;
  const first = blocked ? undefined : members.find(eligible)?.id;

  return Object.freeze({
    members,
    pages,
    page: selectedPage,
    count,
    hasOrange: !!orange && eligible(orange),
    ...(first === undefined ? {} : { first }),
  });
}
