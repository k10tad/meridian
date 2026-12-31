(function () {
  "use strict";
  const KEY="meridianLedgerV1", el=id=>document.getElementById(id), panel=el("ledgerPanel");
  if(!panel)return;
  const yen=n=>new Intl.NumberFormat("ja-JP",{style:"currency",currency:"JPY",maximumFractionDigits:0}).format(n);
  function dateKey(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
  function parseDay(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||""))return null;const a=s.split("-").map(Number),d=new Date(a[0],a[1]-1,a[2],12);return dateKey(d)===s?d:null}
  function monthKey(d){return dateKey(d).slice(0,7)}
  function currentDay(){return dateKey(new Date())}
  function validMoney(n,zero=false){return Number.isSafeInteger(n)&&n>=(zero?0:1)&&n<=999999999}
  function read(){
    try{
      const raw=JSON.parse(localStorage.getItem(KEY)||"null");
      if(!raw)return {budgets:{},entries:[]};
      if(!raw||typeof raw!=="object"||Array.isArray(raw)||!raw.budgets||typeof raw.budgets!=="object"||Array.isArray(raw.budgets)||!Array.isArray(raw.entries))throw Error("invalid");
      const ids=new Set();
      for(const [key,value] of Object.entries(raw.budgets)){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)||!validMoney(value,true))throw Error("invalid budget")}
      for(const entry of raw.entries){if(!entry||typeof entry.id!=="string"||ids.has(entry.id)||!parseDay(entry.date)||typeof entry.title!=="string"||!entry.title.trim()||!validMoney(entry.amount))throw Error("invalid entry");ids.add(entry.id)}
      return raw;
    }catch(e){throw Error("保存済み台帳を読み込めない。バックアップを確認してくれ。")}
  }
  function save(data){try{localStorage.setItem(KEY,JSON.stringify(data));return true}catch(e){status("保存できなかった。現在の記録は変更していない。");return false}}
  function status(t){el("ledgerStatus").textContent=t||""}
  let view=new Date();view.setDate(1);view.setHours(12,0,0,0);
  let selected=currentDay(), filterDay=false, editing=null, budgetMonth=null;
  function setView(day, sync=true){
    const d=parseDay(day); if(!d)return;
    if(monthKey(d)!==monthKey(view)){closeBudget();closeEntry();}
    view=new Date(d.getFullYear(),d.getMonth(),1,12);selected=day;
    if(sync) window.MeridianPlanner?.setSelectedDate?.(d);
    render();
  }
  function changeMonth(delta){
    const next=new Date(view.getFullYear(),view.getMonth()+delta,1,12);
    const today=new Date();
    setView(monthKey(next)===monthKey(today)?currentDay():dateKey(next));
    closeEntry();closeBudget();
  }
  function byMonth(data){return data.entries.filter(e=>e.date.startsWith(monthKey(view))).sort((a,b)=>a.date.localeCompare(b.date)||String(a.createdAt||"").localeCompare(String(b.createdAt||""))||a.id.localeCompare(b.id))}
  function sum(entries){return entries.reduce((n,e)=>n+e.amount,0)}
  function node(t,c,v){const n=document.createElement(t);if(c)n.className=c;if(v!=null)n.textContent=v;return n}
  function shortAmount(n){return n>=10000?((Math.round(n/1000)/10).toLocaleString("ja-JP")+"万"):n.toLocaleString("ja-JP")}
  function render(){
    let data;try{data=read()}catch(e){status(e.message);el("ledgerBudgetEdit").disabled=true;el("ledgerAdd").disabled=true;return}
    el("ledgerBudgetEdit").disabled=false;el("ledgerAdd").disabled=selected>currentDay();
    const key=monthKey(view), list=byMonth(data), spent=sum(list), target=Object.hasOwn(data.budgets,key)?data.budgets[key]:null, remainder=target===null?null:target-spent;
    el("ledgerMonth").textContent=new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric"}).format(view);
    el("ledgerBudget").textContent=target===null?"未設定":yen(target);
    el("ledgerSpent").textContent=yen(spent);
    el("ledgerRemaining").textContent=remainder===null?"—":yen(remainder);
    el("ledgerRemaining").parentElement.dataset.over=String(remainder!==null&&remainder<0);
    el("ledgerBudgetNote").textContent=target===null?"予算を決めれば、あといくら使えるか分かる。":remainder<0?yen(-remainder)+" 超過":target===0?"予算 ¥0":Math.round(spent/target*100)+"% 使用";
    const meter=el("ledgerMeter"),percent=target===null?0:target===0?(spent?100:0):Math.min(100,spent/target*100);
    meter.hidden=target===null;meter.dataset.over=String(remainder!==null&&remainder<0);meter.setAttribute("aria-valuenow",String(Math.round(percent)));meter.setAttribute("aria-valuetext",target===null?"予算未設定":yen(spent)+" 使用 / "+yen(target));el("ledgerMeterFill").style.width=percent+"%";
    const daily=new Map();list.forEach(e=>daily.set(e.date,(daily.get(e.date)||0)+e.amount));
    const grid=el("ledgerCalendar");grid.replaceChildren();
    const start=new Date(view.getFullYear(),view.getMonth(),1,12),days=new Date(view.getFullYear(),view.getMonth()+1,0,12).getDate();
    for(let i=0;i<start.getDay();i++){const blank=node("span","calendar-day empty");blank.setAttribute("aria-hidden","true");grid.append(blank)}
    for(let day=1;day<=days;day++){
      const d=new Date(view.getFullYear(),view.getMonth(),day,12),date=dateKey(d),total=daily.get(date)||0;
      const button=node("button","calendar-day");button.type="button";button.classList.toggle("today",date===currentDay());button.classList.toggle("selected-day",date===selected);button.dataset.spent=String(total>0);button.setAttribute("aria-pressed",String(date===selected));button.setAttribute("aria-label",date+" "+yen(total));button.append(node("span","",day));if(total>0)button.append(node("small","",shortAmount(total)));button.addEventListener("click",()=>{filterDay=true;setView(date);closeEntry();closeBudget()});grid.append(button)
    }
    const d=parseDay(selected);el("ledgerSelectedDate").textContent=d?d.toLocaleDateString("ja-JP",{month:"numeric",day:"numeric",weekday:"short"}):selected;el("ledgerSelectedTotal").textContent=yen(daily.get(selected)||0);
    const shown=filterDay?list.filter(e=>e.date===selected):list;
    el("ledgerListTitle").textContent=filterDay?"選択日の支出":"月間支出一覧";el("ledgerFilterDay").textContent=filterDay?"月全体":"選択日のみ";el("ledgerFilterDay").setAttribute("aria-pressed",String(filterDay));
    const rows=el("ledgerRows");rows.replaceChildren();
    for(const entry of shown){
      const tr=node("tr",entry.date===selected?"is-selected":"");const date=parseDay(entry.date);tr.append(node("td","",(date.getMonth()+1)+"/"+date.getDate()),node("td","",entry.title),node("td","",yen(entry.amount)));
      const action=node("td"),box=node("div","ledger-actions"),edit=node("button","","編集"),del=node("button","","削除");edit.type=del.type="button";edit.setAttribute("aria-label",entry.title+"を編集");del.setAttribute("aria-label",entry.title+"を削除");edit.addEventListener("click",()=>openEntry(entry));del.addEventListener("click",()=>deleteEntry(entry.id));box.append(edit,del);action.append(box);tr.append(action);rows.append(tr)
    }
    el("ledgerTableTotal").textContent=yen(sum(shown));el("ledgerEmpty").hidden=shown.length>0;
  }
  function closeBudget(){el("ledgerBudgetForm").hidden=true;budgetMonth=null}
  function closeEntry(){el("ledgerEditor").hidden=true;editing=null;el("ledgerEntryError").textContent=""}
  function openEntry(entry){
    editing=entry?.id||null;el("ledgerEditorTitle").textContent=editing?"Edit Entry":"New Entry";el("ledgerEntryDate").max=currentDay();el("ledgerEntryDate").value=entry?.date||selected;el("ledgerEntryTitle").value=entry?.title||"";el("ledgerEntryAmount").value=entry?.amount||"";el("ledgerEntryError").textContent="";el("ledgerEditor").hidden=false;el("ledgerEditor").scrollIntoView({block:"nearest",behavior:"smooth"});
  }
  function deleteEntry(id){
    let data;try{data=read()}catch(e){status(e.message);return}
    const entry=data.entries.find(e=>e.id===id);if(!entry||!window.confirm(entry.title+"（"+yen(entry.amount)+"）を削除する？"))return;
    data.entries=data.entries.filter(e=>e.id!==id);if(save(data)){if(editing===id)closeEntry();status("記録を削除した。残額も更新してある。");render()}
  }
  el("ledgerPrevMonth").addEventListener("click",()=>changeMonth(-1));el("ledgerNextMonth").addEventListener("click",()=>changeMonth(1));
  el("ledgerToday").addEventListener("click",()=>{filterDay=false;setView(currentDay());closeEntry();closeBudget()});
  el("ledgerFilterDay").addEventListener("click",()=>{filterDay=!filterDay;render()});
  el("ledgerBudgetEdit").addEventListener("click",()=>{try{const data=read();budgetMonth=monthKey(view);el("ledgerBudgetInput").value=data.budgets[budgetMonth]??"";el("ledgerBudgetForm").hidden=false;el("ledgerBudgetInput").focus()}catch(e){status(e.message)}});
  el("ledgerBudgetCancel").addEventListener("click",closeBudget);
  el("ledgerBudgetClear").addEventListener("click",()=>{try{if(!budgetMonth||budgetMonth!==monthKey(view))return;const data=read();delete data.budgets[budgetMonth];if(save(data)){closeBudget();status("この月の予算設定を外した。");render()}}catch(e){status(e.message)}});
  el("ledgerBudgetForm").addEventListener("submit",e=>{e.preventDefault();const raw=el("ledgerBudgetInput").value,n=Number(raw);if(raw===""||!validMoney(n,true)){status("予算は0以上の整数で入力してくれ。");return}try{if(!budgetMonth||budgetMonth!==monthKey(view)){closeBudget();return}const data=read();data.budgets[budgetMonth]=n;if(save(data)){closeBudget();status("この月の予算は控えておいたぞ。");render();window.MeridianSounds?.play("record")}}catch(e){status(e.message)}});
  el("ledgerAdd").addEventListener("click",()=>{if(selected<=currentDay())openEntry()});el("ledgerEditorCancel").addEventListener("click",closeEntry);
  el("ledgerEntryForm").addEventListener("submit",e=>{
    e.preventDefault();const date=el("ledgerEntryDate").value,title=el("ledgerEntryTitle").value.trim(),raw=el("ledgerEntryAmount").value,n=Number(raw);
    if(!parseDay(date)||date>currentDay()||!title||raw===""||!validMoney(n)){el("ledgerEntryError").textContent="日付、内容、1円以上の整数を確認してくれ。";return}
    try{const data=read(),old=editing?data.entries.find(x=>x.id===editing):null;if(editing&&!old){el("ledgerEntryError").textContent="記録が見つからない。";return}
      const item={id:old?.id||(typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)),date,title:title.slice(0,100),amount:n,createdAt:old?.createdAt||new Date().toISOString()};if(old)data.entries=data.entries.map(x=>x.id===item.id?item:x);else data.entries.push(item);
      if(save(data)){closeEntry();filterDay=false;setView(date);status("記録した。帳尻はここで確認できる。");window.MeridianSounds?.play("record")}else el("ledgerEntryError").textContent="保存に失敗した。"
    }catch(err){el("ledgerEntryError").textContent=err.message}
  });
  window.addEventListener("meridianPlannerModeChanged",event=>{if(event.detail?.mode!=="ledger"){closeEntry();closeBudget();return}if(event.detail?.mode==="ledger"){const prior=window.MeridianPlanner?.getSelectedDate?.(),month=window.MeridianPlanner?.getViewMonth?.();if(prior instanceof Date&&!Number.isNaN(prior.getTime()))setView(dateKey(month instanceof Date&&monthKey(month)!==monthKey(prior)?month:prior),false);else render()}});
  window.addEventListener("storage",event=>{if(!event.key||event.key===KEY)render()});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)render()});
  window.MeridianLedger={render,getData:read};
  const prior=window.MeridianPlanner?.getSelectedDate?.(),month=window.MeridianPlanner?.getViewMonth?.();if(prior instanceof Date&&!Number.isNaN(prior.getTime()))setView(dateKey(month instanceof Date&&monthKey(month)!==monthKey(prior)?month:prior),false);else render();
})();
