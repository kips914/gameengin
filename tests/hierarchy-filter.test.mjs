import assert from 'node:assert/strict';
import {hierarchyFilter} from '../engine/web/editor/hierarchyFilter.js';
const objects=[
  {id:'root',name:'Дом',parentId:null},
  {id:'child',name:'Дверь',parentId:'root'},
  {id:'leaf',name:'Ручка',parentId:'child'},
  {id:'other',name:'Дерево',parentId:null}
];
assert.equal(hierarchyFilter(objects,'  '),null);
assert.deepEqual([...hierarchyFilter(objects,'РУЧКА')].sort(),['child','leaf','root']);
assert.deepEqual([...hierarchyFilter(objects,'child')].sort(),['child','root']);
assert.deepEqual([...hierarchyFilter(objects,'не найдено')],[]);
assert.deepEqual([...hierarchyFilter([{id:'a',name:'A',parentId:'b'},{id:'b',name:'B',parentId:'a'}],'A')].sort(),['a','b']);
assert.deepEqual(objects.map(o=>o.id),['root','child','leaf','other']);
