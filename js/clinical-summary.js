/* Meridian Clinical Summary — local, read-only rendering of saved records. */
(function(root) {
    "use strict";
    const HEALTH_PREFIX = "meridianHealthLog_";
    const DAY = 86400000;
    const FLAGS = [["headache","頭痛"],["dizzy","めまい"],["period","生理"],["pms","PMS"],["palpitation","動悸"]];
    const CONDITION = { good:"元気", normal:"普通", tired:"疲れてる", headache:"頭痛", period:"生理中", low:"気分が沈んでる" };
    const pad = value => String(value).padStart(2,"0");
    function dateKey(value) {
        if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            const utc = new Date(value+"T00:00:00Z");
            return Number.isFinite(utc.getTime()) && utc.toISOString().slice(0,10)===value ? value : "";
        }
        if (!(value instanceof Date) && !(typeof value==="string" && value.trim()) && !(typeof value==="number" && Number.isFinite(value))) return "";
        const d = value instanceof Date ? value : new Date(value);
        if (!Number.isFinite(d.getTime()) || d.getFullYear()<1000 || d.getFullYear()>9999) return "";
        return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
    }
    const dayNumber = key => Date.parse(key+"T00:00:00Z")/DAY;
    const fromNumber = n => new Date(n*DAY).toISOString().slice(0,10);
    const displayDay = key => key.replace(/^(\d{4})-(\d{2})-(\d{2})$/,(_,y,m,d)=>y+"年"+Number(m)+"月"+Number(d)+"日");
    function recentRange(days, now = new Date()) {
        const until = dateKey(now);
        return { from:fromNumber(dayNumber(until)-days+1), until };
    }
    function isRange(from,until,now=new Date()) {
        return !!dateKey(from)&&!!dateKey(until)&&/^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(until)&&from<=until&&until<=dateKey(now);
    }
    function read(storage,key) {
        try { return {value:JSON.parse(storage.getItem(key))}; }
        catch (_) { return {value:null,error:true}; }
    }
    function readArray(storage,key) {
        const entry=read(storage,key);
        return {value:Array.isArray(entry.value)?entry.value:[],error:!!entry.error||(entry.value!==null&&!Array.isArray(entry.value))};
    }
    function timestamp(value) {
        // Current records store ISO time; missing time is never replaced with midnight.
        if (typeof value!=="string" || !value.trim()) return null;
        if(!/T\d{2}:\d{2}/.test(value))return null;
        const d=new Date(value);
        return Number.isFinite(d.getTime())?d:null;
    }
    const timeText = d => d ? pad(d.getHours())+":"+pad(d.getMinutes()) : "時刻未記録";
    function clean(value) { return typeof value === "string" ? value.trim().replace(/[\r\n\t]+/g," ") : ""; }
    function number(value,min,max) {
        if(value==null||value===""||(typeof value!=="number"&&typeof value!=="string"))return null;
        if(typeof value==="string"&&!value.trim())return null;
        const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:null;
    }
    function buildSummary(storage,from,until,now=new Date()) {
        if(!isRange(from,until,now))throw new Error("開始日と終了日を確認してください。未来の日付は選べません。");
        const days = new Map();
        let invalid=0;
        function getDay(key) {
            if(!key || key<from || key>until)return null;
            if(!days.has(key))days.set(key,{key,flags:new Set(),condition:"",medFlag:false,events:[],pain:0,med:0,journal:0,episode:0});
            return days.get(key);
        }
        // Health stores a full boolean snapshot, not time-stamped symptom events. False
        // or absent fields cannot prove the symptom was absent.
        for(let i=0;i<storage.length;i++) {
            const storageKey=storage.key(i);
            if(!storageKey||!storageKey.startsWith(HEALTH_PREFIX))continue;
            const key=dateKey(storageKey.slice(HEALTH_PREFIX.length));
            if(!key||key<from||key>until)continue;
            const item=read(storage,storageKey);
            if(item.error||!item.value||typeof item.value!=="object"||Array.isArray(item.value)){invalid++;continue;}
            const active=FLAGS.filter(([flag])=>item.value[flag]===true).map(([,label])=>label);
            const medFlag=item.value.medicine===true;
            if(!active.length&&!medFlag)continue;
            const day=getDay(key);active.forEach(label=>day.flags.add(label));day.medFlag=day.medFlag||medFlag;
        }
        // Legacy Condition only remembers the most recent selection/day; never backfill earlier days.
        const conditionKey=dateKey(storage.getItem("meridianConditionDate"));
        const savedCondition=storage.getItem("meridianTodayCondition");
        if(conditionKey&&Object.prototype.hasOwnProperty.call(CONDITION,savedCondition)) {
            const day=getDay(conditionKey);if(day)day.condition=CONDITION[savedCondition];
        }
        const pains=readArray(storage,"meridianHeadacheLogs"),meds=readArray(storage,"meridianMedicationLogs");
        if(pains.error)invalid++;if(meds.error)invalid++;
        for(const item of pains.value) {
            if(!item||typeof item!=="object"||Array.isArray(item)){invalid++;continue;}
            const d=timestamp(item.recordedAt),key=d?dateKey(d):dateKey(item.recordedAt);
            if(!key){invalid++;continue;} const day=getDay(key);if(!day)continue;
            const intensity=number(item.intensity,0,10),pulse=number(item.pulse,30,250);
            let line=(d?timeText(d)+"の記録では、":"時刻不明の記録では、")+"頭痛の強度は"+(intensity===null?"未記録":"NRS "+intensity+"/10")+"、脈拍は"+(pulse===null?"未記録":pulse+"回/分")+"。";
            // This quick-log field is reported exactly as entered, distinct from medication history.
            const med=clean(item.medication),memo=clean(item.memo);
            if(med)line+="頭痛記録の頓服欄には「"+med+"」と記載あり（服薬履歴とは別の記録）。";
            if(memo)line+="本人メモ：「"+memo+"」。";
            day.events.push({at:d?d.getTime():Infinity,line});day.pain++;
        }
        for(const item of meds.value) {
            if(!item||typeof item!=="object"||Array.isArray(item)){invalid++;continue;}
            const d=timestamp(item.takenAt),storedKey=dateKey(item.date),key=storedKey||(d?dateKey(d):dateKey(item.takenAt));
            if(!key){invalid++;continue;}const day=getDay(key);if(!day)continue;
            const name=clean(item.name);
            if(!name){invalid++;continue;}
            const slot=clean(item.slot);
            const when=d?timeText(d)+"に":"時刻は未記録だが、";
            const details=slot==="頓服"?name+"を頓服":name+(slot?"（"+slot+"）":"")+"を服用";
            day.events.push({at:d?d.getTime():Infinity,line:when+details+"した記録あり。"});
            day.med++;
        }
        const journalApi=root?.MeridianClinicalJournal||(typeof module==="object"&&module.exports?require("./clinical-journal.js"):null);
        let journal=null,profileText=[],baselineLines=[];
        if(journalApi){
            try{
                journal=journalApi.read(storage);
                profileText=["登録情報（本人申告）","既往歴・持病："+(journal.profile.history.join("、")||"未登録"),"常用薬・定期薬："+(journal.profile.medications.join("、")||"未登録")];
                const end=new Date(Math.min(+new Date(until+"T23:59:59"),+now));
                baselineLines=["個人基準（終了日までの直近30測定日・日別中央値、5日以上。医学的な正常値ではない）",journalApi.baselineText(journal,storage,end)];
                for(const entry of journal.entries){
                    const d=timestamp(entry.at),day=d?getDay(dateKey(d)):null;if(!day)continue;
                    day.events.push({at:d.getTime(),line:journalApi.entryText(entry)});day.journal++;
                }
            }catch(_){invalid++;}
        }
        const review=root?.MeridianClinicalReview||(typeof module==="object"&&module.exports?require("./clinical-review.js"):null);
        let summaryLines="";
        if(review){try{
            summaryLines=review.aggregateText(review.aggregate(storage,from,until,now));
            for(const episode of review.readEpisodes(storage)){
                for(const [value,label] of [[episode.start,"開始"],[episode.end,"終了"]]){
                    const at=timestamp(value);if(!at||at>now)continue;const day=getDay(dateKey(at));if(!day)continue;
                    day.events.push({at:at.getTime(),line:timeText(at)+"に"+episode.type+"の発作を"+label+"として記録。"});day.episode++;
                }
            }
        }catch(_){invalid++;}}
        const entries=[...days.values()].filter(day=>day.flags.size||day.condition||day.medFlag||day.pain||day.med||day.journal||day.episode).sort((a,b)=>a.key.localeCompare(b.key));
        const total=dayNumber(until)-dayNumber(from)+1;
        const text=["簡易カルテ（本人の記録から自動生成）","期間："+displayDay(from)+"〜"+displayDay(until),
            "対象"+total+"日間のうち、"+entries.length+"日間に記録あり。頭痛の詳細記録は"+entries.reduce((sum,d)=>sum+d.pain,0)+"件、服薬履歴は"+entries.reduce((sum,d)=>sum+d.med,0)+"件。経過の追加記録は"+entries.reduce((sum,d)=>sum+d.journal,0)+"件。",
            "※未記録は症状や服薬がなかったことを示しません。服薬量・効き目・原因・診断は推定していません。ワンタップ記録は日単位、詳細記録の時刻は端末の現地時刻です。",""];
        if(journal){text.push(...profileText,"",...baselineLines,"");}
        if(summaryLines)text.push(summaryLines,"");
        text.push("症状・経過（本人記録）","");
        function gap(first,last) {
            if(first>last)return;
            const a=displayDay(fromNumber(first)),b=displayDay(fromNumber(last));
            text.push((first===last?a:a+"〜"+b)+"：未記録。");
        }
        let cursor=dayNumber(from);
        for(const day of entries) {
            const pos=dayNumber(day.key);
            gap(cursor,pos-1);cursor=pos+1;
            const parts=[];
            if(day.condition)parts.push("体調は「"+day.condition+"」と本人が記録。");
            const symptoms=[...day.flags].filter(label=>label!=="生理");
            if(symptoms.length)parts.push(symptoms.join("・")+"の自覚症状を記録。");
            if(day.flags.has("生理"))parts.push("月経の記録あり。");
            day.events.sort((a,b)=>a.at-b.at).forEach(event=>parts.push(event.line));
            if(day.medFlag&&!day.med)parts.push("服薬のチェックあり。薬名と服薬時刻は履歴に未記録。");
            if(!day.pain&&(day.flags.has("頭痛")||day.condition==="頭痛"))parts.push("頭痛の専用ログは未記録。");
            if(!day.med&&!day.medFlag)parts.push("服薬履歴は未記録。");
            text.push(displayDay(day.key)+"\n"+parts.join(""));
            text.push("");
        }
        gap(cursor,dayNumber(until));
        if(invalid)text.push("※読み取れない保存項目があるため、該当項目は表示していません。");
        return {text:text.join("\n"),recordedDays:entries.length,totalDays:total,invalid};
    }
    const api={dateKey,recentRange,isRange,buildSummary};
    if(typeof module==="object"&&module.exports)module.exports=api;
    if(!root||!root.document)return;
    root.MeridianClinicalSummary=api;
    const d=root.document;
    function init() {
        const panel=d.getElementById("meridianClinicalSummary");
        if(!panel)return;
        const $=id=>d.getElementById(id),from=$("clinicalFrom"),until=$("clinicalUntil"),output=$("clinicalText"),state=$("clinicalStatus"),dates=$("clinicalDates"),copy=$("clinicalCopy"),download=$("clinicalDownload"),buttons=[...panel.querySelectorAll("[data-clinical-range]")];
        let selected="7",manualStart="",chosenVisit="";
        const visitFields=$("clinicalVisitFields"),visitSelect=$("clinicalVisitSelect"),visitStart=$("clinicalVisitStart"),visitHint=$("clinicalVisitHint");
        const review=root.MeridianClinicalReview;
        function attachDateDisplay(input) {
            if(!input)return ()=>{};
            const label=$(input.id+"Display"),shell=$(input.id+"Shell");
            if(!label||!shell)return ()=>{};
            function sync(){label.textContent=input.value?input.value.replace(/-/g,"/"):"日付を選択";label.hidden=false;shell.setAttribute("data-enhanced","true");}
            input.addEventListener("input",sync);input.addEventListener("change",sync);
            input.addEventListener("click",()=>{try{input.showPicker?.();}catch(_){}});
            sync();return sync;
        }
        const syncFrom=attachDateDisplay(from),syncUntil=attachDateDisplay(until),syncVisit=attachDateDisplay(visitStart);
        function setRangeDates(a,b){from.value=a;until.value=b;syncFrom();syncUntil();}

        function updateVisits(){
            if(!visitSelect||!review)return;
            const all=review.visits(root.localStorage).slice().reverse();
            const chosen=chosenVisit||visitSelect.value;
            visitSelect.replaceChildren();const blank=d.createElement("option");blank.value="";blank.textContent="通院予定を選択";visitSelect.append(blank);
            for(const v of all){const opt=d.createElement("option");opt.value=v.id;opt.textContent=v.date+"｜"+v.department+"｜"+v.title+(v.done?"（受診済）":"");visitSelect.append(opt);}
            chosenVisit=all.some(v=>v.id===chosen)?chosen:"";visitSelect.value=chosenVisit;
        }
        function selectRange(value) {
            selected=value;
            buttons.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.clinicalRange===selected)));
            dates.hidden=value!=="custom";
            if(visitFields)visitFields.hidden=value!=="visit";
            refresh();
        }
        function refresh() {
            const today=dateKey(new Date());from.max=today;until.max=today;
            let prefix="";
            if(selected==="visit"&&review){
                updateVisits();
                const range=review.visitRange(root.localStorage,chosenVisit,manualStart);
                if(visitStart)visitStart.max=range?.until||today;
                if(!range){if(visitStart){visitStart.value="";syncVisit();}if(visitHint)visitHint.textContent="Plannerに通院を登録して、受診日を選んでくれ。";output.value="";state.textContent="通院予定を選択してください。";copy.disabled=download.disabled=true;return;}
                if(visitStart){visitStart.value=range.from;syncVisit();}
                if(visitHint)visitHint.textContent=(range.previous?"同区分の前回受診済み日："+range.previous.date:"前回受診済みの予定が未登録。開始日を入力してくれ。")+(range.upcoming?"／今回の予約日："+range.visit.date+"（今日までの記録）":"／今回の受診日："+range.visit.date);
                if(!range.valid){output.value="";state.textContent="有効な集計開始日を指定してください。";copy.disabled=download.disabled=true;return;}
                setRangeDates(range.from,range.until);
                prefix="通院予定："+range.visit.department+"／"+range.visit.title+" "+range.visit.date+"（"+(range.visit.done?"受診済":range.upcoming?"予約":"未完了")+"）\n"+(range.upcoming?"予約日が未来のため今日までの記録を表示。\n":"")+"前回・今回の受診日を含む日付別集計。\n\n";
            }else if(selected!=="custom"){
                const range=selected==="month"&&review?review.monthRange(0):selected==="last-month"&&review?review.monthRange(-1):recentRange(Number(selected));
                setRangeDates(range.from,range.until);
            }
            try {
                const result=buildSummary(root.localStorage,from.value,until.value);
                output.value=prefix+result.text;state.textContent=result.recordedDays+"日分の記録を表示中"+(result.invalid?"（一部の保存項目は読み取れません）":"");
                copy.disabled=download.disabled=false;
            } catch(error) {
                output.value="";state.textContent="期間または保存記録を確認してください。";copy.disabled=download.disabled=true;
            }
        }
        visitSelect?.addEventListener("change",()=>{chosenVisit=visitSelect.value;manualStart="";refresh();});
        visitStart?.addEventListener("change",()=>{manualStart=visitStart.value;refresh();});
        api.openVisit=function(id){
            root.MeridianNavigation?.switchPage("healthPage");
            const journal=d.getElementById("clinicalJournal");if(journal){journal.open=true;journal.querySelector('[data-journal-tab="report"]')?.click();}
            panel.open=true;chosenVisit=id;manualStart="";selectRange("visit");
            journal?.scrollIntoView?.({block:"start",behavior:"smooth"});
        };
        buttons.forEach(button=>button.addEventListener("click",()=>selectRange(button.dataset.clinicalRange)));
        from.addEventListener("change",refresh);until.addEventListener("change",refresh);
        panel.addEventListener("toggle",()=>{if(panel.open)refresh();});
        $("clinicalRefresh").addEventListener("click",refresh);
        copy.addEventListener("click",async()=>{
            refresh();
            if(!output.value)return;
            try { await root.navigator.clipboard.writeText(output.value);state.textContent="コピーしました。"; }
            catch (_) {
                output.focus();output.select();output.setSelectionRange(0,output.value.length);
                try {if(d.execCommand("copy")){state.textContent="コピーしました。";return;}}catch(_){}
                state.textContent="文章を選択しました。コピーしてください。";
            }
        });
        download.addEventListener("click",()=>{
            refresh();if(!output.value)return;
            try {
                const blob=new Blob(["\uFEFF",output.value],{type:"text/plain;charset=utf-8"}),url=URL.createObjectURL(blob),a=d.createElement("a");
                a.href=url;a.download="Meridian_簡易カルテ_"+from.value+"_"+until.value+".txt";d.body.append(a);a.click();a.remove();
                setTimeout(()=>URL.revokeObjectURL(url),60000);state.textContent="テキストを書き出しました。";
            } catch (_) {state.textContent="書き出せませんでした。コピーから保存してください。";}
        });
        ["meridianHealthLogUpdated","meridianHeadacheLogged","meridianClinicalJournalUpdated","meridianClinicalEpisodesUpdated","meridianPlannerUpdated","storage"].forEach(name=>root.addEventListener(name,()=>{if(panel.open)refresh();}));
        // Existing medication / symptom deletion and Condition controls do not all emit
        // an update event, so regenerate after a click when the card is open.
        d.addEventListener("click",event=>{
            if(panel.open&&event.target.closest?.(".med-btn,.medication-delete,[data-headache-delete],.condition-btn"))setTimeout(refresh,0);
        });
        d.addEventListener("visibilitychange",()=>{if(!d.hidden&&panel.open)refresh();});
        selectRange("7");
    }
    if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",init,{once:true});else init();
})(typeof window!=="undefined"?window:null);
