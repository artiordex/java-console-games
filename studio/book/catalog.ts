// 파일명: catalog.ts
// 경로: studio/book/catalog.ts
// 목적: 같은 규칙으로 읽을 수 있는 추리, 모험, 동화의 서지 정보와 원고를 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { validateBook, type Book, type Page } from '../gamebook.js';
import { windPost } from './story.js';

export type Volume = {
  title: string;
  genre: string;
  author: string;
  book: Book;
  images: Record<string, string>;
};

function sample(id: string, title: string, genre: string, pages: Page[]): Volume {
  return {
    title, genre, author: '루두스', images: {},
    book: validateBook({ id, start: 1, version: '1', pages }),
  };
}

const platform = sample('midnight', '0시 17분의 승강장', '미스터리', [
  {
    page: 1, title: '내일 날짜의 표', scene: 'station',
    paragraphs: [
      '막차가 떠난 역에 기차가 한 대 더 들어왔다. 창가마다 빈 외투가 한 벌씩 앉아 있었다.',
      '역무실 유리창에 내 얼굴이 비쳤다. 내가 가만히 있는 동안 유리 속 아이는 입을 움직였다.',
      '“표를 뒤집어 봐.”',
      '표 뒷면에는 내일 날짜와 내 서명이 있었다.',
    ],
    choices: [
      { label: '역무실의 운행 일지를 찾는다', to: 9, set: '운행 일지', gain: '추리' },
      { label: '빈 외투의 주머니를 살핀다', to: 14, set: '태엽 열쇠' },
    ],
  },
  {
    page: 9, title: '사라진 1분', scene: 'archive',
    paragraphs: [
      '매일 밤 0시 16분 다음 줄은 18분이었다. 뜯긴 종잇조각이 장부 등 쪽에 한 장 끼어 있었다.',
      '‘17분. 승객 한 명이 내일을 두고 내림.’ 오른쪽 귀퉁이에 손톱만 한 시계가 그려져 있다.',
    ],
    choices: [
      { label: '시계 그림과 역의 시각을 대조한다', to: 23, gain: '추리' },
      { label: '승객 명단을 한 쪽 더 넘긴다', to: 31, set: '차장의 이름' },
    ],
  },
  {
    page: 14, title: '따뜻한 열쇠', scene: 'station',
    paragraphs: [
      '외투 안감에 박음질로 내 이름이 새겨져 있다. 주머니 안에는 손의 온기가 남은 황동 열쇠가 하나.',
      '“그건 돌려주러 온 거야?” 유리 너머에서 아까 그 아이가 물었다.',
    ],
    choices: [
      { label: '열쇠에 새겨진 숫자를 읽는다', to: 23, gain: '추리' },
      { label: '누가 이 열쇠를 맡겼는지 묻는다', to: 31, set: '차장의 이름' },
    ],
  },
  {
    page: 23, title: '거꾸로 가는 초침', scene: 'clock',
    paragraphs: [
      '시계탑 안쪽에는 초침이 두 개였다. 하나는 앞으로, 하나는 뒤로.',
      '두 바늘이 겹칠 때마다 기차 안의 외투들이 일제히 숨을 들이켰다. 단 한 벌, 내 키만 한 외투만 빼고.',
    ],
    choices: [
      { label: '열차에 올라 내 자리를 찾는다', to: 40 },
      { label: '두 초침 사이에 표를 끼운다', to: 58, need: { name: '추리', min: 2 } },
      { label: '열쇠로 멈춘 시계의 태엽을 감는다', to: 72, requires: '태엽 열쇠' },
    ],
  },
  {
    page: 31, title: '유리창의 아이', scene: 'archive',
    paragraphs: [
      '차장의 이름은 한새벽. 내 동생 이름이다. 집에서는 아직 제 이름도 다 못 쓰는 아이.',
      '유리 속 아이가 차장 모자를 고쳐 썼다. “여기선 내가 먼저 어른이 됐어.”',
    ],
    choices: [
      { label: '차장 대신 동생의 이름을 부른다', to: 86, requires: '차장의 이름' },
      { label: '동생을 따라 객차로 들어간다', to: 40 },
    ],
  },
  {
    page: 40, title: '한 사람의 빈자리', scene: 'station',
    paragraphs: [
      '자리에 앉자 빈 외투들이 하나씩 사람이 되었다. 모두 내가 아는 얼굴들이었다.',
      '기차가 출발하고 나서야 알았다. 승강장에 내 외투가 혼자 서 있었다.',
    ],
    ending: '내일 아침 역에 도착하는 건 누구일까?', choices: [],
  },
  {
    page: 58, title: '0시 17분', scene: 'clock',
    paragraphs: [
      '표가 두 장으로 갈라졌다. 어제의 나와 내일의 내가 한쪽씩 받아 들었다.',
      '처음으로 우리 사이에 꼭 1분이 생겼다. 서로에게 딱 한 가지를 물어볼 수 있는 시간.',
    ],
    ending: '내일의 나에게 가장 먼저 무엇을 물을까?', choices: [],
  },
  {
    page: 72, title: '첫차가 뜨는 시간', scene: 'dawn',
    paragraphs: [
      '태엽이 마지막으로 딸깍 울리자 해가 떴다. 역 앞 골목에서 신문 배달 자전거가 달려왔다.',
      '배달부가 건넨 신문 한가운데, 아직 일어나지 않은 사건과 내 얼굴이 실려 있었다.',
    ],
    ending: '신문의 첫 줄에는 뭐라고 쓰여 있었을까?', choices: [],
  },
  {
    page: 86, title: '새벽이의 손', scene: 'dawn',
    paragraphs: [
      '“새벽아.” 유리가 사르르 녹았다. 작은 손 하나가 내 손을 잡았다.',
      '집으로 돌아오는 버스에서 동생은 잠들었다. 작은 주먹 안에 어른 손가락만 한 기차표가 꼭 쥐어져 있었다.',
    ],
    ending: '그날부터 우리는 매년 같은 시각에 역을 찾았다.', choices: [],
  },
]);

const ocean = sample('whale-song', '고래가 잠든 바다', '해양 모험', [
  {
    page: 1, title: '바다 밑에서 온 노크', scene: 'whale',
    paragraphs: [
      '똑, 똑, 똑. 잠수정 창문 밖에서 흰 수염 세 가닥이 흔들렸다. 섬만 한 고래가 잠꼬대를 하고 있었다.',
      '무전기에서 짝꿍 이솔의 목소리가 났다. “저 소리, 우리가 어릴 때 쓰던 암호랑 똑같아.”',
    ],
    choices: [
      { label: '이솔에게 조종간을 맡긴다', to: 7, gain: '이솔의 신뢰' },
      { label: '고래 아래 반짝이는 물건을 건진다', to: 18, set: '유리 조개' },
    ],
  },
  {
    page: 7, title: '등대도 잠이 들었다', scene: 'beacon',
    paragraphs: [
      '이솔은 불 꺼진 등대를 향해 잠수정을 몰았다. 오래전 우리 둘이 길을 잃었던 곳이다.',
      '“그날 널 혼자 두고 간 게 아니야. 불을 켜러 뛰어갔던 거야.”',
    ],
    choices: [
      { label: '그날의 내 이야기도 들려준다', to: 26, gain: '이솔의 신뢰' },
      { label: '둘이서 등대의 불빛을 되살린다', to: 35 },
    ],
  },
  {
    page: 18, title: '조개에 담긴 파도', scene: 'ruins',
    paragraphs: [
      '유리 조개를 귀에 대자 누군가 물속에서 피아노를 쳤다. 마지막 음이 울릴 때마다 산호 사이에서 하얀 건반 하나가 솟아올랐다.',
      '“나도 들려줄래?” 이솔이 손을 내밀었다.',
    ],
    choices: [
      { label: '조개를 함께 듣는다', to: 26, gain: '이솔의 신뢰' },
      { label: '물속 건반을 따라 연주한다', to: 49 },
    ],
  },
  {
    page: 26, title: '잠든 도시', scene: 'ruins',
    paragraphs: [
      '잠수정 아래로 지붕들이 나타났다. 창문마다 푸른 고래 한 마리가 헤엄치고 있었다.',
      '“우리 중 하나는 여기 남아서 고래를 깨워야 해.” 이솔이 내 쪽으로 손바닥을 펴 보였다.',
    ],
    choices: [
      { label: '등대에 구조 신호를 보낸다', to: 35 },
      { label: '유리 조개를 창문 너머로 건넨다', to: 49, requires: '유리 조개' },
      { label: '이솔과 약속한 암호를 함께 두드린다', to: 64, need: { name: '이솔의 신뢰', min: 2 } },
    ],
  },
  {
    page: 35, title: '돌아온 불빛', scene: 'beacon',
    paragraphs: ['한 번, 두 번, 세 번. 등대의 불이 깜박였다.', '이솔이 지도를 펼쳤다. 지도에 없던 두 번째 등대가 우리 바로 아래에서 답신을 보내고 있었다.'],
    ending: '두 번째 등대에는 누가 살고 있을까?', choices: [],
  },
  {
    page: 49, title: '산호의 연주회', scene: 'lagoon',
    paragraphs: ['잠들어 있던 바다가 한 음씩 깨어났다. 파도는 건반이 되고 섬들은 커다란 귀가 되었다.', '고래가 몸을 뒤집었다. 흰 배 위에 악보 한 줄이 비어 있었다.'],
    ending: '빈 악보에 어떤 소리를 담아 줄까?', choices: [],
  },
  {
    page: 64, title: '가장 작은 섬', scene: 'whale',
    paragraphs: ['우리가 함께 손을 대자 고래가 눈을 떴다. 바다 밑 도시는 고래가 꾸던 긴 꿈이었다.', '수면 위로 올라온 고래의 등에는 아주 작은 집 한 채와 우리 이름이 적힌 우편함이 있었다.'],
    ending: '우편함에서 발견한 첫 편지를 읽어 볼까?', choices: [],
  },
]);

export const originals: Volume[] = [
  platform, ocean, { title: '바람 우체국', genre: '창작 동화', author: '루두스', book: windPost, images: {} },
];
