import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProjectJson,MAX_PROJECT_JSON_DEPTH,MAX_PROJECT_JSON_KEYS} from '../engine/web/editor/projectJson.js';
import {inspectProjectImport} from '../engine/web/editor/projectImport.js';

const reject=text=>assert.throws(()=>parseProjectJson(text),/Повторяющийся ключ JSON/);
reject('{"a":1,"a":2}');
reject('{"outer":[{"value":1,"value":2}]}');
reject('{"a":1,"\\u0061":2}');
reject('{"\\uD83D\\uDE00":1,"😀":2}');
reject('{"__proto__":0,"__proto__":1}');
reject('{"x\\n":1,"x\\u000A":2}');
assert.deepEqual(parseProjectJson('{"a":1,"b":{"a":2},"c":[{"a":3},{"a":4}]}'),{a:1,b:{a:2},c:[{a:3},{a:4}]});
const tricky={empty:'',symbols:'{[":,]}\\"',nested:[{key:'"a": 0, "a": 1'},{key:'\\\\"'}]};
assert.deepEqual(parseProjectJson(JSON.stringify(tricky)),tricky);
assert.deepEqual(parseProjectJson('123'),123);
assert.throws(()=>parseProjectJson('{"a":1,}'),SyntaxError);
assert.throws(()=>parseProjectJson('"not closed'),SyntaxError);
assert.throws(()=>parseProjectJson(null),/текст/);
assert.throws(()=>inspectProjectImport(readFileSync('examples/invalid_duplicate_keys_scene.json','utf8')),/Повторяющийся ключ JSON "map"/);
const deep=n=>'['.repeat(n)+'0'+']'.repeat(n);
assert.doesNotThrow(()=>parseProjectJson(deep(MAX_PROJECT_JSON_DEPTH)));
assert.throws(()=>parseProjectJson(deep(MAX_PROJECT_JSON_DEPTH+1)),/глубокий/);
const many=n=>'{'+Array.from({length:n},(_,i)=>`"k${i}":0`).join(',')+'}';
assert.doesNotThrow(()=>parseProjectJson(many(MAX_PROJECT_JSON_KEYS)));
assert.throws(()=>parseProjectJson(many(MAX_PROJECT_JSON_KEYS+1)),/много ключей/);
// Fuzz valid nested JSON with lots of punctuation, escapes and reused keys in
// distinct objects. Native JSON.parse remains the syntax and value oracle.
let seed=1729;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
function generate(depth) {
 if(depth<=0)return [null,true,false,rnd(100),'{a:["b",c]}\\\n', '😀'][rnd(6)];
 if(rnd(2))return Array.from({length:rnd(5)},()=>generate(depth-1));
 const obj={};for(let i=0,n=rnd(5);i<n;i++)obj['key'+i+['','"','\\','/'][rnd(4)]]=generate(depth-1);return obj;
}
for(let i=0;i<2000;i++) {
 const text=JSON.stringify(generate(5));assert.deepEqual(parseProjectJson(text),JSON.parse(text));
}
console.log('Project JSON: duplicate keys, escapes, scope, bounds and 2000 valid documents OK');
