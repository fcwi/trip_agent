import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  Check,
  ImagePlus,
  Loader,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { useModalAccessibility } from "../hooks/useModalAccessibility.js";
import { formatCurrency } from "../utils/currencyFormatter.js";
import { processFileForHeic } from "../utils/imageUtils.js";
import {
  analyzeProductWithGemini,
  extractProductTitle,
  formatProductNoteContent,
  shareProductLookup,
} from "../utils/productLookupHelper.js";
import {
  saveExternalFinanceRecord,
  saveExternalNoteRecord,
} from "../utils/financeHelper.js";
import GroundingSources from "./AI/GroundingSources.jsx";

const SECTION_BADGE_STYLES = [
  "bg-amber-500/15 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200",
  "bg-sky-500/15 text-sky-800 dark:bg-sky-400/20 dark:text-sky-200",
  "bg-emerald-500/15 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200",
];

function renderInlineBold(text) {
  return String(text || "")
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return (
          <strong key={idx} className="font-bold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return part;
    });
}

function renderStructuredProductText(text, isDarkMode) {
  const lines = String(text || "").split(/\r?\n/);
  const sections = [];
  let current = { title: "", items: [] };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const headingMatch = trimmed.match(/^【([^】]+)】(.*)$/);
    if (headingMatch) {
      if (current.title || current.items.length > 0) {
        sections.push(current);
      }
      current = { title: headingMatch[1].trim(), items: [] };
      const trailing = headingMatch[2].trim();
      if (trailing) {
        current.items.push({ type: "text", text: trailing });
      }
      continue;
    }
    const bulletMatch = rawLine.match(/^(\s*)[-*•]\s+(.+)$/);
    if (bulletMatch) {
      current.items.push({
        type: "bullet",
        nested: bulletMatch[1].length >= 2,
        text: bulletMatch[2].trim(),
      });
    } else {
      current.items.push({ type: "text", text: trimmed });
    }
  }
  if (current.title || current.items.length > 0) {
    sections.push(current);
  }

  return (
    <div className="space-y-2.5">
      {sections.map((section, sectionIndex) => (
        <div
          key={`${section.title || "intro"}-${sectionIndex}`}
          className={`rounded-xl border p-3 ${
            isDarkMode
              ? "border-white/10 bg-neutral-900/50"
              : "border-stone-200/80 bg-white/90"
          }`}
        >
          {section.title && (
            <div className="mb-2">
              <span
                className={`inline-block rounded-lg px-2.5 py-0.5 text-xs font-extrabold ${
                  SECTION_BADGE_STYLES[sectionIndex % SECTION_BADGE_STYLES.length]
                }`}
              >
                {section.title}
              </span>
            </div>
          )}
          <div className="space-y-1.5 text-[13px] leading-relaxed">
            {section.items.map((item, itemIndex) =>
              item.type === "bullet" ? (
                <div
                  key={itemIndex}
                  className={`flex items-start gap-2 ${item.nested ? "pl-4 opacity-90" : ""}`}
                >
                  <span aria-hidden="true" className="mt-0.5 text-amber-500">
                    •
                  </span>
                  <div className="min-w-0 flex-1">
                    {renderInlineBold(item.text)}
                  </div>
                </div>
              ) : (
                <p key={itemIndex}>{renderInlineBold(item.text)}</p>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ProductLookupModal({
  isOpen,
  onClose,
  isDarkMode,
  tripConfig,
  rateData,
  apiKey,
  gasUrl,
  gasToken,
  userWeather,
  hasLocationPermission,
  showToast,
}) {
  const dialogRef = useModalAccessibility(isOpen, onClose);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const priceInputRef = useRef(null);
  const abortRef = useRef(null);

  const [images, setImages] = useState([]);
  const [localPrice, setLocalPrice] = useState("");
  const [note, setNote] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDeepAnalyzing, setIsDeepAnalyzing] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isSavingFinance, setIsSavingFinance] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [savedToNote, setSavedToNote] = useState(false);
  const [savedToFinance, setSavedToFinance] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [result, setResult] = useState(null);

  const sourceCurrency = tripConfig?.currency?.source || "";
  const targetCurrency = tripConfig?.currency?.target || "TWD";
  const numericLocalPrice = Number(localPrice);
  const convertedPrice =
    Number.isFinite(numericLocalPrice) &&
    numericLocalPrice > 0 &&
    Number.isFinite(rateData?.current) &&
    rateData.current > 0
      ? Math.round(numericLocalPrice * rateData.current)
      : null;

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileChange = async (event) => {
    const files = Array.from(event.target.files || []).slice(
      0,
      Math.max(0, 2 - images.length),
    );
    event.target.value = "";
    if (files.length === 0) return;

    try {
      const dataUrls = [];
      for (const file of files) {
        const processed = await processFileForHeic(file, () =>
          showToast?.("正在轉換 HEIC 圖片...", "info"),
        );
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve(e.target.result);
          reader.onerror = reject;
          reader.readAsDataURL(processed);
        });
        dataUrls.push(dataUrl);
      }
      setImages((prev) => [...prev, ...dataUrls].slice(0, 2));
      setResult(null);
      setErrorMessage("");
      setSavedToNote(false);
      setSavedToFinance(false);
    } catch {
      showToast?.("讀取圖片失敗，請重試", "error");
    }
  };

  const handleRemoveImage = (indexToRemove) => {
    setImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setResult(null);
    setErrorMessage("");
    setSavedToNote(false);
    setSavedToFinance(false);
  };

  const handleAnalyze = async (preferredModel = null) => {
    if (images.length === 0 || isAnalyzing) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAnalyzing(true);
    setIsDeepAnalyzing(preferredModel === "gemini4hydrogen");
    setErrorMessage("");
    setSavedToNote(false);
    setSavedToFinance(false);

    try {
      const analysis = await analyzeProductWithGemini({
        imageDataUrls: images,
        localPrice,
        note,
        tripConfig,
        userWeather,
        hasLocationPermission,
        apiKey,
        signal: controller.signal,
        preferredModel,
      });
      setResult(analysis);
    } catch (error) {
      if (error?.name === "AbortError") return;
      setErrorMessage(error?.message || "商品查詢失敗，請稍後再試");
    } finally {
      setIsAnalyzing(false);
      setIsDeepAnalyzing(false);
    }
  };

  const handleSaveToNote = async () => {
    if (!result?.text || isSavingNote || savedToNote) return;
    setIsSavingNote(true);
    try {
      const content = formatProductNoteContent({
        text: result.text,
        localPrice,
        currencySource: sourceCurrency,
        grounding: result.grounding,
      });
      await saveExternalNoteRecord({
        content,
        imageBase64: result.compressedImage || images[0],
        gasUrl,
        gasToken,
      });
      setSavedToNote(true);
      showToast?.("已存入記事（含商品照與查詢摘要）", "success");
    } catch {
      showToast?.("存入記事失敗，請重試", "error");
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleSaveToFinance = async () => {
    if (!result?.text || isSavingFinance || savedToFinance) return;
    if (!Number.isFinite(numericLocalPrice) || numericLocalPrice <= 0) {
      showToast?.("請先填入現場標價即可直接記帳", "info");
      priceInputRef.current?.focus();
      return;
    }
    setIsSavingFinance(true);
    try {
      const title = extractProductTitle(result.text);
      await saveExternalFinanceRecord({
        content: title,
        amount: numericLocalPrice,
        rateData,
        imageBase64: result.compressedImage || images[0],
        splitType: "personal",
        gasUrl,
        gasToken,
      });
      setSavedToFinance(true);
      showToast?.("已直接記帳（含商品照）", "success");
    } catch {
      showToast?.("直接記帳失敗，請重試", "error");
    } finally {
      setIsSavingFinance(false);
    }
  };

  const handleShare = async () => {
    if (!result?.text || isSharing) return;
    setIsSharing(true);
    try {
      const convertedPriceText =
        convertedPrice !== null
          ? `≈ ${formatCurrency(convertedPrice, targetCurrency)}`
          : "";
      const outcome = await shareProductLookup({
        text: result.text,
        localPrice,
        currencySource: sourceCurrency,
        convertedPriceText,
        grounding: result.grounding,
        imageDataUrls: result.compressedImages || images,
      });
      if (outcome.mode === "clipboard") {
        showToast?.("已複製商品說明，可貼到 LINE / IG 討論", "success");
      }
    } catch {
      showToast?.("分享失敗，請重試", "error");
    } finally {
      setIsSharing(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 px-4 py-6 backdrop-blur-sm animate-fadeIn"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isAnalyzing) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-lookup-title"
        tabIndex={-1}
        className={`flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border shadow-2xl ${
          isDarkMode
            ? "border-neutral-700 bg-neutral-900 text-neutral-100"
            : "border-stone-200/70 bg-white text-stone-800"
        }`}
      >
        <div
          className={`flex shrink-0 items-center justify-between border-b px-4 py-3.5 ${
            isDarkMode ? "border-neutral-800" : "border-stone-200/70"
          }`}
        >
          <h2
            id="product-lookup-title"
            className="flex items-center gap-2 text-base font-bold"
          >
            <ShoppingBag className="h-5 w-5 text-amber-500" aria-hidden="true" />
            商品查詢幫手
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉商品查詢幫手"
            className={`rounded-full p-1.5 transition-colors ${
              isDarkMode
                ? "text-neutral-300 hover:bg-neutral-800"
                : "text-stone-500 hover:bg-stone-100"
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          {images.length === 0 ? (
            <div
              className={`space-y-3 rounded-2xl border-2 border-dashed p-4 ${
                isDarkMode
                  ? "border-neutral-700 bg-neutral-800/40 text-neutral-300"
                  : "border-stone-300 bg-stone-50 text-stone-600"
              }`}
            >
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border p-3 transition-all active:scale-[0.98] ${
                    isDarkMode
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                      : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  }`}
                >
                  <Camera className="h-7 w-7 text-amber-500" aria-hidden="true" />
                  <span className="text-sm font-bold">直接拍照</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border p-3 transition-all active:scale-[0.98] ${
                    isDarkMode
                      ? "border-neutral-600 bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                      : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  <ImagePlus className="h-7 w-7 text-sky-500" aria-hidden="true" />
                  <span className="text-sm font-bold">從相簿選擇</span>
                </button>
              </div>
              <p className="text-center text-xs opacity-75">
                最多 2 張，可拍商品正面＋背面規格或現場價牌
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {images.map((imgUrl, idx) => (
                  <div
                    key={idx}
                    className="relative overflow-hidden rounded-xl border border-black/10 bg-black/5"
                  >
                    <img
                      src={imgUrl}
                      alt={`待查詢商品照片 ${idx + 1}`}
                      className="h-36 w-full object-contain"
                    />
                    {!isAnalyzing && (
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        aria-label={`移除商品照片 ${idx + 1}`}
                        className="absolute right-1.5 top-1.5 rounded-full bg-black/65 p-1 text-white transition-colors hover:bg-black/80"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                {images.length < 2 && !isAnalyzing && (
                  <div
                    className={`flex h-36 flex-col justify-center gap-2 rounded-xl border-2 border-dashed p-2 ${
                      isDarkMode
                        ? "border-neutral-700 bg-neutral-800/30 text-neutral-300"
                        : "border-stone-300 bg-stone-50 text-stone-600"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-bold transition-all active:scale-[0.98] ${
                        isDarkMode
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                          : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      }`}
                    >
                      <Camera className="h-4 w-4 text-amber-500" aria-hidden="true" />
                      <span>直接拍照</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-bold transition-all active:scale-[0.98] ${
                        isDarkMode
                          ? "border-neutral-600 bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                          : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      <ImagePlus className="h-4 w-4 text-sky-500" aria-hidden="true" />
                      <span>選取照片</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="productLocalPrice"
                    className="mb-1 flex items-center justify-between text-xs font-medium opacity-80"
                  >
                    <span>
                      現場標價{sourceCurrency ? ` (${sourceCurrency})` : ""}
                    </span>
                    {convertedPrice !== null && (
                      <span className="font-mono font-bold text-amber-500">
                        ≈ {formatCurrency(convertedPrice, targetCurrency)}
                      </span>
                    )}
                  </label>
                  <input
                    ref={priceInputRef}
                    id="productLocalPrice"
                    type="number"
                    inputMode="decimal"
                    value={localPrice}
                    onChange={(e) => setLocalPrice(e.target.value)}
                    placeholder="選填，例如 1980"
                    style={{ fontSize: "16px" }}
                    className={`w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 ${
                      isDarkMode
                        ? "border-neutral-700 bg-neutral-800 text-white focus:border-amber-500 focus:ring-amber-500/20"
                        : "border-stone-300 bg-stone-50 text-stone-800 focus:border-amber-500 focus:ring-amber-500/20"
                    }`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="productLookupNote"
                    className="mb-1 block text-xs font-medium opacity-80"
                  >
                    補充備註（選填）
                  </label>
                  <input
                    id="productLookupNote"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="商場 / 規格..."
                    style={{ fontSize: "16px" }}
                    className={`w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2 ${
                      isDarkMode
                        ? "border-neutral-700 bg-neutral-800 text-white focus:border-amber-500 focus:ring-amber-500/20"
                        : "border-stone-300 bg-stone-50 text-stone-800 focus:border-amber-500 focus:ring-amber-500/20"
                    }`}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleAnalyze()}
                disabled={isAnalyzing}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-white shadow-md transition-all hover:bg-amber-600 active:scale-[0.99] disabled:opacity-60"
              >
                {isAnalyzing ? (
                  <>
                    <Loader className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {isDeepAnalyzing
                      ? "正在用進階模型深度查證…"
                      : "正在辨識並查證價格與通路…"}
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    {result ? "重新查詢" : "開始查詢"}
                  </>
                )}
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className={`rounded-xl border p-3 text-xs ${
                isDarkMode
                  ? "border-red-500/40 bg-red-950/40 text-red-200"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {errorMessage}
            </div>
          )}

          {result?.text && (
            <div
              className={`space-y-2.5 rounded-xl border p-3 text-sm leading-relaxed ${
                isDarkMode
                  ? "border-neutral-700 bg-neutral-800/70 text-neutral-100"
                  : "border-stone-200 bg-stone-50 text-stone-800"
              }`}
            >
              {renderStructuredProductText(result.text, isDarkMode)}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                {result.modelId === "gemini-4-hydrogen" ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    已使用進階模型深度查證
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => handleAnalyze("gemini4hydrogen")}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-all active:scale-95 disabled:opacity-60 ${
                      isDarkMode
                        ? "border-amber-400/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                        : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    辨識不準？用進階模型重查
                  </button>
                )}
              </div>
              <GroundingSources grounding={result.grounding} />
            </div>
          )}
        </div>

        {result?.text && (
          <div
            className={`flex shrink-0 gap-2 border-t px-4 py-3 ${
              isDarkMode ? "border-neutral-800" : "border-stone-200/70"
            }`}
          >
            <button
              type="button"
              onClick={handleShare}
              disabled={isSharing}
              aria-label="分享商品照片與說明"
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all active:scale-[0.99] disabled:opacity-60 ${
                isDarkMode
                  ? "border-white/15 bg-white/10 text-neutral-100 hover:bg-white/15"
                  : "border-stone-300 bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              {isSharing ? (
                <Loader className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Share2 className="h-4 w-4" aria-hidden="true" />
              )}
              分享
            </button>
            <button
              type="button"
              onClick={handleSaveToNote}
              disabled={isSavingNote || savedToNote}
              className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-white shadow-md transition-all active:scale-[0.99] disabled:opacity-75 ${
                savedToNote
                  ? "bg-emerald-600"
                  : isDarkMode
                    ? "bg-sky-600 hover:bg-sky-700"
                    : "bg-[#5D737E] hover:bg-[#4A606A]"
              }`}
            >
              {isSavingNote ? (
                <Loader className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : savedToNote ? (
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
              )}
              {savedToNote ? "已存入記事" : "存入記事"}
            </button>
            <button
              type="button"
              onClick={handleSaveToFinance}
              disabled={isSavingFinance || savedToFinance}
              className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-white shadow-md transition-all active:scale-[0.99] disabled:opacity-75 ${
                savedToFinance
                  ? "bg-emerald-600"
                  : "bg-amber-500 hover:bg-amber-600"
              }`}
            >
              {isSavingFinance ? (
                <Loader className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : savedToFinance ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Wallet className="h-4 w-4" aria-hidden="true" />
              )}
              {savedToFinance ? "已直接記帳" : "直接記帳"}
            </button>
          </div>
        )}
      </section>
    </div>,
    document.body,
  );
}
