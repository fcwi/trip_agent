import { extractAiReplyText, getModelForTask, MODELS } from "./aiHelpers.js";
import { extractAiGrounding, getGuideGroundingTools } from "./aiGrounding.js";
import { buildGeminiGenerateContentRequest } from "./geminiClient.js";
import { compressImageDataUrl, parseDataUrl } from "./imageUtils.js";

/**
 * 建立「商品查詢幫手」的 Gemini API 請求 Payload（支援 1~2 張照片）
 */
export const buildProductLookupPayload = ({
  imageDataUrl,
  imageDataUrls,
  localPrice = "",
  note = "",
  tripConfig = {},
  userWeather = null,
  hasLocationPermission = false,
}) => {
  const images =
    Array.isArray(imageDataUrls) && imageDataUrls.length > 0
      ? imageDataUrls.filter(Boolean).slice(0, 2)
      : imageDataUrl
        ? [imageDataUrl]
        : [];
  const imageParts = images.map((url) => {
    const { mimeType, base64 } = parseDataUrl(url);
    return {
      inlineData: {
        mimeType,
        data: base64,
      },
    };
  });

  const sourceCurrency = tripConfig?.currency?.source || "JPY";
  const targetCurrency = tripConfig?.currency?.target || "TWD";
  const tripTitle = tripConfig?.title || "本次旅遊";
  const trimmedPrice = String(localPrice || "").trim();
  const trimmedNote = String(note || "").trim();

  const systemInstruction = `你是「${tripTitle}」的旅遊購物商品查詢幫手。
請根據使用者拍攝的商品照片（可能包含正面包裝與背面成分／規格或現場價牌），搭配 Google Search 與 Google Maps 查證最新資訊，並嚴格遵守以下規則：
1. 只依據照片辨識與工具實際查證結果回答，嚴禁猜測或編造商品規格、價格、折扣、店家名稱或商場樓層。
2. 價格與匯率資訊請標示幣別（當地 ${sourceCurrency} 與參考 ${targetCurrency}）；查不到確切價格時明確寫「尚未查證」，不可編造價錢。
3. 判斷「可購買處與限定性」（避免過了這村沒這店）：明確區分是否為機場限定、地區限定、特定門市／百貨專櫃限定，或一般藥妝／超商／連鎖店常見商品；只有在工具結果實際看到該商場／分店名稱時才能提及。
4. 請使用簡潔繁體中文，固定輸出以下三個區塊：
【商品介紹】
（品牌、原文與中文名稱、核心用途或特色）
【參考價格與比價】
（當地參考價、${targetCurrency} 約略參考價；若有提供現場標價，直接評估是否偏貴或合理）
【可購買處與限定性】
（常見販售通路、是否為地區／門市限定、錯過這間是否容易補買）`;

  const userHints = [
    "請辨識這組照片中的商品，並查證商品介紹、當地與台灣參考價格，以及可購買通路／是否為限定商品。",
  ];
  if (trimmedPrice) {
    userHints.push(
      `使用者目前看到的現場標價：${trimmedPrice} ${sourceCurrency}（請幫忙比價評估是否買貴）。`,
    );
  }
  if (trimmedNote) {
    userHints.push(`使用者補充備註：${trimmedNote}`);
  }

  const grounding = getGuideGroundingTools({
    hasLocationPermission,
    userWeather,
  });

  return {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [
      {
        role: "user",
        parts: [...imageParts, { text: userHints.join("\n") }],
      },
    ],
    ...grounding,
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      thinkingConfig: { thinkingLevel: "low" },
    },
  };
};

const mapProductLookupHttpError = (
  status,
  code,
  upstreamStatus,
  upstreamReason,
) => {
  if (status === 401) return "登入已逾時，請重新解鎖行程後再試";
  if (status === 413) return "商品照片檔案過大，請重新拍攝或減少張數";
  if (
    status === 429 ||
    upstreamStatus === 429 ||
    upstreamReason === "RESOURCE_EXHAUSTED"
  ) {
    return "Gemini API 或搜尋額度已達上限（429 RESOURCE_EXHAUSTED）";
  }
  if (upstreamStatus === 404 || upstreamReason === "NOT_FOUND") {
    return "找不到指定的 AI 模型（404 NOT_FOUND）";
  }
  const detail = [upstreamStatus, upstreamReason].filter(Boolean).join(" ");
  if (code === "GROUNDING_REQUEST_FAILED") {
    return detail
      ? `商品搜尋服務暫時無法使用（代碼 ${detail}）`
      : "商品搜尋服務暫時無法使用，請稍後再試";
  }
  return detail
    ? `商品查詢失敗（代碼 ${detail}）`
    : "商品查詢暫時失敗，請稍後再試";
};

const postProductLookupRequest = async ({
  url,
  headers,
  payload,
  signal,
  timeoutMs = 45000,
  fetchImpl = fetch,
}) => {
  const controller = new AbortController();
  let didTimeout = false;
  const abortFromParent = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromParent();
  else signal?.addEventListener("abort", abortFromParent, { once: true });

  const timeoutId =
    timeoutMs > 0
      ? setTimeout(() => {
          didTimeout = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (response.ok) return await response.json();
    const failure = await response.json().catch(() => ({}));
    const upstreamStatus = Number.isFinite(failure?.upstreamStatus)
      ? failure.upstreamStatus
      : undefined;
    const upstreamReason =
      typeof failure?.upstreamReason === "string"
        ? failure.upstreamReason
        : undefined;
    const error = new Error(
      mapProductLookupHttpError(
        response.status,
        failure?.code,
        upstreamStatus,
        upstreamReason,
      ),
    );
    error.status = response.status;
    error.code = failure?.code;
    error.upstreamStatus = upstreamStatus;
    error.upstreamReason = upstreamReason;
    error.serverError = failure?.error;
    throw error;
  } catch (error) {
    if (didTimeout) {
      const timeoutError = new Error("商品查詢回應逾時，請稍後再試");
      timeoutError.status = 408;
      throw timeoutError;
    }
    throw error;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abortFromParent);
  }
};

const isRetryableProductLookupError = (error) => {
  if (!error || error.name === "AbortError") return false;
  if ([400, 401, 403, 404, 413, 429].includes(error.status)) return false;
  if (error.code === "GROUNDING_REQUEST_FAILED") return true;
  if (error.status === 502 || error.status === 503 || error.status === 504) {
    return true;
  }
  return false;
};

/**
 * 執行商品拍照查詢（先壓縮 1~2 張圖片再呼叫 gemini-4-hydrogen + Search/Maps，失敗時自動降級重試）
 */
export const analyzeProductWithGemini = async ({
  imageDataUrl,
  imageDataUrls,
  localPrice = "",
  note = "",
  tripConfig,
  userWeather,
  hasLocationPermission,
  apiKey,
  signal,
  fetchImpl = fetch,
}) => {
  const rawImages =
    Array.isArray(imageDataUrls) && imageDataUrls.length > 0
      ? imageDataUrls.filter(Boolean).slice(0, 2)
      : imageDataUrl
        ? [imageDataUrl]
        : [];
  const compressedImages = await Promise.all(
    rawImages.map((img) => compressImageDataUrl(img, 400).catch(() => img)),
  );
  const basePayload = buildProductLookupPayload({
    imageDataUrls: compressedImages,
    localPrice,
    note,
    tripConfig,
    userWeather,
    hasLocationPermission,
  });

  const primaryModel = getModelForTask("product");
  const fallbackModel = MODELS.flashLiteLatest;
  const searchOnlyPayload = (() => {
    const rest = { ...basePayload };
    delete rest.toolConfig;
    return {
      ...rest,
      tools: [{ google_search: {} }],
    };
  })();
  const liteSearchPayload = (() => {
    const genConfig = { ...searchOnlyPayload.generationConfig };
    delete genConfig.thinkingConfig;
    return {
      ...searchOnlyPayload,
      generationConfig: genConfig,
    };
  })();

  const attempts = [
    { model: primaryModel, payload: basePayload },
    { model: primaryModel, payload: searchOnlyPayload },
    { model: fallbackModel, payload: liteSearchPayload },
  ];

  let lastError = null;
  for (let i = 0; i < attempts.length; i += 1) {
    const { model, payload } = attempts[i];
    const { url, headers } = buildGeminiGenerateContentRequest(model.id, apiKey);
    try {
      const data = await postProductLookupRequest({
        url,
        headers,
        payload,
        signal,
        timeoutMs: 45000,
        fetchImpl,
      });
      return {
        text: extractAiReplyText(data),
        grounding: extractAiGrounding(data),
        compressedImage: compressedImages[0] || null,
        compressedImages,
        modelLabel: model.label,
      };
    } catch (error) {
      lastError = error;
      const hasMoreAttempts = i < attempts.length - 1;
      if (!hasMoreAttempts || !isRetryableProductLookupError(error)) {
        throw error;
      }
    }
  }

  throw lastError || new Error("商品查詢暫時失敗，請稍後再試");
};

/**
 * 從商品查詢回覆中擷取精簡商品名稱，作為一鍵記帳的項目名稱
 */
export const extractProductTitle = (text) => {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const introIndex = lines.findIndex((line) =>
    line.includes("【商品介紹】"),
  );
  const candidateLines =
    introIndex >= 0 ? lines.slice(introIndex + 1) : lines;

  for (const rawLine of candidateLines) {
    if (rawLine.startsWith("【")) break;
    const cleaned = rawLine
      .replace(/^[-*•\d.)\s]+/, "")
      .replace(/\*\*/g, "")
      .replace(/^(?:品名|名稱|商品名稱|品牌)[：:]\s*/i, "")
      .trim();
    if (cleaned) {
      return cleaned.length > 40 ? `${cleaned.slice(0, 40)}…` : cleaned;
    }
  }

  return "商品消費";
};

/**
 * 整理商品查詢結果為可存入記事本的文字內容
 */
export const formatProductNoteContent = ({
  text,
  localPrice = "",
  currencySource = "",
  grounding = null,
}) => {
  const lines = [];
  const trimmedPrice = String(localPrice || "").trim();
  if (trimmedPrice) {
    lines.push(`🏷️ 現場標價：${trimmedPrice} ${currencySource}`.trim());
  }
  lines.push(String(text || "").trim());

  const sources = (grounding?.sources || []).slice(0, 2);
  if (sources.length > 0) {
    lines.push("");
    lines.push("參考來源：");
    sources.forEach((source) => {
      lines.push(`- ${source.title}: ${source.uri}`);
    });
  }

  return lines.filter((line, idx) => line !== "" || idx > 0).join("\n");
};

/**
 * 將圖片 Data URL 轉換為可供系統分享面板 (Web Share API) 使用的 File 物件
 */
export const dataUrlToFile = (dataUrl, baseName = "product") => {
  const { mimeType, base64 } = parseDataUrl(dataUrl);
  if (!base64 || typeof atob !== "function" || typeof File === "undefined") {
    return null;
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const ext =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : "jpg";
  return new File([bytes], `${baseName}.${ext}`, { type: mimeType });
};

/**
 * 整理商品查詢結果為適合貼到 LINE / IG / IM 討論的文字
 */
export const formatProductShareText = ({
  text,
  localPrice = "",
  currencySource = "",
  convertedPriceText = "",
  grounding = null,
}) => {
  const title = extractProductTitle(text);
  const lines = [`🛍️ ${title}`];
  const trimmedPrice = String(localPrice || "").trim();
  if (trimmedPrice) {
    const converted = convertedPriceText ? ` (${convertedPriceText})` : "";
    lines.push(`🏷️ 現場標價：${trimmedPrice} ${currencySource}${converted}`.trim());
  }
  lines.push("");
  lines.push(String(text || "").trim());

  const sources = (grounding?.sources || []).slice(0, 2);
  if (sources.length > 0) {
    lines.push("");
    lines.push("參考來源：");
    sources.forEach((source) => {
      lines.push(`- ${source.title}: ${source.uri}`);
    });
  }

  return lines.join("\n").trim();
};

/**
 * 一鍵分享商品照片與說明至 LINE / IG / 系統分享面板（不支援時自動複製文字）
 */
export const shareProductLookup = async ({
  text,
  localPrice = "",
  currencySource = "",
  convertedPriceText = "",
  grounding = null,
  imageDataUrls = [],
}) => {
  const title = extractProductTitle(text);
  const shareText = formatProductShareText({
    text,
    localPrice,
    currencySource,
    convertedPriceText,
    grounding,
  });

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    const files = (imageDataUrls || [])
      .slice(0, 2)
      .map((url, idx) => {
        try {
          return dataUrlToFile(url, `product-${idx + 1}`);
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    try {
      if (
        files.length > 0 &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files })
      ) {
        await navigator.share({ title, text: shareText, files });
        return { mode: "share-files" };
      }
      await navigator.share({ title, text: shareText });
      return { mode: "share-text" };
    } catch (error) {
      if (error?.name === "AbortError") {
        return { mode: "cancelled" };
      }
      if (files.length > 0) {
        try {
          await navigator.share({ title, text: shareText });
          return { mode: "share-text" };
        } catch (retryError) {
          if (retryError?.name === "AbortError") {
            return { mode: "cancelled" };
          }
        }
      }
    }
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    await navigator.clipboard.writeText(shareText);
    return { mode: "clipboard" };
  }

  throw new Error("此瀏覽器不支援分享或剪貼簿複製");
};
