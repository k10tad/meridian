//========================
// Meridian Planner v1.2
// Schedule + Cycle Records
//========================

const plannerToday = document.getElementById("plannerToday");
const plannerHoliday = document.getElementById("plannerHoliday");
const plannerMonth = document.getElementById("plannerMonth");
const calendarGrid = document.getElementById("calendarGrid");
const prevMonthButton = document.getElementById("prevMonth");
const nextMonthButton = document.getElementById("nextMonth");
const plannerBrief = document.getElementById("plannerBrief");
const addPlanButton = document.getElementById("addPlanButton");

const periodStartButton = document.getElementById("periodStartButton");
const periodEndButton = document.getElementById("periodEndButton");
const lastPeriodDate = document.getElementById("lastPeriodDate");
const nextPeriodDate = document.getElementById("nextPeriodDate");
const averageCycleDays = document.getElementById("averageCycleDays");
const cycleHistory = document.getElementById("cycleHistory");
const cycleHistoryFullList = document.getElementById("cycleHistoryFullList");
const cycleHistoryModal = document.getElementById("cycleHistoryModal");
const openCycleHistory = document.getElementById("openCycleHistory");
const closeCycleHistory = document.getElementById("closeCycleHistory");
const cycleNextHeadline = document.getElementById("cycleNextHeadline");
const cycleForecastMessage = document.getElementById("cycleForecastMessage");
const cycleVariability = document.getElementById("cycleVariability");
const cycleDuration = document.getElementById("cycleDuration");
const cyclePmsDays = document.getElementById("cyclePmsDays");
const cycleConfidenceBadge = document.getElementById("cycleConfidenceBadge");

let plannerDate = new Date();
let selectedDate = new Date();

const DEFAULT_CYCLE_DAYS = 28;

function getDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
}

function parseDateKey(key) {
    const p = key.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
}

function formatSelectedDate(date) {
    return date.toLocaleDateString("ja-JP", {
        month: "long",
        day: "numeric",
        weekday: "short"
    });
}

function formatMonthLabel(date) {
    return date.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric"
    });
}

function formatShortDateFromKey(key) {
    if (!key) return "未設定";
    return parseDateKey(key).toLocaleDateString("ja-JP", {
        month: "numeric",
        day: "numeric"
    });
}

function getPlans() {
    return JSON.parse(localStorage.getItem("meridianPlans")) || {};
}

function savePlans(plans) {
    localStorage.setItem("meridianPlans", JSON.stringify(plans));
}

function getCycleData() {
    if (window.MeridianCycle) return window.MeridianCycle.getData();
    const saved = JSON.parse(localStorage.getItem("meridianCycle"));

    if (saved && Array.isArray(saved.records)) {
        return saved;
    }

    if (saved && saved.lastPeriodStart) {
        return {
            records: [
                {
                    start: saved.lastPeriodStart,
                    end: null,
                    note: ""
                }
            ]
        };
    }

    return {
        records: []
    };
}

function saveCycleData(data) {
    if (window.MeridianCycle) {
        window.MeridianCycle.save(data);
    } else {
        localStorage.setItem("meridianCycle", JSON.stringify(data));
    }
}

function normalizeOldPlans(plans, key) {
    if (!plans[key]) return [];

    return plans[key].map(function (item) {
        if (typeof item === "string") {
            return {
                title: item,
                done: false,
                createdAt: Date.now()
            };
        }

        return item;
    });
}

function getSortedCycleRecords() {
    if (window.MeridianCycle) return window.MeridianCycle.getRecords();
    const cycle = getCycleData();

    return cycle.records
        .filter(function (record) {
            return record.start;
        })
        .sort(function (a, b) {
            return parseDateKey(a.start) - parseDateKey(b.start);
        });
}

function getLastCycleRecord() {
    const records = getSortedCycleRecords();

    if (records.length === 0) return null;

    return records[records.length - 1];
}

function calculateAverageCycleDays() {
    if (window.MeridianCycle) return window.MeridianCycle.getStats().typicalDays;
    const records = getSortedCycleRecords();

    if (records.length < 2) {
        return DEFAULT_CYCLE_DAYS;
    }

    const intervals = [];

    for (let i = 1; i < records.length; i++) {
        const prev = parseDateKey(records[i - 1].start);
        const current = parseDateKey(records[i].start);

        const diff = Math.round((current - prev) / 86400000);

        if (diff > 15 && diff < 60) {
            intervals.push(diff);
        }
    }

    if (intervals.length === 0) {
        return DEFAULT_CYCLE_DAYS;
    }

    const sum = intervals.reduce(function (total, value) {
        return total + value;
    }, 0);

    return Math.round(sum / intervals.length);
}

function getNextPeriodKey() {
    if (window.MeridianCycle) return window.MeridianCycle.getStats().next;
    const last = getLastCycleRecord();

    if (!last) return null;

    const average = calculateAverageCycleDays();
    const next = parseDateKey(last.start);

    next.setDate(next.getDate() + average);

    return getDateKey(next);
}

function isPeriodStart(key) {
    return getSortedCycleRecords().some(function (record) {
        return record.start === key;
    });
}

function isPeriodEnd(key) {
    return getSortedCycleRecords().some(function (record) {
        return record.end === key;
    });
}

function renderSelectedDate() {
    const key = getDateKey(selectedDate);
    const holiday = window.MeridianHolidays && typeof window.MeridianHolidays.get === "function"
        ? window.MeridianHolidays.get(key)
        : null;

    if (plannerToday) {
        plannerToday.textContent = formatSelectedDate(selectedDate);
    }

    if (plannerHoliday) {
        plannerHoliday.hidden = !holiday;
        plannerHoliday.textContent = holiday
            ? "PUBLIC HOLIDAY · " + (holiday.localName || holiday.name || "祝日")
            : "";
    }
}

function renderCalendar() {
    if (!calendarGrid || !plannerMonth) return;

    calendarGrid.innerHTML = "";

    const plans = getPlans();

    const year = plannerDate.getFullYear();
    const month = plannerDate.getMonth();

    if (window.MeridianHolidays && typeof window.MeridianHolidays.ensureYear === "function") {
        window.MeridianHolidays.ensureYear(year);
    }

    plannerMonth.textContent = formatMonthLabel(plannerDate);

    const firstDay = new Date(year, month, 1);
    const firstWeekday = firstDay.getDay();
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();

    const todayKey = getDateKey(new Date());
    const selectedKey = getDateKey(selectedDate);
    const nextPeriodKey = getNextPeriodKey();
    const cycleStats = window.MeridianCycle ? window.MeridianCycle.getStats() : null;

    for (let i = 0; i < firstWeekday; i++) {
        const emptyCell = document.createElement("div");
        emptyCell.className = "calendar-day empty";
        calendarGrid.appendChild(emptyCell);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month, day);
        const key = getDateKey(date);

        const dayCell = document.createElement("button");
        dayCell.type = "button";
        dayCell.className = "calendar-day";
        const dayNumber = document.createElement("span");
        dayNumber.className = "calendar-day-number";
        dayNumber.textContent = day;
        dayCell.appendChild(dayNumber);

        const dayPlans = normalizeOldPlans(plans, key);
        const holiday = window.MeridianHolidays && typeof window.MeridianHolidays.get === "function"
            ? window.MeridianHolidays.get(key)
            : null;

        if (key === todayKey) dayCell.classList.add("today");
        if (key === selectedKey) dayCell.classList.add("selected-day");
        if (dayPlans.length > 0) dayCell.classList.add("has-event");
        const hasVisit=dayPlans.some(p=>p?.category==="visit");
        const hasNormal=dayPlans.some(p=>p?.category!=="visit");
        if(hasVisit)dayCell.classList.add("has-visit");
        if(hasNormal)dayCell.classList.add("has-normal-plan");
        if(dayPlans.length)dayCell.setAttribute("aria-label",day+"日"+(hasNormal?"、通常の予定":"")+(hasVisit?"、通院予定":""));
        if (holiday) {
            const holidayName = holiday.localName || holiday.name || "祝日";
            dayCell.classList.add("public-holiday");
            dayCell.title = holidayName;
            dayCell.setAttribute("aria-label", (dayCell.getAttribute("aria-label")||day+"日") + "、" + holidayName);
            const holidayLabel = document.createElement("span");
            holidayLabel.className = "calendar-holiday-name";
            holidayLabel.textContent = holidayName;
            dayCell.appendChild(holidayLabel);
        }

        if (dayPlans.length > 0 && dayPlans.every(function (item) { return item.done; })) {
            dayCell.classList.add("all-done");
        }

        if (isPeriodStart(key)) dayCell.classList.add("period-start");
        if (isPeriodEnd(key)) dayCell.classList.add("period-end");
        if (nextPeriodKey === key && !cycleStats) dayCell.classList.add("period-estimate");
        if (cycleStats) {
            const cycleState = window.MeridianCycle.getDayStatus(key, cycleStats);
            if (cycleState.recorded) dayCell.classList.add("cycle-recorded");
            if (cycleState.predicted) dayCell.classList.add("cycle-predicted");
            if (cycleState.forecastWindow) dayCell.classList.add("cycle-forecast-window");
            if (cycleState.pms) dayCell.classList.add("cycle-pms");
            if (cycleState.ovulation) dayCell.classList.add("cycle-ovulation");

            const markerType = cycleState.recorded
                ? "recorded"
                : cycleState.predicted
                    ? "predicted"
                    : cycleState.pms
                        ? "pms"
                        : cycleState.ovulation
                            ? "ovulation"
                            : "";

            if (markerType) {
                const marker = document.createElement("span");
                marker.className = "cycle-day-mark " + markerType;
                marker.setAttribute("aria-hidden", "true");
                dayCell.appendChild(marker);

                const markerLabels = {
                    recorded: "生理期間として記録済み",
                    predicted: cycleState.currentPrediction ? "現在の生理期間予測" : "次回生理の予測期間",
                    pms: "PMSが出やすい時期の目安",
                    ovulation: "排卵日の暦上推定"
                };
                const existingLabel = dayCell.getAttribute("aria-label") || day + "日";
                dayCell.setAttribute("aria-label", existingLabel + "、" + markerLabels[markerType]);
            }
        }

        dayCell.addEventListener("click", function () {
            selectedDate = date;
            renderPlanner();
        });

        calendarGrid.appendChild(dayCell);
    }
}

function escapePlannerText(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function renderPlannerBrief() {
    if (!plannerBrief) return;

    const key = getDateKey(selectedDate);
    const plans = getPlans();
    const items = normalizeOldPlans(plans, key);
    const holiday = window.MeridianHolidays && typeof window.MeridianHolidays.get === "function"
        ? window.MeridianHolidays.get(key)
        : null;
    const cycleStats = window.MeridianCycle ? window.MeridianCycle.getStats() : null;
    const cycleState = cycleStats ? window.MeridianCycle.getDayStatus(key, cycleStats) : null;

    if (items.length > 0) {
        plans[key] = items;
        savePlans(plans);
    }

    let html = "<div class='brief-date'>" + formatSelectedDate(selectedDate) + "</div>";

    const hasCycleMark =
        isPeriodStart(key) ||
        isPeriodEnd(key) ||
        getNextPeriodKey() === key ||
        Boolean(cycleState && (cycleState.recorded || cycleState.predicted || cycleState.pms || cycleState.ovulation));
    if (items.length === 0 && !hasCycleMark && !holiday) {
        plannerBrief.textContent =
            formatSelectedDate(selectedDate) + "：予定はまだ登録されていない。";
        return;
    }

    items.forEach(function (item, index) {
        html +=
            "<div class='plan-item " + (item.done ? "done" : "") + (item.category==="visit"?" visit-plan":"") + "'>" +
                "<button type='button' class='plan-check' data-index='" + index + "'>" +
                    (item.done ? "☑" : "☐") +
                "</button>" +
                "<span class='plan-title'>" + escapePlannerText(item.category==="visit"?"【通院・"+item.department+"】 "+item.title:item.title) + "</span>" +
                (item.category==="visit"?"<button type='button' class='plan-report' data-index='"+index+"'>受診まとめ</button>":"") +
                "<button type='button' class='plan-edit' data-index='" + index + "' aria-label='予定を編集'>編集</button>" +
                "<button type='button' class='plan-delete' data-index='" + index + "'>×</button>" +
            "</div>";
    });

    if (isPeriodStart(key)) {
        html += "<div class='brief-item'>・生理開始日</div>";
    }

    if (isPeriodEnd(key)) {
        html += "<div class='brief-item'>・生理終了日</div>";
    }

    if (cycleState && cycleState.recorded && !cycleState.start && !cycleState.end) {
        html += "<div class='brief-item'>・生理期間として記録済み</div>";
    }

    if (cycleState && cycleState.pms) {
        html += "<div class='brief-item'>・PMSが出やすい時期の目安</div>";
    }

    if (cycleState && cycleState.ovulation) {
        html += "<div class='brief-item'>・排卵日の暦上推定（確定日ではない）</div>";
    }

    if (cycleState && cycleState.currentPrediction) {
        html += "<div class='brief-item'>・現在記録中の生理期間予測</div>";
    } else if (cycleState && cycleState.predicted) {
        html += "<div class='brief-item'>・次回生理の予測期間</div>";
    } else if (!cycleState && getNextPeriodKey() === key) {
        html += "<div class='brief-item'>・次回生理予測日</div>";
    }

    if (holiday) {
        html += "<div class='brief-item holiday-brief'>・祝日：" +
            escapePlannerText(holiday.localName || holiday.name || "祝日") + "</div>";
    }

    plannerBrief.innerHTML = html;

    document.querySelectorAll(".plan-check").forEach(function (button) {
        button.addEventListener("click", function () {
            togglePlanDone(Number(button.dataset.index));
        });
    });

    document.querySelectorAll(".plan-edit").forEach(function (button) {
        button.addEventListener("click", function () { editPlan(Number(button.dataset.index)); });
    });

    document.querySelectorAll(".plan-report").forEach(function(button){
        button.addEventListener("click",function(){const visit=items[Number(button.dataset.index)];if(visit?.visitId)window.MeridianClinicalSummary?.openVisit?.(visit.visitId);});
    });
    document.querySelectorAll(".plan-delete").forEach(function (button) {
        button.addEventListener("click", function () {
            deletePlan(Number(button.dataset.index));
        });
    });
}

function addPlan() {
    openVisitEditor(getDateKey(selectedDate));
}

function togglePlanDone(index) {
    const key = getDateKey(selectedDate);
    const plans = getPlans();

    plans[key] = normalizeOldPlans(plans, key);

    if (!plans[key][index]) return;

    if(plans[key][index].category==="visit"&&key>getDateKey(new Date())&&!plans[key][index].done){alert("未来の通院を完了にはできない。");return;}
    plans[key][index].done = !plans[key][index].done;

    savePlans(plans);
    window.dispatchEvent(new Event("meridianPlannerUpdated"));

    if (
        plans[key].length > 0 &&
        plans[key].every(function (item) { return item.done; })
    ) {
        if (typeof completeMission === "function") completeMission("planner");
        if (typeof addTrust === "function") addTrust(2, "plan:complete:" + key);
    }

    renderPlanner();
}

function editPlan(index) {
    const key = getDateKey(selectedDate), plans = getPlans();
    plans[key] = normalizeOldPlans(plans,key);
    const old=plans[key][index];
    if(!old)return;
    if(old.category==="visit"){openVisitEditor(key,old);return;}
    const title=prompt("予定を編集",old.title);
    if(title===null||!title.trim()||title.trim()===old.title)return;
    plans[key][index]={...old,title:title.trim()};
    savePlans(plans);
    window.dispatchEvent(new Event("meridianPlannerUpdated"));
    renderPlanner();
}

function deletePlan(index) {
    const key = getDateKey(selectedDate);
    const plans = getPlans();

    plans[key] = normalizeOldPlans(plans, key);

    if (!plans[key][index]) return;

    if(!confirm("予定「"+plans[key][index].title+"」を削除する？")) return;
    plans[key].splice(index, 1);

    if (plans[key].length === 0) {
        delete plans[key];
    }

    savePlans(plans);
    window.dispatchEvent(new Event("meridianPlannerUpdated"));
    renderPlanner();
}

let editingVisit=null;
const plannerVisitDialog=document.getElementById("plannerVisitDialog");
const plannerVisitEditor=document.getElementById("plannerVisitEditor");
const planField=id=>document.getElementById(id);
function updatePlanCategory(){
    const visit=planField("plannerPlanCategory").value==="visit";
    planField("plannerDepartmentField").hidden=!visit;
    planField("plannerVisitDepartment").disabled=!visit;
    planField("plannerVisitHint").hidden=!visit;
    planField("plannerPlanTitleLabel").textContent=visit?"予定名（任意）":"予定名";
    const title=planField("plannerVisitTitle");title.required=!visit;title.placeholder=visit?"通院":"予定を入力";
    if(visit)title.maxLength=100;else title.removeAttribute("maxlength");
}
function openVisitEditor(key,old=null){
    if(!plannerVisitDialog||!plannerVisitEditor)return;
    editingVisit=old?{key,id:old.visitId}:null;
    planField("plannerPlanHeading").textContent=old?"通院予定を編集":"予定を追加";
    planField("plannerVisitDate").value=key;
    planField("plannerPlanCategory").value=old?"visit":"normal";
    planField("plannerPlanCategory").disabled=!!old;
    planField("plannerVisitDepartment").value=old?.department||"頭痛";
    planField("plannerVisitTitle").value=old?.title||"";
    planField("plannerVisitStatus").textContent="";
    updatePlanCategory();
    if(!plannerVisitDialog.open)plannerVisitDialog.showModal();
}
planField("plannerPlanCategory")?.addEventListener("change",updatePlanCategory);
planField("plannerVisitCancel")?.addEventListener("click",()=>plannerVisitDialog.close());
plannerVisitDialog?.addEventListener("close",()=>{editingVisit=null;});
plannerVisitEditor?.addEventListener("submit",function(ev){
    ev.preventDefault();const status=planField("plannerVisitStatus");
    try{
        const api=window.MeridianClinicalReview,date=planField("plannerVisitDate").value,department=planField("plannerVisitDepartment").value;
        const visit=!!editingVisit||planField("plannerPlanCategory").value==="visit";
        if(!api?.validDay(date)||visit&&!api.DEPARTMENTS.includes(department))throw Error("日付と区分を確認してくれ。");
        const title=planField("plannerVisitTitle").value.trim()||(visit?"通院":"");
        if(!title)throw Error("予定名を入力してくれ。");
        if(visit&&title.length>100)throw Error("予定名を短くしてくれ。");
        const plans=getPlans();let old=null;
        if(editingVisit){
            const items=normalizeOldPlans(plans,editingVisit.key),i=items.findIndex(x=>x.category==="visit"&&x.visitId===editingVisit.id);
            if(i<0)throw Error("編集対象の通院が見つからない。");
            old=items[i];items.splice(i,1);if(items.length)plans[editingVisit.key]=items;else delete plans[editingVisit.key];
        }
        plans[date]=normalizeOldPlans(plans,date);
        const item=visit?{...old,title,category:"visit",department,visitId:old?.visitId||api.id(),done:old?.done===true&&date<=getDateKey(new Date()),createdAt:old?.createdAt||Date.now()}:{title,done:false,createdAt:Date.now()};
        plans[date].push(item);
        savePlans(plans);window.dispatchEvent(new Event("meridianPlannerUpdated"));
        if(!old){window.MeridianSounds?.play("record");if(typeof addTrust==="function")addTrust(1,"plan:add:"+date+":"+title);}
        editingVisit=null;plannerVisitDialog.close();
        selectedDate=parseDateKey(date);plannerDate=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1,12);renderPlanner();
    }catch(err){status.textContent=err.message||"予定を保存できなかった。";}
});
function addCycleStart() {
    const key = getDateKey(selectedDate);
    if (key > getDateKey(new Date())) { alert("未来の日付は記録できない。"); return; }
    const cycle = getCycleData();

    const exists = cycle.records.some(function (record) {
        return record.start === key;
    });

    if (!exists) {
        cycle.records.push({
            start: key,
            end: null,
            note: ""
        });
    }

    saveCycleData(cycle);
    if (!exists) window.MeridianSounds?.play("record");

    if (typeof completeMission === "function") completeMission("health");
    if (!exists && typeof addTrust === "function") addTrust(1, "cycle:start:" + key);

    renderPlanner();
}

function setCycleEnd() {
    const key = getDateKey(selectedDate);
    if (key > getDateKey(new Date())) { alert("未来の日付は記録できない。"); return; }
    const cycle = getCycleData();

    if (cycle.records.length === 0) {
        alert("先に開始日を追加して。");
        return;
    }

    const records = cycle.records.sort(function (a, b) {
        return parseDateKey(a.start) - parseDateKey(b.start);
    });

    let target = null;

    for (let i = records.length - 1; i >= 0; i--) {
        const startDate = parseDateKey(records[i].start);
        const endDate = parseDateKey(key);

        if (startDate <= endDate) {
            target = records[i];
            break;
        }
    }

    if (!target) {
        alert("終了日は開始日より後の日付を選んで。");
        return;
    }

    const endChanged = target.end !== key;
    target.end = key;

    cycle.records = records;
    saveCycleData(cycle);
    if (endChanged) window.MeridianSounds?.play("record");

    if (endChanged && typeof addTrust === "function") addTrust(1, "cycle:end:" + key);

    renderPlanner();
}

function deleteCycleRecord(index) {
    const cycle = getCycleData();
    const records = getSortedCycleRecords();

    if (!records[index] || !confirm("この周期記録を削除する？")) return;
    records.splice(index, 1);

    cycle.records = records;
    saveCycleData(cycle);

    renderPlanner();
}

function cycleRecordHtml(record, index) {
    return (
        "<div class='cycle-record'>" +
            "<div><div class='cycle-record-main'>" +
                formatShortDateFromKey(record.start) + " → " +
                (record.end ? formatShortDateFromKey(record.end) : "終了未設定") +
            "</div><div class='cycle-record-sub'>Cycle Record</div></div>" +
            "<button type='button' class='cycle-delete' data-index='" + index + "' aria-label='記録を削除'>×</button>" +
        "</div>"
    );
}

function bindCycleDeleteButtons() {
    document.querySelectorAll(".cycle-delete").forEach(function (button) {
        button.addEventListener("click", function () { deleteCycleRecord(Number(button.dataset.index)); });
    });
}

function renderCycleInfo() {
    const records = getSortedCycleRecords();
    const last = getLastCycleRecord();
    const nextKey = getNextPeriodKey();
    const average = calculateAverageCycleDays();
    const stats = window.MeridianCycle ? window.MeridianCycle.getStats() : null;

    if (!last) {
        if (lastPeriodDate) lastPeriodDate.textContent = "未記録";
        if (nextPeriodDate) nextPeriodDate.textContent = "未設定";
        if (averageCycleDays) averageCycleDays.textContent = "--日";
        if (cycleNextHeadline) cycleNextHeadline.textContent = "未記録";
        if (cycleForecastMessage) cycleForecastMessage.textContent = "開始日を記録すれば、ここに見通しを出す。";
        if (cycleVariability) cycleVariability.textContent = "--";
        if (cycleDuration) cycleDuration.textContent = "--";
        if (cycleConfidenceBadge) {
            cycleConfidenceBadge.textContent = "仮予測";
            cycleConfidenceBadge.dataset.confidence = "provisional";
        }
    } else {
        if (lastPeriodDate) lastPeriodDate.textContent = formatShortDateFromKey(last.start);
        if (nextPeriodDate) nextPeriodDate.textContent = formatShortDateFromKey(nextKey) + (stats?.overdue ? "（予測期間を超過）" : "ごろ");
        if (averageCycleDays) averageCycleDays.textContent = average + "日";
        if (cycleNextHeadline) cycleNextHeadline.textContent = formatShortDateFromKey(nextKey) + (stats?.overdue ? "（予測期間を超過）" : "ごろ");
        if (stats) {
            if (cycleVariability) cycleVariability.textContent = stats.intervalCount > 1 ? stats.variability + "日幅" : "記録待ち";
            if (cycleDuration) cycleDuration.textContent = stats.periodDays + "日";
            if (cycleConfidenceBadge) {
                cycleConfidenceBadge.textContent = stats.confidence.label;
                cycleConfidenceBadge.dataset.confidence = stats.confidence.key;
            }
            if (cycleForecastMessage) {
                cycleForecastMessage.textContent = stats.overdue ? "予測期間を過ぎている。新しい開始日を記録するまで、次の周期は確定しない。" : stats.intervalCount === 0
                    ? "まだ1周期だけだ。28日を仮の基準にしているから、日付は目安として見ろ。"
                    : "直近" + stats.intervalCount + "周期の間隔から、" +
                        formatShortDateFromKey(stats.forecastStart) + "〜" + formatShortDateFromKey(stats.forecastEnd) +
                        "を開始の目安にしている。一日に決めつけるな。";
            }
        }
    }

    if (cyclePmsDays && stats) cyclePmsDays.value = String(stats.pmsDays);

    if (!cycleHistory) return;

    if (records.length === 0) {
        cycleHistory.innerHTML = "<div class='cycle-empty'>履歴はまだない。</div>";
        return;
    }

    const recent = records.map(function (record, index) { return { record: record, index: index }; }).reverse();
    cycleHistory.innerHTML = recent.slice(0, 3).map(function (item) { return cycleRecordHtml(item.record, item.index); }).join("");
    if (cycleHistoryFullList) {
        cycleHistoryFullList.innerHTML = recent.map(function (item) { return cycleRecordHtml(item.record, item.index); }).join("");
    }
    bindCycleDeleteButtons();
}


function renderPlanner() {
    renderSelectedDate();
    renderCalendar();
    renderPlannerBrief();
    renderCycleInfo();
}

function changePlannerMonth(delta) {
    const desiredDay=selectedDate.getDate();
    const target=new Date(plannerDate.getFullYear(),plannerDate.getMonth()+delta,1,12);
    const maxDay=new Date(target.getFullYear(),target.getMonth()+1,0,12).getDate();
    plannerDate=target;
    selectedDate=new Date(target.getFullYear(),target.getMonth(),Math.min(desiredDay,maxDay),12);
    renderPlanner();
}
if (prevMonthButton) {
    prevMonthButton.addEventListener("click", function () {
        changePlannerMonth(-1);
    });
}

if (nextMonthButton) {
    nextMonthButton.addEventListener("click", function () {
        changePlannerMonth(1);
    });
}

if (addPlanButton) {
    addPlanButton.addEventListener("click", addPlan);
}

if (periodStartButton) {
    periodStartButton.addEventListener("click", addCycleStart);
}

if (periodEndButton) {
    periodEndButton.addEventListener("click", setCycleEnd);
}

if (cyclePmsDays) {
    cyclePmsDays.addEventListener("change", function () {
        if (window.MeridianCycle) window.MeridianCycle.setPmsDays(cyclePmsDays.value);
        renderPlanner();
    });
}

function setCycleHistoryOpen(open) {
    if (!cycleHistoryModal) return;
    cycleHistoryModal.hidden = !open;
    document.body.classList.toggle("modal-open", open);
}
if (openCycleHistory) openCycleHistory.addEventListener("click", function () { setCycleHistoryOpen(true); });
if (closeCycleHistory) closeCycleHistory.addEventListener("click", function () { setCycleHistoryOpen(false); });
document.querySelectorAll('[data-close-record-modal="cycle"]').forEach(function (button) {
    button.addEventListener("click", function () { setCycleHistoryOpen(false); });
});

window.addEventListener("meridianHolidaysUpdated", renderPlanner);
window.MeridianPlanner = {
    render: renderPlanner,
    getSelectedDate: function () { return new Date(selectedDate.getTime()); },
    getViewMonth: function () { return new Date(plannerDate.getFullYear(),plannerDate.getMonth(),1,12); },
    setSelectedDate: function (date) { if(!(date instanceof Date)||Number.isNaN(date.getTime()))return; selectedDate=new Date(date.getTime()); plannerDate=new Date(date.getFullYear(),date.getMonth(),1,12); renderPlanner(); }
};

renderPlanner();
