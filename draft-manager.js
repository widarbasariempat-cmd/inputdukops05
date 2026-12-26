/* =====================================================================
 * draft-manager.js — Draf otomatis (localStorage + IndexedDB untuk foto)
 * Menyimpan: periode, desa, isi tabel anggaran, caption foto, blob foto.
 * ===================================================================== */
(function () {
  "use strict";

  const DRAFT_KEY  = "lapdusingops_draft_v2";
  const DB_NAME    = "lapdusingops_foto_db";
  const DB_VERSION = 1;
  const STORE      = "photos";
  const SAVE_DELAY = 400;

  let saveTimer   = null;
  let isRestoring = false;
  let dbPromise   = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB tidak didukung"));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror   = () => reject(req.error);
    });
    return dbPromise;
  }
  async function idbPut(rec) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(rec);
      tx.oncomplete = () => res();
      tx.onerror    = () => rej(tx.error);
    });
  }
  async function idbGetAll() {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readonly");
      const rq = tx.objectStore(STORE).getAll();
      rq.onsuccess = () => res(rq.result || []);
      rq.onerror   = () => rej(rq.error);
    });
  }
  async function idbDelete(id) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => res();
      tx.onerror    = () => rej(tx.error);
    });
  }
  async function idbClear() {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => res();
      tx.onerror    = () => rej(tx.error);
    });
  }

  const qs  = (s) => document.querySelector(s);
  const qsa = (s) => Array.from(document.querySelectorAll(s));

  function blobToArrayBuffer(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload  = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.readAsArrayBuffer(blob);
    });
  }

  function collectDraft() {
    const budgetRows = qsa("#budget-document .budget-table tbody tr").map((row) =>
      Array.from(row.cells).map((c) => c.textContent)
    );

    const photoMeta = {};
    if (window.photoMetadataByNumber && window.photoMetadataByNumber.size) {
      window.photoMetadataByNumber.forEach((m, n) => {
        photoMeta[n] = {
          koordinat: m.koordinat || "",
          nama_desa: m.nama_desa || "",
          tanggal:   m.tanggal   || "",
          waktu:     m.waktu     || ""
        };
      });
    }

    const framesWithImage = [];
    if (Array.isArray(window.frameData)) {
      window.frameData.forEach((it, i) => {
        if (it && (it.photoBlob || it.txtLine)) framesWithImage.push(i);
      });
    }

    const sel = window.getReportSelectionState
      ? window.getReportSelectionState()
      : { month: "", year: "", village: "" };

    return {
      savedAt: new Date().toISOString(),
      month: sel.month,
      year: sel.year,
      village: sel.village,
      budgetRows,
      photoMeta,
      framesWithImage
    };
  }

  async function persistPhotosToIDB() {
    if (!Array.isArray(window.frameData)) return;
    for (let i = 0; i < window.frameData.length; i++) {
      const it = window.frameData[i];
      if (!it || (!it.photoBlob && !it.txtLine)) {
        try { await idbDelete(i + 1); } catch (e) {}
        continue;
      }
      try {
        let buf = null;
        if (it.photoBlob) buf = await blobToArrayBuffer(it.photoBlob);
        await idbPut({
          id: i + 1,
          buffer: buf,
          type: it.photoBlob?.type || "image/jpeg",
          meta: it.meta || null,
          txtLine: it.txtLine || null,
          sourceId: it.sourceId || null,
          savedAt: Date.now()
        });
      } catch (e) {
        console.error("[draft] foto " + (i + 1) + " gagal:", e);
        throw e;
      }
    }
  }

  async function saveNow() {
    try {
      const draft = collectDraft();
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      await persistPhotosToIDB();
    } catch (e) {
      console.error("[draft] simpan gagal:", e);
      throw e;
    }
  }

  function scheduleSave() {
    if (isRestoring) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveNow().catch((error) => console.error("[draft] simpan terjadwal gagal:", error));
    }, SAVE_DELAY);
  }

  function restoreFormFields(draft) {
    if (window.setReportSelectionState) {
      window.setReportSelectionState({
        month: draft.month,
        year: draft.year,
        village: draft.village
      });
    }

    if (Array.isArray(draft.budgetRows)) {
      const rows = qsa("#budget-document .budget-table tbody tr");
      draft.budgetRows.forEach((cells, i) => {
        if (!rows[i]) return;
        cells.forEach((txt, j) => { if (rows[i].cells[j]) rows[i].cells[j].textContent = txt; });
      });
    }

    if (draft.photoMeta && typeof draft.photoMeta === "object") {
      if (!window.photoMetadataByNumber) window.photoMetadataByNumber = new Map();
      Object.keys(draft.photoMeta).forEach((k) => {
        const n = Number(k), m = draft.photoMeta[k];
        if (m) window.photoMetadataByNumber.set(n, m);
      });
    }
  }

  function applyRestoredVillage(village) {
    if (!village) return false;
    if (window.setReportSelectionState) {
      window.setReportSelectionState({ village });
      return true;
    }
    return false;
  }

  function inferRestoredVillage(draft) {
    if (!draft) return "";
    if (draft.village) return draft.village;

    if (draft.photoMeta && typeof draft.photoMeta === "object") {
      const set = new Set();
      Object.values(draft.photoMeta).forEach((m) => {
        if (m && m.nama_desa) set.add(m.nama_desa);
      });
      if (set.size === 1) return [...set][0];
    }

    if (Array.isArray(draft.budgetRows)) {
      const set = new Set();
      draft.budgetRows.forEach((cells) => {
        const inferred = window.inferVillageFromNarrative?.(cells[2]);
        if (inferred) set.add(inferred);
      });
      if (set.size === 1) return [...set][0];
    }

    return "";
  }

  async function restorePhotosFromIDB() {
    let recs;
    try { recs = await idbGetAll(); } catch (e) { return; }
    if (!recs.length) return;

    if (!Array.isArray(window.frameData)) window.frameData = Array.from({ length: 9 }, () => null);
    const frames = qsa("#photo-document .photo-frame");
    const restoredVillages = new Set();

    for (const rec of recs) {
      const idx = rec.id - 1, frame = frames[idx];
      if (!frame) continue;
      const preview = frame.querySelector(".photo-preview");
      if (!preview) continue;

      let blob = null;
      if (rec.buffer) {
        blob = new Blob([rec.buffer], { type: rec.type || "image/jpeg" });
        if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
        const url = URL.createObjectURL(blob);
        preview.dataset.objectUrl = url;
        preview.src = url;
        preview.hidden = false;
        frame.classList.add("has-image");
      }

      window.frameData[idx] = {
        photoBlob: blob,
        meta: rec.meta || null,
        txtLine: rec.txtLine || null,
        sourceId: rec.sourceId || null
      };
      const village = rec.meta?.nama_desa || window.inferVillageFromNarrative?.(rec.txtLine?.narrative);
      if (village) restoredVillages.add(village);
      if (rec.txtLine && typeof window.updateBudgetRow === "function") {
        try { window.updateBudgetRow(idx, rec.txtLine); } catch (e) {}
      }
    }

    if (typeof window.sortFramesByDate === "function") {
      window.sortFramesByDate();
    }

    const villageApplied = restoredVillages.size === 1 && applyRestoredVillage([...restoredVillages][0]);
    if (!villageApplied && typeof window.refreshReportDisplay === "function") window.refreshReportDisplay();

    if (typeof window.PhotoJson !== "undefined" && window.PhotoJson.refreshAllCaptions) {
      setTimeout(() => window.PhotoJson.refreshAllCaptions(), 250);
      setTimeout(() => window.PhotoJson.refreshAllCaptions(), 800);
    }
    if (typeof window.updateStatusText === "function") { try { window.updateStatusText(); } catch (e) {} }
  }

  async function restoreDraft() {
    const raw = localStorage.getItem(DRAFT_KEY);
    let draft = null;
    if (raw) { try { draft = JSON.parse(raw); } catch (e) {} }

    isRestoring = true;
    if (draft) {
      const inferredVillage = inferRestoredVillage(draft);
      if (inferredVillage) draft.village = inferredVillage;
      restoreFormFields(draft);
    }

    await restorePhotosFromIDB();

    if (draft) {
      const finalVillage = inferRestoredVillage(draft);
      if (finalVillage) applyRestoredVillage(finalVillage);
      else if (typeof window.refreshReportDisplay === "function") window.refreshReportDisplay();
    }

    isRestoring = false;

    if (draft) {
      return true;
    }
    return false;
  }

  async function clearDraft() {
    clearTimeout(saveTimer);
    await idbClear();
    localStorage.removeItem(DRAFT_KEY);
  }

  function attachListeners() {
    qsa('#budget-document .budget-table td[contenteditable="true"]').forEach((cell) => {
      cell.addEventListener("input", scheduleSave);
      cell.addEventListener("blur",  scheduleSave);
    });

    const orig = window.handleFrameZip;
    if (typeof orig === "function" && !orig._draftWrapped) {
      window.handleFrameZip = async function (...a) {
        const r = await orig.apply(this, a);
        await saveNow();
        return r;
      };
      window.handleFrameZip._draftWrapped = true;
    }

    window.addEventListener("beforeunload", () => {
      if (!isRestoring) {
        try {
          const sel = window.getReportSelectionState ? window.getReportSelectionState() : {};
          const draft = Object.assign(collectDraft(), sel);
          localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        } catch (e) {}
      }
    });
  }

  function init() {
    setTimeout(async () => {
      attachListeners();
      await restoreDraft();
      window.dispatchEvent(new Event("lapdusingops-draft-ready"));
    }, 600);
  }

  if (document.readyState === "complete" || document.readyState === "interactive") init();
  else window.addEventListener("DOMContentLoaded", init);

  window.DraftManager = {
    save: saveNow,
    restore: restoreDraft,
    clear: clearDraft,
    get: () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch { return null; } }
  };
})();