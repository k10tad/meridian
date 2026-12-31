/* Meridian clinical review: episode boundaries, computed summaries, Planner visit range.
   No copies of existing measurement/medication records; no diagnosis or inference. */
(function(root){
"use strict";
const KEY="meridianClinicalEpisodesV1";
const NEW_TYPES=["頭痛","動悸・不整脈"];
const TYPES=[...NEW_TYPES,"呼吸器症状","その他"]; // Keep older records readable.
const DEPARTMENTS=["頭痛","循環器・不整脈","呼吸器","その他"];
const pad=n=>String(n).padStart(2,"0");
function dayKey(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
function validDay(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;}
function instant(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)&&validDay(s.slice(0,10))&&Number.isFinite(Date.parse(s))?Date.parse(s):null;}
function dateOf(s){if(validDay(s))return s;const t=instant(s);if(t!==null)return dayKey(new Date(t));if(typeof s==="string"&&/^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{2} \d{4}$/.test(s)){const d=new Date(s);if(Number.isFinite(+d))return dayKey(d);}return "";}
function localValue(d){return dayKey(d)+"T"+pad(d.getHours())+":"+pad(d.getMinutes());}
function toISO(s,now=new Date()){const t=instant(s);if(t===null||t>+now||(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)&&localValue(new Date(t))!==s))throw Error("日時を確認してくれ。未来の発作は記録できない。");return new Date(t).toISOString();}
const id=()=>root?.crypto?.randomUUID?.()||"record-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
const clean=s=>typeof s==="string"?s.trim():"";
function validEpisodes(a){if(!Array.isArray(a))return false;const ids=new Set(),active=new Set();for(const e of a){if(!e||typeof e.id!=="string"||!e.id||e.id.length>128||ids.has(e.id)||!TYPES.includes(e.type)||instant(e.start)===null||!(e.end===null||(instant(e.end)!==null&&instant(e.end)>=instant(e.start))))return false;if(e.end===null){if(active.has(e.type))return false;active.add(e.type);}ids.add(e.id);}return true;}
function readEpisodes(storage){const raw=storage.getItem(KEY);if(raw===null)return [];let a;try{a=JSON.parse(raw);}catch(_){throw Error("発作の記録を読み取れない。上書きしない。");}if(!validEpisodes(a))throw Error("発作の保存形式を確認してくれ。");return a;}
function writeEpisodes(storage,a){if(!validEpisodes(a))throw Error("発作の保存形式を確認してくれ。");storage.setItem(KEY,JSON.stringify(a));return a;}
function toggleEpisode(storage,type,now=new Date()){const a=readEpisodes(storage);const open=a.find(e=>e.type===type&&e.end===null);if(!NEW_TYPES.includes(type)&&!open)throw Error("発作の区分を確認してくれ。");if(open){if(+now<instant(open.start))throw Error("終了時刻が開始より前だ。");open.end=now.toISOString();}else a.push({id:id(),type,start:now.toISOString(),end:null});writeEpisodes(storage,a);return a;}
function editEpisode(storage,episodeId,type,start,end,now=new Date()){const a=readEpisodes(storage),old=a.find(e=>e.id===episodeId);if(episodeId&&!old)throw Error("対象の記録が見つからない。");const entry={id:old?.id||id(),type,start:toISO(start,now),end:end?toISO(end,now):null};if(!(NEW_TYPES.includes(type)||old?.type===type&&TYPES.includes(type))||entry.end!==null&&instant(entry.end)<instant(entry.start))throw Error("発作の開始・終了を確認してくれ。");if(a.some(e=>e.id!==entry.id&&e.type===type&&instant(e.start)<(entry.end===null?Infinity:instant(entry.end))&&instant(entry.start)<(e.end===null?Infinity:instant(e.end))))throw Error("同じ区分の発作の時間が重複している。既存記録を確認してくれ。");return writeEpisodes(storage,old?a.map(e=>e.id===entry.id?entry:e):[...a,entry]);}
function readArray(storage,key){try{const a=JSON.parse(storage.getItem(key)||"[]");return Array.isArray(a)?a:[];}catch(_){return [];}}
function readJournal(storage){try{const a=JSON.parse(storage.getItem("meridianClinicalJournalV1")||"null");return Array.isArray(a?.entries)?a.entries:[];}catch(_){return [];}}
function nrs(x){if(x===null||x===undefined||typeof x==="boolean"||String(x).trim()==="")return null;const n=Number(x);return Number.isFinite(n)&&n>=0&&n<=10?n:null;}
function stats(values){const a=values.filter(v=>v!==null).sort((a,b)=>a-b),i=Math.floor(a.length/2);return {n:a.length,median:a.length?(a.length%2?a[i]:(a[i-1]+a[i])/2):null,max:a.length?a.at(-1):null};}
function timedRecords(storage){const rows=[];
 for(const e of readArray(storage,"meridianHeadacheLogs"))if(e&&instant(e.recordedAt)!==null)rows.push({at:e.recordedAt,source:"頭痛の専用記録",symptoms:["頭痛"],pain:nrs(e.intensity),pulse:e.pulse??null});
 for(const e of readJournal(storage))if(e&&instant(e.at)!==null)rows.push({at:e.at,source:"追加経過",symptoms:Array.isArray(e.symptoms)?e.symptoms:[],pain:nrs(e.pain),pulse:e.pulse??null});
 for(const e of readArray(storage,"meridianMedicationLogs"))if(e&&instant(e.takenAt)!==null&&clean(e.name))rows.push({at:e.takenAt,source:"服薬履歴",name:clean(e.name),slot:clean(e.slot)});
 return rows.sort((a,b)=>instant(a.at)-instant(b.at));
}
const matches=(type,x)=>type==="頭痛"?x.symptoms?.includes("頭痛"):type==="動悸・不整脈"?x.symptoms?.includes("動悸"):type==="呼吸器症状"?x.symptoms?.some(s=>s==="息苦しさ"||s==="咳"):false;
function duration(ms){const m=Math.floor(ms/60000);return (m>=60?Math.floor(m/60)+"時間":"")+m%60+"分";}
function episodeInfo(e,rows,now=new Date()){
 const start=instant(e.start),end=e.end===null?+now:instant(e.end);
 const during=rows.filter(x=>instant(x.at)>=start&&instant(x.at)<=end);
 const pain=stats(during.filter(x=>matches(e.type,x)).map(x=>x.pain??null));
 const pulse=during.map(x=>x.pulse).filter(v=>v!==null&&v!==undefined&&String(v).trim()!==""&&typeof v!=="boolean"&&Number.isFinite(Number(v))&&Number(v)>0).map(Number);
 return {during,pain,pulse:{n:pulse.length,min:pulse.length?Math.min(...pulse):null,max:pulse.length?Math.max(...pulse):null},duration:e.end===null?null:Math.max(0,end-start)};
}
function aggregate(storage,from,until,now=new Date()){
 if(!validDay(from)||!validDay(until)||from>until||until>dayKey(now))throw Error("集計期間を確認してくれ。");
 const days={headache:new Set(),palpitation:new Set(),respiratory:new Set(),recorded:new Set(),prn:new Set()},headPain=[],generalPain=[],meds=new Map();
 const within=k=>!!k&&k>=from&&k<=until;
 const addSym=(k,flags)=>{if(!within(k))return;days.recorded.add(k);if(flags.includes("頭痛"))days.headache.add(k);if(flags.includes("動悸"))days.palpitation.add(k);if(flags.includes("息苦しさ")||flags.includes("咳"))days.respiratory.add(k);};
 for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith("meridianHealthLog_"))continue;const date=dateOf(k.slice("meridianHealthLog_".length));if(!within(date))continue;try{const log=JSON.parse(storage.getItem(k));if(!log||typeof log!=="object")continue;const flags=[];if(log.headache===true)flags.push("頭痛");if(log.palpitation===true)flags.push("動悸");if(flags.length||Object.values(log).some(v=>v===true))addSym(date,flags);}catch(_){}}
 const condition=dateOf(storage.getItem("meridianConditionDate"));if(within(condition)&&storage.getItem("meridianTodayCondition")==="headache")addSym(condition,["頭痛"]);
 for(const e of readArray(storage,"meridianHeadacheLogs")){if(!e)continue;const k=dateOf(e.recordedAt);if(!within(k))continue;addSym(k,["頭痛"]);const pain=nrs(e.intensity);if(pain!==null)headPain.push(pain);}
 for(const e of readJournal(storage)){if(!e)continue;const k=dateOf(e.at);if(!within(k))continue;const flags=Array.isArray(e.symptoms)?e.symptoms:[];addSym(k,flags);const pain=nrs(e.pain);if(pain!==null){if(flags.includes("頭痛"))headPain.push(pain);else generalPain.push(pain);}}
 for(const m of readArray(storage,"meridianMedicationLogs")){if(!m)continue;const k=dateOf(m.date)||dateOf(m.takenAt);if(!within(k)||!clean(m.name))continue;days.recorded.add(k);if(m.slot!=="頓服")continue;days.prn.add(k);if(!meds.has(m.name))meds.set(m.name,{days:new Set(),count:0});const x=meds.get(m.name);x.days.add(k);x.count++;}
 const episodes=readEpisodes(storage),entries=[],counts=Object.fromEntries(TYPES.map(t=>[t,0]));let carry=0;const allRows=timedRecords(storage);
 const endTime=Math.min(+new Date(until+"T23:59:59.999"),+now),fromTime=+new Date(from+"T00:00:00");
 for(const e of episodes){const start=instant(e.start),end=e.end===null?+now:instant(e.end);if(start>endTime||end<fromTime)continue;if(within(dateOf(e.start))){counts[e.type]++;days.recorded.add(dateOf(e.start));if(e.type==="頭痛")days.headache.add(dateOf(e.start));if(e.type==="動悸・不整脈")days.palpitation.add(dateOf(e.start));if(e.type==="呼吸器症状")days.respiratory.add(dateOf(e.start));}else carry++;
  const limited={...e};const info=episodeInfo(limited,allRows.filter(r=>instant(r.at)>=fromTime&&instant(r.at)<=endTime),new Date(endTime));entries.push({entry:e,info,startsInRange:within(dateOf(e.start)),endsInRange:e.end!==null&&instant(e.end)<=endTime});}
 entries.sort((a,b)=>instant(a.entry.start)-instant(b.entry.start));
 return {days:Object.fromEntries(Object.entries(days).map(([k,v])=>[k,v.size])),headPain:stats(headPain),generalPain:stats(generalPain),counts,carry,meds:[...meds.entries()].map(([name,v])=>({name,days:v.days.size,count:v.count})),entries};
}
function aggregateText(a){const pain=x=>x.n?"中央値 "+x.median+"/10、最大 "+x.max+"/10（"+x.n+"件）":"測定記録なし";
 const lines=["期間別集計（本人が記録したデータのみ）","頭痛の記録日数 "+a.days.headache+"日／動悸の記録日数 "+a.days.palpitation+"日／呼吸器症状の記録日数 "+a.days.respiratory+"日。","発作の開始記録："+TYPES.filter(t=>NEW_TYPES.includes(t)||a.counts[t]>0).map(t=>t+" "+a.counts[t]+"件").join("、")+"。"+(a.carry?"前の期間から継続 "+a.carry+"件。":""),"頭痛の疼痛："+pain(a.headPain)+"。頭痛以外・部位が特定されない疼痛："+pain(a.generalPain)+"。","頓服の使用記録日数："+a.days.prn+"日。"+(a.meds.length?a.meds.map(m=>m.name+" "+m.days+"日・服薬記録"+m.count+"件").join("、")+"。":""),"※日数は同じ日を重複計上せず、未記録を症状なしとは扱わない。頓服集計は服薬履歴のみ。"];
 if(a.entries.length){lines.push("","発作経過（時間内の既存記録を参照）");for(const v of a.entries){const e=v.entry,i=v.info;const when=new Date(e.start).toLocaleString("ja-JP");const end=v.endsInRange?new Date(e.end).toLocaleString("ja-JP"):"集計終了時点で継続または終了未記録";const p=(i.pain.n?"・該当症状の疼痛最大 "+i.pain.max+"/10":"")+(i.pulse.n?"・時間内の脈拍 "+i.pulse.min+(i.pulse.min!==i.pulse.max?"〜"+i.pulse.max:"")+"回/分（"+i.pulse.n+"件）":"");
 const meds=i.during.filter(x=>x.source==="服薬履歴");lines.push(e.type+"："+when+"〜"+end+(v.endsInRange?"（持続 "+duration(i.duration)+"）":"")+p+"。重なる服薬履歴 "+meds.length+"件"+(meds.length?"（"+meds.map(x=>new Date(x.at).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"})+" "+x.name).join("、")+"）":"")+"。");}lines.push("発作中の服薬は時間の重なりを表示するだけで、治療効果や因果関係を示さない。複数発作が重なる場合も全体集計では元の服薬履歴を一度だけ数える。");}
 return lines.join("\n");
}
function readPlans(storage){try{const p=JSON.parse(storage.getItem("meridianPlans")||"{}");return p&&typeof p==="object"&&!Array.isArray(p)?p:{};}catch(_){return {};}}
function visits(storage){const result=[];for(const [date,items] of Object.entries(readPlans(storage))){if(!validDay(date)||!Array.isArray(items))continue;for(const p of items)if(p&&p.category==="visit"&&typeof p.visitId==="string"&&p.visitId&&DEPARTMENTS.includes(p.department))result.push({id:p.visitId,date,department:p.department,title:clean(p.title),done:p.done===true});}
 return result.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));}
function visitRange(storage,visitId,manualStart="",now=new Date()){const all=visits(storage),v=all.find(x=>x.id===visitId);if(!v)return null;const today=dayKey(now),until=v.date>today?today:v.date;const previous=all.filter(x=>x.id!==v.id&&x.department===v.department&&x.done&&x.date<v.date&&x.date<=today).at(-1);const from=manualStart||previous?.date||"";return {visit:v,previous,from,until,valid:validDay(from)&&from<=until,upcoming:v.date>today};}
function monthRange(offset=0,now=new Date()){const a=new Date(now.getFullYear(),now.getMonth()+offset,1,12),b=new Date(now.getFullYear(),now.getMonth()+offset+1,0,12);return {from:dayKey(a),until:dayKey(b>now?now:b)};}
const api={KEY,TYPES,NEW_TYPES,DEPARTMENTS,dayKey,validDay,validEpisodes,readEpisodes,writeEpisodes,toggleEpisode,editEpisode,timedRecords,episodeInfo,aggregate,aggregateText,visits,visitRange,monthRange,id};
if(typeof module==="object"&&module.exports)module.exports=api;
if(!root||!root.document)return;
root.MeridianClinicalReview=api;
const d=root.document,$=id=>d.getElementById(id);
function init(){const card=$("meridianEpisodeCard");if(!card)return;const storage=root.localStorage;let editing=null,limit=20;const state=$("episodeStatus"),history=$("episodeHistory");
 function update(){let a;try{a=readEpisodes(storage);}catch(e){state.textContent=e.message;return;}
  const rows=timedRecords(storage),active=a.filter(e=>e.end===null);
  card.querySelectorAll("[data-episode-type]").forEach(b=>{const current=active.find(e=>e.type===b.dataset.episodeType);b.textContent=b.dataset.episodeType+(current?"：終了":"：開始");b.setAttribute("aria-pressed",String(!!current));});
  $("episodeActive").textContent=active.length?active.map(e=>e.type+" "+new Date(e.start).toLocaleString("ja-JP")+"から記録中").join("／"):"記録中の発作なし。";
  const list=$("episodeHistoryList");list.replaceChildren();$("episodeHistoryLabel").textContent="発作の履歴（"+a.length+"件）";$("episodeMore").hidden=!history.open||limit>=a.length;
  if(!history.open)return;
  for(const e of [...a].sort((x,y)=>instant(y.start)-instant(x.start)).slice(0,limit)){const block=d.createElement("article");block.className="episode-history-row";const info=episodeInfo(e,rows);const p=d.createElement("p");p.textContent=e.type+"｜"+new Date(e.start).toLocaleString("ja-JP")+"〜"+(e.end?new Date(e.end).toLocaleString("ja-JP")+"（"+duration(info.duration)+"）":"経過中")+"。関連症状の疼痛最大 "+(info.pain.n?info.pain.max+"/10":"未記録")+"。"+(info.pulse.n?"時間内の脈拍 "+info.pulse.min+(info.pulse.min!==info.pulse.max?"〜"+info.pulse.max:"")+"回/分。":"")+"時間内の服薬 "+info.during.filter(x=>x.source==="服薬履歴").length+"件。";block.append(p);
   const actions=d.createElement("div");actions.className="episode-actions";const edit=d.createElement("button");edit.type="button";edit.textContent="日時を編集";edit.addEventListener("click",()=>openEditor(e));
   const del=d.createElement("button");del.type="button";del.textContent="削除";del.addEventListener("click",()=>{if(!root.confirm("発作の開始・終了記録のみ削除する？ 元の測定・服薬は残る。"))return;try{writeEpisodes(storage,readEpisodes(storage).filter(x=>x.id!==e.id));changed("発作記録を削除した。");}catch(err){state.textContent=err.message;}});actions.append(edit,del);block.append(actions);list.append(block);}
 }
 function changed(message){update();state.textContent=message;root.dispatchEvent(new Event("meridianClinicalEpisodesUpdated"));}
 function openEditor(e){editing=e?.id||null;$("episodeEditor").hidden=false;const select=$("episodeEditType");select.replaceChildren();for(const type of [...NEW_TYPES,...(e&&!NEW_TYPES.includes(e.type)?[e.type]:[])]){const opt=d.createElement("option");opt.value=type;opt.textContent=type;select.append(opt);}select.value=e?.type||NEW_TYPES[0];$("episodeEditStart").value=localValue(e?new Date(e.start):new Date());$("episodeEditEnd").value=e?.end?localValue(new Date(e.end)):"";}
 card.querySelectorAll("[data-episode-type]").forEach(b=>b.addEventListener("click",()=>{try{toggleEpisode(storage,b.dataset.episodeType);changed("発作の時刻を記録した。");}catch(e){state.textContent=e.message;}}));
 $("episodeAddPast").addEventListener("click",()=>openEditor(null));$("episodeCancel").addEventListener("click",()=>{$("episodeEditor").hidden=true;editing=null;});
 $("episodeEditor").addEventListener("submit",ev=>{ev.preventDefault();try{editEpisode(storage,editing,$("episodeEditType").value,$("episodeEditStart").value,$("episodeEditEnd").value);$("episodeEditor").hidden=true;editing=null;changed("発作の時刻を保存した。");}catch(e){state.textContent=e.message;}});
 history.addEventListener("toggle",()=>{if(!history.open)limit=20;update();});$("episodeMore").addEventListener("click",()=>{limit+=20;update();});
 ["meridianHeadacheLogged","meridianHealthLogUpdated","meridianClinicalJournalUpdated","storage"].forEach(x=>root.addEventListener(x,update));d.addEventListener("visibilitychange",()=>{if(!d.hidden)update();});update();
}
if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",init,{once:true});else init();
})(typeof window!=="undefined"?window:null);
