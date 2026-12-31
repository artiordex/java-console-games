// 파일명: explorer-book.ts
// 경로: studio/book/explorer-book.ts
// 목적: 바닷가에서 만난 친구에 따라 등대에서 별을 돌려보내는 방법이 달라지는 동화임
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import { replay } from '../gamebook.js';
import { checked } from './model.js';

// 혼자 서재에 왔을 때는 원래 세 권과 사용자의 원고만 보이도록 따로 둠
export const starTrip = checked({
  title: '별을 하늘로!', genre: '그림 모험', author: '루두스', images: {},
  book: {
    id: 'star-trip', version: '1', start: 1,
    pages: [
      {
        page: 1, scene: 'lagoon', title: '모래밭에 별이 퐁!',
        paragraphs: ['“나를 하늘에 데려다줄래?”'],
        choices: [
          { label: '고래 부르기', to: 2 },
          { label: '구름 부르기', to: 3 },
        ],
      },
      {
        page: 2, scene: 'whale', title: '고래가 푸우!',
        paragraphs: ['“내 물방울은 하늘까지 떠올라!”'],
        choices: [{ label: '물방울 받기', to: 4, set: '물방울' }],
      },
      {
        page: 3, scene: 'cloud', title: '구름이 후우!',
        paragraphs: ['“내 연은 바람을 타고 멀리 날아!”'],
        choices: [{ label: '연 받기', to: 4, set: '연' }],
      },
      {
        page: 4, scene: 'beacon', title: '등대에 도착!',
        paragraphs: ['별을 어떻게 띄울까?'],
        choices: [
          { label: '물방울에 태워', to: 5, requires: '물방울' },
          { label: '연에 태워', to: 6, requires: '연' },
          { label: '등대 불 켜기', to: 7 },
        ],
      },
      {
        page: 5, scene: 'stars', title: '톡톡, 별방울!',
        paragraphs: ['물방울이 터진 자리마다 별이 반짝!'],
        choices: [], ending: '물방울별',
      },
      {
        page: 6, scene: 'stars', title: '살랑살랑 꼬리별!',
        paragraphs: ['연을 탄 별이 긴 꼬리를 그렸어!'],
        choices: [], ending: '꼬리별',
      },
      {
        page: 7, scene: 'beacon', title: '반짝, 빛의 계단!',
        paragraphs: ['별이 불빛을 따라 한 칸씩 올라갔어!'],
        choices: [], ending: '등대별',
      },
    ],
  },
});

/** 같은 등대별을 만나도 처음 누구를 불렀는지 구별하도록 실제로 고른 길을 남김 */
export function starOutcome(route: readonly number[]) {
  const { page, flags, path } = replay(starTrip.book, route);
  if (!page.ending) return;
  const gift = flags[0]!;
  return Object.freeze({
    helper: gift === '물방울' ? '고래' : '구름',
    used: page.scene === 'beacon' ? '등대' : gift,
    ending: page.ending,
    route: Object.freeze(path.slice(1)),
  });
}
