// 파일명: field-notes.ts
// 경로: studio/toy/field-notes.ts
// 목적: 친구와 직접 확인한 발견을 그림 수첩과 고칠 수 있는 새 동화로 이어 줌
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import type { Destination, Discovery } from '../explorer.js';
import { readTale } from './my-tale.js';
import type { Place, Motion } from './my-tale.js';

type End = readonly [string, Place, Motion, string];
type Note = Readonly<{
  at: Destination | 'jump'; title: string; prompt: string; found: string;
  first: readonly [Place, Motion, string]; ways: readonly [End, End];
}>;

export const notes: Record<Discovery, Note> = {
  book: {
    at: 'book', title: '별 하나의 여행', prompt: '게임북 속에서 길을 골라 끝까지 가 볼까?',
    found: '내가 고른 길 끝에 이야기가 생겼어. 다른 길로 가면 어떻게 될까?',
    first: ['moon', 'hop', '물 위에 떨어진 별이 내 발을 간질였어. 별을 어디에 데려다줄까?'],
    ways: [['하늘로', 'sky', 'spin', '구름을 돌돌 말아 별의 이불을 만들었어.'],
      ['우리 집으로', 'home', 'dance', '창가에 별이 걸리자 우리 집이 등대가 됐어!']],
  },
  rotor: {
    at: 'kit', title: '빙글빙글 편지', prompt: '헬리콥터를 날리고 날개를 반대로 접어 봐.',
    found: '종이 날개를 반대로 접으니 도는 쪽도 달라졌어!',
    first: ['dawn', 'spin', '빙글빙글 날아온 편지야. 누가 보냈을까?'],
    ways: [['바람을 따라', 'sky', 'dance', '구름이 보냈구나. 같이 춤을 추자는 초대장이었어.'],
      ['물길을 따라', 'leaf', 'hop', '물고기가 보냈구나. 나는 편지를 접어 배를 만들었어.']],
  },
  circuit: {
    at: 'kit', title: '잠이 깬 별등', prompt: '과학 숲에서 전기가 지나는 길을 이어 불을 켜 봐.',
    found: '길이 이어지자 별등이 켜졌어. 스위치를 열면 어떻게 될까?',
    first: ['home', 'rest', '딸깍! 별등이 켜지더니 벽에 문이 두 개 생겼어.'],
    ways: [['풀잎 문', 'meadow', 'dance', '문 너머에선 반딧불이들이 불빛으로 인사를 했어.'],
      ['달빛 문', 'moon', 'spin', '내가 빙글 돌 때마다 연못에 불이 하나씩 켜졌어.']],
  },
  english: {
    at: 'learn', title: '숲속의 목소리', prompt: '말과 수 섬에서 영어로 적힌 길을 따라가 봐.',
    found: 'Up은 위로, Down은 아래로! 길을 알려 주는 말을 찾았어.',
    first: ['meadow', 'hop', '작은 씨앗이 물었어. 나는 어디로 자랄까?'],
    ways: [['Up 위로', 'sky', 'spin', '구름보다 키가 큰 꽃이 나를 태워 줬어.'],
      ['Down 아래로', 'home', 'rest', '땅속에 뿌리를 뻗어 지렁이의 집을 지켜 줬어.']],
  },
  number: {
    at: 'learn', title: '도토리 한 줌', prompt: '말과 수 섬에서 도토리를 세며 징검다리를 건너 봐.',
    found: '도토리를 세어 길을 찾았어. 다음 돌 위에는 몇 개를 놓아 볼까?',
    first: ['leaf', 'hop', '나뭇잎 배에 마지막 도토리 한 알이 남았어.'],
    ways: [['심어 볼래', 'dawn', 'rest', '아침이 되자 섬만 한 나무가 쑥 자랐어.'],
      ['굴려 볼래', 'meadow', 'spin', '도토리가 지나간 자리마다 꽃이 퐁퐁 피어났어.']],
  },
  jump: {
    at: 'jump', title: '달까지 폴짝', prompt: '힘과 발판을 그대로 두고 지구와 달에서 한 번씩 뛰어 봐.',
    found: '똑같이 뛰어도 달에서 더 높이 올라갔어. 달이 나를 더 약하게 당기거든.',
    first: ['moon', 'hop', '달에서 높이 뛰다가 밤하늘에 손이 닿았어!'],
    ways: [['별을 잡아', 'sky', 'spin', '별을 잡고 한 바퀴 돌자 밤하늘에 무지개가 그려졌어.'],
      ['집으로 뛰어', 'home', 'dance', '신발에 묻은 반짝이는 달가루로 내 방을 꾸몄어.']],
  },
};

export function makeFieldStory(code: Discovery, other?: Discovery) {
  if (!Object.hasOwn(notes, code) || (other !== undefined && (!Object.hasOwn(notes, other) || other === code))) {
    throw new Error('수첩의 서로 다른 그림을 골라 줘.');
  }
  if (other !== undefined) {
    // 갈래 번호 2·3 아래에 각각 4·5와 6·7을 붙여 같은 그림 순서로 같은 길을 만듦
    return readTale({
      version: 1, title: '주머니 속 두 그림', pages: [
        { no: 1, place: 'dawn', motion: 'dance', sign: '', line: '주머니에서 두 그림이 꿈틀거려. 어떤 그림을 꺼낼까?' },
        ...[code, other].flatMap((item, i) => {
          const [start, left, right] = storyFromNote(item).pages;
          return [
            { ...start!, no: 2 + i, sign: notes[item].title },
            { ...left!, no: 4 + i * 2 }, { ...right!, no: 5 + i * 2 },
          ];
        }),
      ],
    });
  }
  return storyFromNote(code);
}

function storyFromNote(code: Discovery) {
  const note = notes[code];
  const [place, motion, line] = note.first;
  return readTale({
    version: 1, title: note.title, pages: [
      { no: 1, place, motion, line, sign: '' },
      ...note.ways.map(([sign, place, motion, line], i) => ({ no: i + 2, sign, place, motion, line })),
    ],
  });
}
