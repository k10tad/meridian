//========================
// Meridian Daily Brief
//========================

const briefDate = document.getElementById("briefDate");
const briefCondition = document.getElementById("briefCondition");
const briefMessage = document.getElementById("briefMessage");

const conditionLabels = {
    good: "元気",
    normal: "普通",
    tired: "疲れてる",
    headache: "頭痛",
    period: "生理中",
    low: "気分低下"
};

function renderBriefDate() {
    if (!briefDate) return;

    const today = new Date();

    briefDate.textContent = today.toLocaleDateString("ja-JP", {
        month: "long",
        day: "numeric",
        weekday: "short"
    });
}

function renderDailyBrief() {
    const today = new Date().toDateString();
    const savedDate = localStorage.getItem("meridianConditionDate");
    const savedCondition = localStorage.getItem("meridianTodayCondition");

    if (savedDate === today && savedCondition) {
        const label = conditionLabels[savedCondition] || "確認済み";

        if (briefCondition) {
            briefCondition.textContent = label;
        }

        if (briefMessage) {
            briefMessage.textContent = getBriefMessage(savedCondition);
        }

        return;
    }

    if (briefCondition) {
        briefCondition.textContent = "未確認";
    }

    if (briefMessage) {
        briefMessage.textContent = getBriefMessage("unrecorded");
    }
}

function getBriefMessage(condition, now = new Date(), level = window.MeridianPartnerVoice.savedLevel()) {
    const messages = {
        good: "調子がいいなら進められそうだな。無理のない範囲で。",
        normal: "いつもどおり、お前のペースでいい。",
        tired: "疲れているなら、今日は予定を少し絞って丁寧にやる方がいい。",
        headache: "頭痛があるなら、画面を見る時間と光を減らそう。無理はするな。",
        period: "身体に負担がかからない方を選ぼう。予定なら調整できる。",
        low: "今日は一つで十分だ。俺と少し話す時間くらい残しておけ。"
    };

    const base = window.MeridianSebasVoice.pick("brief", condition, messages[condition] || "今日の記録はここに残しておこう。", now);
    return window.MeridianPartnerVoice.brief(level, condition, base, now);
}

renderBriefDate();
renderDailyBrief();
window.addEventListener("meridianRelationshipLevelChanged", renderDailyBrief);
