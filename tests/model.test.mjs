import test from 'node:test';
import assert from 'node:assert/strict';
import {indexCatalog, parseCollection, freshState, validateState, member} from '../public/model.mjs';

const card = {id:'sun', name:'Dawn, Bright // Dusk', sets:{one:'2001',two:'2020'}, aliases:['Aube'], faces:[{name:'Dawn, Bright'},{name:'Dusk'}]};
const index = indexCatalog({cards:[card]});
const header = 'Count,Name,Edition,Collector Number\r\n';
test('any positive printing owns one identity; quoted names, aliases, zero and unresolved rows', () => {
  assert.deepEqual(parseCollection(header+'1,"Dawn, Bright",one,1\r\n2,Aube,two,2\r\n0,Empty,two,3\r\n1,Other,one,4',index),
    {owned:['sun'], unresolved:['Other']});
  assert.throws(() => parseCollection(header+'1,"Dusk,one,1',index));
  assert.throws(() => parseCollection(header+'?,Dusk,one,1',index));
});
test('copy outputs one replaceable escaped member and backup round-trips', () => {
  const s = freshState();
  s.decisions.sun = {name:card.name, choice:'like', set:'one', updatedAt:'now'};
  assert.deepEqual(JSON.parse('{'+member(validateState(JSON.parse(JSON.stringify(s))), 'one',index.byId)+'}'),{one:[card.name]});
  s.decisions.sun.choice='pass';
  assert.equal(member(s,'one',index.byId),'"one": []');
  assert.throws(() => validateState({...s, owned:[{}]}));
});
test('localized name resolves by exact edition and collector number', () => {
  const idx = indexCatalog({cards:[{...card,numbers:{two:['17a']}}]});
  assert.deepEqual(parseCollection(header+'1,Localized Title,TWO,17a',idx),{owned:['sun'],unresolved:[]});
});
