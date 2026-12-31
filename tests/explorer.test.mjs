// 파일명: explorer.test.mjs
// 경로: tests/explorer.test.mjs
// 목적: 한 친구의 탐험 표와 수첩 동화, 점프 실험의 입력 범위와 재생을 검증함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync, gzipSync } from 'node:zlib';
import { readTicket } from '../target/ts/studio/explorer.js';
import { jump, jumpVersion, replayJump } from '../target/ts/studio/toy/jump.js';
import { notes, makeFieldStory } from '../target/ts/studio/toy/field-notes.js';
import { playTale, readTale } from '../target/ts/studio/toy/my-tale.js';

function png(side = 320, animated = false) {
  function chunk(type, data) {
    const buf = Buffer.alloc(data.length + 12);
    buf.writeUInt32BE(data.length);
    buf.write(type, 4);
    data.copy(buf, 8);
    const gzip = gzipSync(buf.subarray(4, -4));
    buf.writeUInt32BE(gzip.readUInt32LE(gzip.length - 8), data.length + 8);
    return buf;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side);
  header.writeUInt32BE(side, 4);
  header[8] = 8;
  header[9] = 6;
  return 'data:image/png;base64,' + Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    ...(animated ? [chunk('acTL', Buffer.alloc(8))] : []),
    chunk('IDAT', deflateSync(Buffer.alloc(side * (side * 4 + 1)))), chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}

const still = { x: 0, y: 0, angle: 0 };
const t = {
  version: 1, stamp: 'c'.repeat(32), area: 'book', id: 100, origin: 'e'.repeat(32),
  name: '구름 100', image: png(), dance: [still, { x: 1024, y: -462, angle: 360 }],
};
test('한 장의 투명 그림과 한 친구, 0번부터 100번까지의 현재 자리와 최대 201틱을 허용함', () => {
  for (const example of [t, { ...t, area:'learn', origin:'', id:0, name:'귤이' },
    { ...t, area:'kit', dance:Array(201).fill(still), name:'가나다라마바사아' }]) {
    assert.deepEqual(readTicket(JSON.stringify(example)), example);
  }
});

test('다른 원본과 글, 외부 주소, 손상된 표와 허용 범위 밖의 몸짓으로 이동하지 않음', () => {
  const damaged = Buffer.from(t.image.split(',')[1], 'base64');
  damaged[damaged.indexOf('IDAT') + 4] ^= 1;
  for (const data of [
    {version: 2}, {id: -1}, {id:101}, {id:1.5}, {area:'toString'}, {area:'toy'}, {stamp:''},
    {origin: 'bad'}, {origin:0}, {name:'가나다라마바사아자'}, {name:'<img>'}, {name:'  '}, {name:'ㄱ  ㄴ'},
    {name:'e\u0301'}, {ink:[]}, {draft:'원고'}, {image:'data:image/svg+xml,<svg/>'},
    {image: 'https://example.invalid/hero.png'}, {image:t.image.slice(0,-8)}, {image:png(321)},
    {image:png(320,true)}, {image:t.image + 'AAAA'}, {image:'data:image/png;base64,' + damaged.toString('base64')},
    {dance:[]}, {dance:[{...still,x:1}]},
    {dance:[still, {...still,x:1024.01}]}, {dance:[still,{...still,y:-462.01}]},
    {dance:[still,{...still,angle:361}]}, {dance:[still,{...still,x:0.001}]},
    {dance:[{...still,id:1}]}, {dance:Array(202).fill(still)},
  ]) assert.equal(readTicket(JSON.stringify({...t,...data})), undefined);
  for (const raw of [null, '', '[', '{}', ' '.repeat(616001)]) assert.equal(readTicket(raw), undefined);
});

const settings = ['earth', 'moon'].flatMap(world =>
  ['low','high'].flatMap(tilt => [1,2,3].map(power => ({ world, tilt, power }))));

test('두 천체와 발판, 힘을 바꾼 12가지 점프의 정점과 착지를 틱마다 대조함', () => {
  for (const input of settings) {
    const { land, frames, top } = jump(input);
    assert.deepEqual(frames[0], {x:0,y:0});
    assert.ok(frames.length <= 385 && land.y === 0 && land.x > 0 && land.x <= 384 * 288);
    assert.equal(top.x * 2, land.x);
    assert.ok(top.y <= 128 * 288);
    for (const [tick,{x,y}] of frames.entries()) {
      assert.ok(Number.isInteger(x) && Number.isInteger(y) && y >= 0 && y <= top.y);
      assert.equal(y, frames.at(-tick - 1).y);
      if (tick) assert.ok(frames[tick - 1].x < x);
    }
    if (input.world === 'earth') {
      const moon = jump({ ...input, world:'moon' });
      assert.equal(moon.top.y, 6 * top.y);
      assert.equal(moon.land.x, 6 * land.x);
    }
  }
});
test('두 번의 순서 144가지에서 오직 중력만 바뀐 비교와 재생을 구분함', () => {
  let compared = 0;
  for (const a of settings) for (const b of settings) {
    const log = { version:jumpVersion, choices:[a,b] };
    const result = replayJump(log);
    assert.deepEqual(replayJump(JSON.parse(JSON.stringify(log))), result);
    assert.equal(result.compared, a.world !== b.world && a.power === b.power && a.tilt === b.tilt);
    if (result.compared) compared++;
  }
  assert.equal(compared, 12);
  for (const choices of [[], settings, new Array(1), Object.assign([settings[0]], {extra:true}),
    [null], [new Date()], [{ ...settings[0], world:'sun' }],
    [{ ...settings[0], power:1.5 }], [{ ...settings[0], tilt:'vertical' }], [{...settings[0], x:0}]]) {
    assert.throws(() => replayJump({version:jumpVersion, choices}));
  }
  assert.throws(() => replayJump({version:'jump-2', choices:[settings[0]]}));
});
test('수첩 그림 여섯 장의 모든 갈래는 내 동화 읽기와 같은 쪽수와 결말을 재현함', () => {
  assert.equal(Object.keys(notes).length, 6);
  for (const [key, note] of Object.entries(notes)) {
    const story = makeFieldStory(key);
    const restored = readTale(JSON.parse(JSON.stringify(story)));
    assert.deepEqual(playTale(story, []).available.map(step => step.to), [2, 3]);
    for (const no of [2,3]) {
      const result = playTale(restored,[no]);
      assert.deepEqual(playTale(story,[no]), result);
      assert.equal(result.page.ending, no + '쪽');
      assert.deepEqual(result.page.paragraphs, [note.ways[no - 2][3]]);
    }
  }
  assert.throws(() => makeFieldStory('toString'));
});

test('두 그림을 넣는 30가지 순서에서 결말 120개와 다시 읽는 쪽수가 일치함', () => {
  const keys = Object.keys(notes);
  let endings = 0;
  for (const first of keys) for (const second of keys) {
    if (first === second) {
      assert.throws(() => makeFieldStory(first, second));
      continue;
    }
    const story = makeFieldStory(first, second);
    assert.equal(story.pages.length, 7);
    const restored = readTale(JSON.parse(JSON.stringify(story)));
    assert.deepEqual(playTale(story, []).available, [
      {label:notes[first].title,to:2}, {label:notes[second].title,to:3},
    ]);
    for (const [i, key] of [first, second].entries()) for (const j of [0, 1]) {
      const route = [i + 2, 4 + 2 * i + j];
      const result = playTale(story, route);
      assert.equal(result.page.ending, route[1] + '쪽');
      assert.deepEqual(result.page.paragraphs, [notes[key].ways[j][3]]);
      assert.deepEqual(result, playTale(restored, route));
      endings++;
    }
  }
  assert.equal(endings, 120);
});

test('수첩에서 고른 놀이와 실제 도착할 섬이 서로 맞아야 함', () => {
  for (const area of ['book','kit','learn']) for (const [topic, note] of Object.entries(notes)) {
    assert.equal(!!readTicket(JSON.stringify({...t,area,topic})), note.at === area);
  }
  for (const topic of [null,0,{},'toString','unknown']) {
    assert.equal(readTicket(JSON.stringify({...t,topic})), undefined);
  }
});
