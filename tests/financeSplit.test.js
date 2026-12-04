import assert from "node:assert/strict";
import test from "node:test";
import { computeFinanceSplit } from "../src/utils/financeSplit.js";

test("computeFinanceSplit ignores note records and computes minimal transfers across travelers", () => {
  const result = computeFinanceSplit([
    {
      type: "note",
      user: { name: "阿溫", avatar: "🐶" },
      amount: 9999,
      targetAmount: 2000,
    },
    {
      type: "finance",
      user: { name: "阿溫", avatar: "🐶" },
      amount: 6000,
      targetAmount: 1200,
    },
    {
      type: "finance",
      user: { name: "小明", avatar: "🐱" },
      amount: 3000,
      targetAmount: 600,
    },
    {
      type: "finance",
      user: { name: "小華", avatar: "🦊" },
      amount: 0,
      targetAmount: 0,
    },
  ]);

  assert.equal(result.totalSource, 9000);
  assert.equal(result.perPersonSource, 3000);
  assert.equal(result.participants.length, 3);
  assert.deepEqual(result.transfers, [
    {
      from: "小華",
      to: "阿溫",
      sourceAmount: 3000,
      targetAmount: 600,
    },
  ]);
});

test("computeFinanceSplit handles negative discount adjustments cleanly", () => {
  const result = computeFinanceSplit([
    {
      type: "finance",
      user: { name: "阿溫", avatar: "🐶" },
      amount: 2200,
      targetAmount: 440,
    },
    {
      type: "finance",
      user: { name: "阿溫", avatar: "🐶" },
      amount: -200,
      targetAmount: -40,
    },
    {
      type: "finance",
      user: { name: "小明", avatar: "🐱" },
      amount: 0,
      targetAmount: 0,
    },
  ]);

  assert.equal(result.totalSource, 2000);
  assert.equal(result.perPersonSource, 1000);
  assert.equal(result.transfers.length, 1);
  assert.equal(result.transfers[0].from, "小明");
  assert.equal(result.transfers[0].to, "阿溫");
  assert.equal(result.transfers[0].sourceAmount, 1000);
});

test("computeFinanceSplit excludes personal expenses from shared split and summarizes personal totals", () => {
  const result = computeFinanceSplit([
    {
      type: "finance",
      splitType: "shared",
      user: { name: "阿溫", avatar: "🐶" },
      amount: 4000,
      targetAmount: 800,
    },
    {
      type: "finance",
      splitType: "shared",
      user: { name: "小明", avatar: "🐱" },
      amount: 0,
      targetAmount: 0,
    },
    {
      type: "finance",
      splitType: "personal",
      user: { name: "小明", avatar: "🐱" },
      amount: 5000,
      targetAmount: 1000,
    },
  ]);

  assert.equal(result.totalSource, 4000);
  assert.equal(result.perPersonSource, 2000);
  assert.equal(result.transfers.length, 1);
  assert.equal(result.transfers[0].from, "小明");
  assert.equal(result.transfers[0].to, "阿溫");
  assert.equal(result.transfers[0].sourceAmount, 2000);
  assert.equal(result.personalTotalSource, 5000);
  assert.equal(result.personalByUser.length, 1);
  assert.equal(result.personalByUser[0].name, "小明");
  assert.equal(result.personalByUser[0].sourceAmount, 5000);
});
