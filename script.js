const monthNames = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];
const dayNames = [
  "Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"
];
const quarterNames = ["I", "II", "III", "IV"];

const reportTypeSelect = document.querySelector("#report-type");
const reportTypeOptions = reportTypeSelect ? {
  budget: reportTypeSelect.querySelector('option[value="budget"]'),
  photos: reportTypeSelect.querySelector('option[value="photos"]')
} : {};
const reportTypeLabels = {
  budget: "Rincian dukungan anggaran",
  photos: "Dokumentasi foto"
};
const printButton = document.querySelector("#print-button");
const photoStatus = document.querySelector("#photo-status");
const photoFrames = Array.from(document.querySelectorAll(".photo-frame"));
const reportDocument = document.querySelector("#photo-document");
const budgetDocument = document.querySelector("#budget-document");
const selectionWarningDialog = document.querySelector("#selection-warning-dialog");
const now = new Date();
const currentYear = now.getFullYear();
const signatureExtensions = ["png", "jpg", "jpeg", "webp"];

let frameData = [];
Object.defineProperty(window, "frameData", {
  configurable: true,
  get: () => frameData,
  set: (value) => { frameData = value; }
});
let currentMonthIndex = now.getMonth();
let currentYearValue = currentYear;
let currentVillage = "";

if (!window.reportData) throw new Error("Data laporan tidak ditemukan.");

const villageNames = window.reportData.villageOrder || [
  ...(window.reportData.desaList || []),
  ...(window.reportData.kelurahanList || [])
];

function initFrameInputs() {
  frameData = Array.from({ length: 9 }, () => null);
  photoFrames.forEach((frame, index) => {
    const number = index + 1;
    frame.innerHTML = "";

    const preview = document.createElement("img");
    preview.className = "photo-preview";
    preview.alt = `Foto kegiatan ${number}`;
    preview.hidden = true;
    frame.append(preview);

    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".zip,application/zip";
    input.id = `zip-input-${number}`;
    input.className = "zip-input";
    input.setAttribute("aria-label", `Pilih ZIP kegiatan ${number}`);

    const label = document.createElement("label");
    label.htmlFor = input.id;
    label.className = "zip-label";
    label.innerHTML = `<div class="zip-icon">📁</div><div>Unggah ZIP</div><div style="font-size:9pt;opacity:.7">Foto ${number}</div>`;

    const changeBtn = document.createElement("label");
    changeBtn.htmlFor = input.id;
    changeBtn.className = "zip-change";
    changeBtn.textContent = "Ganti ZIP";

    frame.append(label, changeBtn, input);

    input.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleFrameZip(index, file);
      input.value = "";
    });
  });
}

/* ============================================================
 * PARSING TANGGAL & FORMAT HARI INDONESIA
 * ============================================================ */
function formatIndoDateWithDay(dateObj) {
  if (!(dateObj instanceof Date) || isNaN(dateObj)) return "";
  const day = dayNames[dateObj.getDay()];
  const dd = String(dateObj.getDate()).padStart(2, "0");
  const mm = monthNames[dateObj.getMonth()];
  const yyyy = dateObj.getFullYear();
  return `${day}, ${dd} ${mm} ${yyyy}`;
}

function parseDateFlexible(value) {
  if (!value) return null;
  let text = String(value).trim();
  text = text.replace(/^(Minggu|Senin|Selasa|Rabu|Kamis|Jumat|Sabtu)\s*,?\s*/i, "");

  const named = text.match(/^(\d{1,2})\s+([\p{L}]+)\s+(\d{4})$/u);
  if (named) {
    const monthIndex = monthNames.findIndex((mo) =>
      mo.toLocaleLowerCase("id-ID") === named[2].toLocaleLowerCase("id-ID")
    );
    if (monthIndex >= 0) {
      const day = Number(named[1]);
      const year = Number(named[3]);
      const d = new Date(year, monthIndex, day);
      if (d.getFullYear() === year && d.getMonth() === monthIndex && d.getDate() === day) return d;
    }
  }

  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (!isNaN(d)) return d;
  }

  const local = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (local) {
    const d = new Date(Number(local[3]), Number(local[2]) - 1, Number(local[1]));
    if (!isNaN(d)) return d;
  }

  return null;
}

function getFrameDate(frameItem) {
  if (!frameItem) return null;
  if (frameItem.txtLine && frameItem.txtLine.date) {
    const d = parseDateFlexible(frameItem.txtLine.date);
    if (d) return d;
  }
  if (frameItem.meta && frameItem.meta.tanggal) {
    const d = parseDateFlexible(frameItem.meta.tanggal);
    if (d) return d;
  }
  return null;
}

/* ============================================================
 * URUTKAN SEMUA FRAME BERDASARKAN TANGGAL (TERMUDA DULUAN)
 * ============================================================ */
function sortFramesByDate() {
  if (!Array.isArray(frameData)) return;

  const indexed = frameData
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item && (item.photoBlob || item.txtLine));

  if (!indexed.length) return;

  indexed.sort((a, b) => {
    const da = getFrameDate(a.item);
    const db = getFrameDate(b.item);
    if (da && db) return da.getTime() - db.getTime();
    if (da && !db) return -1;
    if (!da && db) return 1;
    return a.idx - b.idx;
  });

  const newFrameData = Array.from({ length: 9 }, () => null);
  indexed.forEach(({ item }, newIdx) => {
    if (newIdx < 9) newFrameData[newIdx] = item;
  });
  frameData = newFrameData;

  if (window.photoMetadataByNumber) {
    const newMeta = new Map();
    frameData.forEach((item, idx) => {
      if (item && item.meta) newMeta.set(idx + 1, item.meta);
    });
    window.photoMetadataByNumber = newMeta;
  }

  renderAllFramesToDOM();
}

/* ============================================================
 * RENDER ULANG SEMUA FRAME KE DOM (LAMPIRAN A & B)
 * ============================================================ */
function renderAllFramesToDOM() {
  const allBudgetRows = Array.from(budgetDocument.querySelectorAll(".budget-table tbody tr"));

  frameData.forEach((item, index) => {
    const frame = photoFrames[index];
    const preview = frame ? frame.querySelector(".photo-preview") : null;
    const budgetRow = allBudgetRows[index];

    if (!item || (!item.photoBlob && !item.txtLine)) {
      if (preview) {
        if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
        preview.removeAttribute("src");
        preview.hidden = true;
        preview.dataset.objectUrl = "";
      }
      if (frame) frame.classList.remove("has-image");
      if (budgetRow) {
        budgetRow.cells[1].textContent = "";
        budgetRow.cells[2].textContent = "";
      }
      return;
    }

    if (item.photoBlob && preview) {
      if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
      const url = URL.createObjectURL(item.photoBlob);
      preview.dataset.objectUrl = url;
      preview.src = url;
      preview.hidden = false;
      if (frame) frame.classList.add("has-image");
    } else if (!item.photoBlob && frame) {
      frame.classList.remove("has-image");
    }

    if (budgetRow) {
      let dateDisplay = item.txtLine?.date || item.meta?.tanggal || "";
      const parsed = getFrameDate(item);
      if (parsed) dateDisplay = formatIndoDateWithDay(parsed);
      budgetRow.cells[1].textContent = dateDisplay;
      budgetRow.cells[2].textContent = item.txtLine?.narrative || "";
    }
  });

  if (typeof window.PhotoJson !== "undefined" && window.PhotoJson.refreshAllCaptions) {
    setTimeout(() => window.PhotoJson.refreshAllCaptions(), 100);
    setTimeout(() => window.PhotoJson.refreshAllCaptions(), 400);
  }

  updateStatusText();
}

/* ============================================================
 * AUTO HITAM-PUTIH HANYA TANDA TANGAN
 * STEMPEL TETAP BERWARNA ASLI
 * ============================================================ */
function convertSignatureToBlackWhite(image) {
  if (!image || image.hidden || !image.complete || !image.naturalWidth) return;
  if (image.classList.contains("stamp-image")) return;

  const w = image.naturalWidth;
  const h = image.naturalHeight;
  if (!w || !h) return;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  ctx.drawImage(image, 0, 0, w, h);
  let imgData;
  try {
    imgData = ctx.getImageData(0, 0, w, h);
  } catch (e) {
    return;
  }

  const data = imgData.data;

  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 15) continue;
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += lum;
    count++;
  }
  if (!count) return;
  const avgLum = sum / count;

  const threshold = Math.max(80, Math.min(205, avgLum - 15));

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 15) {
      data[i + 3] = 0;
      continue;
    }
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (lum <= threshold) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = Math.min(255, Math.max(180, a));
    } else {
      data[i + 3] = 0;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const dataUrl = canvas.toDataURL("image/png");
  image.dataset.bwApplied = "1";
  image.onload = null;
  image.onerror = null;
  image.src = dataUrl;
}

function applyBlackWhiteToSignatures(root = document) {
  root.querySelectorAll(".signature-image").forEach((img) => {
    if (img.classList.contains("stamp-image")) return;
    if (img.dataset.bwApplied === "1") return;
    if (img.hidden || !img.getAttribute("src")) return;

    if (img.complete && img.naturalWidth > 0) {
      convertSignatureToBlackWhite(img);
    } else {
      img.addEventListener("load", () => convertSignatureToBlackWhite(img), { once: true });
    }
  });
}

/* ============================================================
 * HANDLE ZIP PER FRAME — GAMBAR + JSON (TANPA TXT)
 * Babinsa diambil dari data/report-data.js berdasarkan desa
 * ============================================================ */
async function handleFrameZip(frameIndex, zipFile) {
  const number = frameIndex + 1;
  const frame = photoFrames[frameIndex];
  const preview = frame.querySelector(".photo-preview");

  try {
    const archive = await window.ZipImageReader.readReportArchive(zipFile);

    const images = [...(archive.images || [])].sort((a, b) =>
      a.path.localeCompare(b.path, "id", { numeric: true, sensitivity: "base" })
    );
    const firstImage = images[0];

    let meta = null;
    for (const j of (archive.json || [])) {
      try {
        const clean = String(j.text || "").replace(/^\uFEFF/, "");
        const parsed = JSON.parse(clean);
        if (Array.isArray(parsed) && parsed.length) {
          const r = parsed[0];
          meta = {
            koordinat: String(r.koordinat || "").trim(),
            nama_desa: String(r.nama_desa || r.desa || r.village || "").trim(),
            tanggal:   String(r.tanggal || "").trim(),
            waktu:     String(r.waktu || "").trim()
          };
          break;
        }
      } catch {}
    }

    // File .txt di dalam ZIP tidak dibaca untuk uraian.

    if (!firstImage) {
      alert(`ZIP foto ${number} tidak memiliki gambar.`);
      return;
    }

    const existingTxtLine = frameData[frameIndex]?.txtLine || null;
    frameData[frameIndex] = { photoBlob: firstImage.blob, meta, txtLine: existingTxtLine };

    if (meta) applyMetaToFilters(meta);

    sortFramesByDate();
    updateStatusText();
  } catch (err) {
    alert(`ZIP foto ${number} gagal dibaca: ${err.message}`);
  }
}

async function importDukopsReport(report) {
  if (!report || typeof report.id !== "string" || !(report.blob instanceof Blob)) {
    throw new Error("Data sinkronisasi DUKOPS tidak valid.");
  }
  if (frameData.some((item) => item?.sourceId === report.id)) {
    await window.DraftManager.save();
    return { duplicate: true };
  }

  const archive = await window.ZipImageReader.readReportArchive(report.blob);
  const image = [...(archive.images || [])].sort((a, b) =>
    a.path.localeCompare(b.path, "id", { numeric: true, sensitivity: "base" })
  )[0];
  if (!image) throw new Error("Arsip DUKOPS tidak berisi foto.");

  let meta = null;
  for (const entry of archive.json || []) {
    try {
      const parsed = JSON.parse(String(entry.text || "").replace(/^\uFEFF/, ""));
      if (Array.isArray(parsed) && parsed.length) {
        const row = parsed[0];
        meta = {
          koordinat: String(row.koordinat || "").trim(),
          nama_desa: String(row.nama_desa || row.desa || row.village || "").trim(),
          tanggal: String(row.tanggal || "").trim(),
          waktu: String(row.waktu || "").trim()
        };
        break;
      }
    } catch (error) {
      console.warn("Metadata JSON laporan DUKOPS tidak dapat dibaca:", error);
    }
  }

  const textItems = (archive.texts || []).flatMap((entry) => parseTxtToItems(entry.text));
  if (textItems.length !== 1) {
    throw new Error("Arsip DUKOPS harus berisi tepat satu tanggal dan narasi.");
  }
  const txtLine = { date: textItems[0].date, narrative: textItems[0].narrative };
  const parsedDate = textItems[0].parsedDate || parseDateFlexible(meta?.tanggal);
  if (!parsedDate) throw new Error("Tanggal laporan DUKOPS tidak valid.");

  const village = normalizeVillageName(meta?.nama_desa || inferVillageFromNarrative(txtLine.narrative));
  if (!village) throw new Error("Nama desa tidak ditemukan pada laporan DUKOPS.");

  const occupied = frameData.filter((item) => item && (item.photoBlob || item.txtLine));
  if (occupied.length >= 9) throw new Error("Semua 9 slot sudah terisi. Simpan atau kosongkan draf sebelum menambah laporan.");
  for (const item of occupied) {
    const itemDate = getFrameDate(item);
    const itemVillage = normalizeVillageName(item.meta?.nama_desa || inferVillageFromNarrative(item.txtLine?.narrative));
    if (itemDate && (itemDate.getFullYear() !== parsedDate.getFullYear() || itemDate.getMonth() !== parsedDate.getMonth())) {
      throw new Error("Laporan harus berada pada bulan yang sama. Cetak atau kosongkan draf bulan sebelumnya terlebih dahulu.");
    }
    if (itemVillage && itemVillage !== village) {
      throw new Error("Satu dokumen hanya dapat memuat laporan dari satu desa/kelurahan.");
    }
  }

  const emptyIndex = frameData.findIndex((item) => !item || (!item.photoBlob && !item.txtLine));
  if (emptyIndex < 0) throw new Error("Tidak ada slot dokumentasi yang tersedia.");
  frameData[emptyIndex] = { photoBlob: image.blob, meta, txtLine, sourceId: report.id };
  if (meta) applyMetaToFilters(meta);
  else {
    currentMonthIndex = parsedDate.getMonth();
    currentYearValue = parsedDate.getFullYear();
    applyVillageToReport(village);
    updateReportPeriod();
  }
  sortFramesByDate();
  await window.DraftManager.save();
  return { duplicate: false };
}

window.importDukopsReport = importDukopsReport;

window.addEventListener("message", async (event) => {
  if (event.source !== window.parent || event.origin !== window.location.origin) return;
  if (event.data?.type !== "DUKOPS_REPORT_SYNC_IMPORT") return;

  const reply = (result) => window.parent.postMessage({
    type: "DUKOPS_REPORT_SYNC_ACK",
    id: event.data.id,
    ...result
  }, window.location.origin === "null" ? "*" : window.location.origin);

  try {
    const result = await importDukopsReport(event.data.report);
    reply({ ok: true, duplicate: result.duplicate });
  } catch (error) {
    console.error("Sinkronisasi laporan DUKOPS gagal:", error);
    reply({ ok: false, error: error.message });
  }
});

let reportDraftReadyForSync = false;

function announceReportSyncReady() {
  if (window.parent === window || !reportDraftReadyForSync) return;
  window.parent.postMessage(
    { type: "DUKOPS_REPORT_SYNC_READY" },
    window.location.origin === "null" ? "*" : window.location.origin
  );
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || event.origin !== window.location.origin) return;
  if (event.data?.type === "DUKOPS_REPORT_SYNC_PING") announceReportSyncReady();
});

window.addEventListener("lapdusingops-draft-ready", () => {
  reportDraftReadyForSync = true;
  announceReportSyncReady();
});

/* ============================================================
 * HANDLE UPLOAD 1 FILE TXT → MASUK KE URAIAN KEGIATAN
 * ============================================================ */
function parseTxtToItems(text) {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const rawLines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];

  rawLines.forEach((line) => {
    let datePart = "";
    let narrativePart = "";

    if (line.includes("\t")) {
      const parts = line.split("\t");
      datePart = parts[0].trim();
      narrativePart = parts.slice(1).join("\t").trim();
    } else {
      const m = line.match(/^((?:Minggu|Senin|Selasa|Rabu|Kamis|Jumat|Sabtu)?,?\s*\d{1,2}\s+[\p{L}]+\s+\d{4})\s+(.+)$/u);
      if (m) {
        datePart = m[1].trim();
        narrativePart = m[2].trim();
      } else {
        narrativePart = line;
      }
    }

    if (!datePart && !narrativePart) return;
    const parsedDate = parseDateFlexible(datePart);
    if (!parsedDate && !narrativePart) return;

    items.push({
      dateRaw: datePart,
      date: parsedDate ? formatIndoDateWithDay(parsedDate) : datePart,
      parsedDate,
      narrative: narrativePart
    });
  });

  items.sort((a, b) => {
    if (a.parsedDate && b.parsedDate) return a.parsedDate.getTime() - b.parsedDate.getTime();
    if (a.parsedDate && !b.parsedDate) return -1;
    if (!a.parsedDate && b.parsedDate) return 1;
    return 0;
  });

  return items.slice(0, 9);
}

async function handleTxtFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const items = parseTxtToItems(text);

    if (!items.length) {
      alert("File TXT kosong atau format tidak dikenali.");
      return;
    }

    const existingPhotos = Array.isArray(frameData)
      ? frameData.map((it) => (it && it.photoBlob ? it.photoBlob : null))
      : Array.from({ length: 9 }, () => null);

    const existingMetas = Array.isArray(frameData)
      ? frameData.map((it) => (it && it.meta ? it.meta : null))
      : Array.from({ length: 9 }, () => null);

    const newFrameData = Array.from({ length: 9 }, () => null);
    items.forEach((it, idx) => {
      newFrameData[idx] = {
        photoBlob: existingPhotos[idx] || null,
        meta: existingMetas[idx] || null,
        txtLine: { date: it.date, narrative: it.narrative }
      };
    });

    for (let i = items.length; i < 9; i++) {
      if (existingPhotos[i]) {
        newFrameData[i] = {
          photoBlob: existingPhotos[i],
          meta: existingMetas[i] || null,
          txtLine: null
        };
      }
    }

    frameData = newFrameData;
    sortFramesByDate();
    updateStatusText();

    const first = items.find((it) => it.parsedDate) || items[0];
    if (first?.parsedDate) {
      currentMonthIndex = first.parsedDate.getMonth();
      currentYearValue = first.parsedDate.getFullYear();
      updateReportPeriod();
    }

    const inferredVillage =
      items.map((it) => inferVillageFromNarrative(it.narrative)).find(Boolean) ||
      inferVillageFromNarrative(first?.narrative || "");
    if (inferredVillage) applyVillageToReport(inferredVillage);

    try { window.DraftManager?.save?.(); } catch (e) {}
  } catch (err) {
    alert("Gagal membaca file TXT: " + err.message);
  }
}

function updateBudgetRow(frameIndex, txtLine) {
  const allRows = Array.from(budgetDocument.querySelectorAll(".budget-table tbody tr"));
  const row = allRows[frameIndex];
  if (!row) return;
  const parsed = parseDateFlexible(txtLine?.date);
  row.cells[1].textContent = parsed ? formatIndoDateWithDay(parsed) : (txtLine?.date || "");
  row.cells[2].textContent = txtLine?.narrative || "";
}

function normalizeVillageName(name) {
  if (!name) return "";
  const trimmed = String(name).trim();
  const known = villageNames.find((v) =>
    v.toLocaleLowerCase("id-ID") === trimmed.toLocaleLowerCase("id-ID")
  );
  return known || trimmed;
}

function applyVillageToReport(villageName) {
  const normalized = normalizeVillageName(villageName);
  if (!normalized) return;
  currentVillage = normalized;
  if (typeof window.applyVillage === "function") window.applyVillage(currentVillage);
  updateBabinsa();
}

function applyMetaToFilters(meta) {
  if (meta.tanggal) {
    const parsed = parseDateFlexible(meta.tanggal);
    if (parsed) {
      currentMonthIndex = parsed.getMonth();
      currentYearValue = parsed.getFullYear();
    }
  }

  if (meta.nama_desa) {
    applyVillageToReport(meta.nama_desa);
  }

  updateReportPeriod();
  if (currentVillage && typeof window.applyVillage === "function") {
    window.applyVillage(currentVillage);
  }
}

function inferVillageFromNarrative(narrative) {
  if (!narrative) return null;
  const text = String(narrative);

  const match = text.match(/(?:Desa|Kelurahan)\s+([A-Za-z\s]+?)(?:\s*[,.]|\s+kecamatan|\s+kec\.|\s*$)/i);
  if (match) return normalizeVillageName(match[1]);

  const match2 = text.match(/(?:di|ke|dari)\s+(?:Desa|Kelurahan)\s+([A-Za-z\s]+?)(?:\s*[,.]|\s+kecamatan|\s+kec\.|\s*$)/i);
  if (match2) return normalizeVillageName(match2[1]);

  const match3 = text.match(/^Babinsa\s+([A-Za-z\s]+?)(?:\s+(?:rapat|komsos|pam|undangan|melaksanakan|menghadiri|ikut|hadir)\b|$)/i);
  if (match3) {
    const candidate = normalizeVillageName(match3[1]);
    if (villageNames.some(v => v.toLocaleLowerCase("id-ID") === candidate.toLocaleLowerCase("id-ID"))) {
      return candidate;
    }
  }

  return null;
}

function updateStatusText() {
  const filled = frameData.filter((s) => s && s.photoBlob).length;
  if (photoStatus) photoStatus.textContent = `${filled}/9 foto terisi`;
  updateReportTypeLabel("photos", filled, "foto");
}

function updateReportTypeLabel(type, successCount, resultName) {
  if (!reportTypeOptions[type]) return;
  const resultLabel = `${reportTypeLabels[type]} (${successCount} ${resultName} berhasil)`;
  reportTypeOptions[type].textContent = resultLabel;
}

function fitDocumentToViewport() {
  const bodyStyle = getComputedStyle(document.body);
  const horizontalPadding = Number.parseFloat(bodyStyle.paddingLeft) + Number.parseFloat(bodyStyle.paddingRight);
  const availableWidth = Math.max(1, window.innerWidth - horizontalPadding);
  const pageWidth = 297 * 96 / 25.4;
  const zoom = String(Math.min(1, availableWidth / pageWidth));
  document.querySelectorAll(".report-canvas").forEach((canvas) => { canvas.style.zoom = zoom; });
}
window.addEventListener("resize", fitDocumentToViewport);
fitDocumentToViewport();

function updateReportPeriod() {
  const monthIndex = Number(currentMonthIndex);
  const year = Number(currentYearValue);
  const month = monthNames[monthIndex] || monthNames[now.getMonth()];
  const quarter = quarterNames[Math.floor(monthIndex / 3)] || "I";
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  document.querySelector("#attachment-period").textContent = `Bulan ${month} Triwulan ${quarter} TA ${year}`;
  document.querySelector("#title-period").textContent = `${month.toUpperCase()} TRIWULAN ${quarter} TA ${year}`;
  document.querySelector("#signature-date").textContent = `${lastDay} ${month} ${year}`;
  document.querySelectorAll(".budget-attachment-period").forEach((el) => { el.textContent = `${month} Triwulan ${quarter} TA ${year}`; });
  document.querySelectorAll(".budget-title-period").forEach((el) => { el.textContent = `${month.toUpperCase()} TRIWULAN ${quarter} TA ${year}`; });
  document.querySelectorAll(".signature-date").forEach((el) => { el.textContent = `${lastDay} ${month} ${year}`; });
}

function updateVillageLabels(village) {
  document.querySelectorAll(".signature-village").forEach((el) => { el.textContent = village || ""; });
}

function setImageFromCandidates(image, candidates) {
  image.hidden = true;
  image.removeAttribute("src");
  image.dataset.bwApplied = "";
  const className = image.classList.contains("stamp-image") ? "has-stamp-image" : "has-signature-image";
  image.parentElement.classList.remove(className);
  let i = 0;
  const next = () => {
    if (i >= candidates.length) return;
    const candidateUrl = candidates[i++];
    const probe = new Image();
    probe.onload = () => {
      image.src = candidateUrl;
      image.hidden = false;
      image.parentElement.classList.add(className);
      if (image.classList.contains("stamp-image")) return;
      if (image.complete && image.naturalWidth > 0) {
        convertSignatureToBlackWhite(image);
      } else {
        image.addEventListener("load", () => convertSignatureToBlackWhite(image), { once: true });
      }
    };
    probe.onerror = () => next();
    probe.src = candidateUrl;
  };
  next();
}

function imagePaths(folder, names) {
  const encodedFolder = folder.split("/").map(encodeURIComponent).join("/");
  return names.flatMap((name) => signatureExtensions.map((ext) => {
    const encodedName = name.split("/").map(encodeURIComponent);
    encodedName[encodedName.length - 1] += `.${ext}`;
    return `${encodedFolder}/${encodedName.join("/")}`;
  }));
}

/* ============================================================
 * BABINSA DIAMBIL DARI data/report-data.js
 * ============================================================ */
function updateBabinsa() {
  const village = currentVillage;
  const babinsa = (window.reportData.babinsaByVillage || {})[village] || { name: "", rank: "", nrp: "" };

  updateVillageLabels(village);
  document.querySelectorAll(".babinsa-name").forEach((el) => { el.textContent = babinsa.name; });
  document.querySelectorAll(".babinsa-rank").forEach((el) => { el.textContent = babinsa.rank; });
  document.querySelectorAll(".babinsa-nrp").forEach((el) => { el.textContent = babinsa.nrp; });

  const candidateNames = [];
  if (babinsa.nrp) candidateNames.push(babinsa.nrp);
  if (babinsa.name) {
    candidateNames.push(babinsa.name);
    candidateNames.push(`tanda tangan ${babinsa.name}`);
    candidateNames.push(babinsa.name.replace(/\s+/g, "_"));
    candidateNames.push(babinsa.name.replace(/\s+/g, ""));
  }
  if (babinsa.nrp) {
    candidateNames.push(`tanda tangan ${babinsa.nrp}`);
  }

  const candidates = candidateNames.length > 0 ? [
    ...imagePaths("data/babinsa", candidateNames),
    ...imagePaths("data/tanda tangan/Babinsa", candidateNames),
    ...imagePaths(`data/tanda tangan/${village}`, candidateNames),
    ...imagePaths("data/tanda tangan", candidateNames.map(n => `${village}/${n}`)),
    ...imagePaths("data/tanda tangan", candidateNames)
  ] : [];

  document.querySelectorAll(".babinsa-signature-space").forEach((space) => {
    let sig = space.querySelector(".signature-image");
    if (!sig) {
      sig = document.createElement("img");
      sig.className = "signature-image";
      sig.hidden = true;
      space.append(sig);
    }
    sig.alt = `Tanda tangan ${babinsa.name || "Babinsa"}`;
    setImageFromCandidates(sig, candidates);
  });
}

function createBudgetRow(number) {
  const row = document.createElement("tr");
  const values = [
    { text: `${number}.`, editable: false },
    { text: "", editable: true },
    { text: "", editable: true },
    { text: "Rp. 100.000,-", editable: true },
    { text: "Kegiatan berjalan dengan tertib, aman dan lancar.", editable: true }
  ];
  values.forEach(({ text, editable }) => {
    const cell = document.createElement("td");
    cell.textContent = text;
    if (editable) { cell.contentEditable = "true"; cell.spellcheck = false; }
    row.append(cell);
  });
  return row;
}
for (let number = 1; number <= 9; number++) {
  const target = number <= 5 ? document.querySelector("#budget-rows-first") : document.querySelector("#budget-rows-second");
  target.append(createBudgetRow(number));
}

initFrameInputs();

/* ============================================================
 * TOMBOL UNGGAH TXT (KHUSUS URAIAN)
 * ============================================================ */
const uploadTxtButton = document.getElementById("upload-txt-button");
const txtFileInput = document.getElementById("txt-file-input");
const clearDraftButton = document.getElementById("clear-draft-button");

if (uploadTxtButton && txtFileInput) {
  uploadTxtButton.addEventListener("click", () => txtFileInput.click());
  txtFileInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) await handleTxtFile(file);
    e.target.value = "";
  });
}

if (clearDraftButton) {
  clearDraftButton.addEventListener("click", async () => {
    const confirmed = window.confirm("Hapus semua foto, narasi, dan rincian draf ini? Cetak atau simpan dokumen terlebih dahulu jika masih diperlukan.");
    if (!confirmed) return;

    try {
      await window.DraftManager.clear();
      frameData = Array.from({ length: 9 }, () => null);
      window.photoMetadataByNumber?.clear();
      currentVillage = "";
      currentMonthIndex = now.getMonth();
      currentYearValue = currentYear;
      const rows = Array.from(budgetDocument.querySelectorAll(".budget-table tbody tr"));
      rows.forEach((row, index) => {
        row.cells[0].textContent = `${index + 1}.`;
        row.cells[1].textContent = "";
        row.cells[2].textContent = "";
        row.cells[3].textContent = "Rp. 100.000,-";
        row.cells[4].textContent = "Kegiatan berjalan dengan tertib, aman dan lancar.";
      });
      updateReportPeriod();
      updateBabinsa();
      renderAllFramesToDOM();
      if (window.parent !== window) {
        window.parent.postMessage(
          { type: "DUKOPS_REPORT_SYNC_READY" },
          window.location.origin === "null" ? "*" : window.location.origin
        );
      }
    } catch (error) {
      console.error("Gagal memulai draf dokumentasi baru:", error);
      alert(`Draf tidak dapat dibersihkan: ${error.message}`);
    }
  });
}

const danramilPaths = [
  ...imagePaths("data/danramil", ["3910357550170", "Koramil/3910357550170"]),
  ...imagePaths("data/tanda tangan", ["3910357550170", "Koramil/3910357550170"])
];

setImageFromCandidates(document.querySelector("#unit-stamp-image"), ["data/stempel/stempel.png"]);
setImageFromCandidates(document.querySelector("#budget-unit-stamp-image"), ["data/stempel/stempel.png"]);
setImageFromCandidates(document.querySelector("#commander-signature-image"), danramilPaths);
setImageFromCandidates(document.querySelector("#budget-commander-signature-image"), danramilPaths);

/* ============================================================
 * DOWNLOAD SELURUH URAIAN KEGIATAN (LAMPIRAN A) DALAM 1 FILE TXT
 * ============================================================ */
function downloadAllUraianTxt() {
  const allRows = Array.from(budgetDocument.querySelectorAll(".budget-table tbody tr"));
  const lines = [];

  allRows.forEach((row) => {
    const dateText = row.cells[1]?.textContent?.trim() || "";
    const narrativeText = row.cells[2]?.textContent?.trim() || "";
    if (!dateText && !narrativeText) return;
    lines.push(`${dateText}\t${narrativeText}`);
  });

  if (!lines.length) {
    return false;
  }

  const content = lines.join("\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const safeVillage = (currentVillage || "desa").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-");
  const monthLabel = (monthNames[Number(currentMonthIndex)] || "").toLocaleLowerCase("id-ID");
  const filename = `Uraian Kegiatan - ${safeVillage} - ${monthLabel} ${currentYearValue}.txt`;

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

let originalDocumentTitle = document.title;
if (printButton) {
  printButton.addEventListener("click", () => {
    applyBlackWhiteToSignatures(document);

    const txtSaved = downloadAllUraianTxt();

    const proceedPrint = () => {
      const safeVillageName = (currentVillage || "desa").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-");
      const villageCode =
        window.KODE_DESA?.[currentVillage]?.B ||
        (window.reportData.villageCodeByVillage || {})[currentVillage] ||
        "B";
      const monthName = monthNames[Number(currentMonthIndex)] ||
        monthNames[now.getMonth()];
      originalDocumentTitle = document.title;
      document.title =
        `${villageCode}-${safeVillageName}_${monthName}_${currentYearValue}`.trim();
      document.body.classList.remove("printing-a", "printing-b", "printing-both");
      document.body.classList.add("printing-both");
      document.body.insertBefore(budgetDocument, reportDocument);
      window.print();
    };

    if (txtSaved) {
      setTimeout(proceedPrint, 400);
    } else {
      proceedPrint();
    }
  });
}

window.addEventListener("afterprint", () => {
  document.title = originalDocumentTitle;
  document.body.classList.remove("printing-a", "printing-b", "printing-both");
  document.body.insertBefore(reportDocument, budgetDocument);
});

window.refreshReportDisplay = function () {
  updateReportPeriod();
  updateBabinsa();
  if (currentVillage && typeof window.applyVillage === "function") window.applyVillage(currentVillage);
};

window.getReportSelectionState = function () {
  return { month: String(currentMonthIndex), year: String(currentYearValue), village: currentVillage || "" };
};

window.setReportSelectionState = function (state) {
  if (!state) return;
  if (state.month !== "" && state.month != null) currentMonthIndex = Number(state.month);
  if (state.year !== "" && state.year != null) currentYearValue = Number(state.year);
  if (state.village) {
    currentVillage = normalizeVillageName(state.village);
    if (typeof window.applyVillage === "function") window.applyVillage(currentVillage);
  }
  window.refreshReportDisplay();
};

window.inferVillageFromNarrative = inferVillageFromNarrative;
window.sortFramesByDate = sortFramesByDate;
window.renderAllFramesToDOM = renderAllFramesToDOM;
window.applyBlackWhiteToSignatures = applyBlackWhiteToSignatures;
window.handleTxtFile = handleTxtFile;

updateReportPeriod();
updateBabinsa();
applyBlackWhiteToSignatures(document);