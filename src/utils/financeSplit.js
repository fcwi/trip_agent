/**
 * 計算記帳分帳結算摘要（僅將「公費」納入均攤，「個人自付」分開統計）
 * @param {Array<Object>} records
 */
export const computeFinanceSplit = (records = []) => {
  const financeRecords = (records || []).filter(
    (record) =>
      record?.type === "finance" && Number.isFinite(Number(record?.amount)),
  );

  const sharedRecords = financeRecords.filter(
    (record) => record?.splitType !== "personal",
  );
  const personalRecords = financeRecords.filter(
    (record) => record?.splitType === "personal",
  );

  const byUser = new Map();
  let totalSource = 0;
  let totalTarget = 0;

  for (const record of sharedRecords) {
    const name = String(record?.user?.name || "未知").trim() || "未知";
    const avatar = record?.user?.avatar || "👤";
    const sourceAmount = Number(record.amount) || 0;
    const targetAmount = Number(record.targetAmount ?? record.twdAmount) || 0;

    totalSource += sourceAmount;
    totalTarget += targetAmount;

    if (!byUser.has(name)) {
      byUser.set(name, {
        name,
        avatar,
        sourceAmount: 0,
        targetAmount: 0,
        count: 0,
      });
    }
    const entry = byUser.get(name);
    entry.sourceAmount += sourceAmount;
    entry.targetAmount += targetAmount;
    entry.count += 1;
  }

  const personalMap = new Map();
  let personalTotalSource = 0;
  let personalTotalTarget = 0;

  for (const record of personalRecords) {
    const name = String(record?.user?.name || "未知").trim() || "未知";
    const avatar = record?.user?.avatar || "👤";
    const sourceAmount = Number(record.amount) || 0;
    const targetAmount = Number(record.targetAmount ?? record.twdAmount) || 0;

    personalTotalSource += sourceAmount;
    personalTotalTarget += targetAmount;

    if (!personalMap.has(name)) {
      personalMap.set(name, {
        name,
        avatar,
        sourceAmount: 0,
        targetAmount: 0,
        count: 0,
      });
    }
    const entry = personalMap.get(name);
    entry.sourceAmount += sourceAmount;
    entry.targetAmount += targetAmount;
    entry.count += 1;
  }

  const personalByUser = Array.from(personalMap.values())
    .map((entry) => ({
      ...entry,
      sourceAmount: Math.round(entry.sourceAmount * 100) / 100,
      targetAmount: Math.round(entry.targetAmount),
    }))
    .sort((a, b) => b.sourceAmount - a.sourceAmount);

  const participantCount = byUser.size;
  if (participantCount === 0) {
    return {
      participants: [],
      transfers: [],
      totalSource: 0,
      totalTarget: 0,
      perPersonSource: 0,
      perPersonTarget: 0,
      personalByUser,
      personalTotalSource: Math.round(personalTotalSource * 100) / 100,
      personalTotalTarget: Math.round(personalTotalTarget),
    };
  }

  const perPersonSource = totalSource / participantCount;
  const perPersonTarget = totalTarget / participantCount;

  const participants = Array.from(byUser.values())
    .map((entry) => ({
      ...entry,
      sourceAmount: Math.round(entry.sourceAmount * 100) / 100,
      targetAmount: Math.round(entry.targetAmount),
      diffSource: Math.round((entry.sourceAmount - perPersonSource) * 100) / 100,
      diffTarget: Math.round(entry.targetAmount - perPersonTarget),
    }))
    .sort((a, b) => b.sourceAmount - a.sourceAmount);

  const creditors = participants
    .filter((p) => p.diffSource > 0.5)
    .map((p) => ({
      name: p.name,
      remainingSource: p.diffSource,
      remainingTarget: Math.max(0, p.diffTarget),
    }))
    .sort((a, b) => b.remainingSource - a.remainingSource);

  const debtors = participants
    .filter((p) => p.diffSource < -0.5)
    .map((p) => ({
      name: p.name,
      remainingSource: Math.abs(p.diffSource),
      remainingTarget: Math.max(0, Math.abs(p.diffTarget)),
    }))
    .sort((a, b) => b.remainingSource - a.remainingSource);

  const transfers = [];
  let cIdx = 0;
  let dIdx = 0;

  while (cIdx < creditors.length && dIdx < debtors.length) {
    const creditor = creditors[cIdx];
    const debtor = debtors[dIdx];
    const settleSource = Math.min(
      creditor.remainingSource,
      debtor.remainingSource,
    );
    const ratio = totalSource > 0 ? totalTarget / totalSource : 0;
    const settleTarget =
      ratio > 0
        ? Math.round(settleSource * ratio)
        : Math.round(Math.min(creditor.remainingTarget, debtor.remainingTarget));

    if (settleSource >= 1) {
      transfers.push({
        from: debtor.name,
        to: creditor.name,
        sourceAmount: Math.round(settleSource * 100) / 100,
        targetAmount: settleTarget,
      });
    }

    creditor.remainingSource -= settleSource;
    debtor.remainingSource -= settleSource;
    creditor.remainingTarget = Math.max(0, creditor.remainingTarget - settleTarget);
    debtor.remainingTarget = Math.max(0, debtor.remainingTarget - settleTarget);

    if (creditor.remainingSource <= 0.5) cIdx += 1;
    if (debtor.remainingSource <= 0.5) dIdx += 1;
  }

  return {
    participants,
    transfers,
    totalSource: Math.round(totalSource * 100) / 100,
    totalTarget: Math.round(totalTarget),
    perPersonSource: Math.round(perPersonSource * 100) / 100,
    perPersonTarget: Math.round(perPersonTarget),
    personalByUser,
    personalTotalSource: Math.round(personalTotalSource * 100) / 100,
    personalTotalTarget: Math.round(personalTotalTarget),
  };
};
