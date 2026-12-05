import { AstraForgeEngine, MATERIAL_PRESETS } from '../engine/web/index.js';
import { SceneProject, createObject, newProject, MAX_OBJECTS, MAX_PROJECT_BYTES } from '../engine/web/editor/sceneProject.js';
import { applyProjectToEngine } from '../engine/web/editor/sceneRuntime.js';
import { MAX_ASSET_CHARS } from '../engine/web/editor/objAssets.js';
import { importGltfGeometry } from '../engine/web/editor/gltfGeometryImport.js';
import { selectedGltfResources } from '../engine/web/editor/gltfResources.js';
import { createFrameLoop } from './frameLoop.js';
import { inspectProjectImport } from '../engine/web/editor/projectImport.js';

const $ = id => document.getElementById(id);
const shapes = ['Куб','Сфера','Цилиндр','Тор','Капсула','Конус'];
let model = new SceneProject(), selected = null, engine = null;
let buildToken = null, buildApkNativeCore = false, playing = false, opening = false;
const status = text => { $('status').textContent = text; };
if (globalThis.astraStudio?.desktop) {
  document.title='AstraForge Studio · 4.0.0 Dev';
  document.querySelector('.brand small').textContent='Настольная студия · ранняя разработка';
  document.querySelector('a[href="../studio/index.html"]').hidden=true;
  document.querySelector('a[href="../README.md"]').hidden=true;
  $('save').textContent='Сохранить как…';
  $('buildInfo').textContent='Сборка EXE/APK из настольной студии ещё не подключена. Доступен существующий локальный Web-сборщик; см. документацию.';
}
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
  // Match the parent-first ordering used by the native scene exporters.
  const byId=new Map(p.objects.map(o=>[o.id,o])), exportOrder=new Map();
  function assignExportIndex(o) {if(exportOrder.has(o.id))return;if(o.parentId)assignExportIndex(byId.get(o.parentId));exportOrder.set(o.id,exportOrder.size+1);}
  for(const o of p.objects)assignExportIndex(o);
  const list=$('hierarchy'); list.replaceChildren();
  function appendBranch(parentId, depth) {
    for (const o of p.objects.filter(x=>x.parentId===parentId)) {
      const b=document.createElement('button'), label=document.createElement('span'), kind=document.createElement('small');
      label.textContent=(o.visible?'◇ ':'◌ ')+o.name; label.style.paddingLeft=`${Math.min(depth,12)*12}px`;
      kind.textContent=(o.assetId?(p.assets.find(a=>a.id===o.assetId)?.gltfMaterial?'glTF':'OBJ'):shapes[o.shape])+(o.components.some(c=>c.type==='RigidBody')?' · R':'')+(o.components.some(c=>c.type==='TransformAnimation')?' · A':'')+(o.components.some(c=>c.type==='Script')?' · S':'')+` · #${exportOrder.get(o.id)}`; kind.title='Номер объекта в нативной сборке'; b.append(label,kind);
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
    const asset=p.assets.find(a=>a.id===o.assetId); $('modelInfo').hidden=!asset; $('modelInfo').textContent=asset ? `${asset.gltfMaterial?'glTF материал':'OBJ'}: ${asset.name} · геометрия сохранена в проекте` : '';
    const body=o.components.find(c=>c.type==='RigidBody');$('bodyMode').value=body?.mode||'none'; $('bodyFields').hidden=!body;
    const anim=o.components.find(c=>c.type==='TransformAnimation'); $('animFields').hidden=!anim; $('animToggle').textContent=anim?'− Удалить анимацию':'＋ Анимация';
    $('animJson').value=anim ? JSON.stringify(anim,null,2) : '';
    const script=o.components.find(c=>c.type==='Script'); $('scriptFields').hidden=!script; $('scriptToggle').textContent=script?'− Удалить скрипт':'＋ Скрипт'; $('scriptSource').value=script?.source||'';
    if(body){$('bodyMass').value=body.mass;$('bodyRestitution').value=body.restitution;$('bodyFriction').value=body.friction;}
    for (const key of ['position','rotation','scale']) [...$(key).children].forEach((el,i)=>{el.value=o[key][i];});
  }
  $('map').value=p.environment.map; $('az').value=p.environment.sunAzimuth; $('el').value=p.environment.sunElevation;
  $('azVal').textContent=`${p.environment.sunAzimuth}°`; $('elVal').textContent=`${p.environment.sunElevation}°`;
  for(const id of ['new','open','add','importObj','importGltf','importGltfFolder','gltfKeepMaterial','shapeAdd','map','az','el','objName','objShape','objMaterial','parent','visible','bodyMode','bodyMass','bodyRestitution','bodyFriction','animToggle','animJson','animApply','scriptToggle','scriptSource','scriptApply','delete','duplicate']) $(id).disabled=playing;
  if (opening) $('open').disabled=true;
  if (o && o.assetId) $('objShape').disabled=true;
  if (o && p.assets.find(a=>a.id===o.assetId)?.gltfMaterial) $('objMaterial').disabled=true;
  if (o && o.components.some(c=>c.type==='TransformAnimation'||c.type==='Script')) $('bodyMode').disabled=true;
  if (o && o.components.some(c=>c.type==='RigidBody'||c.type==='Script')) $('animToggle').disabled=true;
  if (o && o.components.some(c=>c.type==='TransformAnimation'||c.type==='RigidBody')) $('scriptToggle').disabled=true;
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
$('importGltf').onclick=()=>$('gltfFiles').click();
$('importGltfFolder').onclick=()=>$('gltfFolder').click();
async function importSelectedGltf(e) {
  const files=Array.from(e.target.files), project=model, snapshot=model.data; e.target.value='';
  if (!files.length || playing) return;
  try {
    const roots=files.filter(f=>/\.(gltf|glb)$/i.test(f.name));
    if(roots.length!==1 || files.length>65)throw Error('Выберите один .gltf или .glb и его внешние файлы');
    if(files.reduce((sum,f)=>sum+f.size,0)>32*1024*1024)throw Error('Выбранные файлы превышают 32 МиБ');
    const keepMaterial=$('gltfKeepMaterial').checked;
    const warning=keepMaterial ? 'Импортируется только один непрозрачный базовый материал glTF. Другие типы и дополнительные карты пока не поддерживаются. Геометрия объединяется и нормализуется. Продолжить?' : 'Будет импортирована только статическая геометрия: иерархия объединяется, размер нормализуется, материалы и текстуры не сохраняются. Продолжить?';
    if(!confirm(warning))return;
    const root=roots[0], resources=await selectedGltfResources(files,root);
    const input=/\.glb$/i.test(root.name) ? await root.arrayBuffer() : await root.text();
    if(project!==model || snapshot!==model.data || playing)throw Error('Сцена изменилась или запущена игра: импорт отменён');
    const result=importGltfGeometry(input,resources,{keepMaterial});
    if(result.gltfMaterial?.texture) {
      const texture=result.gltfMaterial.texture;
      await new Promise((resolve,reject)=>{
        const image=new Image();
        image.onload=()=>image.naturalWidth===texture.width && image.naturalHeight===texture.height ? resolve() : reject(Error('Размер изображения не совпадает с заголовком'));
        image.onerror=()=>reject(Error('Не удалось декодировать текстуру glTF'));
        image.src=texture.uri;
      });
      if(project!==model || snapshot!==model.data || playing)throw Error('Сцена изменилась или запущена игра: импорт отменён');
    }
    const name=(root.name.replace(/\.(gltf|glb)$/i,'').trim()||'glTF модель').slice(0,100),id=createId(),assetId=createId();
    const asset={id:assetId,name,format:'obj',source:result.source};if(keepMaterial)asset.gltfMaterial=result.gltfMaterial;
    model.addObjAsset(asset,createObject(id,name));
    selected=id;refresh();status(`Импортировано треугольников: ${result.triangleCount}; ${keepMaterial?'базовый материал сохранён':'материалы и текстуры не сохранены'}`);
  } catch(err) {status(`Ошибка импорта: ${err.message}`);}
}
$('gltfFiles').onchange=importSelectedGltf; $('gltfFolder').onchange=importSelectedGltf;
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
$('scriptToggle').onclick=()=>change(()=>{
  const obj=model.getObject(selected);
  if(obj.components.some(c=>c.type==='Script')) model.removeComponent(selected,'Script');
  else model.addComponent(selected,{type:'Script',source:'function update(dt, self) {\n  // self.x/y/z — локальная позиция\n  // self.rotation.x/y/z — градусы; self.scale.x/y/z — масштаб\n}\n'});
});
$('scriptApply').onclick=()=>change(()=>model.updateComponent(selected,'Script',{source:$('scriptSource').value}));
$('play').onclick=()=>{if(!engine)return;try {applyProjectToEngine(engine,model.data,{simulate:true});playing=true;refresh(false);status('Игра: физика с фиксированным шагом');} catch(err) {status(err.message);}};
$('stop').onclick=()=>{playing=false;refresh();status('Остановлено: сцена восстановлена');};
$('quality').onchange=e=>{if(!engine)return;const modes={high:0,balanced:1,low:2};engine.astraSR.setGeneration(15);engine.astraSR.setMode(modes[e.target.value]);engine.renderer.hasHistory=false;status('Качество предпросмотра изменено');};
$('map').onchange=e=>change(()=>model.setEnvironment({map:+e.target.value}));
for (const [id,key] of [['az','sunAzimuth'],['el','sunElevation']]) $(id).onchange=e=>change(()=>model.setEnvironment({[key]:+e.target.value}));
$('undo').onclick=()=>change(()=>model.undo()); $('redo').onclick=()=>change(()=>model.redo());
$('new').onclick=()=>{if(!confirm('Создать новую сцену? Несохранённые изменения будут потеряны.'))return;model=new SceneProject(newProject()); selected=null;refresh();status('Новая сцена');};
$('open').onclick=()=>$('file').click();
function downloadBlob(blob,name) {
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;
  try {a.click();} finally {setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
function reviewImport(file,report) {
  const dialog=$('migrationDialog'), summary=$('migrationSummary');
  const lines=[`Предварительный отчёт (проект ещё не открыт)`, `Версия: v${report.sourceVersion} → v${report.targetVersion}`,
    `Добавлены значения по умолчанию: ${report.addedCount}`,
    `Изменены значения: ${report.changedCount}`,
    `Не сохраняются поля: ${report.discardedCount}`];
  for(const [title,kind] of [['Добавлено','added'],['Изменено','changed'],['Не сохраняется','discarded']]) {
    for(const path of report[kind+'Paths'].slice(0,12))lines.push(`${title}: ${path}`);
    if(report[kind+'Count']>12)lines.push(`… ещё ${report[kind+'Count']-12}; в отчёте до 128 путей для категории`);
  }
  summary.textContent=lines.join('\n');
  $('migrationContinue').disabled=true;
  $('migrationHint').textContent='Продолжить можно после запроса резервной копии.';
  $('migrationBackup').onclick=()=>{
    try {
      const safe=(file.name||'project.json').replace(/[\\/\x00-\x1f]/g,'_').slice(0,120);
      downloadBlob(file,`${safe}.backup.json`);
      $('migrationContinue').disabled=false;
      $('migrationHint').textContent='Проверьте, что браузер сохранил копию, прежде чем продолжить.';
    } catch(err) {$('migrationHint').textContent=`Не удалось запросить копию: ${err.message}`;}
  };
  $('migrationReport').onclick=()=>{
    try {downloadBlob(new Blob([JSON.stringify({format:'AstraForgeImportReport',version:1,status:'preview',...report},null,2)],{type:'application/json'}),'astraforge-import-report.json');}
    catch(err) {$('migrationHint').textContent=`Не удалось запросить отчёт: ${err.message}`;}
  };
  $('migrationCancel').onclick=()=>dialog.close('cancel');
  $('migrationContinue').onclick=()=>{if(!$('migrationContinue').disabled)dialog.close('continue');};
  return new Promise((resolve,reject)=>{
    dialog.returnValue='';
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='continue'),{once:true});
    try {dialog.showModal();} catch(err) {reject(err);}
  });
}
$('file').onchange=async e=>{
  const f=e.target.files[0],original=model,snapshot=model.data;e.target.value='';
  if(!f || playing || opening)return;
  opening=true;$('open').disabled=true;
  let applying=false;
  const check=()=>{if(model!==original || model.data!==snapshot || playing)throw Error('Сцена изменилась или запущена игра: открытие отменено');};
  try {
    if(f.size>MAX_PROJECT_BYTES)throw Error('Файл превышает 16 МиБ');
    const {project:loaded,report,requiresReview}=inspectProjectImport(await f.text());
    check();
    if(requiresReview && !await reviewImport(f,report)) {status('Открытие отменено; исходный файл не изменён');return;}
    check();
    if(engine) {applying=true;applyProjectToEngine(engine,loaded.data);applying=false;}
    model=loaded;selected=null;refresh(false);
    status(requiresReview?`Проект загружен: v${report.sourceVersion} → v${report.targetVersion}; несохранённых полей: ${report.discardedCount}`:'Проект загружен');
  } catch(err) {status(`Ошибка: ${err.message}${applying?' Предпросмотр мог измениться; сохраните текущий проект и перезагрузите редактор.':''}`);}
  finally {opening=false;$('open').disabled=playing;}
};
$('save').onclick=async()=>{
  if(globalThis.astraStudio?.desktop) {
    const current=model,snapshot=model.data;
    try {
      const result=await globalThis.astraStudio.saveScene(model.serialize());
      if(result.cancelled) {status('Сохранение отменено');return;}
      status(model===current && model.data===snapshot ? 'Проект сохранён' : 'Сохранена предыдущая версия сцены; новые изменения ещё не сохранены');
    } catch(err) {status(`Ошибка сохранения: ${err.message}`);}
    return;
  }
  const url=URL.createObjectURL(new Blob([model.serialize()],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='astraforge-scene.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Проект сохранён');
};
$('saveProfiler').onclick=()=>{if(!engine){status('Профайлер недоступен');return;}const url=URL.createObjectURL(new Blob([JSON.stringify(engine.profiler.snapshot(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='astraforge-profiler.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Снимок профайлера сохранён');};
window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault(); change(()=>e.shiftKey?model.redo():model.undo());} });
const canvas=$('viewport');
try {
  engine=new AstraForgeEngine(canvas); engine.renderer.onProjectTextureError=id=>status(`Не удалось загрузить текстуру модели ${id}`); engine.hyperOpt.setEnabled(false); engine.hyperOpt.forceCulling=true; engine.hyperOpt.forceSleep=true; engine.spinVelY=0; engine.autoRotate=false;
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
    if(stat>0.5){
      stat=0;const p=engine.profiler, fmt=v=>v===null?'н/д':`${v.toFixed(1)} мс`;
      const heap=p.jsHeapBytes===null?'н/д':`${(p.jsHeapBytes/1048576).toFixed(1)} МиБ`;
      $('stats').textContent=`${p.hasFrameSamples?Math.round(p.fps)+' render FPS ('+p.frameMs.toFixed(1)+' мс/кадр)':'render FPS: н/д'} · поток: ${fmt(p.mainThreadWallMs)} · GPU: ${fmt(p.gpuMs)} · физика: ${p.hasTimingSamples ? p.physicsMs.toFixed(2)+' мс' : 'н/д'} · JS heap: ${heap} · ${p.drawCalls} draw calls · ${p.triangles.toLocaleString()} треугольников`;
    }
  },err=>{$('error').hidden=false;$('error').textContent=`Ошибка рендера: ${err.message}`;});
  refresh(); loop.start();
} catch(err) { $('error').hidden=false; $('error').textContent=`Предпросмотр недоступен: ${err.message}. Редактирование и сохранение JSON остаются доступны.`; engine=null; refresh(); }

// Builds are available only on the explicitly started loopback editor server.
async function connectBuilder() {
  try {
    const r=await fetch('/api/editor-build',{cache:'no-store'});
    if (!r.ok) return;
    const info=await r.json(); if (typeof info.token !== 'string') return;
    buildToken=info.token; buildApkNativeCore=info.apkNativeCore===true; $('buildExe').disabled=false; $('buildApk').disabled=false;
    $('buildInfo').textContent=buildApkNativeCore ? 'Локальный сборщик подключён. Для APK с физикой или скриптами найден NDK; также нужны Zig и Android SDK.' : 'Локальный сборщик подключён. Zig и Android SDK нужны для сборки; для APK с физикой или скриптами настройте Android NDK и перезапустите сервер.';
  } catch { /* static hosting: editor still works */ }
}
async function buildTarget(target) {
  if (!buildToken) return;
  const scripted=model.data.objects.some(o=>o.components.some(c=>c.type==='Script'));
  if(target==='apk' && scripted && !buildApkNativeCore) {alert('Для APK со скриптами настройте Android NDK и перезапустите локальный сервер редактора.');return;}
  if(scripted && !confirm('Сцена содержит JavaScript. Это не защищённая песочница. Собирайте и запускайте только доверенный код. Продолжить?')) return;
  if (target==='apk' && !buildApkNativeCore && model.data.objects.some(o=>o.components.some(c=>c.type==='RigidBody'))) { alert('Для APK с экспериментальной физикой настройте ANDROID_NDK_HOME или ANDROID_NDK_ROOT и перезапустите локальный сервер редактора.'); return; }
  $('buildExe').disabled=$('buildApk').disabled=true; status(`Сборка ${target.toUpperCase()}…`);
  try {
    const response=await fetch('/api/editor-build/'+target,{method:'POST',headers:{'Content-Type':'application/json','X-Astra-Token':buildToken,...(scripted?{'X-Astra-Allow-Scripts':'yes'}:{})},body:model.serialize()});
    if(!response.ok) throw Error((await response.text()).slice(-1000));
    const blob=await response.blob(), url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download='AstraForge-Scene.'+target;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status(`${target.toUpperCase()} собран`);
  } catch(err) {status('Ошибка сборки: '+err.message);alert('Не удалось собрать: '+err.message);}
  finally {$('buildExe').disabled=$('buildApk').disabled=false;}
}
$('buildExe').onclick=()=>buildTarget('exe'); $('buildApk').onclick=()=>buildTarget('apk');
connectBuilder();
