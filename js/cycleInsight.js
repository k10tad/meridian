// Meridian Cycle / Health Insight v2.0
(function () {
    "use strict";

    const cycleDayStatus = document.getElementById("cycleDayStatus");
    const cycleNextStatus = document.getElementById("cycleNextStatus");
    const cycleStatusMessage = document.getElementById("cycleStatusMessage");

    function formatShort(key) {
        if (!key || !window.MeridianCycle) return "未設定";
        const date = window.MeridianCycle.parseDate(key);
        return date ? date.toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) : "未設定";
    }

    function renderCycleInsight() {
        if (!window.MeridianCycle) return;
        const status = window.MeridianCycle.statusForToday();

        if (!status.last) {
            if (cycleDayStatus) cycleDayStatus.textContent = "未記録";
            if (cycleNextStatus) cycleNextStatus.textContent = "未設定";
            if (cycleStatusMessage) cycleStatusMessage.textContent = "Plannerで開始日を記録すると、中央値から周期の見通しを出せる。";
            return;
        }

        if (cycleDayStatus) cycleDayStatus.textContent = "Day " + status.cycleDay;
        if (cycleNextStatus) {
            if (status.daysUntilNext === 0) cycleNextStatus.textContent = "今日ごろ";
            else if (status.daysUntilNext > 0) cycleNextStatus.textContent = "あと約" + status.daysUntilNext + "日";
            else cycleNextStatus.textContent = status.overdue ? "予測期間を超過" : formatShort(status.next) + "ごろ（予測幅内）";
        }

        let message = "周期は記録済みだ。次は" + formatShort(status.next) + "ごろ。予測は一日ではなく、" +
            formatShort(status.forecastStart) + "〜" + formatShort(status.forecastEnd) + "の幅を目安にしておこう。";
        if (status.isPeriod) {
            message = "生理中の記録があるな。今日は身体の負担を優先して、予定は軽く見積もろう。";
        } else if (status.overdue) {
            message = "予測期間を過ぎている。開始日を記録するまで新しい周期は確定しない。";
        } else if (status.isNearNext) {
            message = "次の時期が近い。" + formatShort(status.forecastStart) + "〜" + formatShort(status.forecastEnd) +
                "を目安にして、予定には無理のない余裕を残そう。";
        } else if (status.isPmsWindow) {
            message = "PMSが出やすい時期の目安だ。睡眠、頭痛、気分の変化にも気を配っておこう。";
        } else if (status.ovulation) {
            message = "今日は暦から推定した排卵日だ。確定日ではない。体調の参考にする程度でいい。";
        }

        if (cycleStatusMessage) cycleStatusMessage.textContent = message;
        if (typeof window.loadHealthLog === "function") window.loadHealthLog();
    }

    window.addEventListener("meridianCycleUpdated", renderCycleInsight);
    window.addEventListener("storage", function (event) {
        if (!event.key || event.key === "meridianCycle") renderCycleInsight();
    });
    window.MeridianCycleInsight = { render: renderCycleInsight };
    let displayedDay = new Date().toDateString();
    function syncDay() { const today = new Date().toDateString(); if (today !== displayedDay) { displayedDay = today; renderCycleInsight(); } }
    window.setInterval(syncDay,15000); document.addEventListener("visibilitychange", () => { if (!document.hidden) syncDay(); });
    renderCycleInsight();
})();
