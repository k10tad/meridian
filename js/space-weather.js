(function () {
    "use strict";

    const CACHE_KEY = "meridianSpaceWeatherCacheV1";
    const FRESH_MS = 30 * 60 * 1000;
    const OBSERVED_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json";
    const FORECAST_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json";
    let request = null;

    const elements = {
        status: document.getElementById("spaceWeatherStatus"),
        kp: document.getElementById("spaceWeatherKp"),
        message: document.getElementById("spaceWeatherMessage")
    };

    function readCache() {
        try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (_) { return null; }
    }

    function rowsToObjects(payload) {
        if (!Array.isArray(payload) || !payload.length) return [];
        if (!Array.isArray(payload[0])) return payload.filter(function (item) { return item && typeof item === "object"; });
        const headers = payload[0].map(function (item) { return String(item); });
        return payload.slice(1).map(function (row) {
            const object = {};
            headers.forEach(function (header, index) { object[header] = row[index]; });
            return object;
        });
    }

    function kpValue(item) {
        const keys = ["kp", "Kp", "kp_index", "predicted_kp", "Kp_index"];
        for (let i = 0; i < keys.length; i += 1) {
            const raw = item && item[keys[i]];
            if (raw === null || raw === undefined || raw === "") continue;
            const value = Number(raw);
            if (Number.isFinite(value) && value >= 0 && value <= 9) return value;
        }
        return null;
    }

    function timeValue(item) {
        const raw = item && (item.time_tag || item.time || item.timestamp || item.valid_time);
        const text = String(raw || "").trim();
        const value = text ? Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : text.replace(" ","T")+"Z") : NaN;
        return Number.isFinite(value) ? value : 0;
    }

    function summarize(observedPayload, forecastPayload) {
        const now = Date.now();
        const horizon = now + 72 * 60 * 60 * 1000;
        const observedRows = rowsToObjects(observedPayload);
        const forecastRows = rowsToObjects(forecastPayload);
        const parse = item => ({ kp:kpValue(item), time:timeValue(item), type:String(item.observed||item.type||"").toLowerCase() });
        const observed = observedRows.map(parse).filter(row=>Number.isFinite(row.kp)&&row.time>0&&row.time<=now&&now-row.time<=6*3600000);
        const forecast = forecastRows.map(parse).filter(row=>Number.isFinite(row.kp)&&row.time>0);
        const currentRows=observed.concat(forecast.filter(row=>row.type==="observed"&&row.time<=now&&now-row.time<=6*3600000)).sort((a,b)=>a.time-b.time);
        const currentRow=currentRows[currentRows.length-1];
        const future=forecast.filter(row=>row.time>now&&row.time<=horizon);
        if(!currentRow&&!future.length) throw new Error("No Kp data");
        const forecastMax=future.length?Math.max(...future.map(row=>row.kp)):null;
        return {
            current: currentRow ? Number(currentRow.kp.toFixed(1)) : null,
            forecastMax: forecastMax===null ? null : Number(forecastMax.toFixed(1)),
            savedAt: Date.now()
        };
    }

    function presentation(data) {
        if (Number.isFinite(data.current) && data.current >= 5) return {
            status: "STORM",
            key: "storm",
            message: "地磁気活動が高いな。観測条件とは別だが、今夜の空は少し騒がしい。"
        };
        if (Number.isFinite(data.forecastMax) && data.forecastMax >= 5) return {
            status: "WATCH",
            key: "watch",
            message: "今後72時間にKp " + data.forecastMax.toFixed(1) + "の予報がある。変化は俺が見ておく。"
        };
        if (!Number.isFinite(data.current)) return {status:"STANDBY",key:"standby",message:"現在の地磁気観測値は未取得だ。"};
        if (data.current <= 2) return {
            status: "CALM",
            key: "calm",
            message: "地磁気は静穏だ。宇宙天気は今のところ大人しいな。"
        };
        return {
            status: "ACTIVE",
            key: "active",
            message: "地磁気活動は通常範囲。最大予報Kp " + (Number.isFinite(data.forecastMax) ? data.forecastMax.toFixed(1) : "未取得") + "だ。"
        };
    }

    function render(data, stale) {
        if (!data) return false;
        const view = presentation(data);
        if (elements.status) {
            elements.status.textContent = view.status + (stale ? " · SAVED" : "");
            elements.status.dataset.status = view.key;
        }
        if (elements.kp) elements.kp.textContent = "Kp " + (Number.isFinite(data.current)?data.current.toFixed(1):"--") + " · 72h max " + (Number.isFinite(data.forecastMax)?data.forecastMax.toFixed(1):"--");
        if (elements.message) elements.message.textContent = view.message;
        return true;
    }

    function renderStandby() {
        if (elements.status) { elements.status.textContent = "STANDBY"; elements.status.dataset.status = "standby"; }
        if (elements.kp) elements.kp.textContent = "Kp --";
        if (elements.message) elements.message.textContent = "地磁気情報はまだ取得できていない。天体の観測判定は続けられる。";
    }

    function fetchJson(url, signal) {
        return fetch(url, { cache: "no-store", signal: signal }).then(function (response) {
            if (!response.ok) throw new Error("NOAA HTTP " + response.status);
            return response.json();
        });
    }

    function fetchSpaceWeather(force) {
        if (request) return request;
        const cached = readCache();
        if (!force && cached && Date.now() >= Number(cached.savedAt) && Date.now() - Number(cached.savedAt) < FRESH_MS) {
            render(cached, false);
            return Promise.resolve(true);
        }

        const controller = new AbortController();
        const timeout = window.setTimeout(function () { controller.abort(); }, 12000);
        request = Promise.allSettled([
            fetchJson(OBSERVED_URL, controller.signal),
            fetchJson(FORECAST_URL, controller.signal)
        ]).then(function (results) {
            const observed = results[0].status === "fulfilled" ? results[0].value : [];
            const forecast = results[1].status === "fulfilled" ? results[1].value : [];
            const summary = summarize(observed, forecast);
            localStorage.setItem(CACHE_KEY, JSON.stringify(summary));
            render(summary, false);
            return true;
        }).catch(function (error) {
            if (cached && Date.now() >= Number(cached.savedAt) && Date.now() - Number(cached.savedAt) < FRESH_MS) render(cached, true);
            else renderStandby();
            console.warn("Meridian space weather standby:", error);
            return false;
        }).finally(function () {
            window.clearTimeout(timeout);
            request = null;
        });
        return request;
    }

    window.MeridianSpaceWeather = { fetch: fetchSpaceWeather };
    window.addEventListener("meridianBootCompleted", function () { fetchSpaceWeather(false); }, { once: true });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) fetchSpaceWeather(false); });
    window.setTimeout(function () { fetchSpaceWeather(false); }, 1500);
})();
