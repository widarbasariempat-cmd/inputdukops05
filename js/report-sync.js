(function () {
    "use strict";

    const databaseName = "dukops-report-sync";
    const databaseVersion = 1;
    const storeName = "reports";
    const frame = document.getElementById("reportAppFrame");
    const status = document.getElementById("reportSyncStatus");
    const pending = new Map();
    let databasePromise;
    let receiverReady = false;
    let blockedReportId = null;

    function openDatabase() {
        if (databasePromise) return databasePromise;
        databasePromise = new Promise((resolve, reject) => {
            if (!("indexedDB" in window)) {
                reject(new Error("Penyimpanan browser tidak mendukung sinkronisasi offline."));
                return;
            }
            const request = indexedDB.open(databaseName, databaseVersion);
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains(storeName)) {
                    request.result.createObjectStore(storeName, { keyPath: "id" });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("Gagal membuka penyimpanan sinkronisasi."));
        });
        return databasePromise;
    }

    async function readQueue() {
        const db = await openDatabase();
        return new Promise((resolve, reject) => {
            const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
            request.onsuccess = () => resolve(request.result.sort((a, b) => a.createdAt - b.createdAt));
            request.onerror = () => reject(request.error || new Error("Gagal membaca antrean sinkronisasi."));
        });
    }

    async function storeReport(report) {
        const db = await openDatabase();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(storeName, "readwrite");
            transaction.objectStore(storeName).put(report);
            transaction.oncomplete = resolve;
            transaction.onerror = () => reject(transaction.error || new Error("Gagal menyimpan laporan ke antrean."));
        });
    }

    async function removeReport(id) {
        const db = await openDatabase();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(storeName, "readwrite");
            transaction.objectStore(storeName).delete(id);
            transaction.oncomplete = resolve;
            transaction.onerror = () => reject(transaction.error || new Error("Gagal menghapus laporan dari antrean."));
        });
    }

    function setStatus(message) {
        if (status) status.textContent = message;
    }

    function targetOrigin() {
        return window.location.origin === "null" ? "*" : window.location.origin;
    }

    function requestReceiverReady() {
        if (!frame?.contentWindow) return;
        frame.contentWindow.postMessage({ type: "DUKOPS_REPORT_SYNC_PING" }, targetOrigin());
    }

    function postQueuedReports() {
        if (!receiverReady || !frame?.contentWindow) return;
        readQueue().then((reports) => {
            if (!reports.length) {
                setStatus("Sinkronisasi selesai. Semua laporan DUKOPS sudah masuk ke dokumentasi.");
                return;
            }

            setStatus(`${reports.length} laporan menunggu sinkronisasi ke 9 slot dokumentasi.`);
            if (blockedReportId === reports[0].id) return;
            if (pending.size) return;
            const report = reports[0];
            const timer = setTimeout(() => {
                pending.delete(report.id);
                setStatus("Sinkronisasi belum mendapat jawaban. Data tetap tersimpan dan akan dicoba lagi saat dokumentasi dibuka.");
            }, 30000);
            pending.set(report.id, timer);
            frame.contentWindow.postMessage({
                type: "DUKOPS_REPORT_SYNC_IMPORT",
                id: report.id,
                report: { id: report.id, blob: report.blob }
            }, targetOrigin());
        }).catch((error) => {
            console.error("Gagal membaca antrean sinkronisasi DUKOPS:", error);
            setStatus(`Sinkronisasi gagal: ${error.message}`);
        });
    }

    if (frame) {
        frame.addEventListener("load", () => {
            receiverReady = false;
            blockedReportId = null;
            for (const timer of pending.values()) clearTimeout(timer);
            pending.clear();
            requestReceiverReady();
        });
    }

    window.addEventListener("message", async (event) => {
        if (event.source !== frame?.contentWindow || event.origin !== window.location.origin) return;
        if (event.data?.type === "DUKOPS_REPORT_SYNC_READY") {
            receiverReady = true;
            blockedReportId = null;
            postQueuedReports();
            return;
        }
        if (event.data?.type !== "DUKOPS_REPORT_SYNC_ACK" || typeof event.data.id !== "string") return;

        const timer = pending.get(event.data.id);
        if (timer) clearTimeout(timer);
        pending.delete(event.data.id);

        if (!event.data.ok) {
            const message = event.data.error || "Dokumentasi menolak laporan.";
            blockedReportId = event.data.id;
            setStatus(`Belum tersinkron: ${message} Data tetap tersimpan di antrean.`);
            if (typeof window.showNotification === "function") {
                window.showNotification(`Dokumentasi belum tersinkron: ${message}`, "warning");
            }
            return;
        }

        try {
            await removeReport(event.data.id);
            blockedReportId = null;
            setStatus(event.data.duplicate
                ? "Laporan ini sebelumnya sudah tersinkron; antrean duplikat dibersihkan."
                : "Laporan berhasil disinkronkan ke dokumentasi.");
            postQueuedReports();
        } catch (error) {
            console.error("Gagal menuntaskan antrean sinkronisasi DUKOPS:", error);
            setStatus(`Laporan sudah diterima dokumentasi, tetapi antrean belum dibersihkan: ${error.message}`);
        }
    });

    window.DukopsReportSync = {
        async enqueue(report) {
            if (!report || typeof report.id !== "string" || !(report.blob instanceof Blob)) {
                throw new Error("Data laporan untuk sinkronisasi tidak valid.");
            }
            await storeReport({
                id: report.id,
                village: report.village,
                date: report.date,
                blob: report.blob,
                createdAt: Date.now()
            });
            setStatus("Laporan disimpan dan menunggu sinkronisasi ke dokumentasi.");
            postQueuedReports();
        },
        retry() {
            blockedReportId = null;
            if (receiverReady) postQueuedReports();
            else requestReceiverReady();
        }
    };
})();
