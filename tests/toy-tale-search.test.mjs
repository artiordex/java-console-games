import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { change, createFamily } = await toy('family');
const { readTale } = await toy('my-tale');
const { encodeVolume } = await toy('tale-store');
const { matchesShelfFilter, normalizeShelfText, prepareShelfFilter, shelfSearchFields } = await toy('tale-search');

const ink = [{ color: '#438ec4', width: 8, points: [{ x: 90, y: 100 }, { x: 140, y: 150 }] }];

function archived({ name = '보리', title = '달빛의 여행', place = 'moon' } = {}) {
  const story = readTale({
    version: 1, title,
    pages: [{ no: 1, place, motion: 'hop', line: '', sign: '' }],
  });
  let family = change(createFamily(), { type: 'add', ink });
  family = change(family, { type: 'name', name });
  family = change(family, { type: 'tale', tale: story });
  return encodeVolume(family.friends.find(member => member.id === family.active));
}

test('NFKC·소문자·공백 무시 부분 검색은 제목과 주인공 이름 모두에서 작동한다', () => {
  assert.equal(normalizeShelfText('  ＤＡＬ  Bit\t빛 '), 'dalbit빛');
  const filter = prepareShelfFilter({ text: '  ＤＡＬ B I T  ' });
  const fields = shelfSearchFields(archived({ title: 'DAL BIT', name: '달빛 친구' }));
  assert.deepEqual(filter, { text: 'dalbit' });
  assert.ok(fields);
  assert.equal(matchesShelfFilter(filter, fields), true);
  assert.equal(matchesShelfFilter(prepareShelfFilter({ text: '친구' }), fields), true);
  assert.equal(matchesShelfFilter(prepareShelfFilter({ text: '다른책' }), fields), false);
});

test('제목이 비어 있으면 주인공 기본 이름을 쓴 동화 제목으로 찾는다', () => {
  const fields = shelfSearchFields(archived({ name: '보리', title: '   ' }));
  assert.deepEqual(fields, { title: '보리의 동화', protagonist: '보리', place: 'moon' });
  assert.equal(matchesShelfFilter(prepareShelfFilter({ text: '보리의동화' }), fields), true);
});

test('장면 조건은 첫 쪽 장소와 함께 적용하고 비어 있는 조건은 전체 목록과 같다', () => {
  const fields = shelfSearchFields(archived({ place: 'sky' }));
  assert.ok(fields);
  assert.equal(matchesShelfFilter(prepareShelfFilter({ text: '', place: 'sky' }), fields), true);
  assert.equal(matchesShelfFilter(prepareShelfFilter({ text: '달빛', place: 'moon' }), fields), false);
  assert.equal(prepareShelfFilter(undefined), undefined);
  assert.equal(prepareShelfFilter({ text: '  \t' }), undefined);
  assert.throws(() => prepareShelfFilter({ text: '', place: undefined }));
});

test('필터는 32 UTF-16 이하와 알려진 장소만 받고 getter를 실행하지 않는다', () => {
  assert.ok(prepareShelfFilter({ text: '가'.repeat(32) }));
  assert.throws(() => prepareShelfFilter({ text: '가'.repeat(33) }));
  assert.throws(() => prepareShelfFilter({ text: 3 }));
  assert.throws(() => prepareShelfFilter({ text: '', place: 'somewhere' }));
  assert.throws(() => prepareShelfFilter({ text: '', extra: true }));
  let reads = 0;
  const getter = { get text() { reads++; return '달빛'; } };
  assert.throws(() => prepareShelfFilter(getter));
  assert.equal(reads, 0);
});

test('손상된 그림·동화와 지원하지 않는 친구 레코드는 검색에서 빠진다', () => {
  const valid = archived();
  const damagedInk = JSON.parse(valid);
  damagedInk.ink = [[42, 8, [1, 2]]];
  const damagedPosition = JSON.parse(valid);
  damagedPosition.position = [0, 44500];
  const damagedTale = JSON.parse(valid);
  damagedTale.tale.pages[0].place = 'future-place';
  const future = { ...JSON.parse(valid), newEdition: 3 };
  for (const raw of [JSON.stringify(damagedInk), JSON.stringify(damagedPosition), JSON.stringify(damagedTale),
    JSON.stringify(future), '{broken']) {
    assert.equal(shelfSearchFields(raw), null);
  }
  assert.ok(shelfSearchFields(valid));
});

test('검색 결과는 실제로 펼칠 수 있는 책의 집합과 일치한다', async () => {
  const { decodeMemberRecord, incompleteMember } = await toy('family');
  const original = JSON.parse(archived());
  const variants = {
    id: [-1, 0, 1, 100, 101, null],
    position: [[8800, 9000], [111200, 55200], [111201, 55200], [8800, 8999], [], null],
    dance: [[0, 0, 0], [0, 0, 1], [0, 0, 0, 0, 0, 36001], [], [1], null],
    name: ['귤달', '　', '가 나', '가나다라마바사아자', '', 1, null],
    care: [['hug', 'play'], ['hug', 'hug'], ['snack', 'play', 'hug', 'play', 'snack', 'play'], [], null],
    ink: [[], [['#438ec4', 800, [40000, 40000]]], [['#438ec4', 800, [40001, 40000]]], {}, null],
    tale: [{ ...original.tale, version: 91 }, original.tale, {}, false, null],
    progress: [null, {}, { version: 999 }],
    trail: [{ version: 1, goal: 10, rocks: [1] }, { version: 2, goal: 10, rocks: [1] }, null],
    futureField: [false, null],
  };
  for (const [key, values] of Object.entries(variants)) {
    for (const value of values) {
      const raw = JSON.stringify({ ...original, [key]: value });
      let opens;
      try {
        const hero = decodeMemberRecord(raw, 'bedroom');
        opens = !!hero.tale && !incompleteMember(hero);
      } catch {
        opens = false;
      }
      assert.equal(!!shelfSearchFields(raw), opens, JSON.stringify({ key, value }));
    }
  }
});

test('빠른 검색 판정은 기존 전체 검증 뒤의 결과와 모든 조건에서 같다', () => {
  const standard = JSON.parse(archived({ title: '달빛 이야기', name: '보리', place: 'moon' }));
  const emptyTitle = JSON.parse(archived({ title: '   ', name: '보리', place: 'meadow' }));
  const orange = JSON.parse(archived({ title: '', name: '보리', place: 'sky' }));
  orange.id = 0;
  orange.ink = [];
  delete orange.name;

  const unsorted = JSON.parse(archived({ title: '', name: '별이', place: 'leaf' }));
  const first = unsorted.tale.pages[0];
  unsorted.tale.pages = [
    { no: 2, place: 'sky', motion: 'rest', line: '', sign: '' },
    first,
  ];

  const damagedInk = structuredClone(standard);
  damagedInk.ink = [[42, 8, [1, 2]]];
  const damagedFirstPage = structuredClone(standard);
  damagedFirstPage.tale.pages[0].place = 'future-place';
  const future = { ...standard, editionFuture: 4 };
  const variants = [
    JSON.stringify(standard), JSON.stringify(emptyTitle), JSON.stringify(orange), JSON.stringify(unsorted),
    JSON.stringify(damagedInk), JSON.stringify(damagedFirstPage), JSON.stringify(future), '{broken', 3,
  ];
  const filters = [
    prepareShelfFilter({ text: '달빛이야기' }),
    prepareShelfFilter({ text: '보 리' }),
    prepareShelfFilter({ text: '보리의 동화' }),
    prepareShelfFilter({ text: '귤이' }),
    prepareShelfFilter({ text: '별이의 동화', place: 'leaf' }),
    prepareShelfFilter({ text: '', place: 'sky' }),
    prepareShelfFilter({ text: '없는 책', place: 'moon' }),
  ];

  for (const raw of variants) {
    for (const filter of filters) {
      const strictFields = shelfSearchFields(raw);
      const expected = filter
        ? strictFields && matchesShelfFilter(filter, strictFields) ? strictFields : null
        : strictFields;
      const actual = shelfSearchFields(raw, filter);
      assert.deepEqual(actual, expected, JSON.stringify({ raw, filter }));
    }
  }
});
