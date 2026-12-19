const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = { window: {} };
const source = fs.readFileSync(path.join(__dirname, "..", "zip-reader.js"), "utf8");
vm.runInNewContext(source, context);

const parseReportDate = context.window.ZipImageReader.parseReportDate;
const dateFromReportArchive = context.window.ZipImageReader.dateFromReportArchive;

test("parses Indonesian report dates", () => {
  const date = parseReportDate("05 November 2026");
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 10);
  assert.equal(date.getDate(), 5);
});

test("parses ISO and Indonesian numeric dates", () => {
  assert.equal(parseReportDate("2026-11-05").getMonth(), 10);
  assert.equal(parseReportDate("05/11/2026").getMonth(), 10);
});

test("rejects invalid or ambiguous unsupported date values", () => {
  assert.equal(parseReportDate("31 Februari 2026"), null);
  assert.equal(parseReportDate("2026-02-30"), null);
  assert.equal(parseReportDate("November 5, 2026"), null);
});

test("resolves ZIP dates from metadata, then text, then dated photo names", () => {
  const fromMetadata = dateFromReportArchive("2026-11-05", "01/12/2026", [
    { name: "2027-01-03.jpg" }
  ]);
  const fromText = dateFromReportArchive("", "01/12/2026", [
    { name: "2027-01-03.jpg" }
  ]);
  const fromPhoto = dateFromReportArchive("", "", [
    { name: "IMG_20270103.jpg" }
  ]);

  assert.equal(fromMetadata.getMonth(), 10);
  assert.equal(fromText.getMonth(), 11);
  assert.equal(fromPhoto.getMonth(), 0);
});
