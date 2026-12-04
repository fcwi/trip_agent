// src/utils/financeHelper.js
import { getModelForTask } from "./aiHelpers.js";
import { fetchJson, HttpError, waitForRetry } from "./api.js";
import { buildGeminiGenerateContentRequest } from "./geminiClient.js";
import { gasTripContext } from "./gasTripContext.js";
import {
  fetchFromGasWithContext,
  uploadToGasWithContext,
} from "./gasClient.js";
import { compressImageDataUrl, parseDataUrl } from "./imageUtils.js";
import { financeDB } from "./indexedDBManager.js";
import {
  formatYmdSlash,
  normalizeReceiptAnalysis,
} from "./receiptHelpers.js";
import { tripStorage } from "./tripStorage.js";

export { normalizeReceiptAnalysis };

/**
 * 通用的 Gemini API 呼叫函式 (包含 Retry 機制與錯誤處理)
 * @param {Object} payload - Gemini API 的請求內容
 * @param {string} apiKey - 解密後的 Gemini API Key
 * @param {AbortSignal} [signal] - 用於取消請求的 AbortSignal
 * @returns {Promise<Object>} API 回傳的 JSON 資料
 */
export const callGeminiAPI = async (
  payload,
  apiKey,
  signal = null,
  modelId = null,
) => {
  const MODEL_NAME = modelId || getModelForTask("receipt").id;
  const { url, headers } = buildGeminiGenerateContentRequest(MODEL_NAME, apiKey);

  const maxAttempts = 3;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fetchJson(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal,
        timeoutMs: 30000,
      });
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError") throw error;

      const isRetriableHttpError =
        error instanceof HttpError && [429, 503].includes(error.status);
      const isNonRetriableHttpError =
        error instanceof HttpError && !isRetriableHttpError;
      const isLastAttempt = attempt === maxAttempts - 1;
      if (isNonRetriableHttpError || isLastAttempt) throw error;

      await waitForRetry(2000 * 2 ** attempt, signal);
    }
  }

  throw new Error("Gemini API 重試次數已用完");
};

/**
 * 使用 Gemini 辨識發票 (支援多筆明細)
 * @returns {Promise<Object>} { items: [{name, amount}, ...], total, currency, date, store }
 */
export const parseReceiptWithGemini = async (
  base64Image,
  apiKey,
  signal,
  defaultCurrency = "TWD",
  tripYear = new Date().getFullYear(),
) => {
  const compressedImage = await compressImageDataUrl(base64Image, 400).catch(
    () => base64Image,
  );
  const { mimeType, base64 } = parseDataUrl(compressedImage);

  const systemPrompt = `
  你是一個專業的會計助手。請分析這張發票或收據圖片，並盡可能擷取詳細的消費項目與實付總額。
  請直接回傳純 JSON 格式，不要有 markdown 標記。
  
  需要的 JSON 結構：
  {
    "date": "YYYY-MM-DD",
    "store": "店家名稱",
    "currency": "ISO 4217 三字母幣別代碼（未標示時使用 ${defaultCurrency}）",
    "total": 實付總額數字,
    "items": [
      { "name": "品項名稱1", "amount": 數字金額 },
      { "name": "品項名稱2", "amount": 數字金額 }
    ]
  }

  規則：
  1. 若發票很長，請列出所有可辨識的單品項。
  2. 若品項名稱只有外文，請試著翻譯成繁體中文 (例如: "唐揚雞", "拿鐵")。
  3. 若無法辨識個別項目，則回傳單一項目 "消費總額"，金額為實付總金額。
  4. total 請填寫收據最後實際支付的總金額（含稅並扣除折扣／免稅折抵後）。
  5. date 若無年份請優先推測為旅程年份 (${tripYear})。
  `;

  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64,
            },
          },
          { text: "請分析這張收據的詳細品項與實付總額" },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
    },
  };

  const result = await callGeminiAPI(
    payload,
    apiKey,
    signal,
    getModelForTask("receipt").id,
  );

  try {
    const parts = result?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((part) => !part?.thought && typeof part?.text === "string")
      .map((part) => part.text)
      .join("")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "");
    return JSON.parse(text);
  } catch (e) {
    console.error("Gemini 解析 JSON 失敗:", e);
    throw new Error("無法辨識收據內容");
  }
};

const formatTodaySlash = (dateInput = null) => {
  if (typeof dateInput === "string" && dateInput.trim()) {
    const formatted = formatYmdSlash(dateInput, "");
    if (formatted) return formatted;
  }
  const now = new Date();
  return `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
};

const resolveStoredUser = async () => {
  try {
    await financeDB.init();
    const saved = await financeDB.loadUser();
    if (saved?.name) return saved;
  } catch {
    // ignore and fallback
  }
  try {
    const raw = tripStorage.getItem("finance-user", [
      "trip_agent_finance_user",
      "finance_user",
    ]);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.name) return parsed;
    }
  } catch {
    // ignore
  }
  return { name: "旅人", avatar: "🧭" };
};

/**
 * 從 AI 導遊或商品查詢幫手一鍵存入記事本機 IndexedDB 與雲端 GAS
 */
export const saveExternalNoteRecord = async ({
  content,
  imageBase64 = null,
  date = null,
  gasUrl = "",
  gasToken = "",
}) => {
  const user = await resolveStoredUser();
  const compressedImage = imageBase64
    ? await compressImageDataUrl(imageBase64, 400).catch(() => imageBase64)
    : null;
  const id = Date.now() + Math.random();
  const newItem = {
    id,
    type: "note",
    date: formatTodaySlash(date),
    timestamp: new Date().toISOString(),
    user,
    content: String(content || "").trim(),
    amount: 0,
    twdAmount: 0,
    targetAmount: 0,
    rate: 0,
    image: compressedImage,
    hasCloudImage: !!compressedImage,
    synced: false,
    syncAction: "add",
    syncing: Boolean(gasUrl && gasToken),
    syncError: null,
  };

  await financeDB.init();
  if (compressedImage) {
    await financeDB.saveImage(id, compressedImage).catch(() => {});
  }
  await financeDB.saveRecord({
    ...newItem,
    image: null,
    syncing: false,
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("trip-agent:note-added", { detail: newItem }),
    );
  }

  if (gasUrl && gasToken) {
    uploadToGAS(
      {
        ...newItem,
        action: "add",
        imageBase64: compressedImage,
        store: "",
        item: newItem.content,
        userName: user.name,
        userAvatar: user.avatar,
      },
      gasUrl,
      gasToken,
    )
      .then(() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("trip-agent:note-synced", {
              detail: { id: newItem.id, synced: true },
            }),
          );
        }
      })
      .catch(() => {});
  }

  return newItem;
};

/**
 * 從商品查詢幫手一鍵「直接記帳」至本機 IndexedDB 與雲端 GAS
 */
export const saveExternalFinanceRecord = async ({
  content,
  amount,
  rateData = null,
  imageBase64 = null,
  date = null,
  splitType = "personal",
  gasUrl = "",
  gasToken = "",
}) => {
  const user = await resolveStoredUser();
  const compressedImage = imageBase64
    ? await compressImageDataUrl(imageBase64, 400).catch(() => imageBase64)
    : null;
  const numericAmount = parseFloat(amount) || 0;
  const currentRate = rateData?.current ?? 0;
  const converted = currentRate > 0 ? Math.round(numericAmount * currentRate) : 0;
  const id = Date.now() + Math.random();
  const newItem = {
    id,
    type: "finance",
    splitType: splitType === "shared" ? "shared" : "personal",
    date: formatTodaySlash(date),
    timestamp: new Date().toISOString(),
    user,
    content: String(content || "").trim() || "商品消費",
    amount: numericAmount,
    twdAmount: converted,
    targetAmount: converted,
    rate: currentRate,
    image: compressedImage,
    hasCloudImage: !!compressedImage,
    synced: false,
    syncAction: "add",
    syncing: Boolean(gasUrl && gasToken),
    syncError: null,
  };

  await financeDB.init();
  if (compressedImage) {
    await financeDB.saveImage(id, compressedImage).catch(() => {});
  }
  await financeDB.saveRecord({
    ...newItem,
    image: null,
    syncing: false,
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("trip-agent:note-added", { detail: newItem }),
    );
  }

  if (gasUrl && gasToken) {
    uploadToGAS(
      {
        ...newItem,
        action: "add",
        imageBase64: compressedImage,
        store: "",
        item: newItem.content,
        userName: user.name,
        userAvatar: user.avatar,
      },
      gasUrl,
      gasToken,
    )
      .then(() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("trip-agent:note-synced", {
              detail: { id: newItem.id, synced: true },
            }),
          );
        }
      })
      .catch(() => {});
  }

  return newItem;
};

/**
 * 上傳資料至 Google Apps Script
 * @param {Object} data - 要上傳的資料物件 (包含 date, items, amount, imageBase64 等)
 * @param {string} gasUrl - 解密後的 GAS Web App URL
 * @param {string} gasToken - 解密後的 GAS 驗證 Token
 * @returns {Promise<Object>} GAS 回傳的結果
 */
export const uploadToGAS = async (data, gasUrl, gasToken, signal) => {
  return uploadToGasWithContext({
    data,
    gasUrl,
    gasToken,
    context: gasTripContext,
    signal,
  });
};

/**
 * 從 Google Apps Script 拉取所有資料
 * @param {string} gasUrl - GAS Web App URL
 * @param {string} gasToken - 驗證 Token
 * @returns {Promise<Array>} 紀錄陣列
 */
export const fetchFromGAS = async (gasUrl, gasToken, signal) => {
  if (!gasUrl || !gasToken) return [];

  const records = await fetchFromGasWithContext({
    gasUrl,
    gasToken,
    context: gasTripContext,
    signal,
  });

  return records.map((item) => {
    // ★ 修正 2：強效解析使用者資料
    // 目標：解決截圖中顯示 {"name":"阿溫"...} 的問題
    let parsedUser = { name: "未知", avatar: "👤" };

    try {
      // 情況 A: item.user 已經是正確的物件 (GAS 端解析成功)
      if (typeof item.user === "object" && item.user !== null) {
        parsedUser = item.user;
      }
      // 情況 B: item.user 是 JSON 字串 (GAS 端回傳原始字串)
      else if (typeof item.user === "string" && item.user.startsWith("{")) {
        parsedUser = JSON.parse(item.user);
      }
      // 情況 C: item.user 是舊資料 (只有純名字字串)
      else {
        parsedUser = { name: String(item.user), avatar: "👤" };
      }
    } catch {
      // 解析失敗，當作純名字處理
      parsedUser = { name: String(item.user), avatar: "👤" };
    }

    return {
      ...item,
      date: item.date ? new Date(item.date).toISOString().split("T")[0] : "",
      user: parsedUser,
    };
  });
};
