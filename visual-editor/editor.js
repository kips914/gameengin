import { AstraForgeEngine, MATERIAL_PRESETS } from '../engine/web/index.js';
import { SceneProject, createObject, newProject, MAX_OBJECTS, MAX_PROJECT_BYTES } from '../engine/web/editor/sceneProject.js';
import { applyProjectToEngine } from '../engine/web/editor/sceneRuntime.js';
import { MAX_ASSET_CHARS, MAX_ASSETS } from '../engine/web/editor/objAssets.js';
import { importGltfGeometry } from '../engine/web/editor/gltfGeometryImport.js';
import { selectedGltfResources } from '../engine/web/editor/gltfResources.js';
import { createFrameLoop } from './frameLoop.js';
import { inspectProjectImport } from '../engine/web/editor/projectImport.js';
import { EditorLog } from '../engine/web/editor/editorLog.js';
import { exportPrefab, importPrefab } from '../engine/web/editor/prefab.js';
import { EditorDrafts } from '../engine/web/editor/editorDrafts.js';
import { hierarchyFilter } from '../engine/web/editor/hierarchyFilter.js';
import { sceneScripts } from '../engine/web/editor/scriptIndex.js';
import { pickProjectObject, focusProjectObject } from '../engine/web/editor/viewportPick.js';
import { PlayClock } from '../engine/web/editor/playClock.js';
import { inspectRuntimeEntity, formatRuntimeInspection } from '../engine/web/editor/runtimeInspection.js';
import { snapLocalPosition } from '../engine/web/editor/gridSnap.js';
import { setEditorFov, resetEditorCamera } from '../engine/web/editor/editorCamera.js';
import { ViewportNavigation } from '../engine/web/editor/viewportNavigation.js';
import { projectCameraPose, snapshotView, applyView, cameraHasMovingAncestor } from '../engine/web/editor/gameCamera.js';
import { updateProjectCamera } from '../engine/web/core/projectCameraPose.js';
import { createAssetReport } from '../engine/web/editor/assetReport.js';
import { setAnimationDuration, setAnimationLoop, setAnimationKeyValue, setAnimationKeyTime, insertAnimationKey, removeAnimationKey } from '../engine/web/editor/animationCommands.js';

const $ = id => document.getElementById(id);
const shapes = ['Куб','Сфера','Цилиндр','Тор','Капсула','Конус'];
let model = new SceneProject(), selected = null, engine = null;
let buildToken = null, buildApkNativeCore = false, playing = false, opening = false;
let editorViewBeforePlay=null,gameCameraActive=false,previewHasInertScripts=false;
const playClock=new PlayClock(),viewportNavigation=new ViewportNavigation();
// Desktop file capabilities refer only to paths explicitly selected by the user.
let desktopFileToken=null, desktopProtectSource=false;
// History state identities distinguish the saved revision from later edits.
let savedModel=model,savedData=model.data,savedState=model.state,documentHasFile=false;
const drafts=new EditorDrafts(),collapsedBranches=new Set();
// Form fields generally commit on change/blur, so preserve their pending text
// in the browser's close warning even before the model has been updated.
let focusedField=null,focusedValue='';
document.addEventListener('focusin',event=>{
  const field=event.target;
  focusedField=field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;
  focusedValue=focusedField?.value ?? '';
});
document.addEventListener('focusout',event=>{if(event.target===focusedField)focusedField=null;});
window.addEventListener('beforeunload',event=>{
  if(globalThis.astraStudio?.desktop)return; // Electron has its own native close confirmation.
  if(hasUnsavedModel() || drafts.size || (focusedField && focusedField.value!==focusedValue)) {
    event.preventDefault();event.returnValue='';
  }
});
let recoveryReady=false,recoveryChain=Promise.resolve(),recoveryScheduled=false,lastRecoveryModel=null,lastRecoveryData=null;
function hasUnsavedModel() {return model!==savedModel || model.state!==savedState || desktopProtectSource;}
function updateDocumentState() {
  const changed=hasUnsavedModel();
  $('documentState').textContent=drafts.size?`Есть неприменённые черновики: ${drafts.size}`:(changed?'Есть изменения':(documentHasFile?'Нет изменений':'Новая сцена'));
  $('draftSummary').hidden=!drafts.size;
  $('draftCount').textContent=String(drafts.size);
}
function componentText(id,type) {
  const component=model.data.objects.find(o=>o.id===id)?.components.find(c=>c.type===type);
  if(!component)return null;
  return type==='Script'?component.source:JSON.stringify(component,null,2);
}
function requireNoDrafts() {
  if(!drafts.size)return true;
  status('Примените или отбросьте все черновики перед этой операцией');return false;
}
$('discardAllDrafts').onclick=()=>{
  if(!drafts.size || !confirm('Отбросить все неприменённые черновики скриптов и анимации?'))return;
  drafts.clear();refresh(false);status('Черновики отброшены');
};
const editorLog=new EditorLog();
function renderConsole() {
  if($('consolePanel').hidden)return;
  const report=editorLog.snapshot();
  $('consoleLog').textContent=(report.dropped?`Пропущено старых сообщений: ${report.dropped}\n`:'')+
    report.entries.map(item=>`${item.timestamp} [${item.level}] ${item.message}`).join('\n');
  $('consoleLog').scrollTop=$('consoleLog').scrollHeight;
}
const status = text => {
  $('status').textContent = text;
  editorLog.add(/ошибка|не удалось|недоступ/i.test(text)?'error':'info',text);renderConsole();
};
if (globalThis.astraStudio?.desktop) {
  document.title='AstraForge Studio · 4.0.0 Dev';
  document.querySelector('.brand small').textContent='Настольная студия · ранняя разработка';
  document.querySelector('a[href="../studio/index.html"]').hidden=true;
  document.querySelector('a[href="../README.md"]').hidden=true;
  $('save').textContent='Сохранить';
  $('saveAs').hidden=false;
  $('buildInfo').textContent='Экспериментальный экспорт: Windows требует настроенную WSL, инструменты Linux и Android NDK для APK. Сборки и работа на устройствах не проверены.';
  $('buildDoctor').hidden=false;
}
$('toggleConsole').onclick=()=>{
  $('consolePanel').hidden=!$('consolePanel').hidden;
  $('toggleConsole').setAttribute('aria-expanded',String(!$('consolePanel').hidden));renderConsole();
};
$('closeConsole').onclick=()=>{ $('consolePanel').hidden=true;$('toggleConsole').setAttribute('aria-expanded','false'); };
$('clearLog').onclick=()=>{editorLog.clear();renderConsole();};
$('exportLog').onclick=()=>{
  try {downloadBlob(new Blob([JSON.stringify(editorLog.snapshot(),null,2)],{type:'application/json'}),'astraforge-editor-log.json');status('Запрошено сохранение журнала');}
  catch(err) {status(`Ошибка сохранения журнала: ${err.message}`);}
};
window.addEventListener('error',event=>{editorLog.add('error',event.message || 'Ошибка выполнения редактора');renderConsole();});
window.addEventListener('unhandledrejection',event=>{editorLog.add('error',event.reason?.message || 'Необработанная ошибка операции');renderConsole();});
editorLog.add('info','Редактор запущен');
const createId = () => `obj_${globalThis.crypto?.randomUUID?.().replaceAll('-','') || Date.now().toString(36)+Math.random().toString(36).slice(2)}`;
for (const m of MATERIAL_PRESETS) { const opt = document.createElement('option'); opt.textContent=m.name; $('objMaterial').append(opt); opt.value=String($('objMaterial').length-1); }
for (const field of ['position','rotation','scale']) {
  for (let i=0;i<3;i++) {
    const input=document.createElement('input'); input.type='number'; input.step=field==='rotation'?'1':'0.1';
    input.setAttribute('aria-label',`${field} ${'XYZ'[i]}`); input.dataset.index=i;
    input.addEventListener('change',()=> {
      const o=model.data.objects.find(x=>x.id===selected); if(!o)return;
      change(()=>{
        const values=o[field].slice(),value=input.valueAsNumber;
        values[i]=field==='position' && $('snapEnabled').checked ? snapLocalPosition(value,$('snapSpacing').valueAsNumber) : value;
        model.update(selected,{[field]:values});
      });
    });
    $(field).append(input);
  }
}
function change(fn) {
  if(playing) { status('Остановите игру перед редактированием'); return; }
  try {fn();refresh();status('Изменения применены');}
  catch(err) {
    // A failed runtime refresh must not recursively retry the same failure.
    // The authoring model may already contain a valid committed edit.
    status(`Ошибка: ${err.message}. Проверьте сцену и предпросмотр перед продолжением.`);
    try {refresh(false);} catch(_) { /* Preserve the original error. */ }
  }
}
function renderDraftNotice(type) {
  const draft=drafts.get(selected,type),current=componentText(selected,type);
  const notice=$(type==='Script'?'scriptDraftNotice':'animDraftNotice');
  notice.hidden=!draft;
  notice.textContent=draft?(draft.base!==current?'Компонент изменился с момента редактирования. Отбросьте черновик, чтобы не перезаписать изменения.':'Черновик ещё не применён и не входит в сцену.') : '';
  $(type==='Script'?'scriptDiscardDraft':'animDiscardDraft').disabled=playing || !draft;
  if(type==='TransformAnimation') {
    const visual=$('animationVisual').querySelector('fieldset');if(visual)visual.disabled=playing || !!draft;
  }
  updateDocumentState();
}
for(const [element,type] of [['animJson','TransformAnimation'],['scriptSource','Script']]) {
  $(element).addEventListener('input',()=>{
    const base=componentText(selected,type);if(base===null)return;
    drafts.update(selected,type,base,$(element).value);renderDraftNotice(type);
  });
}
for(const [element,type] of [['animDiscardDraft','TransformAnimation'],['scriptDiscardDraft','Script']]) {
  $(element).onclick=()=>{drafts.discard(selected,type);refresh(false);status('Черновик отброшен');};
}
function renderAnimation(component) {
  const target=$('animationVisual');target.replaceChildren();if(!component)return;
  const objectId=selected,group=document.createElement('fieldset');group.className='animation-controls';
  group.disabled=playing || !!drafts.get(objectId,'TransformAnimation');
  const legend=document.createElement('legend');legend.textContent='Ключи и параметры';group.append(legend);
  function update(fn) {
    if(playing || selected!==objectId || drafts.get(objectId,'TransformAnimation'))return;
    change(()=>{const current=model.getObject(objectId)?.components.find(c=>c.type==='TransformAnimation');if(!current)throw Error('Анимация не найдена');model.updateComponent(objectId,'TransformAnimation',fn(current));});
  }
  function numberField(label,value,onChange) {
    const wrap=document.createElement('label'),input=document.createElement('input');
    wrap.textContent=label;input.type='number';input.step='any';input.value=String(value);
    input.addEventListener('change',()=>onChange(input.valueAsNumber));wrap.append(input);return wrap;
  }
  group.append(numberField('Длительность, с',component.duration,value=>update(c=>setAnimationDuration(c,value))));
  const loopLabel=document.createElement('label'),loop=document.createElement('input');loop.type='checkbox';loop.checked=component.loop;loopLabel.className='checkbox';loopLabel.append(loop,document.createTextNode(' Повторять'));loop.onchange=()=>update(c=>setAnimationLoop(c,loop.checked));group.append(loopLabel);
  component.keys.forEach((key,index)=>{
    const card=document.createElement('div');card.className='animation-key';
    const title=document.createElement('strong');title.textContent=`Ключ ${index+1}`;card.append(title);
    const time=numberField('Время, с',key.time,value=>update(c=>setAnimationKeyTime(c,index,value)));
    time.querySelector('input').disabled=index===0 || index===component.keys.length-1;card.append(time);
    for(const [field,label] of [['position','Смещение'],['rotation','Поворот °'],['scale','Множитель масштаба']]) {
      const caption=document.createElement('div');caption.className='field-label';caption.textContent=label+' · XYZ';card.append(caption);
      const row=document.createElement('div');row.className='triplet';
      key[field].forEach((value,axis)=>{
        const input=document.createElement('input');input.type='number';input.step='any';input.value=String(value);input.setAttribute('aria-label',`${label} ${'XYZ'[axis]}, ключ ${index+1}`);
        input.onchange=()=>update(c=>setAnimationKeyValue(c,index,field,axis,input.valueAsNumber));row.append(input);
      });card.append(row);
    }
    const actions=document.createElement('div');actions.className='animation-actions';
    if(index<component.keys.length-1) {const insert=document.createElement('button');insert.type='button';insert.textContent='＋ Ключ после';insert.disabled=component.keys.length>=64;insert.onclick=()=>update(c=>insertAnimationKey(c,index));actions.append(insert);}
    if(index>0 && index<component.keys.length-1) {const remove=document.createElement('button');remove.type='button';remove.textContent='Удалить ключ';remove.onclick=()=>update(c=>removeAnimationKey(c,index));actions.append(remove);}
    card.append(actions);group.append(card);
  });
  target.append(group);
}
function refreshRuntimeInspection() {
  $('runtimeInspection').hidden=!playing || !selected;
  if(!playing || !selected)return;
  const entity=engine?.entities.find(item=>item.isProjectObject && item.projectId===selected);
  $('runtimeValues').textContent=formatRuntimeInspection(inspectRuntimeEntity(entity));
}
function refresh(syncScene = true) {
  const p=model.data;
  $('objectCount').textContent=`${p.objects.length} / ${MAX_OBJECTS}`;
  $('sceneName').value=p.name;updateDocumentState();
  $('undo').disabled=!model.undoStack.length; $('redo').disabled=!model.redoStack.length;
  // Match the parent-first ordering used by the native scene exporters.
  const byId=new Map(p.objects.map(o=>[o.id,o])), exportOrder=new Map();
  function assignExportIndex(o) {if(exportOrder.has(o.id))return;if(o.parentId)assignExportIndex(byId.get(o.parentId));exportOrder.set(o.id,exportOrder.size+1);}
  for(const o of p.objects)assignExportIndex(o);
  const list=$('hierarchy'),filter=hierarchyFilter(p.objects,$('hierarchySearch').value);list.replaceChildren();
  $('hierarchyNoMatches').hidden=!filter || filter.size>0;
  function appendBranch(parentId, depth,container) {
    for (const o of p.objects.filter(x=>x.parentId===parentId && (!filter || filter.has(x.id)))) {
      const children=p.objects.some(x=>x.parentId===o.id && (!filter || filter.has(x.id)));
      const row=document.createElement('div'),toggle=document.createElement('span');row.className='tree-row';
      row.style.paddingLeft=`${Math.min(depth,12)*12}px`;
      toggle.className='tree-toggle';
      if(children) {
        const open=!!filter || !collapsedBranches.has(o.id);
        toggle.textContent=open?'▾':'▸';toggle.setAttribute('role','button');toggle.tabIndex=filter?-1:0;
        toggle.setAttribute('aria-label',`${open?'Свернуть':'Развернуть'} ${o.name}`);toggle.setAttribute('aria-expanded',String(open));
        if(filter)toggle.setAttribute('aria-disabled','true');
        const flip=()=>{if(filter)return;if(collapsedBranches.has(o.id))collapsedBranches.delete(o.id);else collapsedBranches.add(o.id);refresh(false);[...$('hierarchy').querySelectorAll('.tree-toggle')].find(item=>item.dataset.objectId===o.id)?.focus();};
        toggle.dataset.objectId=o.id;toggle.onclick=flip;toggle.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();flip();}};
      } else {toggle.textContent='';toggle.setAttribute('aria-hidden','true');}
      const b=document.createElement('button'),label=document.createElement('span'),kind=document.createElement('small');
      b.type='button';label.textContent=(o.visible?'◇ ':'◌ ')+o.name;
      kind.textContent=(o.components.some(c=>c.type==='Camera')?'Камера':o.assetId?(p.assets.find(a=>a.id===o.assetId)?.gltfMaterial?'glTF':'OBJ'):shapes[o.shape])+(o.components.some(c=>c.type==='RigidBody')?' · R':'')+(o.components.some(c=>c.type==='TransformAnimation')?' · A':'')+(o.components.some(c=>c.type==='Script')?' · S':'')+` · #${exportOrder.get(o.id)}`;kind.title='Номер объекта в нативной сборке';b.append(label,kind);
      b.classList.toggle('active',o.id===selected);b.addEventListener('click',()=>{selected=o.id;refresh(false);});row.append(toggle,b);container.append(row);
      if(children && (filter || !collapsedBranches.has(o.id)))appendBranch(o.id,depth+1,container);
    }
  }
  appendBranch(null,0,list);
  const scripts=sceneScripts(p.objects),scriptList=$('scriptList');scriptList.replaceChildren();$('scriptCount').textContent=String(scripts.length);
  if(!scripts.length){const empty=document.createElement('div');empty.className='asset-empty';empty.textContent='Добавьте компонент «Скрипт» объекту сцены.';scriptList.append(empty);}
  for(const script of scripts) {
    const button=document.createElement('button');button.type='button';button.textContent=`${script.name} · ${script.id}`;button.title='Выбрать объект и открыть его скрипт';
    button.onclick=()=>{
      let object=byId.get(script.id);while(object?.parentId){collapsedBranches.delete(object.parentId);object=byId.get(object.parentId);}
      $('hierarchySearch').value='';selected=script.id;refresh(false);
      if(!playing){$('scriptSource').scrollIntoView({block:'nearest'});$('scriptSource').focus();}
    };scriptList.append(button);
  }
  const assetList=$('assetList');assetList.replaceChildren();$('assetCount').textContent=`${p.assets.length} / ${MAX_ASSETS}`;
  if(!p.assets.length) {const empty=document.createElement('div');empty.className='asset-empty';empty.textContent='Импортируйте OBJ или glTF/GLB, чтобы добавить модель.';assetList.append(empty);}
  for(const asset of p.assets) {
    const uses=p.objects.filter(object=>object.assetId===asset.id).length;
    const card=document.createElement('div');card.className='asset-item';
    const title=document.createElement('strong');title.textContent=asset.name;title.title=asset.name;
    const detail=document.createElement('small');detail.textContent=`${asset.gltfMaterial?'glTF материал':'OBJ'} · экземпляров: ${uses}`;
    const actions=document.createElement('div');actions.className='actions';
    const add=document.createElement('button');add.textContent='+ В сцену';add.disabled=playing||p.objects.length>=MAX_OBJECTS;
    add.onclick=()=>change(()=>{const id=createId();model.addAssetInstance(asset.id,createObject(id,asset.name));selected=id;});
    const remove=document.createElement('button');remove.textContent='Удалить';remove.disabled=playing||uses>0;
    remove.title=uses?'Ресурс используется объектами сцены':'Удалить неиспользуемый ресурс';
    remove.onclick=()=>{if(confirm(`Удалить неиспользуемый ресурс «${asset.name}»?`))change(()=>model.removeUnusedAsset(asset.id));};
    actions.append(add,remove);card.append(title,detail,actions);assetList.append(card);
  }
  $('pruneAssets').disabled=playing || !p.assets.some(asset=>!p.objects.some(object=>object.assetId===asset.id));
  const o=p.objects.find(x=>x.id===selected); if(!o)selected=null;
  $('inspector').hidden=!o; $('empty').hidden=!!o;
  if(o) {
    $('objName').value=o.name; $('objShape').value=o.shape; $('objMaterial').value=o.material; $('visible').checked=o.visible;
    const parent=$('parent');parent.replaceChildren();const root=document.createElement('option');root.value='';root.textContent='Корень сцены';parent.append(root);
    for(const candidate of p.objects) if(candidate.id!==o.id) {const opt=document.createElement('option');opt.value=candidate.id;opt.textContent=candidate.name;parent.append(opt);}
    parent.value=o.parentId || '';
    const asset=p.assets.find(a=>a.id===o.assetId); $('modelInfo').hidden=!asset; $('modelInfo').textContent=asset ? `${asset.gltfMaterial?'glTF материал':'OBJ'}: ${asset.name} · геометрия сохранена в проекте` : '';
    const camera=o.components.find(c=>c.type==='Camera');$('gameCameraFields').hidden=!camera;if(camera)$('gameCameraFov').value=camera.fov;
    const body=o.components.find(c=>c.type==='RigidBody');$('bodyMode').value=body?.mode||'none'; $('bodyFields').hidden=!body;
    const anim=o.components.find(c=>c.type==='TransformAnimation'); $('animFields').hidden=!anim; $('animToggle').textContent=anim?'− Удалить анимацию':'＋ Анимация';
    $('animJson').value=anim ? (drafts.get(o.id,'TransformAnimation')?.value ?? JSON.stringify(anim,null,2)) : '';
    renderAnimation(anim);renderDraftNotice('TransformAnimation');
    const script=o.components.find(c=>c.type==='Script'); $('scriptFields').hidden=!script; $('scriptToggle').textContent=script?'− Удалить скрипт':'＋ Скрипт'; $('scriptSource').value=script ? (drafts.get(o.id,'Script')?.value ?? script.source) : '';
    renderDraftNotice('Script');
    if(body){$('bodyMass').value=body.mass;$('bodyRestitution').value=body.restitution;$('bodyFriction').value=body.friction;}
    for (const key of ['position','rotation','scale']) [...$(key).children].forEach((el,i)=>{el.value=o[key][i];});
  }
  $('map').value=p.environment.map; $('az').value=p.environment.sunAzimuth; $('el').value=p.environment.sunElevation;
  $('azVal').textContent=`${p.environment.sunAzimuth}°`; $('elVal').textContent=`${p.environment.sunElevation}°`;
  for(const id of ['new','open','add','importObj','importObjAsset','importPrefab','importGltf','importGltfFolder','gltfKeepMaterial','shapeAdd','sceneName','map','az','el','objName','objShape','objMaterial','parent','visible','bodyMode','bodyMass','bodyRestitution','bodyFriction','animToggle','animJson','animApply','scriptToggle','scriptSource','scriptApply','delete','duplicate','duplicateTree','exportPrefab']) $(id).disabled=playing;
  if (opening) $('open').disabled=true;
  $('addCamera').disabled=playing || p.objects.length>=MAX_OBJECTS || p.objects.some(obj=>obj.components.some(c=>c.type==='Camera'));
  $('gameCameraFov').disabled=playing;
  $('cameraFov').disabled=$('cameraReset').disabled=!engine || (playing && gameCameraActive);
  $('focusObject').disabled=playing || !engine || !o;
  $('snapEnabled').disabled=playing;$('snapSpacing').disabled=playing || !$('snapEnabled').checked;
  if (o?.components.some(c=>c.type==='Camera')) {$('objShape').disabled=true;$('objMaterial').disabled=true;$('bodyMode').disabled=true;$('animToggle').disabled=true;$('scriptToggle').disabled=true;}
  if (o && o.assetId) $('objShape').disabled=true;
  if (o && p.assets.find(a=>a.id===o.assetId)?.gltfMaterial) $('objMaterial').disabled=true;
  if (o && o.components.some(c=>c.type==='TransformAnimation'||c.type==='Script')) $('bodyMode').disabled=true;
  if (o && o.components.some(c=>c.type==='RigidBody'||c.type==='Script')) $('animToggle').disabled=true;
  if (o && o.components.some(c=>c.type==='TransformAnimation'||c.type==='RigidBody')) $('scriptToggle').disabled=true;
  for(const field of ['position','rotation','scale']) for(const input of $(field).children) input.disabled=playing;
  $('undo').disabled=playing||!model.undoStack.length; $('redo').disabled=playing||!model.redoStack.length;
  $('play').disabled=playing||!engine; $('stop').disabled=!playing;
  $('pause').disabled=!playing;$('pause').textContent=playClock.state==='paused'?'▶ Продолжить':'⏸ Пауза';
  $('stepFrame').disabled=playClock.state!=='paused';
  $('modeLabel').textContent=playClock.state==='paused'?'ПАУЗА':playing?'ИГРА':'РЕДАКТОР';
  if (engine && syncScene && !playing) applyProjectToEngine(engine,p);
  refreshRuntimeInspection();
}
$('snapEnabled').onchange=()=>{$('snapSpacing').disabled=playing || !$('snapEnabled').checked;};
$('focusObject').onclick=()=>{
  if(playing || !engine || !selected)return;
  try {
    const entity=engine.entities.find(item=>item.isProjectObject && item.projectId===selected);
    focusProjectObject(engine.camera,entity);engine.renderer.hasHistory=false;status('Камера наведена на выбранный объект');
  } catch(err) {status(`Ошибка камеры: ${err.message}`);}
};
$('hierarchySearch').addEventListener('input',()=>refresh(false));
$('hierarchySearch').addEventListener('keydown',event=>{if(event.key==='Escape') {event.preventDefault();$('hierarchySearch').value='';refresh(false);}});
$('exportAssetReport').onclick=()=>{
  if(!requireNoDrafts())return;
  try {
    const report=createAssetReport(model.data);
    downloadBlob(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'astraforge-assets-report.json');
    status(`Запрошен отчёт: ${report.assetCount} ресурсов, ${report.objectCount} объектов`);
  } catch(err) {status(`Ошибка отчёта ресурсов: ${err.message}`);}
};
$('pruneAssets').onclick=()=>{
  const unused=model.data.assets.filter(asset=>!model.data.objects.some(object=>object.assetId===asset.id)).length;
  if(unused && confirm(`Удалить неиспользуемые ресурсы: ${unused}?`))change(()=>model.pruneAssets());
};
$('importPrefab').onclick=()=>$('prefabFile').click();
$('prefabFile').onchange=async e=>{
  const file=e.target.files[0],current=model,snapshot=model.data;e.target.value='';
  if(!file || playing)return;
  try {
    if(file.size>MAX_PROJECT_BYTES)throw Error('Prefab превышает 16 МиБ');
    const text=await file.text();
    if(model!==current || model.data!==snapshot || playing)throw Error('Сцена изменилась: импорт prefab отменён');
    change(()=>{selected=importPrefab(model,text,createId);});
  } catch(err) {status(`Ошибка импорта prefab: ${err.message}`);}
};
$('importObj').onclick=()=>$('objFile').click();
$('importObjAsset').onclick=()=>$('objAssetFile').click();
async function importObjFile(e,libraryOnly=false) {
  const file=e.target.files[0], project=model; e.target.value='';
  if (!file || playing) return;
  try {
    if (!/\.obj$/i.test(file.name)) throw Error('Выберите файл .obj');
    // UTF-8 text can use up to four bytes per code point; character limit is checked again on parse.
    if (file.size > MAX_ASSET_CHARS * 4) throw Error('OBJ слишком большой');
    const source=await file.text();
    if (project!==model || playing) throw Error('Сцена изменилась или запущена игра: импорт отменён');
    const name=(file.name.replace(/\.obj$/i,'').trim() || 'OBJ модель').slice(0,100);
    const id=createId(), assetId=createId(),asset={id:assetId,name,format:'obj',source};
    change(()=>{
      if(libraryOnly)model.addAsset(asset);
      else {model.addObjAsset(asset,createObject(id,name));selected=id;}
    });
  } catch(err) {status(`Ошибка импорта: ${err.message}`);}
}
$('objFile').onchange=e=>void importObjFile(e,false);
$('objAssetFile').onchange=e=>void importObjFile(e,true);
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
$('addCamera').onclick=()=>change(()=>{const id=createId(),object=createObject(id,'Игровая камера');object.position=[0,3,8];object.rotation=[-20,0,0];model.addCamera(object);selected=id;});
$('gameCameraFov').onchange=e=>change(()=>model.updateComponent(selected,'Camera',{fov:e.target.valueAsNumber}));
$('delete').onclick=()=>{if(model.data.objects.some(o=>o.parentId===selected) && !confirm('Удалить объект вместе со всеми дочерними объектами?'))return;change(()=>{model.remove(selected);selected=null;});};
$('duplicate').onclick=()=>change(()=>{const old=model.data.objects.find(x=>x.id===selected); if(!old)return; const n=JSON.parse(JSON.stringify(old));n.id=createId();n.name=(n.name+' копия').slice(0,100);n.position[0]=Math.min(1000,n.position[0]+1);model.add(n);selected=n.id;});
$('duplicateTree').onclick=()=>change(()=>{
  const original=selected;let newRoot=null;
  model.duplicateSubtree(original,id=>{const created=createId();if(id===original)newRoot=created;return created;});
  selected=newRoot;
});
$('exportPrefab').onclick=()=>{
  if(playing || !selected || !requireNoDrafts())return;
  try {downloadBlob(new Blob([exportPrefab(model.data,selected)],{type:'application/json'}),'astraforge-prefab.json');status('Запрошено сохранение prefab');}
  catch(err) {status(`Ошибка экспорта prefab: ${err.message}`);}
};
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
    if(drafts.conflict(selected,'TransformAnimation',componentText(selected,'TransformAnimation')))throw Error('Компонент изменился: отбросьте конфликтующий черновик');
    const c=JSON.parse($('animJson').value); if(c.type!=='TransformAnimation')throw Error('Ожидается компонент TransformAnimation');
    model.updateComponent(selected,'TransformAnimation',c);drafts.discard(selected,'TransformAnimation');refresh();status('Ключи анимации применены');
  } catch(err) {status(`Ошибка анимации: ${err.message}`);}
};
$('scriptToggle').onclick=()=>change(()=>{
  const obj=model.getObject(selected);
  if(obj.components.some(c=>c.type==='Script')) model.removeComponent(selected,'Script');
  else model.addComponent(selected,{type:'Script',source:'function update(dt, self) {\n  // self.x/y/z — локальная позиция\n  // self.rotation.x/y/z — градусы; self.scale.x/y/z — масштаб\n}\n'});
});
$('scriptApply').onclick=()=>{
  if(playing)return;
  try {
    if(drafts.conflict(selected,'Script',componentText(selected,'Script')))throw Error('Компонент изменился: отбросьте конфликтующий черновик');
    model.updateComponent(selected,'Script',{source:$('scriptSource').value});drafts.discard(selected,'Script');refresh();status('Скрипт применён');
  } catch(err) {status(`Ошибка скрипта: ${err.message}`);}
};
function refreshPlayWarning() {
  const warnings=[];
  if(playing && previewHasInertScripts)warnings.push('Предпросмотр без скриптов: игровой код не выполняется');
  if(playing && engine?.projectCamera?.invalid)warnings.push('Игровая камера: некорректное преобразование; сохранён последний корректный вид');
  const text=warnings.join(' · '),element=$('playWarning');
  if(element.textContent!==text)element.textContent=text;
  element.hidden=!text;
}
$('play').onclick=()=>{
  if(!engine || playing || !requireNoDrafts())return;
  try {
    const scripted=model.data.objects.some(object=>object.components.some(component=>component.type==='Script'));
    if(scripted && !confirm('Скрипты в Web-предпросмотре НЕ выполняются. Запустить физику и анимацию без скриптов?')) {status('Запуск отменён: скрипты не выполняются в Web');return;}
    const pose=projectCameraPose(model.data),before=snapshotView(engine.camera);
    viewportNavigation.clear();applyProjectToEngine(engine,model.data,{simulate:true,allowInertScripts:scripted});
    editorViewBeforePlay=before;gameCameraActive=!!pose;previewHasInertScripts=scripted;
    if(pose) {applyView(engine.camera,pose);updateProjectCamera(engine.camera,engine.projectCamera);}
    engine.renderer.hasHistory=false;playClock.start();playing=true;refreshPlayWarning();refresh(false);
    status(scripted?'Предпросмотр запущен без исполнения скриптов':pose?'Игра: используется игровая камера':'Игра: камера сцены не добавлена, используется вид редактора');
  } catch(err) {status(`Не удалось запустить игру: ${err.message}`);}
};
$('pause').onclick=()=>{
  if(!playing)return;
  if(playClock.state==='paused') {playClock.resume();status('Игра продолжена');}
  else {playClock.pause();status('Игра на паузе');}
  refresh(false);
};
$('stepFrame').onclick=()=>{
  if(!engine || playClock.state!=='paused')return;
  try {playClock.step();engine.step(playClock.consume(0));refreshRuntimeInspection();status('Шаг симуляции: 1/60 секунды');}
  catch(err) {status(`Ошибка шага: ${err.message}`);}
};
$('stop').onclick=()=>{
  playClock.stop();playing=false;gameCameraActive=false;previewHasInertScripts=false;$('playWarning').hidden=true;
  // Detach first: even a failed scene refresh must not keep driving the view.
  if(engine)engine.projectCamera=null;
  try {refresh();status('Остановлено: сцена и вид редактора восстановлены');}
  catch(err) {status(`Ошибка восстановления предпросмотра: ${err.message}`);}
  finally {
    if(engine && editorViewBeforePlay){applyView(engine.camera,editorViewBeforePlay);engine.renderer.hasHistory=false;}
    editorViewBeforePlay=null;
  }
};
$('cameraFov').onchange=event=>{
  if(!engine)return;
  try {setEditorFov(engine.camera,event.target.valueAsNumber);engine.renderer.hasHistory=false;status('Угол обзора камеры редактора изменён');}
  catch(err) {event.target.value=String(engine.camera.fov);status(err.message);}
};
$('cameraReset').onclick=()=>{
  if(!engine)return;
  try {resetEditorCamera(engine.camera);$('cameraFov').value=String(engine.camera.fov);engine.renderer.hasHistory=false;status('Вид камеры редактора сброшен');}
  catch(err) {status(err.message);}
};
$('quality').onchange=e=>{if(!engine)return;const modes={high:0,balanced:1,low:2};engine.astraSR.setGeneration(15);engine.astraSR.setMode(modes[e.target.value]);engine.renderer.hasHistory=false;status('Качество предпросмотра изменено');};
$('sceneName').onchange=e=>change(()=>model.setName(e.target.value));
$('map').onchange=e=>change(()=>model.setEnvironment({map:+e.target.value}));
for (const [id,key] of [['az','sunAzimuth'],['el','sunElevation']]) $(id).onchange=e=>change(()=>model.setEnvironment({[key]:+e.target.value}));
$('undo').onclick=()=>change(()=>model.undo()); $('redo').onclick=()=>change(()=>model.redo());
$('new').onclick=()=>{if(!confirm('Создать новую сцену? Несохранённые изменения и черновики будут потеряны.'))return;model=new SceneProject(newProject());drafts.clear();collapsedBranches.clear();$('hierarchySearch').value='';desktopFileToken=null;desktopProtectSource=false;savedModel=model;savedData=model.data;savedState=model.state;documentHasFile=false; selected=null;refresh();status('Новая сцена');};
$('open').onclick=()=>{
  if(playing || opening || !confirm('Открыть другую сцену? Несохранённые изменения и черновики будут потеряны.'))return;
  if(!globalThis.astraStudio?.desktop) {$('file').click();return;}
  void openProject(async()=>{
    const chosen=await globalThis.astraStudio.openScene(desktopFileToken);
    return chosen.cancelled ? null : {file:new File([chosen.bytes],chosen.name,{type:'application/json'}),token:chosen.token};
  });
};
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
async function openProject(selectFile) {
  if(playing || opening)return;
  const original=model,snapshot=model.data,draftRevision=drafts.revision;
  opening=true;$('open').disabled=true;
  let applying=false;
  const check=()=>{if(model!==original || model.data!==snapshot || drafts.revision!==draftRevision || playing)throw Error('Сцена или черновики изменились либо запущена игра: открытие отменено');};
  try {
    const selectedFile=await selectFile();
    if(!selectedFile)return;
    check();
    const f=selectedFile.file;
    if(f.size>MAX_PROJECT_BYTES)throw Error('Файл превышает 16 МиБ');
    const {project:loaded,report,requiresReview}=inspectProjectImport(await f.text());
    check();
    if(requiresReview && !await reviewImport(f,report)) {status('Открытие отменено; исходный файл не изменён');return;}
    check();
    if(engine) {applying=true;applyProjectToEngine(engine,loaded.data);applying=false;}
    model=loaded;drafts.clear();collapsedBranches.clear();$('hierarchySearch').value='';desktopFileToken=selectedFile.token??null;desktopProtectSource=requiresReview && desktopFileToken!==null;
    savedModel=model;savedData=requiresReview?null:model.data;savedState=requiresReview?null:model.state;documentHasFile=true;
    selected=null;refresh(false);
    status(requiresReview?`Проект загружен: v${report.sourceVersion} → v${report.targetVersion}; несохранённых полей: ${report.discardedCount}`:'Проект загружен');
  } catch(err) {status(`Ошибка: ${err.message}${applying?' Предпросмотр мог измениться; сохраните текущий проект и перезагрузите редактор.':''}`);}
  finally {opening=false;$('open').disabled=playing;}
}
$('file').onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(file)void openProject(async()=>({file,token:null}));
};
function clearRecoveryAfterSave() {
  if(!recoveryReady)return;
  recoveryChain=recoveryChain.then(async()=>{
    await globalThis.astraStudio.clearRecovery();lastRecoveryModel=null;lastRecoveryData=null;
    $('recoveryState').textContent='Резервная копия: нет изменений';
  }).catch(err=>{ $('recoveryState').textContent='Ошибка резервной копии';status(`Не удалось очистить резервную копию: ${err.message}`); });
}
function queueRecoverySnapshot() {
  if(!recoveryReady || recoveryScheduled || opening || (model===savedModel && model.data===savedData && !desktopProtectSource))return;
  const current=model,snapshot=model.data;
  if(current===lastRecoveryModel && snapshot===lastRecoveryData)return;
  let text;
  try {text=current.serialize();}catch(err){$('recoveryState').textContent='Ошибка резервной копии';status(`Ошибка резервной копии: ${err.message}`);return;}
  recoveryScheduled=true;
  recoveryChain=recoveryChain.then(async()=>{
    await globalThis.astraStudio.writeRecovery(text);lastRecoveryModel=current;lastRecoveryData=snapshot;
    $('recoveryState').textContent='Резервная копия обновлена';
  }).catch(err=>{$('recoveryState').textContent='Ошибка резервной копии';status(`Ошибка резервной копии: ${err.message}`);})
    .finally(()=>{recoveryScheduled=false;});
}
async function startRecovery() {
  if(!globalThis.astraStudio?.desktop)return;
  $('recoveryState').hidden=false;$('recoveryState').textContent='Проверка резервной копии…';
  const initial=model,snapshot=model.data,draftRevision=drafts.revision;
  try {
    const result=await globalThis.astraStudio.beginRecovery();
    if(result.state==='blocked') {$('recoveryState').textContent='Автокопирование отключено';status(result.message);return;}
    if(result.state==='offered') {
      let restored=false;
      try {
        if(model!==initial || model.data!==snapshot || drafts.revision!==draftRevision || playing || opening)throw Error('Сцена изменилась во время восстановления');
        const text=new TextDecoder('utf-8',{fatal:true}).decode(result.bytes);
        const inspected=inspectProjectImport(text);
        if(inspected.requiresReview)throw Error('Резервная копия требует миграции или содержит неизвестные поля');
        if(engine)applyProjectToEngine(engine,inspected.project.data);
        model=inspected.project;selected=null;desktopFileToken=null;desktopProtectSource=false;
        savedModel=model;savedData=null;savedState=null;documentHasFile=false;collapsedBranches.clear();$('hierarchySearch').value='';refresh(false);
        restored=true;status('Резервная копия восстановлена как несохранённая сцена; сохраните её в новый файл');
      } catch(err) {status(`Не удалось восстановить копию: ${err.message}. Копия сохранена на диске.`);}
      await globalThis.astraStudio.decideRecovery(restored);
      if(!restored) {$('recoveryState').textContent='Автокопирование отключено';return;}
    } else if(result.state!=='active')throw Error('Неизвестное состояние восстановления');
    recoveryReady=true;$('recoveryState').textContent='Автокопирование каждые 30 с';
    setInterval(queueRecoverySnapshot,30000);
  } catch(err) {$('recoveryState').textContent='Автокопирование отключено';status(`Ошибка восстановления: ${err.message}`);}
}
async function saveProject(saveAs=false) {
  if(!requireNoDrafts())return;
  if(globalThis.astraStudio?.desktop) {
    const current=model,snapshot=model.data,state=model.state,token=desktopFileToken,protect=desktopProtectSource;
    try {
      const result=await globalThis.astraStudio.saveScene(model.serialize(),token,saveAs,protect);
      if(result.cancelled) {status('Сохранение отменено');return;}
      if(model===current && desktopFileToken===token) {
        desktopFileToken=result.token;desktopProtectSource=false;
        savedModel=current;savedData=snapshot;savedState=state;documentHasFile=true;updateDocumentState();
      }
      if(model===current && model.data===snapshot && !drafts.size)clearRecoveryAfterSave();
      status(model===current && model.data===snapshot && !drafts.size ? 'Проект сохранён' : 'Сохранена предыдущая версия сцены; новые изменения или черновики ещё не сохранены');
    } catch(err) {status(`Ошибка сохранения: ${err.message}`);}
    return;
  }
  const url=URL.createObjectURL(new Blob([model.serialize()],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='astraforge-scene.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Проект сохранён');
}
$('save').onclick=()=>void saveProject(false);
$('saveAs').onclick=()=>void saveProject(true);
$('saveProfiler').onclick=()=>{if(!engine){status('Профайлер недоступен');return;}const url=URL.createObjectURL(new Blob([JSON.stringify(engine.profiler.snapshot(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='astraforge-profiler.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Снимок профайлера сохранён');};
window.addEventListener('keydown',e=>{
  const target=e.target;
  if(target instanceof HTMLElement && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName)))return;
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();change(()=>e.shiftKey?model.redo():model.undo());}
});
const canvas=$('viewport');
try {
  engine=new AstraForgeEngine(canvas); engine.renderer.onProjectTextureError=id=>status(`Не удалось загрузить текстуру модели ${id}`); engine.hyperOpt.setEnabled(false); engine.hyperOpt.forceCulling=true; engine.hyperOpt.forceSleep=true; engine.spinVelY=0; engine.autoRotate=false;
  engine.camera.distance=8; engine.camera.pitch=0.35; engine.touchMode='camera';
  engine.astraSR.setGeneration(15); engine.astraSR.setMode(1); engine.chronoFrame.setMode(0);
  let drag=null;
  canvas.addEventListener('keydown',e=>{if(!playing && viewportNavigation.keydown(e))e.preventDefault();});
  canvas.addEventListener('keyup',e=>{if(viewportNavigation.keyup(e))e.preventDefault();});
  canvas.addEventListener('blur',()=>viewportNavigation.clear());
  window.addEventListener('blur',()=>viewportNavigation.clear());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)viewportNavigation.clear();});
  canvas.addEventListener('pointerdown',e=>{
    if(gameCameraActive || drag || !e.isPrimary || (e.pointerType==='mouse' && e.button!==0))return;
    canvas.focus({preventScroll:true});
    drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag || e.pointerId!==drag.id)return;
    if(!drag.moved && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<5)return;
    drag.moved=true;engine.onPointerDrag(e.clientX-drag.x,e.clientY-drag.y,true);drag.x=e.clientX;drag.y=e.clientY;
  });
  canvas.addEventListener('pointerup',e=>{
    if(!drag || e.pointerId!==drag.id)return;
    const click=!drag.moved && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<5;drag=null;
    if(!click || playing)return;
    const rect=canvas.getBoundingClientRect(),id=pickProjectObject(engine.entities,engine.camera.invVP,e.clientX-rect.left,e.clientY-rect.top,rect.width,rect.height);
    if(id && model.data.objects.some(object=>object.id===id)) {
      const filtered=hierarchyFilter(model.data.objects,$('hierarchySearch').value);
      if(filtered && !filtered.has(id))$('hierarchySearch').value='';
      selected=id;refresh(false);status('Объект выбран в окне сцены (приближённо)');
    }
  });
  canvas.addEventListener('pointercancel',e=>{if(drag && drag.id===e.pointerId)drag=null;});
  canvas.addEventListener('lostpointercapture',e=>{if(drag && drag.id===e.pointerId)drag=null;});
  canvas.addEventListener('wheel',e=>{e.preventDefault();if(!gameCameraActive)engine.onZoom(e.deltaY>0?1.08:0.92);},{passive:false});
  let stat=0;
  const loop=createFrameLoop(document,requestAnimationFrame,cancelAnimationFrame,dt=>{
    const simulationDt=playClock.consume(dt);
    if(!playing && viewportNavigation.step(engine.camera,dt))engine.renderer.hasHistory=false;
    // PhysicsWorld keeps the last impact batch when dt=0; don't replay its
    // audio on every paused render frame.
    if(playClock.state==='paused' && simulationDt===0 && engine.physics?.impactEvents)engine.physics.impactEvents.length=0;
    engine.step(simulationDt);if(playing)refreshPlayWarning();stat+=dt;
    if(stat>0.5){
      stat=0;refreshRuntimeInspection();const t=engine.camera.target;
      $('cameraTarget').textContent=`Центр XYZ: ${[t.x,t.y,t.z].map(v=>v.toFixed(2)).join(', ')}`;
      const p=engine.profiler, fmt=v=>v===null?'н/д':`${v.toFixed(1)} мс`;
      const heap=p.jsHeapBytes===null?'н/д':`${(p.jsHeapBytes/1048576).toFixed(1)} МиБ`;
      $('stats').textContent=`${p.hasFrameSamples?Math.round(p.fps)+' render FPS ('+p.frameMs.toFixed(1)+' мс/кадр)':'render FPS: н/д'} · поток: ${fmt(p.mainThreadWallMs)} · GPU: ${fmt(p.gpuMs)} · физика: ${p.hasTimingSamples ? p.physicsMs.toFixed(2)+' мс' : 'н/д'} · JS heap: ${heap} · ${p.drawCalls} draw calls · ${p.triangles.toLocaleString()} треугольников`;
    }
  },err=>{$('error').hidden=false;$('error').textContent=`Ошибка рендера: ${err.message}`;});
  refresh(); loop.start();$('cameraFov').value=String(engine.camera.fov);$('cameraFov').disabled=$('cameraReset').disabled=false;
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
const TOOL_SETTING_KEYS=['ANDROID_SDK_ROOT','ANDROID_NDK_HOME','JAVA_BIN','KEYTOOL_BIN','AAPT2_BIN','ZIPALIGN_BIN','ANDROID_JAR','ECJ_JAR','D8_JAR','APKSIGNER_JAR','ASTRA_ZIG_BIN'];
const toolInputs=new Map();
for(const key of TOOL_SETTING_KEYS) {
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=key;input.type='text';input.maxLength=2048;input.placeholder='/абсолютный/путь';input.autocomplete='off';input.disabled=true;
  label.append(input);$('toolFields').append(label);toolInputs.set(key,input);
}
let toolSettingsLoaded=false,toolSettingsBusy=false;
function setToolFieldsEnabled(enabled) {
  for(const input of toolInputs.values())input.disabled=!enabled;
  $('saveToolSettings').disabled=$('clearToolFields').disabled=!enabled;
}
$('toolSettings').addEventListener('toggle',async()=>{
  if(!$('toolSettings').open || toolSettingsLoaded || toolSettingsBusy || !globalThis.astraStudio?.desktop)return;
  toolSettingsBusy=true;$('toolSettingsState').textContent='Загрузка настроек…';
  try {
    const env=await globalThis.astraStudio.getToolSettings();
    for(const [key,input] of toolInputs)input.value=env[key]??'';
    $('toolSettingsState').textContent='Пустые поля используют окружение сборщика.';
  } catch(err) {$('toolSettingsState').textContent=`Ошибка загрузки: ${err.message}. Сохранение заменит повреждённые настройки.`;}
  finally {toolSettingsLoaded=true;toolSettingsBusy=false;setToolFieldsEnabled(true);}
});
$('clearToolFields').onclick=()=>{if(confirm('Очистить все поля? Изменения вступят в силу после сохранения.'))for(const input of toolInputs.values())input.value='';};
$('saveToolSettings').onclick=async()=>{
  if(toolSettingsBusy || !globalThis.astraStudio?.desktop)return;
  const env=Object.fromEntries([...toolInputs].map(([key,input])=>[key,input.value]));
  toolSettingsBusy=true;setToolFieldsEnabled(false);
  try {
    const result=await globalThis.astraStudio.saveToolSettings(env);
    if(result.cancelled) {$('toolSettingsState').textContent='Сохранение отменено; поля не изменены.';return;}
    for(const [key,input] of toolInputs)input.value=result.env[key]??'';
    $('doctorReport').textContent='';$('toolSettingsState').textContent='Пути сохранены. Повторите диагностику.';status('Настройки инструментов сохранены');
  } catch(err) {$('toolSettingsState').textContent=`Ошибка сохранения: ${err.message}`;status(`Ошибка настроек: ${err.message}`);}
  finally {toolSettingsBusy=false;setToolFieldsEnabled(true);}
};
let doctorBusy=false;
async function diagnoseTarget(target) {
  if(doctorBusy || !globalThis.astraStudio?.desktop)return;
  doctorBusy=true;$('doctorExe').disabled=$('doctorApk').disabled=true;
  $('doctorReport').textContent=`Проверка ${target.toUpperCase()}…`;
  try {
    const report=await globalThis.astraStudio.diagnoseBuild(target);
    const labels={ok:'НАЙДЕНО',missing:'НЕТ',warning:'ВНИМАНИЕ'};
    $('doctorReport').textContent=report.checks.map(item=>`${labels[item.state]} · ${item.label}: ${item.detail}`).join('\n')+'\n\n'+report.notice;
    status(`Диагностика ${target.toUpperCase()}: отсутствует ${report.missing} компонентов`);
  } catch(err) {$('doctorReport').textContent=`Ошибка диагностики: ${err.message}`;status(`Ошибка диагностики: ${err.message}`);}
  finally {doctorBusy=false;$('doctorExe').disabled=$('doctorApk').disabled=false;}
}
$('doctorExe').onclick=()=>void diagnoseTarget('exe');$('doctorApk').onclick=()=>void diagnoseTarget('apk');
async function buildTarget(target) {
  if(!requireNoDrafts())return;
  if(cameraHasMovingAncestor(model.data) && !confirm('В Web игровая камера следует за анимированным родителем. В EXE/APK камера пока неподвижна и использует исходный вид. Продолжить сборку?')) {
    status('Сборка отменена: экспортируемая камера пока неподвижна');return;
  }
  if(globalThis.astraStudio?.desktop) {
    $('buildExe').disabled=$('buildApk').disabled=true;
    try {
      const snapshot=model.serialize();
      status(`Подготовка сборки ${target.toUpperCase()}…`);
      const result=await globalThis.astraStudio.buildScene(snapshot,target);
      if(result.cancelled)status('Сборка отменена');
      else {status(`${target.toUpperCase()} сохранён: ${result.name}`);if(result.log)editorLog.add('info','Сборщик: '+result.log.slice(-4000));renderConsole();}
    } catch(err) {status('Ошибка сборки: '+err.message);alert('Не удалось собрать: '+err.message);}
    finally {$('buildExe').disabled=$('buildApk').disabled=false;}
    return;
  }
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
if(globalThis.astraStudio?.desktop) {$('buildExe').disabled=$('buildApk').disabled=false;void startRecovery();}
else connectBuilder();
