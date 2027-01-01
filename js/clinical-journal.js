/* Meridian Clinical Journal — local-only profile, timestamped check-ins and descriptive statistics. */
(function(root){
"use strict";
const KEY="meridianClinicalJournalV1", MIN_DAYS=5, LIMIT=30;
const LEVELS=["未選択","落ち着いている","少し気になる","つらい"];
const TRENDS=["未選択","変化なし","改善","悪化","新たな症状"];
const SYMPTOMS=["頭痛","めまい","動悸","吐き気","息苦しさ","倦怠感","腹痛","生理痛","不正出血","PMS","発熱","咳","不眠","不安","その他"];
const METRICS=[["temperature","体温","℃",25,45],["systolic","収縮期血圧","mmHg",30,300],["diastolic","拡張期血圧","mmHg",20,220],["pulse","脈拍","回/分",20,300]];
const pad=n=>String(n).padStart(2,"0");
const dayKey=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const time=d=>pad(d.getHours())+":"+pad(d.getMinutes());
const localValue=d=>dayKey(d)+"T"+time(d);
const empty=()=>({version:1,profile:{history:[],medications:[]},entries:[]});
const clean=s=>typeof s==="string"?s.trim():"";
const validDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)&&Number.isFinite(Date.parse(s));
const validText=(s,max)=>typeof s==="string"&&s.length<=max;
const validNumber=(n,min,max)=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
function optionalNumber(value,min,max){
 if(value===null||value===undefined||String(value).trim()==="")return null;
 const n=Number(value);if(!validNumber(n,min,max))throw new Error("測定値の入力範囲を確認してくれ。");
 return n;
}
function validData(data){
 if(!data||data.version!==1||!data.profile||!Array.isArray(data.entries))return false;
 if(!["history","medications"].every(k=>Array.isArray(data.profile[k])&&data.profile[k].length<=100&&data.profile[k].every(s=>validText(s,150)&&s.trim())))return false;
 const ids=new Set();
 return data.entries.every(e=>{
  if(!e||!validText(e.id,128)||!e.id||ids.has(e.id)||!validDate(e.at)||!LEVELS.includes(e.level)||!TRENDS.includes(e.trend)||!Array.isArray(e.symptoms)||e.symptoms.length>SYMPTOMS.length||e.symptoms.some(s=>!SYMPTOMS.includes(s))||new Set(e.symptoms).size!==e.symptoms.length||typeof e.resting!=="boolean"||!validText(e.memo,500)||!(e.pain===null||(Number.isInteger(e.pain)&&validNumber(e.pain,0,10))))return false;
  if(!METRICS.every(([key,,,min,max])=>e[key]===null||validNumber(e[key],min,max)))return false;
  if(e.systolic!==null&&e.diastolic!==null&&e.systolic<e.diastolic)return false;
  if(e.weather!==null&&(!e.weather||!validNumber(e.weather.pressure,800,1100)||!validDate(e.weather.at)))return false;
  ids.add(e.id);return true;
 });
}
function read(storage){
 const raw=storage.getItem(KEY);if(raw===null)return empty();
 let data;try{data=JSON.parse(raw);}catch(_){throw new Error("カルテの保存データを読み取れない。上書きはしない。");}
 if(!validData(data))throw new Error("カルテの保存形式を確認してくれ。上書きはしない。");return data;
}
function write(storage,data){if(!validData(data))throw new Error("保存形式が正しくない。");storage.setItem(KEY,JSON.stringify(data));return data;}
function parseList(s){const list=[...new Set(clean(s).split(/[\n、]+/).map(clean).filter(Boolean))];if(list.length>100||list.some(x=>x.length>150))throw new Error("登録項目を短くしてくれ。");return list;}
function makeEntry(values,now=new Date()){
 const at=new Date(values.at);
 if(!validDate(values.at)||!Number.isFinite(+at)||(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(values.at)&&localValue(at)!==values.at)||+at>+now+60000)throw new Error("記録日時を確認してくれ。未来の記録は保存できない。");
 const e={id:values.id||root?.crypto?.randomUUID?.()||"journal-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2),at:at.toISOString(),level:values.level||"未選択",trend:values.trend||"未選択",symptoms:[...new Set(values.symptoms||[])],pain:optionalNumber(values.pain,0,10),resting:values.resting===true,memo:clean(values.memo),weather:values.weather||null};
 for(const [key,,,min,max] of METRICS)e[key]=optionalNumber(values[key],min,max);
 if(!validData({version:1,profile:{history:[],medications:[]},entries:[e]}))throw new Error("記録内容を確認してくれ。");
 if(e.level==="未選択"&&e.trend==="未選択"&&!e.symptoms.length&&e.pain===null&&!e.memo&&!METRICS.some(([key])=>e[key]!==null))throw new Error("症状、変化、測定値のいずれかを記録してくれ。");
 return e;
}
function captureWeather(storage,at){
 try{const w=JSON.parse(storage.getItem("meridianWeather")||"null"),loc=JSON.parse(storage.getItem("meridianWeatherLocation")||"null"),t=new Date(w?.savedAt);
 if(!w||w.stale||!loc||!Number.isFinite(+t)||Math.abs(+new Date(at)-+t)>60*60000||!validNumber(w.pressure,800,1100)||!Number.isFinite(loc.latitude)||!Number.isFinite(loc.longitude)||w.locationKey!==loc.latitude.toFixed(4)+","+loc.longitude.toFixed(4))return null;
 return {pressure:w.pressure,at:t.toISOString()};}catch(_){return null;}
}
function median(nums){const a=[...nums].sort((x,y)=>x-y);if(!a.length)return null;const i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;}
function measurements(data,storage,until=new Date()){
 const rows=data.entries.map(e=>({...e}));
 // Preserve legacy headache pulse records; these are never labeled as resting.
 try{const a=JSON.parse(storage.getItem("meridianHeadacheLogs")||"[]");if(Array.isArray(a))for(const e of a)if(e&&validDate(e.recordedAt)&&e.pulse!==null&&e.pulse!==""&&e.pulse!==undefined){let n=Number(e.pulse);if(validNumber(n,20,300))rows.push({at:e.recordedAt,pulse:n,resting:false});}}catch(_){}
 return rows.filter(e=>validDate(e.at)&&new Date(e.at)<=until).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
}
function baselines(data,storage,until=new Date()){
 const all=measurements(data,storage,until);
 return METRICS.map(([key,label,unit,min,max])=>{
  function calc(rest){const selected=all.filter(e=>(!rest||e.resting===true)&&validNumber(e[key],min,max));
   const byDay=new Map();let n=0;for(const e of selected){const k=dayKey(new Date(e.at));if(!byDay.has(k)){if(byDay.size>=LIMIT)continue;byDay.set(k,[]);}byDay.get(k).push(e[key]);n++;}
   const days=byDay.size;return {n,days,value:days>=MIN_DAYS?median([...byDay.values()].map(median)):null};}
  return {key,label,unit,all:calc(false),resting:calc(true)};
 });
}
const fmt=(n,metric)=>String(metric.key==="temperature"?Math.round(n*10)/10:Math.round(n*10)/10);
function baselineText(data,storage,until){
 const rows=baselines(data,storage,until);
 return rows.map(m=>m.label+"：全測定 "+(m.all.value===null?"集計中 "+m.all.days+"/"+MIN_DAYS+"日":fmt(m.all.value,m)+m.unit+"（"+m.all.days+"日・"+m.all.n+"件）")+"／平常時 "+(m.resting.value===null?"集計中 "+m.resting.days+"/"+MIN_DAYS+"日":fmt(m.resting.value,m)+m.unit+"（"+m.resting.days+"日・"+m.resting.n+"件）")).join("\n");
}
function entryText(e){
 const parts=[];
 if(e.level!=="未選択")parts.push("調子は「"+e.level+"」と記録。");
 if(e.trend!=="未選択")parts.push("本人は経過を「"+e.trend+"」と記録。");
 if(e.symptoms.length)parts.push(e.symptoms.join("・")+"を記録。");
 if(e.pain!==null)parts.push("疼痛の強度はNRS "+e.pain+"/10。");
 const m=[];if(e.temperature!==null)m.push("体温 "+e.temperature+"℃");
 if(e.systolic!==null&&e.diastolic!==null)m.push("血圧 "+e.systolic+"/"+e.diastolic+"mmHg");
 else {if(e.systolic!==null)m.push("収縮期血圧 "+e.systolic+"mmHg");if(e.diastolic!==null)m.push("拡張期血圧 "+e.diastolic+"mmHg");}
 if(e.pulse!==null)m.push("脈拍 "+e.pulse+"回/分");
 if(m.length)parts.push("測定値は"+m.join("、")+"。"+(e.resting?"本人が平常時として登録。":""));
 if(e.weather)parts.push("近接時刻の気象観測値は"+e.weather.pressure+"hPa（"+time(new Date(e.weather.at))+"）。");
 if(e.memo)parts.push("本人メモ：「"+e.memo.replace(/[\r\n]+/g," ")+"」。");
 return time(new Date(e.at))+"の経過記録。"+parts.join("");
}
const api={KEY,MIN_DAYS,LIMIT,LEVELS,TRENDS,SYMPTOMS,METRICS,empty,validData,read,write,parseList,makeEntry,median,baselines,baselineText,entryText,captureWeather};
if(typeof module==="object"&&module.exports)module.exports=api;
if(!root||!root.document)return;
root.MeridianClinicalJournal=api;
const d=root.document,$=id=>d.getElementById(id);
function init(){
 const panel=$("clinicalJournal");if(!panel)return;
 let editing=null,selected=new Set(),profileDirty=false,profileSource=null,formDirty=false;
 let pastShown=20,latestCourse=[];
 const status=$("journalStatus");const storage=root.localStorage;
 const alert=t=>{status.textContent=t;};
 const profileAlert=t=>{const target=$("journalProfileStatus");if(target)target.textContent=t;else alert(t);};
 const event=()=>root.dispatchEvent(new Event("meridianClinicalJournalUpdated"));
 const inputFields=["temperature","systolic","diastolic","pulse"];
 const fields={temperature:$("journalTemp"),systolic:$("journalSBP"),diastolic:$("journalDBP"),pulse:$("journalPulse")};
 const dateInput=$("journalAt"),dateDisplay=$("journalAtDisplay"),dateShell=$("journalAtShell");
 function syncDateDisplay(){
  if(!dateDisplay||!dateShell)return;
  const v=dateInput.value;
  dateDisplay.textContent=v?v.slice(0,10).replace(/-/g,"/")+" "+v.slice(11,16):"日時を選択";
  dateDisplay.hidden=false;dateShell.setAttribute("data-enhanced","true");
 }
 function setJournalDate(value){dateInput.value=value;syncDateDisplay();}
 dateInput.addEventListener("input",()=>{formDirty=true;syncDateDisplay();});
 dateInput.addEventListener("change",()=>{formDirty=true;syncDateDisplay();});
 dateInput.addEventListener("click",()=>{try{dateInput.showPicker?.();}catch(_){}});
 function resetForm(){editing=null;formDirty=false;selected=new Set();setJournalDate(localValue(new Date()));$("journalLevel").value="未選択";$("journalTrend").value="未選択";$("journalHasPain").checked=false;$("journalPain").value="5";$("journalResting").checked=false;$("journalMemo").value="";inputFields.forEach(k=>fields[k].value="");$("journalSave").textContent="経過を追加";$("journalCancel").hidden=true;syncForm();}
 function syncForm(){panel.querySelectorAll("[data-journal-symptom]").forEach(b=>{const active=selected.has(b.dataset.journalSymptom);b.classList.toggle("is-selected",active);b.setAttribute("aria-pressed",String(active));});$("journalPainWrap").hidden=!$("journalHasPain").checked;$("journalPainValue").textContent=$("journalPain").value;}
 function loadProfile(force=false){const data=read(storage);if(profileDirty&&!force)return;$("journalHistory").value=data.profile.history.join("\n");$("journalMedication").value=data.profile.medications.join("\n");profileDirty=false;profileSource=JSON.stringify(data.profile);}
 function refreshCourse(){let data;try{data=read(storage);}catch(e){alert(e.message);return;}
 $("journalBaseline").textContent=baselineText(data,storage);
 const list=$("journalTimeline");list.replaceChildren();
 const sorted=data.entries.map(e=>({at:e.at,entry:e}));
 for(const [key,dateField,kind] of [["meridianHeadacheLogs","recordedAt","頭痛"],["meridianMedicationLogs","takenAt","服薬"]]){
  try{const rows=JSON.parse(storage.getItem(key)||"[]");if(Array.isArray(rows))for(const row of rows){
   if(!row||!validDate(row[dateField]))continue;
   if(kind==="服薬"&&!clean(row.name))continue;
   const p=kind==="頭痛"?("頭痛の専用記録。"+(row.intensity!==null&&row.intensity!==undefined&&row.intensity!==""&&validNumber(Number(row.intensity),0,10)?"NRS "+Number(row.intensity)+"/10。":"")+(row.pulse!==null&&row.pulse!==undefined&&row.pulse!==""&&validNumber(Number(row.pulse),20,300)?"脈拍 "+Number(row.pulse)+"回/分。":"")+(clean(row.memo)?"本人メモ："+clean(row.memo):"")):(clean(row.name)+(clean(row.slot)?"（"+clean(row.slot)+"）":"")+"を服用した記録。");
   sorted.push({at:row[dateField],legacy:p,kind});
  }}catch(_){}
 }
 sorted.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 latestCourse=sorted;
 if(!sorted.length){const p=d.createElement("p");p.textContent="経過の追加記録はまだない。";list.append(p);}
 for(const [index,item] of sorted.slice(0,3).entries())list.append(renderEntry(item,index,data));
 const past=$("journalPast"),remaining=Math.max(0,sorted.length-3);
 past.hidden=remaining===0;
 $("journalPastLabel").textContent="過去の記録（"+remaining+"件）";
 $("journalCount").textContent=sorted.length+"件の経過・頭痛・服薬記録（最新"+Math.min(3,sorted.length)+"件を表示）";
 if(!remaining){past.open=false;pastShown=20;}
 renderPast(data);
 }
 function renderPast(data){
  const past=$("journalPast"),list=$("journalPastList"),more=$("journalPastMore");
  list.replaceChildren();
  const count=Math.max(0,latestCourse.length-3);
  if(!past.open||past.hidden){more.hidden=true;return;}
  for(const [i,item] of latestCourse.slice(3,3+pastShown).entries())list.append(renderEntry(item,i+3,data));
  more.hidden=pastShown>=count;
  more.textContent="さらに表示（残り"+Math.max(0,count-pastShown)+"件）";
 }
 function renderEntry(item,index,data){
  const e=item.entry;
  const card=d.createElement("article");card.className="journal-entry";
  const h=d.createElement("strong");h.textContent=new Date(item.at).toLocaleString("ja-JP");card.append(h);
  const p=d.createElement("p");p.textContent=e?entryText(e):item.legacy;card.append(p);
  if(!e){const hint=d.createElement("small");hint.textContent="既存の"+item.kind+"記録（元の記録画面から編集）";card.append(hint);return card;}
  const prior=index<30?baselines(data,storage,new Date(Date.parse(e.at)-1)):[];
  const deltas=prior.filter(m=>e[m.key]!==null&&m.resting.value!==null).map(m=>{const v=Math.round((e[m.key]-m.resting.value)*10)/10;return m.label+" "+(v>0?"+":"")+v+m.unit;});
  if(deltas.length){const note=d.createElement("small");note.textContent="以前の平常時中央値との差（参考）："+deltas.join("、");card.append(note);}
  const row=d.createElement("div");row.className="journal-actions";
  const edit=d.createElement("button");edit.type="button";edit.textContent="編集";edit.addEventListener("click",()=>editEntry(e.id));
  const del=d.createElement("button");del.type="button";del.textContent="削除";del.addEventListener("click",()=>{if(!root.confirm("この経過記録を削除する？"))return;try{const latest=read(storage);latest.entries=latest.entries.filter(x=>x.id!==e.id);write(storage,latest);if(editing===e.id)resetForm();refreshCourse();event();alert("削除した。");}catch(err){alert(err.message);}});
  row.append(edit,del);card.append(row);return card;
 }
 function tab(name){if(name!=="course"){$("journalPast").open=false;pastShown=20;}panel.querySelectorAll("[data-journal-tab]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.journalTab===name)));panel.querySelectorAll("[data-journal-view]").forEach(v=>v.hidden=v.dataset.journalView!==name);if(name==="course")refreshCourse();if(name==="report")$("clinicalRefresh")?.click();}
 function editEntry(id){try{const e=read(storage).entries.find(x=>x.id===id);if(!e)return;editing=id;formDirty=true;selected=new Set(e.symptoms);setJournalDate(localValue(new Date(e.at)));$("journalLevel").value=e.level;$("journalTrend").value=e.trend;$("journalHasPain").checked=e.pain!==null;$("journalPain").value=e.pain??5;$("journalResting").checked=e.resting;$("journalMemo").value=e.memo;inputFields.forEach(k=>fields[k].value=e[k]??"");$("journalCancel").hidden=false;$("journalSave").textContent="変更を保存";syncForm();tab("record");$("journalAt").focus();}catch(e){alert(e.message);}}
 panel.querySelectorAll("[data-journal-tab]").forEach(b=>b.addEventListener("click",()=>tab(b.dataset.journalTab)));
 panel.querySelectorAll("[data-journal-symptom]").forEach(b=>b.addEventListener("click",()=>{const s=b.dataset.journalSymptom;selected.has(s)?selected.delete(s):selected.add(s);formDirty=true;syncForm()}));
 $("journalForm").addEventListener("input",()=>formDirty=true);
 $("journalHasPain").addEventListener("change",syncForm);$("journalPain").addEventListener("input",syncForm);
 $("journalNow").addEventListener("click",()=>{formDirty=true;setJournalDate(localValue(new Date()));});
 $("journalCancel").addEventListener("click",()=>{resetForm();alert("編集を中止した。");});
 $("journalProfile").addEventListener("input",()=>profileDirty=true);
 $("openSettingsButton")?.addEventListener("click",()=>{try{loadProfile();}catch(e){profileAlert(e.message);}});
 $("journalProfileSave").addEventListener("click",()=>{try{const data=read(storage);if(profileSource!==JSON.stringify(data.profile)&&!root.confirm("別画面で登録情報が変更された。今の入力で上書きする？"))return;data.profile={history:parseList($("journalHistory").value),medications:parseList($("journalMedication").value)};write(storage,data);loadProfile(true);event();profileAlert("登録情報を保存した。");}catch(e){profileAlert(e.message);}});
 $("journalForm").addEventListener("submit",ev=>{ev.preventDefault();try{
  const data=read(storage),old=editing?data.entries.find(e=>e.id===editing):null;
  if(editing&&!old)throw new Error("編集対象の記録はもう存在しない。");
  const values={id:editing,at:$("journalAt").value,level:$("journalLevel").value,trend:$("journalTrend").value,symptoms:[...selected],pain:$("journalHasPain").checked?$("journalPain").value:null,resting:$("journalResting").checked,memo:$("journalMemo").value};
  for(const k of inputFields)values[k]=fields[k].value;
  values.weather=old&&localValue(new Date(old.at))===values.at?old.weather:captureWeather(storage,values.at);
  const entry=makeEntry(values);
  data.entries=editing?data.entries.map(e=>e.id===editing?entry:e):[...data.entries,entry];write(storage,data);
  resetForm();refreshCourse();event();alert("経過を記録した。");}catch(e){alert(e.message);}});
 $("journalPast").addEventListener("toggle",()=>{if(!$("journalPast").open)pastShown=20;try{renderPast(read(storage));}catch(e){alert(e.message);}});
 $("journalPastMore").addEventListener("click",()=>{pastShown+=20;try{renderPast(read(storage));}catch(e){alert(e.message);}});
 root.addEventListener("storage",ev=>{if(ev.key===KEY||ev.key===null){try{loadProfile();refreshCourse();event();}catch(e){alert(e.message);}}});
 ["meridianHealthLogUpdated","meridianHeadacheLogged"].forEach(name=>root.addEventListener(name,()=>{if(panel.open&&!panel.querySelector('[data-journal-view="course"]').hidden)refreshCourse();}));
 panel.addEventListener("toggle",()=>{if(panel.open){if(!editing&&!formDirty)setJournalDate(localValue(new Date()));try{loadProfile();refreshCourse();}catch(e){alert(e.message);}}});
 resetForm();try{loadProfile();refreshCourse();}catch(e){alert(e.message);}tab("record");
}
if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",init,{once:true});else init();
})(typeof window!=="undefined"?window:null);
