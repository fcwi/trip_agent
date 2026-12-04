import { logger } from "./logger.js";

/**
 * 檢查並處理檔案，如果是 HEIC 格式則轉換為 JPEG Blob
 * @param {File} file - 原始檔案物件
 * @param {Function} [onConversionStart] - 開始轉換時的回呼函式（用於顯示通知）
 * @returns {Promise<File|Blob>} - 如果是 HEIC 則回傳轉換後的 Blob (附帶 name 屬性)，否則回傳原檔案
 */
export const processFileForHeic = async (file, onConversionStart) => {
  if (!file) return file;

  const isHeic =
    file.type === "image/heic" ||
    file.type === "image/heif" ||
    file.name.toLowerCase().endsWith(".heic");

  if (isHeic) {
    logger.debug(`HEIC format detected: ${file.name}, converting…`);

    // 如果有傳入 callback，則通知開始轉換
    if (onConversionStart && typeof onConversionStart === "function") {
      onConversionStart();
    }

    try {
      // 動態載入 heic2any，減少初始 bundle 大小
      const heic2any = (await import("heic2any")).default;

      const convertedBlob = await heic2any({
        blob: file,
        toType: "image/jpeg",
        quality: 0.8,
      });

      // heic2any 可能回傳 Blob 或 Blob[]，這裡只取單一圖片
      const blob = Array.isArray(convertedBlob)
        ? convertedBlob[0]
        : convertedBlob;

      // 替 Blob 加上 name 屬性，模擬 File 物件行為，方便後續讀取檔名
      blob.name = file.name.replace(/\.heic$/i, ".jpg");

      logger.debug(`HEIC converted successfully: ${blob.name}`);
      return blob;
    } catch (error) {
      console.error("HEIC conversion failed:", error);
      // 轉換失敗則回傳原檔，讓後端或其他邏輯嘗試處理
      return file;
    }
  }

  return file;
};

/**
 * 解析 Data URL 取得 MIME type 與純 Base64 字串
 * @param {string} dataUrl
 * @returns {{ mimeType: string, base64: string }}
 */
export const parseDataUrl = (dataUrl) => {
  if (typeof dataUrl !== "string") {
    return { mimeType: "image/jpeg", base64: "" };
  }
  const match = dataUrl.match(/^data:([^;]+);base64,([\s\S]*)$/);
  if (match) {
    return {
      mimeType: match[1] || "image/jpeg",
      base64: match[2] || "",
    };
  }
  const commaIdx = dataUrl.indexOf(",");
  return {
    mimeType: "image/jpeg",
    base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
  };
};

/**
 * 壓縮圖片 Data URL 以減少 AI 辨識與雲端上傳的頻寬與逾時風險
 * @param {string} dataUrl
 * @param {number} [maxSizeKB=400]
 * @returns {Promise<string>}
 */
export const compressImageDataUrl = (dataUrl, maxSizeKB = 400) => {
  if (
    typeof Image === "undefined" ||
    typeof document === "undefined" ||
    typeof dataUrl !== "string" ||
    !dataUrl.startsWith("data:")
  ) {
    return Promise.resolve(dataUrl);
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.src = dataUrl;

    img.onload = () => {
      const canvas = document.createElement("canvas");
      let width = img.width;
      let height = img.height;
      const MAX_SIZE = 1200;

      if (width > height) {
        if (width > MAX_SIZE) {
          height *= MAX_SIZE / width;
          width = MAX_SIZE;
        }
      } else {
        if (height > MAX_SIZE) {
          width *= MAX_SIZE / height;
          height = MAX_SIZE;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.8;
      let compressedDataUrl = canvas.toDataURL("image/jpeg", quality);

      while (compressedDataUrl.length > maxSizeKB * 1024 && quality > 0.3) {
        quality -= 0.1;
        compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
      }

      logger.debug(
        `🖼️ 圖片壓縮: ${(dataUrl.length / 1024).toFixed(0)} KB → ${(compressedDataUrl.length / 1024).toFixed(0)} KB`,
      );
      resolve(compressedDataUrl);
    };

    img.onerror = reject;
  });
};
