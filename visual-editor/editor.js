import { AstraForgeEngine, MATERIAL_PRESETS } from '../engine/web/index.js';
import { SceneProject, createObject, newProject, MAX_OBJECTS } from '../engine/web/editor/sceneProject.js';
import { applyProjectToEngine } from '../engine/web/editor/sceneRuntime.js';
import { MAX_ASSET_CHARS } from '../engine/web/editor/objAssets.js';
import { createFrameLoop } from './frameLoop.js';

const $ = id => document.getElementById(id);
const shapes = ['Куб','Сфера','Цилиндр','Тор','Капсула','Конус'];
let model = new SceneProject(), selected = null, engine = null;
let buildToken = null, playing = false;
const status = text => { $('status').textContent = text; };
const createId = () => `obj_${globalThis.crypto?.randomUUID?.().replaceAll('-','') || Date.now().toString(36)+Math.random().toString(36).slice(2)}`;
for (const m of MATERIAL_PRESETS) { const opt = document.createElement('option'); opt.textContent=m.name; $('objMaterial').append(opt); opt.value=String($('objMaterial').length-1); }
for (const field of ['position','rotation','scale']) {
  for (let i=0;i<3;i++) {
    const input=document.createElement('input'); input.type='number'; input.step=field==='rotation'?'1':'0.1';
    input.setAttribute('aria-label',`${field} ${'XYZ'[i]}`); input.dataset.index=i;
    input.addEventListener('change',()=> {
      const o=model.data.objects.find(x=>x.id===selected); if(!o)return;
      const values=o[field].slice(); values[i]=Number(input.value);
      change(()=>model.update(selected,{[field]:values}));
    });
    $(field).append(input);
  }
}
function change(fn) { if(playing) { status('Остановите игру перед редактированием'); return; } try { fn(); refresh(); status('Изменения применены'); } catch(err) { status(err.message); refresh(); } }
function refresh(syncScene = true) {
  const p=model.data;
  $('objectCount').textContent=`${p.objects.length} / ${MAX_OBJECTS}`;
  $('undo').disabled=!model.undoStack.length; $('redo').disabled=!model.redoStack.length;
  const list=$('hierarchy'); list.replaceChildren();
  function appendBranch(parentId, depth) {
    for (const o of p.objects.filter(x=>x.parentId===parentId)) {
      const b=document.createElement('button'), label=document.createElement('span'), kind=document.createElement('small');
      label.textContent=(o.visible?'◇ ':'◌ ')+o.name; label.style.paddingLeft=`${Math.min(depth,12)*12}px`;
      kind.textContent=(o.assetId?'OBJ':shapes[o.shape])+(o.components.some(c=>c.type==='RigidBody')?' · R':'')+(o.components.some(c=>c.type==='TransformAnimation')?' · A':''); b.append(label,kind);
      b.classList.toggle('active',o.id===selected); b.addEventListener('click',()=>{selected=o.id; refresh(false);}); list.append(b);
      appendBranch(o.id,depth+1);
    }
  }
  appendBranch(null,0);
  const o=p.objects.find(x=>x.id===selected); if(!o)selected=null;
  $('inspector').hidden=!o; $('empty').hidden=!!o;
  if(o) {
    $('objName').value=o.name; $('objShape').value=o.shape; $('objMaterial').value=o.material; $('visible').checked=o.visible;
    const parent=$('parent');parent.replaceChildren();const root=document.createElement('option');root.value='';root.textContent='Корень сцены';parent.append(root);
    for(const candidate of p.objects) if(candidate.id!==o.id) {const opt=document.createElement('option');opt.value=candidate.id;opt.textContent=candidate.name;parent.append(opt);}
    parent.value=o.parentId || '';
    const asset=p.assets.find(a=>a.id===o.assetId); $('modelInfo').hidden=!asset; $('modelInfo').textContent=asset ? `OBJ: ${asset.name} · геометрия сохранена в проекте` : '';
    const body=o.components.find(c=>c.type==='RigidBody');$('bodyMode').value=body?.mode||'none'; $('bodyFields').hidden=!body;
    const anim=o.components.find(c=>c.type==='TransformAnimation'); $('animFields').hidden=!anim; $('animToggle').textContent=anim?'− Удалить анимацию':'＋ Анимация';
    $('animJson').value=anim ? JSON.stringify(anim,null,2) : '';
    if(body){$('bodyMass').value=body.mass;$('bodyRestitution').value=body.restitution;$('bodyFriction').value=body.friction;}
    for (const key of ['position','rotation','scale']) [...$(key).children].forEach((el,i)=>{el.value=o[key][i];});
  }
  $('map').value=p.environment.map; $('az').value=p.environment.sunAzimuth; $('el').value=p.environment.sunElevation;
  $('azVal').textContent=`${p.environment.sunAzimuth}°`; $('elVal').textContent=`${p.environment.sunElevation}°`;
  for(const id of ['new','open','add','importObj','shapeAdd','map','az','el','objName','objShape','objMaterial','parent','visible','bodyMode','bodyMass','bodyRestitution','bodyFriction','animToggle','animJson','animApply','delete','duplicate']) $(id).disabled=playing;
  if (o && o.assetId) $('objShape').disabled=true;
  if (o && o.components.some(c=>c.type==='TransformAnimation')) $('bodyMode').disabled=true;
  if (o && o.components.some(c=>c.type==='RigidBody')) $('animToggle').disabled=true;
  for(const field of ['position','rotation','scale']) for(const input of $(field).children) input.disabled=playing;
  $('undo').disabled=playing||!model.undoStack.length; $('redo').disabled=playing||!model.redoStack.length;
  $('play').disabled=playing||!engine; $('stop').disabled=!playing; $('modeLabel').textContent=playing?'ИГРА':'РЕДАКТОР';
  if (engine && syncScene && !playing) applyProjectToEngine(engine,p);
}
$('importObj').onclick=()=>$('objFile').click();
$('objFile').onchange=async e=>{
  const file=e.target.files[0], project=model; e.target.value='';
  if (!file || playing) return;
  try {
    if (!/\.obj$/i.test(file.name)) throw Error('Выберите файл .obj');
    // UTF-8 text can use up to four bytes per code point; character limit is checked again on parse.
    if (file.size > MAX_ASSET_CHARS * 4) throw Error('OBJ слишком большой');
    const source=await file.text();
    if (project!==model || playing) throw Error('Сцена изменилась или запущена игра: импорт отменён');
    const name=(file.name.replace(/\.obj$/i,'').trim() || 'OBJ модель').slice(0,100);
    const id=createId(), assetId=createId();
    change(()=>{ model.addObjAsset({id:assetId,name,format:'obj',source},createObject(id,name)); selected=id; });
  } catch(err) {status(`Ошибка импорта: ${err.message}`);}
};
$('add').onclick=()=>change(()=>{const id=createId(); model.add(createObject(id,`${shapes[+$('shapeAdd').value]} ${model.data.objects.length+1}`, +$('shapeAdd').value)); selected=id;});
$('delete').onclick=()=>{if(model.data.objects.some(o=>o.parentId===selected) && !confirm('Удалить объект вместе со всеми дочерними объектами?'))return;change(()=>{model.remove(selected);selected=null;});};
$('duplicate').onclick=()=>change(()=>{const old=model.data.objects.find(x=>x.id===selected); if(!old)return; const n=JSON.parse(JSON.stringify(old));n.id=createId();n.name=(n.name+' копия').slice(0,100);n.position[0]=Math.min(1000,n.position[0]+1);model.add(n);selected=n.id;});
$('objName').onchange=e=>change(()=>model.update(selected,{name:e.target.value.trim()}));
$('objShape').onchange=e=>change(()=>model.update(selected,{shape:+e.target.value}));
$('objMaterial').onchange=e=>change(()=>model.update(selected,{material:+e.target.value}));
$('visible').onchange=e=>change(()=>model.update(selected,{visible:e.target.checked}));
$('parent').onchange=e=>change(()=>model.setParent(selected,e.target.value||null));
$('bodyMode').onchange=e=>change(()=>{
  const obj=model.getObject(selected), body=obj.components.find(c=>c.type==='RigidBody'), mode=e.target.value;
  if(mode==='none' && body) model.removeComponent(selected,'RigidBody');
  else if(mode!=='none' && body) model.updateComponent(selected,'RigidBody',{mode});
  else if(mode!=='none') model.addComponent(selected,{type:'RigidBody',mode,mass:1,restitution:0.2,friction:0.5});
});
for(const [id,key] of [['bodyMass','mass'],['bodyRestitution','restitution'],['bodyFriction','friction']]) $(id).onchange=e=>change(()=>model.updateComponent(selected,'RigidBody',{[key]:Number(e.target.value)}));
$('animToggle').onclick=()=>change(()=>{
  const obj=model.getObject(selected), existing=obj.components.some(c=>c.type==='TransformAnimation');
  if(existing) model.removeComponent(selected,'TransformAnimation');
  else model.addComponent(selected,{type:'TransformAnimation',duration:2,loop:true,keys:[
    {time:0,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},
    {time:2,position:[0,0,0],rotation:[0,360,0],scale:[1,1,1]}
  ]});
});
$('animApply').onclick=()=>{
  if(playing)return;
  try {
    const c=JSON.parse($('animJson').value); if(c.type!=='TransformAnimation')throw Error('Ожидается компонент TransformAnimation');
    model.updateComponent(selected,'TransformAnimation',c);refresh();status('Ключи анимации применены');
  } catch(err) {status(`Ошибка анимации: ${err.message}`);}
};
$('play').onclick=()=>{if(!engine)return;try {applyProjectToEngine(engine,model.data,{simulate:true});playing=true;refresh(false);status('Игра: физика с фиксированным шагом');} catch(err) {status(err.message);}};
$('stop').onclick=()=>{playing=false;refresh();status('Остановлено: сцена восстановлена');};
$('quality').onchange=e=>{if(!engine)return;const modes={high:0,balanced:1,low:2};engine.astraSR.setGeneration(15);engine.astraSR.setMode(modes[e.target.value]);engine.renderer.hasHistory=false;status('Качество предпросмотра изменено');};
$('map').onchange=e=>change(()=>model.setEnvironment({map:+e.target.value}));
for (const [id,key] of [['az','sunAzimuth'],['el','sunElevation']]) $(id).onchange=e=>change(()=>model.setEnvironment({[key]:+e.target.value}));
$('undo').onclick=()=>change(()=>model.undo()); $('redo').onclick=()=>change(()=>model.redo());
$('new').onclick=()=>{if(!confirm('Создать новую сцену? Несохранённые изменения будут потеряны.'))return;model=new SceneProject(newProject()); selected=null;refresh();status('Новая сцена');};
$('open').onclick=()=>$('file').click();
$('file').onchange=async e=>{const original=model;try {const f=e.target.files[0]; if(!f || playing)return; if(f.size>4194304)throw Error('Файл превышает 4 МБ'); const parsed=JSON.parse(await f.text()); const loaded=new SceneProject(parsed); if (model!==original || playing) throw Error('Сцена изменилась или запущена игра: открытие отменено'); if(engine) applyProjectToEngine(engine,loaded.data); model=loaded;selected=null;refresh(false);status('Проект загружен');} catch(err){status(`Ошибка: ${err.message}`);} finally {e.target.value='';}};
$('save').onclick=()=>{const url=URL.createObjectURL(new Blob([model.serialize()],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='astraforge-scene.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Проект сохранён');};
window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault(); change(()=>e.shiftKey?model.redo():model.undo());} });
const canvas=$('viewport');
try {
  engine=new AstraForgeEngine(canvas); engine.hyperOpt.setEnabled(false); engine.hyperOpt.forceCulling=true; engine.hyperOpt.forceSleep=true; engine.spinVelY=0; engine.autoRotate=false;
  engine.camera.distance=8; engine.camera.pitch=0.35; engine.touchMode='camera';
  engine.astraSR.setGeneration(15); engine.astraSR.setMode(1); engine.chronoFrame.setMode(0);
  let drag=null;
  canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!drag)return;engine.onPointerDrag(e.clientX-drag.x,e.clientY-drag.y,true);drag={x:e.clientX,y:e.clientY};});
  const end=()=>{drag=null;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
  canvas.addEventListener('wheel',e=>{e.preventDefault();engine.onZoom(e.deltaY>0?1.08:0.92);},{passive:false});
  let stat=0;
  const loop=createFrameLoop(document,requestAnimationFrame,cancelAnimationFrame,dt=>{
    engine.step(dt);stat+=dt;
    if(stat>0.5){stat=0;$('stats').textContent=`${Math.round(engine.profiler.fps)} FPS · ${engine.profiler.drawCalls} draw calls · ${engine.profiler.triangles.toLocaleString()} треугольников`;}
  },err=>{$('error').hidden=false;$('error').textContent=`Ошибка рендера: ${err.message}`;});
  refresh(); loop.start();
} catch(err) { $('error').hidden=false; $('error').textContent=`Предпросмотр недоступен: ${err.message}. Редактирование и сохранение JSON остаются доступны.`; engine=null; refresh(); }

// Builds are available only on the explicitly started loopback editor server.
async function connectBuilder() {
  try {
    const r=await fetch('/api/editor-build',{cache:'no-store'});
    if (!r.ok) return;
    const info=await r.json(); if (typeof info.token !== 'string') return;
    buildToken=info.token; $('buildExe').disabled=false; $('buildApk').disabled=false;
    $('buildInfo').textContent='Локальный сборщик подключён. Понадобятся Zig и Android SDK.';
  } catch { /* static hosting: editor still works */ }
}
async function buildTarget(target) {
  if (!buildToken) return;
  if (model.data.assets.length || model.data.objects.some(o=>o.parentId || o.components.length || o.assetId)) { alert('Сборщик EXE/APK пока не поддерживает OBJ, иерархию и физические компоненты. Для сборки нужна сцена без них.'); return; }
  $('buildExe').disabled=$('buildApk').disabled=true; status(`Сборка ${target.toUpperCase()}…`);
  try {
    const response=await fetch('/api/editor-build/'+target,{method:'POST',headers:{'Content-Type':'application/json','X-Astra-Token':buildToken},body:model.serialize()});
    if(!response.ok) throw Error((await response.text()).slice(-1000));
    const blob=await response.blob(), url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download='AstraForge-Scene.'+target;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status(`${target.toUpperCase()} собран`);
  } catch(err) {status('Ошибка сборки: '+err.message);alert('Не удалось собрать: '+err.message);}
  finally {$('buildExe').disabled=$('buildApk').disabled=false;}
}
$('buildExe').onclick=()=>buildTarget('exe'); $('buildApk').onclick=()=>buildTarget('apk');
connectBuilder();
