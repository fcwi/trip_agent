import assert from "node:assert/strict";
import test from "node:test";
import {
  enqueuePendingDelete,
  mergeFinanceRecords,
  removePendingDelete,
} from "../src/utils/financeSync.js";

test("preserves unsynced local records while accepting cloud updates", () => {
  const result = mergeFinanceRecords({
    cloudRecords: [
      { id: 1, content: "cloud update", timestamp: "2026-01-01T01:00:00Z" },
      { id: 2, content: "cloud only", timestamp: "2026-01-01T02:00:00Z" },
    ],
    localRecords: [
      {
        id: "1",
        content: "local edit",
        synced: false,
        timestamp: "2026-01-01T01:00:00Z",
      },
      {
        id: 3,
        content: "offline add",
        synced: false,
        timestamp: "2026-01-01T03:00:00Z",
      },
    ],
  });

  assert.deepEqual(
    result.map(({ id, content, synced }) => ({ id, content, synced })),
    [
      { id: "1", content: "local edit", synced: false },
      { id: "2", content: "cloud only", synced: true },
      { id: "3", content: "offline add", synced: false },
    ],
  );
});

test("does not restore records with pending cloud deletes", () => {
  const result = mergeFinanceRecords({
    cloudRecords: [{ id: "7", content: "still in cloud" }],
    localRecords: [],
    pendingDeletes: [{ id: 7, type: "finance" }],
  });

  assert.deepEqual(result, []);
});

test("deduplicates and removes pending deletes by normalized id", () => {
  const queued = enqueuePendingDelete([{ id: "8", type: "note" }], {
    id: 8,
    type: "finance",
  });
  assert.deepEqual(queued, [{ id: "8", type: "finance" }]);
  assert.deepEqual(removePendingDelete(queued, 8), []);
});

test("offline amounts without an exchange rate are not presented as a zero conversion", async () => {
  const { hasRecordedConversion } = await import("../src/utils/financeSync.js");
  assert.equal(
    hasRecordedConversion({ amount: 123, rate: 0, targetAmount: 0 }),
    false,
  );
  assert.equal(
    hasRecordedConversion({ amount: 0, rate: 0.2, targetAmount: 0 }),
    true,
  );
  assert.equal(
    hasRecordedConversion({ amount: 123, rate: 0.2, targetAmount: 25 }),
    true,
  );
  assert.equal(hasRecordedConversion({ amount: 123, targetAmount: 25 }), true);
  assert.equal(hasRecordedConversion({ amount: 123 }), false);
});

test("mergeFinanceRecords preserves local splitType and completed flags when cloud record omits them", () => {
  const result = mergeFinanceRecords({
    cloudRecords: [
      { id: "10", content: "伴手禮", timestamp: "2026-12-04T01:00:00Z" },
      { id: "11", content: "待買清單", timestamp: "2026-12-04T02:00:00Z" },
    ],
    localRecords: [
      {
        id: "10",
        content: "伴手禮",
        synced: true,
        splitType: "personal",
        timestamp: "2026-12-04T01:00:00Z",
      },
      {
        id: "11",
        content: "待買清單",
        synced: true,
        completed: true,
        timestamp: "2026-12-04T02:00:00Z",
      },
    ],
  });

  assert.equal(result[0].splitType, "personal");
  assert.equal(result[1].completed, true);
});
