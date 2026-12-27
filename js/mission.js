//========================
// Meridian Mission Center v0.7
//========================

const missionItems = {
    condition: false,
    weather: false,
    planner: false,
    health: false,
    focus: false
};

const missionPercent = document.getElementById("missionPercent");
const missionFill = document.getElementById("missionFill");

function getMissionKey() {
    return "meridianMission_" + new Date().toDateString();
}

let missionDate = null;
function loadMission() {
    missionDate = getMissionKey();
    Object.keys(missionItems).forEach(key => missionItems[key] = false);
    const saved = localStorage.getItem(getMissionKey());

    if (saved) {
        try { const record = JSON.parse(saved); Object.keys(missionItems).forEach(key => missionItems[key] = record?.[key] === true); } catch (_) {}
    }

    renderMission();
}

function saveMission() {
    localStorage.setItem(getMissionKey(), JSON.stringify(missionItems));
}

function completeMission(type) {
    if (missionDate !== getMissionKey()) loadMission();
    if (!missionItems.hasOwnProperty(type)) return;
    if (missionItems[type]) return;

    missionItems[type] = true;

    saveMission();
    renderMission();

    if (typeof addTrust === "function") {
        addTrust(1);
    }
}

function renderMission() {
    const completed =
        Object.values(missionItems).filter(Boolean).length;

    const total = Object.keys(missionItems).length;
    const percent = Math.round((completed / total) * 100);

    if (missionPercent) {
        missionPercent.textContent = percent + "%";
    }

    if (missionFill) {
        missionFill.style.width = percent + "%";
    }

    updateMissionLabel("missionCondition", missionItems.condition, "Condition Check");
    updateMissionLabel("missionWeather", missionItems.weather, "Weather Sync");
    updateMissionLabel("missionPlanner", missionItems.planner, "Planner");
    updateMissionLabel("missionHealth", missionItems.health, "Health Log");
    updateMissionLabel("missionFocus", missionItems.focus, "Training Session");

    if (percent === 100) {
        const greeting = document.getElementById("deskGreeting");

        if (greeting) {
            greeting.textContent = "今日の予定は終わったな。よくやった、レイ。";
        }
    }
}

function updateMissionLabel(id, done, label) {
    const el = document.getElementById(id);

    if (el) {
        el.textContent = (done ? "☑ " : "☐ ") + label;
        el.classList.toggle("mission-complete", done);
    }
}

loadMission();

function syncMissionDay() { if (missionDate !== getMissionKey()) loadMission(); }
window.setInterval(syncMissionDay, 15000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncMissionDay(); });
