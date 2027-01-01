// Meridian Line Navigation v3
(function () {
    const tabButtons = document.querySelectorAll(".tab-btn");
    const appPages = document.querySelectorAll(".app-page");
    const messageBox = document.getElementById("message");
    const settingsButton = document.getElementById("openSettingsButton");
    let lastPrimaryPage = "deskPage";
    const migrations = { focusPage: "trainingPage", vestigePage: "archivePage" };
    const pageMessages = {
        deskPage: "戻ったな、レイ。今日の具合はどうだ。",
        plannerPage: "予定を見よう。足りない記録はあとで足せばいい。",
        trainingPage: "身体を動かすか。無理はせず、記録は正確に残そう。",
        healthPage: "今日の具合を聞かせてくれ。無理はするな。",
        archivePage: "さて、どの記録を見返そうか。",
        settingsPage: "設定を確認しよう。必要な時だけ変えればいい。"
    };

    function switchPage(pageId) {
        pageId = migrations[pageId] || pageId;
        if (!document.getElementById(pageId)) pageId = "deskPage";
        appPages.forEach(function (page) { page.classList.toggle("active-page", page.id === pageId); });
        tabButtons.forEach(function (button) { button.classList.toggle("active", button.dataset.page === pageId); });
        settingsButton?.setAttribute("aria-pressed",String(pageId==="settingsPage"));
        if (messageBox && pageMessages[pageId]) messageBox.textContent = pageMessages[pageId];
        if(pageId!=="settingsPage"){lastPrimaryPage=pageId;localStorage.setItem("meridianLastPage", pageId);}
        window.scrollTo({ top: 0, behavior: "auto" });
    }

    tabButtons.forEach(function (button) {
        button.addEventListener("click", function () {
            const target = migrations[button.dataset.page] || button.dataset.page;
            const current = document.querySelector(".app-page.active-page");
            if (!current || current.id !== target) window.MeridianSounds?.play("navigation");
            switchPage(button.dataset.page);
        });
    });
    settingsButton?.addEventListener("click",function(){window.MeridianSounds?.play("navigation");switchPage("settingsPage");});
    document.getElementById("settingsBackButton")?.addEventListener("click",function(){switchPage(lastPrimaryPage);});
    window.MeridianNavigation = { switchPage: switchPage };
    switchPage(localStorage.getItem("meridianLastPage") || "deskPage");
})();

