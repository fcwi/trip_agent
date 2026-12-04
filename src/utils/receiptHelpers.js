export const formatYmdSlash = (dateInput, fallbackDate) => {
  if (typeof dateInput !== "string" || !dateInput.trim()) return fallbackDate;
  const match = dateInput.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return fallbackDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return fallbackDate;
  }
  return `${year}/${month}/${day}`;
};

/**
 * 標準化發票辨識結果：帶入店名與發票日期，並核對實付總額（補上消費稅／折扣調整）
 * @param {Object} result - parseReceiptWithGemini 回傳的 JSON
 * @param {{ fallbackDate: string }} options
 */
export const normalizeReceiptAnalysis = (result, { fallbackDate }) => {
  const store =
    typeof result?.store === "string" ? result.store.trim() : "";
  const receiptDate = formatYmdSlash(result?.date, fallbackDate);
  const storePrefix = store ? `${store} - ` : "";

  const formatItemName = (rawName) => {
    const baseName = String(rawName || "").trim() || "未知品項";
    if (!store) return baseName;
    if (baseName.toLowerCase().startsWith(store.toLowerCase())) {
      return baseName;
    }
    return `${storePrefix}${baseName}`;
  };

  let items = [];
  if (Array.isArray(result?.items) && result.items.length > 0) {
    items = result.items.map((item) => ({
      name: formatItemName(item?.name),
      amount: Number(item?.amount) || 0,
    }));
  } else {
    items = [
      {
        name: store ? `${store} - 消費總額` : "消費總額",
        amount: Number(result?.total ?? result?.amount) || 0,
      },
    ];
  }

  const parsedTotal = Number(result?.total ?? result?.amount);
  const itemsSum = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const diff = Number.isFinite(parsedTotal)
    ? Math.round((parsedTotal - itemsSum) * 100) / 100
    : 0;
  const hasAdjustment =
    Number.isFinite(parsedTotal) && parsedTotal > 0 && Math.abs(diff) >= 0.01;

  if (hasAdjustment) {
    items.push({
      name:
        diff > 0
          ? `${storePrefix}消費稅／附加費`
          : `${storePrefix}折扣／免稅折抵`,
      amount: diff,
      isAdjustment: true,
    });
  }

  return {
    items,
    receiptDate,
    store,
    total: Number.isFinite(parsedTotal) ? parsedTotal : itemsSum,
    hasAdjustment,
    diff,
  };
};
