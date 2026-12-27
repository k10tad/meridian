//========================
// Meridian Photo Restore
// Phase 1: validate + merge restore
//========================

(function () {
    "use strict";

    const BACKUP_FORMAT = "meridian-photo-backup";
    const SCHEMA_VERSION = 1;

    const input = document.getElementById("photoRestoreInput");
    const restoreButton = document.getElementById("photoRestoreButton");
    const statusText = document.getElementById("photoRestoreStatus");

    if (!input || !restoreButton || !statusText) {
        console.warn(
            "Meridian Photo Restore: required elements were not found."
        );
        return;
    }

    if (
        !window.MeridianPhotoDB ||
        typeof window.MeridianPhotoDB.getAll !== "function" ||
        typeof window.MeridianPhotoDB.add !== "function"
    ) {
        console.error(
            "Meridian Photo Restore: Photo DB is unavailable."
        );

        statusText.textContent =
            "写真保管庫を読み込めなかった。";

        return;
    }

    let selectedBackup = null;

    function readUint16(view, offset) {
        return view.getUint16(offset, true);
    }

    function readUint32(view, offset) {
        return view.getUint32(offset, true);
    }

    function decodeText(bytes) {
        return new TextDecoder("utf-8").decode(bytes);
    }

    const CRC_TABLE = Uint32Array.from({length:256}, (_, n) => { for(let b=0;b<8;b++) n=(n&1)?(0xedb88320^(n>>>1)):(n>>>1); return n>>>0; });
    function crc32(bytes) { let c=0xffffffff; for (const byte of bytes) c=CRC_TABLE[(c^byte)&255]^(c>>>8); return (c^0xffffffff)>>>0; }
    function parseStoredZip(arrayBuffer) {
        const bytes = new Uint8Array(arrayBuffer), view = new DataView(arrayBuffer), entries = new Map(), local = new Map();
        const fail = () => { throw new Error("ZIPが破損しているか、非対応の形式だ。現在の写真は変更していない。"); };
        let end = -1;
        for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--) {
            if(readUint32(view,i)===0x06054b50 && i+22+readUint16(view,i+20)===bytes.length) { end=i; break; }
        }
        if(end<0 || readUint16(view,end+4)!==0 || readUint16(view,end+6)!==0) fail();
        const count=readUint16(view,end+10), centralSize=readUint32(view,end+12), centralStart=readUint32(view,end+16);
        if(readUint16(view,end+8)!==count || centralStart+centralSize!==end) fail();
        let offset=0;
        while(offset<centralStart) {
            if(offset+30>centralStart || readUint32(view,offset)!==0x04034b50) fail();
            const flags=readUint16(view,offset+6), method=readUint16(view,offset+8);
            if(flags & ~0x0800 || method!==0) fail();
            const crc=readUint32(view,offset+14), size=readUint32(view,offset+18), unpacked=readUint32(view,offset+22);
            const nameLen=readUint16(view,offset+26), extraLen=readUint16(view,offset+28), nameStart=offset+30, dataStart=nameStart+nameLen+extraLen, dataEnd=dataStart+size;
            if(!nameLen || size!==unpacked || dataStart>centralStart || dataEnd>centralStart) fail();
            const name=decodeText(bytes.slice(nameStart,nameStart+nameLen)), data=bytes.slice(dataStart,dataEnd);
            if(entries.has(name)||crc32(data)!==crc) fail();
            local.set(offset,{name,crc,size,flags}); entries.set(name,data); offset=dataEnd;
        }
        if(offset!==centralStart || entries.size!==count) fail();
        const seen=new Set();
        while(offset<end) {
            if(offset+46>end || readUint32(view,offset)!==0x02014b50) fail();
            const n=readUint16(view,offset+28),x=readUint16(view,offset+30),c=readUint16(view,offset+32), next=offset+46+n+x+c;
            if(next>end || readUint16(view,offset+34)!==0) fail();
            const pos=readUint32(view,offset+42), row=local.get(pos), name=decodeText(bytes.slice(offset+46,offset+46+n));
            if(!row||seen.has(pos)||row.name!==name||row.flags!==readUint16(view,offset+8)||readUint16(view,offset+10)!==0||row.crc!==readUint32(view,offset+16)||row.size!==readUint32(view,offset+20)||row.size!==readUint32(view,offset+24)) fail();
            seen.add(pos); offset=next;
        }
        if(offset!==end || seen.size!==count) fail();
        return entries;
    }

    function parseJsonEntry(entries, name) {
        const bytes = entries.get(name);

        if (!bytes) {
            throw new Error(name + " がZIP内に見つからない。");
        }

        try {
            return JSON.parse(decodeText(bytes));
        } catch (error) {
            throw new Error(name + " のJSONを解析できない。");
        }
    }

    function validateBackup(entries) {
        const manifest = parseJsonEntry(entries, "manifest.json");
        const photosPayload = parseJsonEntry(entries, "photos.json");

        if (
            manifest.format !== BACKUP_FORMAT ||
            photosPayload.format !== BACKUP_FORMAT
        ) {
            throw new Error(
                "Meridian Photo Backup形式ではない。"
            );
        }

        if (
            manifest.schemaVersion !== SCHEMA_VERSION ||
            photosPayload.schemaVersion !== SCHEMA_VERSION
        ) {
            throw new Error(
                "対応していない写真バックアップ形式だ。"
            );
        }

        if (!Array.isArray(photosPayload.photos)) {
            throw new Error(
                "写真メタデータが見つからない。"
            );
        }

        if (
            Number(manifest.photoCount) !==
            photosPayload.photos.length
        ) {
            throw new Error(
                "manifestの写真件数とphotos.jsonが一致しない。"
            );
        }

        const ids = new Set();
        const dates = new Set();

        photosPayload.photos.forEach(function (photo) {
            if (
                !photo ||
                typeof photo.id !== "string" || !photo.id ||
                typeof photo.dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(photo.dateKey) || !Number.isFinite(Date.parse(photo.dateKey)) || new Date(photo.dateKey).toISOString().slice(0,10) !== photo.dateKey ||
                typeof photo.backupFile !== "string" || !photo.backupFile.startsWith("photos/")
            ) {
                throw new Error(
                    "写真メタデータに必要な項目がない。"
                );
            }

            if (ids.has(photo.id)) {
                throw new Error(
                    "同じ写真IDが重複している。"
                );
            }

            if (dates.has(photo.dateKey)) {
                throw new Error(
                    "同じ日付の写真がバックアップ内で重複している。"
                );
            }

            if (!entries.has(photo.backupFile) || !entries.get(photo.backupFile).length || (photo.size != null && Number(photo.size) !== entries.get(photo.backupFile).length)) {
                throw new Error(
                    photo.backupFile +
                    " がZIP内に見つからない。"
                );
            }

            ids.add(photo.id);
            dates.add(photo.dateKey);
        });

        return {
            manifest: manifest,
            photos: photosPayload.photos,
            entries: entries
        };
    }

    function buildPhotoRecord(metadata, bytes) {
        const mimeType =
            metadata.mimeType || "image/jpeg";

        const blob = new Blob(
            [bytes],
            {
                type: mimeType
            }
        );

        return {
            id: metadata.id,
            createdAt:
                metadata.createdAt ||
                new Date().toISOString(),
            dateKey: metadata.dateKey,
            vestigeRecordId:
                metadata.vestigeRecordId || null,
            fileName:
                metadata.fileName || "photo.jpg",
            originalMimeType:
                metadata.originalMimeType ||
                mimeType,
            mimeType: mimeType,
            width:
                Number(metadata.width) || 0,
            height:
                Number(metadata.height) || 0,
            size: blob.size,
            blob: blob,
            memo: metadata.memo || ""
        };
    }

    async function selectBackup() {
        const file =
            input.files &&
            input.files[0];

        selectedBackup = null;
        restoreButton.disabled = true;

        if (!file) {
            statusText.textContent =
                "復元するMeridian Photo Backup ZIPを選択してくれ。";
            return;
        }

        statusText.textContent =
            "ZIPの内容と写真件数を検証している。";

        try {
            const entries = parseStoredZip(
                await file.arrayBuffer()
            );

            selectedBackup =
                validateBackup(entries);

            restoreButton.disabled = false;

            statusText.textContent =
                selectedBackup.photos.length +
                "枚を確認した。既存写真は削除せず、重複はスキップして復元する。";
        } catch (error) {
            console.error(
                "Meridian Photo Restore: validation failed.",
                error
            );

            statusText.textContent =
                error.message ||
                "写真バックアップを検証できなかった。";
        }
    }

    async function createEmergencyBackupIfNeeded() {
        const currentPhotos =
            await window.MeridianPhotoDB.getAll();

        if (currentPhotos.length === 0) {
            return;
        }

        if (
            !window.MeridianPhotoBackup ||
            typeof window.MeridianPhotoBackup.exportNow !== "function"
        ) {
            throw new Error(
                "現在写真の緊急バックアップ機能を起動できない。"
            );
        }

        await window.MeridianPhotoBackup.exportNow({
            filePrefix: "MeridianPhotoEmergency_",
            silent: true
        });
    }

    async function restorePhotos() {
        if (!selectedBackup) {
            statusText.textContent =
                "先に写真バックアップZIPを選択してくれ。";
            return;
        }

        const confirmed = window.confirm(
            selectedBackup.photos.length +
            "枚の写真を復元します。\n\n" +
            "既存写真は削除しません。\n" +
            "同じIDまたは同じ日付の写真はスキップします。\n" +
            "復元前に現在写真の緊急バックアップZIPを作成します。\n\n" +
            "続行しますか？"
        );

        if (!confirmed) {
            statusText.textContent =
                "写真の復元を中止した。";
            return;
        }

        restoreButton.disabled = true;
        restoreButton.textContent = "Restoring...";
        statusText.textContent =
            "現在写真を退避してから復元している。";

        try {
            await createEmergencyBackupIfNeeded();

            const existingPhotos =
                await window.MeridianPhotoDB.getAll();

            const existingIds = new Set(
                existingPhotos.map(function (photo) {
                    return String(photo.id);
                })
            );

            const existingDates = new Set(
                existingPhotos.map(function (photo) {
                    return String(photo.dateKey);
                })
            );

            let restored = 0;
            let skipped = 0;
            const records = [];

            for (const metadata of selectedBackup.photos) {
                if (
                    existingIds.has(String(metadata.id)) ||
                    existingDates.has(String(metadata.dateKey))
                ) {
                    skipped += 1;
                    continue;
                }

                const bytes =
                    selectedBackup.entries.get(
                        metadata.backupFile
                    );

                const record =
                    buildPhotoRecord(
                        metadata,
                        bytes
                    );

                records.push(record);

                existingIds.add(String(record.id));
                existingDates.add(String(record.dateKey));
                restored += 1;
            }

            await window.MeridianPhotoDB.addPhotoBatch(records);
            statusText.textContent =
                restored +
                "枚を復元し、" +
                skipped +
                "枚の重複をスキップした。";

            window.dispatchEvent(
                new CustomEvent(
                    "meridianVestigePhotoUpdated",
                    {
                        detail: {
                            action: "restored",
                            restored: restored,
                            skipped: skipped
                        }
                    }
                )
            );

            if (
                window.MeridianPhotoBackup &&
                typeof window.MeridianPhotoBackup.refreshCount === "function"
            ) {
                window.MeridianPhotoBackup.refreshCount();
            }

            input.value = "";
            selectedBackup = null;
        } catch (error) {
            console.error(
                "Meridian Photo Restore: restore failed.",
                error
            );

            statusText.textContent =
                error.message ||
                "写真の復元に失敗した。";
        } finally {
            restoreButton.disabled = !selectedBackup;
            restoreButton.textContent =
                "Restore Photos";
        }
    }

    input.addEventListener(
        "change",
        selectBackup
    );

    restoreButton.addEventListener(
        "click",
        restorePhotos
    );
})();
