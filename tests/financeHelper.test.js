import assert from "node:assert/strict";
import test from "node:test";
import { normalizeReceiptAnalysis } from "../src/utils/receiptHelpers.js";
import { parseDataUrl } from "../src/utils/imageUtils.js";

test("parseDataUrl extracts mimeType and base64 payload accurately", () => {
  const png = parseDataUrl("data:image/png;base64,iVBORw0KGgo=");
  assert.equal(png.mimeType, "image/png");
  assert.equal(png.base64, "iVBORw0KGgo=");

  const fallback = parseDataUrl("rawbase64");
  assert.equal(fallback.mimeType, "image/jpeg");
  assert.equal(fallback.base64, "rawbase64");
});

test("normalizeReceiptAnalysis prefixes store, parses date, and reconciles tax/discount differences", () => {
  const taxResult = normalizeReceiptAnalysis(
    {
      date: "2026-12-03",
      store: "藥妝店",
      total: 1100,
      items: [
        { name: "胃藥", amount: 600 },
        { name: "藥妝店 - 護手霜", amount: 400 },
      ],
    },
    { fallbackDate: "2026/12/4" },
  );

  assert.equal(taxResult.receiptDate, "2026/12/3");
  assert.equal(taxResult.items.length, 3);
  assert.equal(taxResult.items[0].name, "藥妝店 - 胃藥");
  assert.equal(taxResult.items[1].name, "藥妝店 - 護手霜");
  assert.equal(taxResult.items[2].name, "藥妝店 - 消費稅／附加費");
  assert.equal(taxResult.items[2].amount, 100);

  const discountResult = normalizeReceiptAnalysis(
    {
      date: "invalid-date",
      store: "Loft",
      total: 1800,
      items: [{ name: "手帳", amount: 2000 }],
    },
    { fallbackDate: "2026/12/4" },
  );

  assert.equal(discountResult.receiptDate, "2026/12/4");
  assert.equal(discountResult.items.length, 2);
  assert.equal(discountResult.items[1].name, "Loft - 折扣／免稅折抵");
  assert.equal(discountResult.items[1].amount, -200);

  const exactResult = normalizeReceiptAnalysis(
    {
      date: "2026/12/01",
      store: "",
      total: 500,
      items: [{ name: "咖啡", amount: 500 }],
    },
    { fallbackDate: "2026/12/4" },
  );

  assert.equal(exactResult.receiptDate, "2026/12/1");
  assert.equal(exactResult.items.length, 1);
  assert.equal(exactResult.hasAdjustment, false);
});
