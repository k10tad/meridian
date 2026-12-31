//========================
// Meridian Backup
// Step 2: Export + Import / Recovery
//========================

(function () {
    "use strict";

    const BACKUP_FORMAT = "meridian-backup";
    const BACKUP_SCHEMA_VERSION = 4;
    const AUTO_SNAPSHOT_KEY = "meridianRecoverySnapshot";
    const LAST_VERIFIED_KEY = "meridianLastVerifiedBackup";
    const DESK_ASSET_ID = "desk-commander";
    const DESK_RECOVERY_ASSET_ID = "desk-commander-recovery";
    const RECOVERY_ID = "meridian-backup-recovery-v2";
    let restoring = false;
    function isOwned(key) { return typeof key === "string" && (key === "relationship" || key.startsWith("meridian")) && key !== AUTO_SNAPSHOT_KEY; }

    const exportButton = document.getElementById("backupExportButton");
    const exportStatus = document.getElementById("backupExportStatus");
    const storageCount = document.getElementById("backupStorageCount");

    const importInput = document.getElementById("backupImportInput");
    const importButton = document.getElementById("backupImportButton");
    const importStatus = document.getElementById("backupImportStatus");
    const recoveryButton = document.getElementById("backupRecoveryButton");
    const recoveryStatus = document.getElementById("backupRecoveryStatus");
    const lastVerified = document.getElementById("backupLastVerified");

    if (
        !exportButton ||
        !exportStatus ||
        !storageCount ||
        !importInput ||
        !importButton ||
        !importStatus
    ) {
        console.warn("Meridian Backup: required elements were not found.");
        return;
    }

    let selectedBackup = null;

    function fingerprint(data) {
        const text = JSON.stringify(data);
        let hash = 2166136261;
        for (let i = 0; i < text.length; i += 1) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
        return (hash >>> 0).toString(16).padStart(8, "0");
    }

    function numberOr(value, fallback) {
        const number = Number(value);
        return Number.isFinite(number) ? number : fallback;
    }

    function getLocalDateStamp(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        const hours = String(date.getHours()).padStart(2, "0");
        const minutes = String(date.getMinutes()).padStart(2, "0");

        return (
            year + "-" +
            month + "-" +
            day + "_" +
            hours + "-" +
            minutes
        );
    }

    function readAllLocalStorage() {
        const data = {};

        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);

            if (isOwned(key)) {
                data[key] = localStorage.getItem(key);
            }
        }

        return data;
    }

    function blobToDataUrl(blob) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.addEventListener("load", function () {
                resolve(String(reader.result));
            });
            reader.addEventListener("error", function () {
                reject(new Error("Desk画像をバックアップへ追加できなかった。"));
            });
            reader.readAsDataURL(blob);
        });
    }

    function dataUrlToBlob(dataUrl) {
        const parts = String(dataUrl || "").split(",");
        const match = parts[0] && parts[0].match(/^data:([^;]+);base64$/);
        if (!match || !parts[1]) {
            throw new Error("バックアップ内のDesk画像を読み取れない。");
        }
        const binary = atob(parts[1]);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return new Blob([bytes], { type: match[1] });
    }

    async function readDeskAssetForBackup() {
        if (!window.MeridianPhotoDB || typeof window.MeridianPhotoDB.getAsset !== "function") {
            return null;
        }
        const asset = await window.MeridianPhotoDB.getAsset(DESK_ASSET_ID);
        if (!asset || !asset.blob) {
            return null;
        }
        return {
            id: DESK_ASSET_ID,
            updatedAt: asset.updatedAt || new Date().toISOString(),
            mimeType: asset.mimeType || asset.blob.type || "image/jpeg",
            width: Number(asset.width) || 0,
            height: Number(asset.height) || 0,
            size: Number(asset.size) || asset.blob.size,
            positionX: numberOr(asset.positionX, 50),
            positionY: numberOr(asset.positionY, 36),
            zoom: numberOr(asset.zoom, 100),
            dataUrl: await blobToDataUrl(asset.blob)
        };
    }

    async function readAtlasAssetsForBackup() {
        if (!window.MeridianPhotoDB || typeof window.MeridianPhotoDB.getAsset !== "function") return [];
        let atlas = null;
        try { atlas = JSON.parse(localStorage.getItem("meridianAtlasV1")); } catch (_) { atlas = null; }
        const journeys = atlas && Array.isArray(atlas.journeys) ? atlas.journeys : [];
        const ids = Array.from(new Set(journeys.map(function (journey) {
            return String(journey && journey.coverAssetId || "");
        }).filter(Boolean)));
        const assets = [];
        for (const assetId of ids) {
            const asset = await window.MeridianPhotoDB.getAsset(assetId);
            if (!asset || !asset.blob) continue;
            assets.push({
                id: assetId,
                kind: "atlas-cover",
                journeyId: String(asset.journeyId || ""),
                updatedAt: asset.updatedAt || new Date().toISOString(),
                mimeType: asset.mimeType || asset.blob.type || "image/jpeg",
                size: Number(asset.size) || asset.blob.size,
                dataUrl: await blobToDataUrl(asset.blob)
            });
        }
        return assets;
    }

    function integritySource(localStorageData, assets) {
        return {
            localStorage: localStorageData,
            assets: assets || {}
        };
    }

    async function buildBackupPayload() {
        const now = new Date();
        const storageData = readAllLocalStorage();
        const deskImage = await readDeskAssetForBackup();
        const atlasCovers = await readAtlasAssetsForBackup();
        const assets = {};
        if (deskImage) assets.deskImage = deskImage;
        if (atlasCovers.length) assets.atlasCovers = atlasCovers;

        const payload = {
            format: BACKUP_FORMAT,
            schemaVersion: BACKUP_SCHEMA_VERSION,
            app: "Meridian",
            exportedAt: now.toISOString(),
            origin: window.location.origin,
            pathname: window.location.pathname,
            itemCount: Object.keys(storageData).length + (deskImage ? 1 : 0) + atlasCovers.length,
            localStorage: storageData,
            assets: assets,
            integrity: { algorithm: "FNV1A-32", value: fingerprint(integritySource(storageData, assets)) }
        };
        return payload;
    }

    function validateBackupPayload(payload) {
        if (!payload || typeof payload !== "object") {
            return "JSONの内容を読み取れない。";
        }

        if (payload.format !== BACKUP_FORMAT) {
            return "Meridian形式のバックアップではない。";
        }

        if (![1, 2, 3, BACKUP_SCHEMA_VERSION].includes(payload.schemaVersion)) {
            return "対応していないバックアップ形式だ。";
        }

        if (!payload.localStorage || typeof payload.localStorage !== "object" || Array.isArray(payload.localStorage)) return "localStorageデータが見つからない。";
        if (payload.schemaVersion >= 2) {
            const expectedIntegrity = payload.schemaVersion >= 3 ? fingerprint(integritySource(payload.localStorage,payload.assets)) : fingerprint(payload.localStorage);
            if (!payload.integrity || payload.integrity.value !== expectedIntegrity) return "バックアップの整合性を確認できない。内容が欠損または変更されている。";
        }
        try {
            validateStorage(payload.localStorage);
            prepareAssets(payload);
        } catch (error) { return error.message || "バックアップの内容が不正だ。"; }
        return "";
    }

    function updateStorageCount() {
        const count = Object.keys(readAllLocalStorage()).length;

        storageCount.textContent =
            count + (count === 1 ? " item" : " items");
    }

    function downloadBackup(payload) {
        const json = JSON.stringify(payload, null, 2);
        const blob = new Blob([json], {
            type: "application/json;charset=utf-8"
        });

        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = objectUrl;
        link.download =
            "meridian-backup_" +
            getLocalDateStamp(new Date()) +
            ".json";

        document.body.appendChild(link);
        link.click();
        link.remove();

        window.setTimeout(function () {
            URL.revokeObjectURL(objectUrl);
        }, 1000);
    }

    async function exportBackup() {
        exportButton.disabled = true;
        exportButton.textContent = "Exporting...";
        exportStatus.textContent =
            "保存データを読み取っている。アプリ内のデータは変更しない。";

        try {
            const payload = await buildBackupPayload();

            if (payload.itemCount === 0) {
                exportStatus.textContent =
                    "保存対象がまだない。PlannerやHealthを記録してから再実行してくれ。";
                return;
            }

            downloadBackup(payload);
            localStorage.setItem(LAST_VERIFIED_KEY, payload.exportedAt);
            updateIntegrityStatus();

            exportStatus.textContent =
                payload.itemCount +
                "件の保存データを書き出した。ファイルアプリまたはダウンロードを確認してくれ。";
        } catch (error) {
            console.error("Meridian Backup: export failed.", error);

            exportStatus.textContent =
                "バックアップの作成に失敗した。もう一度試してくれ。";
        } finally {
            exportButton.disabled = false;
            exportButton.textContent = "Export Backup";
            updateStorageCount();
        }
    }

    function validateStorage(data) {
        const arrayKeys = new Set(["meridianMedicationLogs","meridianMedicationSettings","meridianHeadacheLogs","meridianTrainingLogs","meridianVestigeRecords","meridianArchiveRedFiles","meridianArchiveTerms","meridianObservationLogs","meridianIntelVaultV1","meridianClinicalEpisodesV1"]);
        const objectKeys = new Set(["relationship","meridianPlans","meridianCycle","meridianAtlasV1","meridianWeatherHistory","meridianWeatherHistoryV2","meridianWeather","meridianWeatherLocation","meridianBodyNotes","meridianTrainingSettings","meridianLedgerV1","meridianClinicalJournalV1"]);
        for (const [key,value] of Object.entries(data)) {
            if (!isOwned(key)) continue; // older backups included all same-origin apps
            if (typeof value !== "string") throw new Error("保存項目の形式が正しくない。");
            if (arrayKeys.has(key) || objectKeys.has(key) || key.startsWith("meridianHealthLog_") || key.startsWith("meridianMission_")) {
                let parsed; try { parsed=JSON.parse(value); } catch (_) { throw new Error("保存データが破損している: "+key); }
                if(arrayKeys.has(key) ? !Array.isArray(parsed) : !parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("保存データの形式が正しくない: "+key);
                if(key==="meridianClinicalEpisodesV1"&&(!window.MeridianClinicalReview?.validEpisodes(parsed)))throw new Error("発作の記録形式が正しくない。");
                if(key==="meridianPlans"){const seen=new Set();for(const [date,items] of Object.entries(parsed)){if(!Array.isArray(items))continue;for(const item of items){if(item?.category!=="visit")continue;if(!window.MeridianClinicalReview?.validDay(date)||typeof item.visitId!=="string"||!item.visitId||seen.has(item.visitId)||!window.MeridianClinicalReview.DEPARTMENTS.includes(item.department)||typeof item.title!=="string"||typeof item.done!=="boolean")throw new Error("通院予定の保存形式が正しくない。");seen.add(item.visitId);}}}
                if(key==="meridianClinicalJournalV1"&&(!window.MeridianClinicalJournal?.validData(parsed)))throw new Error("カルテ・経過記録の保存形式が正しくない。");
                if(key==="meridianLedgerV1"){
                    const money=(n,min)=>Number.isSafeInteger(n)&&n>=min&&n<=999999999;
                    const validDay=s=>{
                        if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
                        const [y,m,d]=s.split("-").map(Number),date=new Date(y,m-1,d,12);
                        return date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d;
                    };
                    if(!parsed.budgets||typeof parsed.budgets!=="object"||Array.isArray(parsed.budgets)||!Array.isArray(parsed.entries))throw new Error("予算台帳の形式が正しくない。");
                    if(Object.entries(parsed.budgets).some(([k,v])=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(k)||!money(v,0)))throw new Error("予算台帳の月・金額が正しくない。");
                    const ids=new Set();
                    for(const e of parsed.entries){
                        if(!e||typeof e.id!=="string"||!e.id||ids.has(e.id)||!validDay(e.date)||typeof e.title!=="string"||!e.title.trim()||!money(e.amount,1))throw new Error("予算台帳の支出記録が正しくない。");
                        ids.add(e.id);
                    }
                }
                if(key==="meridianIntelVaultV1"&&parsed.some(v=>!v||typeof v.id!=="string"||typeof v.title!=="string"||typeof v.category!=="string"||!["unread","researching","read"].includes(v.status)||typeof v.date!=="string"||typeof v.url!=="string"||typeof v.memo!=="string"))throw new Error("情報保管庫の形式が正しくない。");
            }
        }
    }
    function prepareAssets(payload) {
        const assets = payload.assets;
        if (assets != null && (typeof assets !== "object" || Array.isArray(assets))) throw new Error("画像情報の形式が正しくない。");
        const changes = [], ids = new Set();
        function convert(asset,id,extra) {
            if (!asset || typeof asset !== "object" || ids.has(id)) throw new Error("画像情報に重複または欠損がある。");
            const blob=dataUrlToBlob(asset.dataUrl);
            if (!blob.size || !blob.type.startsWith("image/") || (asset.size != null && Number(asset.size)!==blob.size)) throw new Error("バックアップ画像が破損している。");
            ids.add(id);
            changes.push({id,value:{...extra,id,blob,size:blob.size,mimeType:blob.type,updatedAt:asset.updatedAt||new Date().toISOString()}});
        }
        if (assets?.deskImage) {
            const d=assets.deskImage;
            convert(d,DESK_ASSET_ID,{width:Number(d.width)||0,height:Number(d.height)||0,positionX:numberOr(d.positionX,50),positionY:numberOr(d.positionY,36),zoom:numberOr(d.zoom,100)});
        } else if (payload.schemaVersion>=3) changes.push({id:DESK_ASSET_ID,remove:true});
        if (assets?.atlasCovers != null && !Array.isArray(assets.atlasCovers)) throw new Error("Atlas画像情報が正しくない。");
        for (const asset of assets?.atlasCovers || []) {
            if(typeof asset?.id!=="string"||!asset.id.startsWith("atlas-cover-")) throw new Error("Atlas画像IDが正しくない。");
            convert(asset,asset.id,{kind:"atlas-cover",journeyId:String(asset.journeyId||"")});
        }
        return changes;
    }
    function restoreLocalStorage(storageData) {
        validateStorage(storageData);
        const before=readAllLocalStorage();
        function apply(data) {
            Object.keys(readAllLocalStorage()).forEach(key => localStorage.removeItem(key));
            Object.entries(data).forEach(([key,value]) => { if(isOwned(key)) localStorage.setItem(key,value); });
        }
        try { apply(storageData); } catch(error) { apply(before); throw error; }
        return before;
    }
    async function snapshotFor(changes) {
        const db=window.MeridianPhotoDB;
        const originals=[];
        for(const change of changes) {
            const value=await db.getAsset(change.id);
            originals.push(value ? {id:change.id,value} : {id:change.id,remove:true});
        }
        const localStorageData=readAllLocalStorage();
        return {id:RECOVERY_ID,createdAt:new Date().toISOString(),localStorage:localStorageData,integrity:{value:fingerprint(localStorageData)},changes:originals};
    }
    async function applyRestore(storageData,changes, keepSnapshot=true) {
        const db=window.MeridianPhotoDB;
        if (!db?.writeAssets) throw new Error("画像の保管庫を開けない。現在のデータは変更しない。");
        validateStorage(storageData);
        const snapshot=await snapshotFor(changes);
        if(keepSnapshot){for(const key of ["meridianClinicalJournalV1","meridianClinicalEpisodesV1"]){
            if(!Object.prototype.hasOwnProperty.call(storageData,key)&&Object.prototype.hasOwnProperty.call(snapshot.localStorage,key))storageData={...storageData,[key]:snapshot.localStorage[key]};
        }validateStorage(storageData);}
        if(keepSnapshot) {
            // Store recovery in IndexedDB, not a large duplicate in localStorage.
            await db.putAsset(snapshot);
            localStorage.setItem(AUTO_SNAPSHOT_KEY,JSON.stringify({version:2,id:RECOVERY_ID,createdAt:snapshot.createdAt}));
        }
        let before=null;
        try {
            await db.writeAssets(changes, () => { before=restoreLocalStorage(storageData); });
        } catch(error) {
            if(before) restoreLocalStorage(before);
            throw error;
        }
    }
    function updateIntegrityStatus() {
        const stamp=localStorage.getItem(LAST_VERIFIED_KEY);
        if(lastVerified) lastVerified.textContent=stamp?new Date(stamp).toLocaleString("ja-JP"):"未作成";
        if(recoveryButton) recoveryButton.disabled=restoring||!localStorage.getItem(AUTO_SNAPSHOT_KEY);
    }
    async function restoreRecoverySnapshot() {
        if(restoring) return;
        let snapshot; try { snapshot=JSON.parse(localStorage.getItem(AUTO_SNAPSHOT_KEY)); } catch (_) {}
        if (!snapshot) return;
        if (!window.confirm("直前の復元操作より前の状態へ戻します。現在の状態は上書きされます。続行しますか？")) return;
        restoring=true; updateIntegrityStatus(); importButton.disabled=true; exportButton.disabled=true; importInput.disabled=true;
        try {
            let changes=[];
            if(snapshot.version===2) {
                snapshot=await window.MeridianPhotoDB.getAsset(RECOVERY_ID);
                changes=snapshot?.changes||[];
            } else {
                const recovery=await window.MeridianPhotoDB.getAsset(DESK_RECOVERY_ASSET_ID);
                if(recovery?.blob) changes.push({id:DESK_ASSET_ID,value:{...recovery,id:DESK_ASSET_ID}});
                else if(snapshot.deskAssetPresent===false) changes.push({id:DESK_ASSET_ID,remove:true});
            }
            if(!snapshot?.localStorage || snapshot.integrity?.value!==fingerprint(snapshot.localStorage)) throw new Error("復元前退避を検証できない。現在データは変更しない。");
            await applyRestore(snapshot.localStorage,changes,false);
            sessionStorage.setItem("meridianRestoreCompleted","true");
            window.location.reload();
        } catch(error) {
            if(recoveryStatus) recoveryStatus.textContent=error.message;
            restoring=false;updateIntegrityStatus();importButton.disabled=!selectedBackup;exportButton.disabled=false;importInput.disabled=false;
        }
    }

    function readBackupFile(file) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();

            reader.addEventListener("load", function () {
                try {
                    resolve(JSON.parse(String(reader.result)));
                } catch (error) {
                    reject(new Error("JSONの解析に失敗した。"));
                }
            });

            reader.addEventListener("error", function () {
                reject(new Error("ファイルを読み取れなかった。"));
            });

            reader.readAsText(file, "utf-8");
        });
    }

    async function handleBackupSelection() {
        const file = importInput.files && importInput.files[0];

        selectedBackup = null;
        importButton.disabled = true;

        if (!file) {
            importStatus.textContent =
                "Meridian形式のJSONだけ復元できる。";
            return;
        }

        importStatus.textContent =
            "バックアップ内容を確認している。";

        try {
            const payload = await readBackupFile(file);
            const validationError = validateBackupPayload(payload);

            if (validationError) {
                importStatus.textContent = validationError;
                return;
            }

            selectedBackup = payload;
            importButton.disabled = false;

            importStatus.textContent =
                payload.itemCount +
                "件の保存データを確認した。復元すると現在データは自動退避される。";
        } catch (error) {
            console.error(
                "Meridian Backup: file validation failed.",
                error
            );

            importStatus.textContent = error.message;
        }
    }

    function confirmRestore(payload) {
        const exportedAt = payload.exportedAt
            ? new Date(payload.exportedAt).toLocaleString("ja-JP")
            : "日時不明";

        return window.confirm(
            "このバックアップを復元します。\n\n" +
            "保存日時: " + exportedAt + "\n" +
            "データ件数: " + payload.itemCount + "\n\n" +
            (["meridianClinicalJournalV1","meridianClinicalEpisodesV1"].every(key=>Object.prototype.hasOwnProperty.call(payload.localStorage,key))?"":"旧バックアップにカルテ・経過・発作記録が含まれない場合は、該当する現在の記録を保持します。\n\n")+"現在のデータは復元前スナップショットとして端末内に退避されます。続行しますか？"
        );
    }

    async function importBackup() {
        if (restoring) return;
        if (!selectedBackup) {
            importStatus.textContent =
                "先にバックアップJSONを選択してくれ。";
            return;
        }

        if (!confirmRestore(selectedBackup)) {
            importStatus.textContent = "復元を中止した。";
            return;
        }

        restoring=true; updateIntegrityStatus(); importInput.disabled=true;
        importButton.disabled = true;
        exportButton.disabled = true;
        importButton.textContent = "Restoring...";
        importStatus.textContent =
            "現在データを退避してから復元している。";

        try {
            const changes = prepareAssets(selectedBackup);
            await applyRestore(selectedBackup.localStorage, changes);

            sessionStorage.setItem(
                "meridianRestoreCompleted",
                "true"
            );

            importStatus.textContent =
                "復元が完了した。Meridianを再起動する。";

            window.location.reload();
        } catch (error) {
            console.error("Meridian Backup: restore failed.", error);

            importStatus.textContent =
                "復元に失敗した。現在データは変更されていないか、自動退避から戻せる。";

            restoring=false; updateIntegrityStatus(); importInput.disabled=false;
            importButton.disabled = false;
            exportButton.disabled = false;
            importButton.textContent = "Restore Backup";
        }
    }

    exportButton.addEventListener("click", exportBackup);
    importInput.addEventListener("change", handleBackupSelection);
    importButton.addEventListener("click", importBackup);
    if (recoveryButton) recoveryButton.addEventListener("click", restoreRecoverySnapshot);

    window.addEventListener("storage", updateStorageCount);

    if (
        sessionStorage.getItem("meridianRestoreCompleted") === "true"
    ) {
        sessionStorage.removeItem("meridianRestoreCompleted");

        importStatus.textContent =
            "バックアップから復元したデータを読み込んだ。";
    }

    updateStorageCount();
    updateIntegrityStatus();
})();
