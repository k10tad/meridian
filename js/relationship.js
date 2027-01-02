//========================
// Meridian Relationship
//========================

const relationship = {

    level: 1,

    affinity: 18,

    trustToday: 0,

    totalTrust: 18,

    firstLaunch: null,

    trustDate: null,

    dailyAwards: {}

};

//========================
// 初回起動日
//========================

const MERIDIAN_MAX_PARTNER_LEVEL = 20;

function normalizeRelationshipProgress() {
    relationship.totalTrust = Number(relationship.totalTrust) || 0;

    relationship.level =
        Math.max(1, Math.min(MERIDIAN_MAX_PARTNER_LEVEL, Math.floor(relationship.totalTrust / 100) + 1));

    relationship.affinity =
        relationship.level === MERIDIAN_MAX_PARTNER_LEVEL ? 100 : Math.max(0, relationship.totalTrust % 100);
}

function initializeRelationship(){

    const saved = localStorage.getItem("relationship");

    if(saved){

        try { const value=JSON.parse(saved); if(value&&typeof value==="object"&&!Array.isArray(value)) Object.assign(relationship,value); } catch (_) {}

    }else{

        relationship.firstLaunch = Date.now();

        saveRelationship();

    }

    const today = new Date().toDateString();
    if (relationship.trustDate !== today) {
        relationship.trustToday = 0;
        relationship.trustDate = today;
        relationship.dailyAwards = {};
    }
    if (!relationship.dailyAwards || typeof relationship.dailyAwards !== "object") relationship.dailyAwards = {};
    normalizeRelationshipProgress();
    saveRelationship();
    renderRelationship();

}

function saveRelationship(){

    localStorage.setItem(
        "relationship",
        JSON.stringify(relationship)
    );

}

//========================
// 表示
//========================

function renderRelationship(){

    const level =
        document.getElementById("relationshipLevel");

    const affinity =
        document.getElementById("relationshipAffinity");

    const trust =
        document.getElementById("relationshipTrust");

    const days =
        document.getElementById("relationshipDays");

    const fill =
        document.querySelector(".relationship-fill");

    if(level){

        level.textContent =
            "Partner Lv." + relationship.level;

    }

    if(affinity){

        affinity.textContent =
            (relationship.level === MERIDIAN_MAX_PARTNER_LEVEL ? "MAX" : relationship.affinity + "%");

    }

    if(trust){

        trust.textContent =
            "+" + relationship.trustToday;

    }

    if(days){

        const diff =
            Math.floor(
                (Date.now() - relationship.firstLaunch)
                /86400000
            ) + 1;

        days.textContent = diff;

    }

    if(fill){

        fill.style.width =
            relationship.affinity + "%";

    }

}

//========================
// Trust追加
//========================

function addTrust(value, awardKey){

    const today = new Date().toDateString();
    if (relationship.trustDate !== today) {
        relationship.trustToday = 0;
        relationship.trustDate = today;
        relationship.dailyAwards = {};
    }

    if (awardKey && relationship.dailyAwards[awardKey]) return false;
    const previousLevel = relationship.level;

    relationship.trustToday += value;

    relationship.totalTrust += value;

    if (awardKey) relationship.dailyAwards[awardKey] = true;

    normalizeRelationshipProgress();

    saveRelationship();

    renderRelationship();
    if (relationship.level !== previousLevel) window.dispatchEvent(new Event("meridianRelationshipLevelChanged"));

    return true;

}

initializeRelationship();


function syncRelationshipDay() {
    const today=new Date().toDateString();
    if(relationship.trustDate!==today) { relationship.trustDate=today; relationship.trustToday=0; relationship.dailyAwards={}; saveRelationship(); }
    renderRelationship();
}
window.setInterval(syncRelationshipDay,15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncRelationshipDay();});
