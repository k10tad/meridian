//========================
// Meridian Today's Condition
//========================

const conditionButtons = document.querySelectorAll(".condition-btn");
const deskGreetingBox = document.getElementById("deskGreeting");
const todayOrdersList = document.getElementById("todayOrders");

const conditionData = {
    good: {
        line: "調子はいいようだな。無理のない範囲でやろう。",
        orders: [
            "25分集中を2回",
            "ボクシングを軽く1セット",
            "水分を忘れるな"
        ],
        trust: 2
    },

    normal: {
        line: "いつもどおりでいい。お前のやり方で進めよう。",
        orders: [
            "25分集中を1回",
            "今日の予定を確認する",
            "水を一杯飲む"
        ],
        trust: 1
    },

    tired: {
        line: "そうか。今日は量を減らして、丁寧にやる方がいいな。",
        orders: [
            "作業は20分だけ",
            "予定を一つ減らす",
            "休憩を長めに取る"
        ],
        trust: 1
    },

    headache: {
        line: "頭痛か。画面を見る時間を減らして、照明も落としておこう。",
        orders: [
            "水を飲む",
            "強い運動はしない",
            "画面を見る時間を短くする"
        ],
        trust: 1
    },

    period: {
        line: "分かった。今日は身体に負担の少ない予定にしよう。",
        orders: [
            "運動は軽めにする",
            "温かくして過ごす",
            "無理なら予定を減らす"
        ],
        trust: 1
    },

    low: {
        line: "分かった。今日は普段の半分くらいでいい。",
        orders: [
            "一つだけ終わらせれば十分",
            "1分だけ身体を動かす",
            "ここに戻ってくればいい"
        ],
        trust: 1
    }
};

function renderOrders(orders) {
    if (!todayOrdersList) return;

    todayOrdersList.innerHTML = "";

    orders.forEach(function (order) {
        const li = document.createElement("li");
        li.textContent = order;
        todayOrdersList.appendChild(li);
    });
}

function saveCondition(condition) {
    const today = new Date().toDateString();

    localStorage.setItem("meridianConditionDate", today);
    localStorage.setItem("meridianTodayCondition", condition);
}

function applyCondition(condition, shouldAddTrust) {
    const data = conditionData[condition];
    const previousCondition = localStorage.getItem("meridianConditionDate") === new Date().toDateString()
        ? localStorage.getItem("meridianTodayCondition")
        : null;

    if (!data) return;

    if (deskGreetingBox) {
        deskGreetingBox.textContent = window.MeridianSebasVoice.pick("condition", condition, data.line);
    }

    renderOrders(data.orders);
    saveCondition(condition);

    conditionButtons.forEach(function (button) {
        button.classList.remove("selected");

        if (button.dataset.condition === condition) {
            button.classList.add("selected");
        }
    });

    if (shouldAddTrust && previousCondition !== condition && typeof addTrust === "function") {
        addTrust(data.trust, "condition:" + condition);
    }

    if (typeof completeMission === "function") {
    completeMission("condition");
}
}

conditionButtons.forEach(function (button) {
    button.addEventListener("click", function () {
        applyCondition(button.dataset.condition, true);
        window.MeridianSounds?.play("record");
    });
});

function loadTodayCondition() {
    const today = new Date().toDateString();
    const savedDate = localStorage.getItem("meridianConditionDate");
    const savedCondition = localStorage.getItem("meridianTodayCondition");

    if (savedDate === today && savedCondition) {
        applyCondition(savedCondition, false);
    }
}

loadTodayCondition();
let displayedConditionDate = new Date().toDateString();
function syncConditionDay() {
    const today = new Date().toDateString();
    if (displayedConditionDate === today) return;
    displayedConditionDate = today;
    if (localStorage.getItem("meridianConditionDate") === today) loadTodayCondition();
    else { conditionButtons.forEach(button => button.classList.remove("selected")); renderOrders(["体調を確認する","最初に取りかかることを一つ決める","無理なら予定を減らす"]); }
}
window.setInterval(syncConditionDay,15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncConditionDay();});

console.log("condition.js loaded");
