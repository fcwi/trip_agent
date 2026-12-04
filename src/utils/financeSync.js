export const normalizeFinanceRecordId = (value) => String(value ?? "");

const timestampValue = (record) => {
  const value = new Date(record?.timestamp || 0).getTime();
  return Number.isFinite(value) ? value : 0;
};

export const mergeFinanceRecords = ({
  cloudRecords = [],
  localRecords = [],
  pendingDeletes = [],
}) => {
  const deletedIds = new Set(
    pendingDeletes.map((entry) =>
      normalizeFinanceRecordId(
        entry && typeof entry === "object" ? entry.id : entry,
      ),
    ),
  );
  const recordsById = new Map();

  const localById = new Map();
  for (const record of localRecords) {
    const id = normalizeFinanceRecordId(record.id);
    if (id) localById.set(id, record);
  }

  for (const record of cloudRecords) {
    const id = normalizeFinanceRecordId(record.id);
    if (!id || deletedIds.has(id)) continue;
    const localMatch = localById.get(id);
    const merged = { ...record, id, synced: true };
    if (merged.splitType === undefined && localMatch?.splitType !== undefined) {
      merged.splitType = localMatch.splitType;
    }
    if (merged.completed === undefined && localMatch?.completed !== undefined) {
      merged.completed = localMatch.completed;
    }
    recordsById.set(id, merged);
  }

  for (const record of localRecords) {
    const id = normalizeFinanceRecordId(record.id);
    if (!id || deletedIds.has(id)) continue;
    if (record.synced !== true) {
      recordsById.set(id, { ...record, id });
    }
  }

  return [...recordsById.values()].sort(
    (left, right) => timestampValue(left) - timestampValue(right),
  );
};

export const enqueuePendingDelete = (queue = [], record) => {
  const id = normalizeFinanceRecordId(record?.id);
  if (!id) return queue;
  return [
    ...queue.filter((entry) => normalizeFinanceRecordId(entry.id) !== id),
    { id, type: record?.type || "finance" },
  ];
};

export const removePendingDelete = (queue = [], recordId) => {
  const id = normalizeFinanceRecordId(recordId);
  return queue.filter((entry) => normalizeFinanceRecordId(entry.id) !== id);
};

// A missing exchange rate must not make an offline expense look like TWD 0.
export const hasRecordedConversion = (record) => {
  if (record?.rate !== undefined && record?.rate !== null)
    return Number.isFinite(Number(record.rate)) && Number(record.rate) > 0;
  const converted = Number(record?.targetAmount ?? record?.twdAmount);
  return Number.isFinite(converted) && converted > 0;
};
