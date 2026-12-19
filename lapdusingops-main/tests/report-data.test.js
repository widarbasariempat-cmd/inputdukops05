const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = {
  window: {},
  document: { addEventListener() {} }
};
const source = fs.readFileSync(path.join(__dirname, "..", "data", "report-data.js"), "utf8");
vm.runInNewContext(source, context);

const inferVillage = context.window.inferVillageFromNarrative;

test("infers one village from TXT narrative case-insensitively", () => {
  assert.equal(
    inferVillage("Babinsa Tegallinggah melaksanakan kegiatan di DESA tegallinggah."),
    "Tegallinggah"
  );
});

test("prefers the complete village name and declines ambiguous narratives", () => {
  assert.equal(inferVillage("Kegiatan di Kelurahan Panji Anom."), "Panji Anom");
  assert.equal(inferVillage("Kegiatan di Desa Panji dan Desa Tegallinggah."), null);
  assert.equal(inferVillage("Kegiatan tanpa nama desa."), null);
});
