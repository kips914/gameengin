import {MAX_PROJECT_BYTES} from './sceneProject.js';

// JSON.parse silently keeps the final occurrence of duplicate object keys.
// This scanner runs only after JSON.parse has validated the syntax; it never
// constructs a second object tree and does not treat strings as syntax.
export const MAX_PROJECT_JSON_DEPTH = 128;
export const MAX_PROJECT_JSON_KEYS = 100000;

export function parseProjectJson(text) {
  if(typeof text!=='string')throw Error('Ожидается текст проекта');
  if(new TextEncoder().encode(text).length>MAX_PROJECT_BYTES)throw Error('Файл превышает 16 МиБ');
  const value=JSON.parse(text); // syntax authority, including numbers and escapes
  const stack=[]; // null is an array; objects carry their own key set
  let keys=0;
  for(let i=0;i<text.length;) {
    const c=text[i];
    if(c==='"') {
      const start=i++;
      while(i<text.length) {
        if(text[i]==='\\') {i+=2;continue;}
        if(text[i++]==='"')break;
      }
      const current=stack[stack.length-1];
      if(current && current.expectKey) {
        if(++keys>MAX_PROJECT_JSON_KEYS)throw Error(`Слишком много ключей JSON (максимум ${MAX_PROJECT_JSON_KEYS})`);
        const key=JSON.parse(text.slice(start,i));
        if(current.keys.has(key)) {
          // Quote controls, bound diagnostic length, and never echo field values.
          const label=JSON.stringify(key.length>80?key.slice(0,80)+'…':key);
          throw Error(`Повторяющийся ключ JSON ${label} (позиция ${start+1} в UTF-16)`);
        }
        current.keys.add(key);current.expectKey=false;
      }
      continue;
    }
    if(c==='{' || c==='[') {
      if(stack.length>=MAX_PROJECT_JSON_DEPTH)throw Error(`Слишком глубокий JSON (максимум ${MAX_PROJECT_JSON_DEPTH} уровней)`);
      stack.push(c==='{'?{keys:new Set(),expectKey:true}:null);
    } else if(c==='}' || c===']')stack.pop();
    else if(c===',') {const current=stack[stack.length-1];if(current)current.expectKey=true;}
    i++;
  }
  return value;
}
