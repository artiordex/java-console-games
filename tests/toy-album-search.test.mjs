import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const output = process.env.LUDUS_TS_OUT ?? fileURLToPath(new URL('../target/ts', import.meta.url));
const toy = name => import(pathToFileURL(resolve(output, 'studio/toy', name + '.js')).href);
const { change, createFamily, growth } = await toy('family');
const { newTale, editPage } = await toy('my-tale');
const { findFriends } = await toy('album-search');

const ink = [{ color: '#438ec4', width: 8, points: [{ x: 90, y: 100 }, { x: 140, y: 150 }] }];

function addFriend(family, name, care = []) {
  let next = change(family, { type: 'add', ink });
  const id = next.active;
  if (name) next = change(next, { type: 'name', name });
  for (const kind of care) next = change(next, { type: 'care', kind });
  return { family: next, id };
}

function find(family, query = '', filter = 'all', mode = 'manage', page = 0) {
  return findFriends(family, query, filter, mode, page);
}

test('five drawn friends per page, numeric order, and orange only on the first page', () => {
  let family = createFamily();
  for (let id = 1; id <= 100; id++) family = addFriend(family, `친구${id}`).family;

  const first = find(family);
  assert.equal(first.pages, 20);
  assert.equal(first.page, 0);
  assert.equal(first.count, 101);
  assert.equal(first.hasOrange, true);
  assert.deepEqual(first.members.map(member => member.id), [0, 1, 2, 3, 4, 5]);
  assert.equal(first.first, 0);

  const last = find(family, '', 'all', 'manage', 99);
  assert.equal(last.pages, 20);
  assert.equal(last.page, 19);
  assert.equal(last.hasOrange, true);
  assert.deepEqual(last.members.map(member => member.id), [96, 97, 98, 99, 100]);
  assert.equal(last.first, 96);
  assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first.members));
});

test('missing slots stay in numeric order and paging counts matches, not slot gaps', () => {
  let family = createFamily();
  for (let id = 1; id <= 8; id++) family = addFriend(family, `별${id}`).family;
  family = change(family, { type: 'remove', id: 2 });
  family = change(family, { type: 'remove', id: 5 });

  const page0 = find(family);
  const page1 = find(family, '', 'all', 'manage', 1);
  assert.equal(page0.pages, 2);
  assert.deepEqual(page0.members.map(member => member.id), [0, 1, 3, 4, 6, 7]);
  assert.deepEqual(page1.members.map(member => member.id), [8]);
  assert.equal(page1.first, 8);
});

test('NFC names, exact names, partial names, and exact-number priority are stable', () => {
  let family = createFamily();
  family = addFriend(family, '달빛 친구').family;
  family = addFriend(family, 'Étoile').family;
  family = addFriend(family, '달빛').family;
  for (let id = 4; id <= 10; id++) family = addFriend(family, `친구${id}`).family;
  family = addFriend(family, '달빛').family; // 11
  for (let id = 12; id <= 100; id++) family = addFriend(family, `친구${id}`).family;

  const composed = find(family, 'e\u0301TO');
  assert.deepEqual(composed.members.map(member => member.id), [2]);

  const exactName = find(family, '달빛');
  assert.deepEqual(exactName.members.slice(0, 3).map(member => member.id), [3, 11, 1]);

  const digits = find(family, '10');
  assert.deepEqual(digits.members.map(member => member.id), [10, 100]);
  assert.equal(digits.first, 10);
  const explicitNumber = find(family, '10번');
  assert.deepEqual(explicitNumber.members.map(member => member.id), [10]);
  assert.deepEqual(find(family, '100번').members.map(member => member.id), [100]);
  const hero = change(family, { type: 'select', id: 10 });
  const blocked = find(hero, '10', 'all', 'companion');
  assert.deepEqual(blocked.members.map(member => member.id), [10, 100]);
  assert.equal(blocked.first, undefined);
  assert.equal(blocked.count, 1);
});

test('filters combine with the query and use the validated growth, story, and trail rules', () => {
  let family = createFamily();
  const ids = [];
  let item = addFriend(family, '별', []);
  family = item.family;
  ids.push(item.id);
  item = addFriend(family, '별', ['snack', 'hug']);
  family = item.family;
  ids.push(item.id);
  item = addFriend(family, '별', ['snack', 'hug', 'play', 'snack', 'hug']);
  family = item.family;
  ids.push(item.id);
  item = addFriend(family, '별', []);
  family = item.family;
  ids.push(item.id);
  family = change(family, { type: 'tale', tale: newTale() });
  const emptyTale = family.active;

  item = addFriend(family, '별', []);
  family = item.family;
  const storyId = item.id;
  family = change(family, { type: 'tale', tale: editPage(newTale(), 1, { line: '별빛을 찾자' }) });
  item = addFriend(family, '별길', []);
  family = item.family;
  const trailId = item.id;
  family = change(family, { type: 'trail', trail: { version: 1, goal: 6, rocks: [1, 3] } });

  assert.deepEqual(ids.map(id => growth(family.friends.find(member => member.id === id).care).stage), [0, 1, 2, 0]);
  assert.deepEqual(find(family, '별', 'growing').members.map(member => member.id), [1, 2, 4, 5, 6]);
  assert.deepEqual(find(family, '별', 'grown').members.map(member => member.id), [3]);
  assert.deepEqual(find(family, '별', 'tale').members.map(member => member.id), [storyId]);
  assert.deepEqual(find(family, '별', 'trail').members.map(member => member.id), [trailId]);
  assert.ok(emptyTale > 0);
  assert.notEqual(emptyTale, storyId);
});

test('companion shows the protagonist but excludes it from count and visible first choice', () => {
  let family = createFamily();
  for (let id = 1; id <= 7; id++) family = addFriend(family, `친구${id}`).family;
  family = change(family, { type: 'select', id: 3 });

  const page0 = find(family, '', 'all', 'companion', 0);
  assert.deepEqual(page0.members.map(member => member.id), [0, 1, 2, 3, 4, 5]);
  assert.equal(page0.count, 7);
  assert.equal(page0.hasOrange, true);
  assert.equal(page0.first, 0);

  const currentOnly = find(family, '3번', 'all', 'companion', 0);
  assert.deepEqual(currentOnly.members.map(member => member.id), [3]);
  assert.equal(currentOnly.count, 0);
  assert.equal(currentOnly.hasOrange, false);
  assert.equal(Object.hasOwn(currentOnly, 'first'), false);

  const otherPage = find(family, '', 'all', 'companion', 1);
  assert.deepEqual(otherPage.members.map(member => member.id), [6, 7]);
  assert.equal(otherPage.first, 6);
});

test('a companion results sheet never ends with a disabled protagonist alone', () => {
  let family = createFamily();
  for (let id = 1; id <= 11; id++) family = addFriend(family, `친구${id}`).family;
  const list = [0, 1, 2].map(page => find(family, '', 'all', 'companion', page));
  assert.deepEqual(list.map(s => s.members.map(member => member.id)), [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9], [10, 11]]);
  assert.equal(list[2].first, 10);
  assert.equal(list[2].count, 11);
});

test('pattern excludes orange from display, count, and first; manage can search orange by name', () => {
  let family = createFamily();
  for (let id = 1; id <= 6; id++) family = addFriend(family, `친구${id}`).family;

  const pattern = find(family, '', 'all', 'pattern');
  assert.deepEqual(pattern.members.map(member => member.id), [1, 2, 3, 4, 5]);
  assert.equal(pattern.count, 6);
  assert.equal(pattern.hasOrange, false);
  assert.equal(pattern.first, 1);
  assert.deepEqual(find(family, '귤이').members.map(member => member.id), [0]);
  assert.equal(find(family, '귤이').hasOrange, true);
  assert.deepEqual(find(family, '귤이', 'all', 'pattern').members, []);
});

test('empty results use one page, requested pages clamp, and invalid arguments fail', () => {
  const family = createFamily();
  const empty = find(family, '없는 이름', 'all', 'manage', 9);
  assert.deepEqual(empty.members, []);
  assert.equal(empty.pages, 1);
  assert.equal(empty.page, 0);
  assert.equal(empty.count, 0);
  assert.equal(empty.hasOrange, false);
  assert.equal(Object.hasOwn(empty, 'first'), false);

  const onlyOrange = find(family, '', 'all', 'manage', 100);
  assert.equal(onlyOrange.pages, 1);
  assert.equal(onlyOrange.page, 0);
  assert.deepEqual(onlyOrange.members.map(member => member.id), [0]);
  for (const badPage of [-1, 0.5, Infinity, NaN]) assert.throws(() => find(family, '', 'all', 'manage', badPage));
  assert.throws(() => find(family, '', 'future', 'manage'));
  assert.throws(() => find(family, '', 'all', 'future'));
  assert.throws(() => find(family, 5, 'all', 'manage'));
});
