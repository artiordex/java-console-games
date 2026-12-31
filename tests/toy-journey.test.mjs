// 손그림이 달라지면 자라는 모습과 이야기에도 반영되는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { change, createFamily, encodeFamily, decodeFamily, growth } from '../target/ts/studio/toy/family.js';
import { hamster } from '../target/ts/studio/toy/hamster.js';
import { futures, forms, stageLabel } from '../target/ts/studio/toy/evolution.js';
import { portraitOf } from '../target/ts/studio/toy/growth.js';
import { starBook, walk, trails, START, arrows, PATH_LIMIT } from '../target/ts/studio/toy/adventure.js';
import { replay } from '../target/ts/studio/gamebook.js';

function line(...points) {
  return [{ color: '#9d65fe', width: 9, points: points.map(([x,y]) => ({x,y})) }];
}
const pictures = {
  round: hamster(),
  tall: line([71,22],[82,297]),
  wide: line([20,80],[300,91]),
  spike: line([190,6],[32,300],[351,300],[190,6]),
};
function draw(ink) {
  const family = change(createFamily(), { type:'add', ink });
  return change(family, {type:'name', name:'땅콩이'});
}

test('같은 돌봄도 그림의 네 가지 형태와 세 가지 갈래를 반영한다', () => {
  const looks = new Set();
  for (const [key, ink] of Object.entries(pictures)) {
    let family = draw(ink);
    const baby = family.friends[1];
    assert.equal(stageLabel(baby),'아기');
    const next = futures(baby);
    assert.equal(next.length,3);
    for (const grown of next) {
      const middle = { ...baby, care: grown.care.slice(0,2) };
      assert.equal(stageLabel(middle),forms[key].bud);
      assert.ok(stageLabel(grown).endsWith(forms[key].part));
      looks.add(stageLabel(grown));
      assert.notEqual(portraitOf(baby,'a'),portraitOf(middle,'a'));
      const art = portraitOf(grown,'a');
      assert.ok(!/NaN|Infinity|undefined/.test(art));
      assert.ok(art.includes(ink[0].color));
      assert.deepEqual(grown.ink, ink);
      assert.equal(futures(grown).length,1);
    }
    for (const kind of ['snack','hug','snack','play','snack']) family = change(family, {type:'care',kind});
    const friend = family.friends[1], again = decodeFamily(encodeFamily(family)).friends[1];
    assert.equal(growth(friend.care).trait, 'snack');
    assert.equal(portraitOf(friend,'a'), portraitOf(again,'a'));
    assert.ok(replay(starBook(again),[4,9]).page.paragraphs.includes(forms[key].magic));
    const redraw = change(family,{type:'draw',ink:key==='round' ? pictures.tall : pictures.round});
    assert.notEqual(stageLabel(redraw.friends[1]),stageLabel(friend));
    assert.deepEqual(redraw.friends[1].care,friend.care);
  }
  assert.equal(looks.size,12);
});

test('돌봄에 따라 도달 가능한 모습만 미리 보고 원본을 보존한다', () => {
  const hero = draw(pictures.wide).friends[1], before = JSON.stringify(hero);
  for (const care of [[], ['hug'], ['play','hug','play'], ['snack','hug','snack','play']]) {
    const paths = futures({...hero,care});
    for (const who of paths) {
      assert.deepEqual(who.care.slice(0,care.length),care);
      assert.equal(growth(who.care).stage,2);
    }
  }
  assert.deepEqual(futures({...hero, care:['snack','hug','snack','play']}).map(x=>growth(x.care).trait), ['snack']);
  assert.equal(JSON.stringify(hero),before);
  const orange = createFamily().friends[0];
  assert.match(portraitOf(orange,'book'),/url\(#book-rind\)/);
  assert.equal(futures(orange).length,3);
});

test('이름을 이어받은 번호 게임북은 세 결말과 돌아가기를 같은 선택으로 재현한다', () => {
  const story=starBook(draw(pictures.tall).friends[1]);
  assert.match(replay(story,[]).page.paragraphs[0],/땅콩이/);
  const endings = new Set();
  for (const steps of [[4,9],[4,12],[7,9],[7,15]]) {
    const result = replay(story,steps);
    assert.deepEqual(result.path,[1,...steps]);
    assert.deepEqual(result,replay(structuredClone(story),steps));
    endings.add(result.page.ending);
  }
  assert.equal(endings.size,3);
  assert.throws(()=>replay(story,[7,12]));
  assert.throws(()=>replay(story,[4,15]));
});

test('길 찾기 세 장은 제한 안에 풀리고 마지막은 두 칸 반복으로 도착한다', () => {
  const routes = [['right','right','up'], ['right','right','up','up','right'], ['right','up','right','up']];
  assert.equal(routes.length,trails.length);
  for (const [level,moves] of routes.entries()) {
    const result=walk(level,moves);
    assert.equal(result.solved,true);
    assert.equal(result.path[0],START);
    assert.equal(result.path.at(-1),trails[level].goal);
    assert.deepEqual(result,walk(level,[...moves]));
    assert.ok(result.path.every(tile=>!trails[level].rocks.includes(tile)));
  }
  assert.deepEqual(walk(0,['left']),{path:[START],stop:'edge',solved:false});
  assert.equal(walk(1,['right','up']).stop,'rock');
  assert.equal(walk(0,[...routes[0],'up']).solved,false);
  for(const key of Object.keys(arrows)) assert.equal(walk(0,[key]).solved,false);
  for(const bad of [['back'],['left','bad'],Array(1),Array(PATH_LIMIT+1).fill('up')]) assert.throws(()=>walk(0,bad));
  for(const level of [-1,trails.length,1.2]) assert.throws(()=>walk(level,[]));
});
