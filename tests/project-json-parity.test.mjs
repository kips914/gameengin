import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {parseProjectJson} from '../engine/web/editor/projectJson.js';

// Compare acceptance of UTF-8 JSON by browser import and Python build guard.
const cases=[
 '{"a":1,"a":2}', '{"a":0,"\\u0061":1}',
 '{"x":[{"a":1,"a":2}]}', '{"x":[{"a":1},{"a":2}]}',
 '{"nested":{"s":"{[\\\":]}"},"t":"quote\\\" comma,"}',
 '{"x":NaN}', '{"x":Infinity}', '{"x":-Infinity}',
 '{"x":1,}', '{"x":"unterminated}', '{"__proto__":1,"__proto__":2}',
 '{"\\uD83D\\uDE00":0,"😀":1}',
 '['.repeat(128)+'0'+']'.repeat(128), '['.repeat(129)+'0'+']'.repeat(129)
];
let seed=91827;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
function make(depth) {
 if(depth<=0)return [null,true,false,rnd(9999),'{["x":,]}\\\n', 'Ж😀'][rnd(6)];
 if(rnd(2))return Array.from({length:rnd(5)},()=>make(depth-1));
 const obj={};for(let i=0,n=rnd(5);i<n;i++)obj['k'+i+['','"','\\','/','Ж'][rnd(5)]]=make(depth-1);return obj;
}
for(let i=0;i<1500;i++) {
 const json=JSON.stringify(make(5));cases.push(json);
 // Add a duplicate root key around an arbitrary valid nested document.
 if(i%3===0)cases.push('{"item":'+json+',"\\u0069tem":null}');
}
const script=`import json,sys\nfrom tools.build_scene import parse_project_json\ncases=json.load(sys.stdin)\nresult=[]\nfor s in cases:\n try: parse_project_json(s.encode('utf-8')); result.append(True)\n except (ValueError,RecursionError): result.append(False)\nprint(json.dumps(result))\n`;
const python=process.env.PYTHON || 'python3';
const py=JSON.parse(execFileSync(python,['-c',script],{input:JSON.stringify(cases),encoding:'utf8',maxBuffer:10*1024*1024}));
assert.equal(py.length,cases.length);
for(let i=0;i<cases.length;i++) {
 let js=true;try{parseProjectJson(cases[i]);}catch{js=false;}
 assert.equal(py[i],js,`case ${i}: ${cases[i].slice(0,200)}`);
}
console.log(`Project JSON: browser / Python builder agree on ${cases.length} deterministic cases`);
