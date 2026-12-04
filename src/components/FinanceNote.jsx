// components/FinanceNote.jsx

import React, { useState, useEffect, useRef, useCallback } from "react";
import useSwipeGesture from "../hooks/useSwipeGesture.js";
import StructuredNoteText from "./StructuredNoteText.jsx";
import { usePanelViewport } from "../hooks/usePanelViewport.js";
import { createPortal } from "react-dom";
import {
  Camera,
  Send,
  DollarSign,
  MessageSquare,
  Loader,
  Trash2,
  X,
  LogOut,
  MapPin,
  Wallet,
  Plus,
  Check,
  Search,
  RefreshCcw,
  Edit3,
  Save,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ChevronsUpDown,
  Scan,
  ShoppingBag,
  Users,
  Calendar,
  CheckCircle2,
  Circle,
} from "lucide-react";
import {
  uploadToGAS,
  parseReceiptWithGemini,
  normalizeReceiptAnalysis,
  fetchFromGAS,
} from "../utils/financeHelper";
import {
  processFileForHeic,
  compressImageDataUrl,
} from "../utils/imageUtils";
import { computeFinanceSplit } from "../utils/financeSplit.js";
import { financeDB } from "../utils/indexedDBManager.js";
import MarqueeText from "./MarqueeText.jsx";
import { tripConfig } from "@trip-data";
import { tripStorage } from "../utils/tripStorage.js";
import {
  formatCurrency,
  getCurrencySymbol,
} from "../utils/currencyFormatter.js";
import { useModalAccessibility } from "../hooks/useModalAccessibility.js";
import { logger } from "../utils/logger.js";
import {
  hasRecordedConversion,
  enqueuePendingDelete,
  mergeFinanceRecords,
  normalizeFinanceRecordId,
  removePendingDelete,
} from "../utils/financeSync.js";
import { shouldSubmitTextInput } from "../utils/keyboard.js";
import { GasResponseError } from "../utils/gasResponse.js";

const PENDING_DELETES_STORAGE_KEY = "finance-pending-deletes";

const isPartialGasError = (error, code) =>
  error instanceof GasResponseError &&
  error.status === "partial" &&
  (!code || error.code === code);

const RecordSyncIndicator = ({ synced, syncing, syncError }) => {
  if (synced) {
    return (
      <span title="已同步" aria-label="已同步">
        <Check className="w-3 h-3 text-green-500" aria-hidden="true" />
      </span>
    );
  }

  const label = syncing
    ? "正在同步至雲端"
    : syncError
      ? `雲端同步失敗：${syncError}`
      : "尚未同步，稍後會自動重試";
  return (
    <span title={label} aria-label={label} role="status">
      <RefreshCcw
        className={`w-3 h-3 text-orange-400 ${syncing ? "animate-spin" : ""}`}
        aria-hidden="true"
      />
    </span>
  );
};

const readPendingDeletes = () => {
  try {
    const value = tripStorage.getItem(PENDING_DELETES_STORAGE_KEY);
    return value ? JSON.parse(value) : [];
  } catch {
    return [];
  }
};

const writePendingDeletes = (queue) => {
  if (queue.length === 0) {
    tripStorage.removeItem(PENDING_DELETES_STORAGE_KEY);
    return;
  }
  tripStorage.setItem(PENDING_DELETES_STORAGE_KEY, JSON.stringify(queue));
};

const AVATAR_OPTIONS = [
  ["🐶", "狗狗"],
  ["🐱", "貓咪"],
  ["🐰", "兔子"],
  ["🦊", "狐狸"],
  ["🐼", "熊貓"],
  ["🐨", "無尾熊"],
  ["🐯", "老虎"],
  ["🦁", "獅子"],
  ["🐮", "乳牛"],
  ["🐷", "小豬"],
  ["🐸", "青蛙"],
  ["🐵", "猴子"],
  ["🦄", "獨角獸"],
  ["🦖", "恐龍"],
  ["🐧", "企鵝"],
  ["🦉", "貓頭鷹"],
  ["🐤", "小雞"],
  ["🦋", "蝴蝶"],
  ["🐻", "小熊"],
  ["🐺", "野狼"],
  ["🦝", "浣熊"],
  ["🦔", "刺蝟"],
  ["🦚", "孔雀"],
  ["🦜", "鸚鵡"],
  ["🐦", "小鳥"],
  ["🐬", "海豚"],
  ["🐳", "鯨魚"],
  ["🦈", "鯊魚"],
  ["🐙", "章魚"],
  ["🦀", "螃蟹"],
  ["👻", "幽靈"],
  ["👽", "外星人"],
  ["🤖", "機器人"],
  ["👾", "遊戲怪獸"],
  ["🧑‍🚀", "太空人"],
  ["🧑‍🍳", "廚師"],
  ["🌸", "櫻花"],
  ["🌻", "向日葵"],
  ["🌿", "綠葉"],
  ["🌟", "星星"],
  ["🌞", "太陽"],
  ["🌙", "月亮"],
].map(([emoji, label]) => ({ emoji, label }));

const INITIAL_AVATAR_COUNT = 8;

// 時間格式化小工具（年/月/日 + 時:分:秒，24小時制）
const formatTime = (isoString) => {
  if (!isoString) return "";
  try {
    const date = new Date(isoString);
    return date.toLocaleString("zh-TW", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return "";
  }
};

const FinanceScreen = ({
  isDarkMode,
  theme,
  rateData,
  gasUrl,
  gasToken,
  apiKey,
  setFullPreviewImage,
  showToast,
  onOpenProductLookup,
}) => {
  const viewportPanelRef = useRef(null);
  usePanelViewport(
    viewportPanelRef,
    "--record-viewport-height",
    "recordKeyboard",
  );
  // --- 0. 輔助工具 ---
  const todayIso = React.useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);
  const todayStr = React.useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
  }, []);

  // --- 0.5. IndexedDB 初始化狀態 ---
  const [isDBReady, setIsDBReady] = useState(false);

  // --- 1. 基礎狀態 ---
  const [user, setUser] = useState(null);
  const [setupName, setSetupName] = useState("");
  const [setupAvatar, setSetupAvatar] = useState(AVATAR_OPTIONS[0].emoji);
  const [showAllAvatars, setShowAllAvatars] = useState(false);
  const [mode, setMode] = useState("finance");
  const [records, setRecords] = useState([]);
  const recordsRef = useRef(records);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false); // 🆕 頭像選單狀態
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 }); // 🆕 選單位置
  const menuButtonRef = useRef(null); // 🆕 頭像按鈕 ref
  const sourceCurrency = tripConfig.currency.source;
  const targetCurrency = tripConfig.currency.target;
  const sourceCurrencySymbol = getCurrencySymbol(sourceCurrency);
  const [showLocationConsent, setShowLocationConsent] = useState(false);
  const locationConsentDialogRef = useModalAccessibility(
    showLocationConsent,
    () => setShowLocationConsent(false),
  );

  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  // --- 1.5 位置追蹤狀態 ---
  const [enableLocationTracking, setEnableLocationTracking] = useState(() => {
    const saved = tripStorage.getItem("location-tracking", [
      "trip_agent_location_tracking",
    ]);
    const consent = tripStorage.getItem("location-sharing-consent-v1");
    return saved === "true" && consent === "true";
  });

  const toggleLocationTracking = () => {
    if (enableLocationTracking) {
      tripStorage.setItem("location-tracking", false);
      setEnableLocationTracking(false);
      showToast("已關閉雲端位置記錄", "info");
      return;
    }

    setShowUserMenu(false);
    setShowLocationConsent(true);
  };

  const confirmLocationTracking = () => {
    tripStorage.setItem("location-sharing-consent-v1", true);
    tripStorage.setItem("location-tracking", true);
    setEnableLocationTracking(true);
    setShowLocationConsent(false);
    showToast("已開啟雲端位置記錄", "success");
  };

  // --- 2. 輸入與 AI 狀態 ---
  const [inputText, setInputText] = useState("");
  const [amount, setAmount] = useState("");
  const [recordDate, setRecordDate] = useState(todayIso);
  const [splitType, setSplitType] = useState("shared");
  const [noteImages, setNoteImages] = useState([]);
  const [showSplitPanel, setShowSplitPanel] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const fileInputRef = useRef(null);
  const appendInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const skipAutoScrollRef = useRef(false); // 🆕 用於控制是否跳過自動滾動

  // --- 3. 發票批次處理狀態 ---
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptItems, setReceiptItems] = useState([]);
  const [receiptImages, setReceiptImages] = useState([]);
  const [pendingImages, setPendingImages] = useState([]); // 🆕 待處理圖片佇列
  const [processingCount, setProcessingCount] = useState(0); // 🆕 處理進度計數

  // --- 4. 編輯功能狀態 ---
  const [editingRecord, setEditingRecord] = useState(null);
  const [editContent, setEditContent] = useState("");
  const [editAmount, setEditAmount] = useState("");

  // --- 4.5. 日期收折狀態 (預設全部收折) ---
  const [expandedDates, setExpandedDates] = useState({});

  // --- 4.6. 搜尋功能狀態 ---
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  // --- 4.8. 滑動手勢切換模式 ---
  const {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    swipeDirection,
    swipeDistance,
  } = useSwipeGesture({
    onSwipeLeft: () => setMode("note"), // 往左滑（頁面往右）→ 記事
    onSwipeRight: () => setMode("finance"), // 往右滑（頁面往左）→ 記帳
    threshold: 50,
  });

  // --- 4.7. 計算當前分組狀態 ---
  const currentModeRecords = records.filter((r) => r.type === mode);
  const currentModeDates = [...new Set(currentModeRecords.map((r) => r.date))];

  const allExpanded =
    currentModeDates.length > 0 &&
    currentModeDates.every((date) => {
      // 今日預設展開 (!== false)，其餘日期預設收折 (|| false)
      return date === todayStr
        ? expandedDates[date] !== false
        : expandedDates[date] || false;
    });

  const handleToggleAllExpanded = () => {
    const newState = {};
    currentModeDates.forEach((date) => {
      newState[date] = !allExpanded;
    });
    setExpandedDates((prev) => ({ ...prev, ...newState }));
  };

  // --- 5. IndexedDB 初始化 ---
  useEffect(() => {
    const initDB = async () => {
      try {
        await financeDB.init();

        // 載入使用者資料
        const savedUser = await financeDB.loadUser();
        if (savedUser) {
          setUser(savedUser);
        } else {
          // 回退到 localStorage
          const localUser = tripStorage.getItem("finance-user", [
            "trip_agent_finance_user",
            "finance_user",
          ]);
          if (localUser) {
            const parsedUser = JSON.parse(localUser);
            setUser(parsedUser);
            await financeDB.saveUser(parsedUser); // 同步到 IndexedDB
          }
        }

        // 載入記錄
        let allRecords = await financeDB.loadAllRecords();
        if (!allRecords || allRecords.length === 0) {
          // 回退到 localStorage
          const localRecords = tripStorage.getItem("finance-records", [
            "trip_agent_finance_records",
            "finance_records",
          ]);
          if (localRecords) {
            allRecords = JSON.parse(localRecords);
            if (allRecords.length > 0) {
              await financeDB.saveRecords(allRecords); // 同步到 IndexedDB
            }
          }
        }

        setRecords(allRecords || []);
        setIsDBReady(true);
      } catch (error) {
        console.error("IndexedDB 初始化失敗:", error);
        // 回退到 localStorage
        try {
          const localUser = tripStorage.getItem("finance-user", [
            "trip_agent_finance_user",
            "finance_user",
          ]);
          const localRecords = tripStorage.getItem("finance-records", [
            "trip_agent_finance_records",
            "finance_records",
          ]);
          if (localUser) setUser(JSON.parse(localUser));
          if (localRecords) setRecords(JSON.parse(localRecords));
        } catch (e) {
          console.error("從 localStorage 讀取也失敗:", e);
        }
        setIsDBReady(true);
      }
    };

    initDB();
  }, []);

  useEffect(() => {
    const onNoteAdded = (event) => {
      const noteItem = event?.detail;
      if (!noteItem) return;
      setRecords((prev) =>
        prev.some((r) => r.id === noteItem.id) ? prev : [...prev, noteItem],
      );
    };
    const onNoteSynced = (event) => {
      const { id, synced } = event?.detail || {};
      if (!id) return;
      setRecords((prev) =>
        prev.map((r) =>
          r.id === id ? { ...r, synced: !!synced, syncing: false } : r,
        ),
      );
    };
    window.addEventListener("trip-agent:note-added", onNoteAdded);
    window.addEventListener("trip-agent:note-synced", onNoteSynced);
    return () => {
      window.removeEventListener("trip-agent:note-added", onNoteAdded);
      window.removeEventListener("trip-agent:note-synced", onNoteSynced);
    };
  }, []);

  // --- 6. Effect 與 邏輯 ---

  // 🆕 將圖片 URL 下載並轉換為 base64（改用 fetch 以獲得更穩定的結果與正確的 MIME type）
  const fetchImageAsBase64 = useCallback(async (imageUrl) => {
    if (!imageUrl) return null;
    try {
      // 添加時間戳避免快取問題
      const fetchUrl =
        imageUrl + (imageUrl.includes("?") ? "&" : "?") + "t=" + Date.now();

      const response = await fetch(fetchUrl, { mode: "cors" });
      if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);

      const blob = await response.blob();

      // 轉換 Blob 為 Base64
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64 = reader.result;
          // 基本驗證，確保回傳的是圖片 Data URL
          if (typeof base64 === "string" && base64.startsWith("data:image")) {
            // 附加檔案類型資訊給外部使用 (選擇性)
            resolve({
              base64,
              mimeType: blob.type,
            });
          } else {
            console.warn("Invalid base64 result");
            resolve(null);
          }
        };
        reader.onerror = () => {
          console.warn("FileReader error");
          resolve(null);
        };
        reader.readAsDataURL(blob);
      });
    } catch (error) {
      console.warn("Fetch image failed:", error);
      return null;
    }
  }, []);

  const handleSyncData = useCallback(
    async (isBackground = false) => {
      if (!gasUrl || !gasToken) return;
      if (!isBackground) setIsSyncing(true);

      try {
        let pendingDeletes = readPendingDeletes();
        for (const pendingDelete of pendingDeletes) {
          try {
            await uploadToGAS(
              { action: "delete", ...pendingDelete },
              gasUrl,
              gasToken,
            );
            pendingDeletes = removePendingDelete(
              pendingDeletes,
              pendingDelete.id,
            );
          } catch (error) {
            if (isPartialGasError(error, "IMAGE_DELETE_FAILED")) {
              pendingDeletes = removePendingDelete(
                pendingDeletes,
                pendingDelete.id,
              );
              continue;
            }
            logger.debug("待刪除記錄仍無法同步", pendingDelete.id, error);
          }
        }
        writePendingDeletes(pendingDeletes);

        const cloudRecords = await fetchFromGAS(gasUrl, gasToken);
        if (cloudRecords && Array.isArray(cloudRecords)) {
          // 將日期轉換為本地時間 YYYY/M/D 格式（保留補記／發票指定的日期）
          const normalizeToLocalDate = (dateStr, timestamp) => {
            if (dateStr) {
              const match = String(dateStr)
                .trim()
                .match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
              if (match) {
                return `${Number(match[1])}/${Number(match[2])}/${Number(match[3])}`;
              }
              const d = new Date(String(dateStr).replace(/-/g, "/"));
              if (!isNaN(d.getTime())) {
                return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
              }
            }
            if (timestamp) {
              const d = new Date(timestamp);
              if (!isNaN(d.getTime())) {
                return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
              }
            }
            return dateStr || "未知日期";
          };

          const formatted = cloudRecords.map((r) => ({
            ...r,
            id: String(r.id), // 強制轉為字串，確保 IndexedDB ID 類型一致
            date: normalizeToLocalDate(r.date, r.timestamp),
            amount: Number(r.amount) || 0,
            twdAmount: Number(r.twdAmount) || 0,
            targetAmount: Number(r.targetAmount ?? r.twdAmount) || 0,
            synced: true,
            hasCloudImage: !!r.image, // 🆕 標記此記錄有雲端圖片，供離線讀取使用
          }));
          // 舊 -> 新
          formatted.sort(
            (a, b) => new Date(a.timestamp) - new Date(b.timestamp),
          );
          let mergedRecords = mergeFinanceRecords({
            cloudRecords: formatted,
            localRecords: recordsRef.current,
            pendingDeletes,
          });
          const cloudRecordIds = new Set(
            formatted.map((record) => normalizeFinanceRecordId(record.id)),
          );

          for (let index = 0; index < mergedRecords.length; index += 1) {
            const record = mergedRecords[index];
            if (record.synced === true) continue;

            const recordId = normalizeFinanceRecordId(record.id);
            const action = record.imageSyncPending
              ? "add"
              : cloudRecordIds.has(recordId)
                ? "edit"
                : "add";
            let imageBase64 =
              typeof record.image === "string" &&
              record.image.startsWith("data:image")
                ? record.image
                : null;

            if (action === "add" && !imageBase64 && record.hasCloudImage) {
              const cachedImages =
                await financeDB.getImagesByRecordId(recordId);
              imageBase64 = cachedImages?.[0]?.data || null;
            }

            try {
              await uploadToGAS(
                {
                  ...record,
                  id: recordId,
                  action,
                  image: undefined,
                  imageBase64,
                  item: record.content,
                  store: record.content?.split("-")[0]?.trim() || "",
                  userName: record.user?.name || user?.name || "未知",
                  userAvatar: record.user?.avatar || user?.avatar || "👤",
                },
                gasUrl,
                gasToken,
              );
              mergedRecords[index] = {
                ...record,
                id: recordId,
                synced: true,
                syncAction: null,
                imageSyncPending: false,
                syncing: false,
                syncError: null,
              };
            } catch (error) {
              if (isPartialGasError(error, "IMAGE_UPLOAD_FAILED")) {
                mergedRecords[index] = {
                  ...record,
                  id: recordId,
                  synced: false,
                  syncAction: "add",
                  imageSyncPending: true,
                  syncing: false,
                  syncError: error.message,
                };
                continue;
              }
              logger.debug("本機記錄仍待同步", recordId, error);
              mergedRecords[index] = {
                ...record,
                id: recordId,
                syncing: false,
                syncError: error.message,
              };
            }
          }

          recordsRef.current = mergedRecords;
          setRecords(mergedRecords);

          // 同時保存到 IndexedDB
          try {
            await financeDB.saveRecords(mergedRecords);

            // 🆕 清理孤立的圖片快取（被刪除記錄的圖片）
            const validRecordIds = mergedRecords.map((r) => r.id);
            await financeDB.cleanOrphanedImages(validRecordIds);

            // 🆕 快取圖片到 IndexedDB（背景執行，快取完成後立即更新 UI）
            const recordsWithImages = mergedRecords.filter(
              (r) =>
                r.image &&
                typeof r.image === "string" &&
                r.image.startsWith("http"),
            );

            if (recordsWithImages.length > 0) {
              logger.debug(`🖼️ 開始快取 ${recordsWithImages.length} 張圖片…`);
              // 背景快取圖片
              (async () => {
                for (const record of recordsWithImages) {
                  try {
                    logger.debug(
                      `📦 檢查圖片快取: ${record.id}, URL: ${record.image?.substring(0, 50)}...`,
                    );

                    // 先檢查 IndexedDB 是否已有此圖片
                    const existingImages = await financeDB.getImagesByRecordId(
                      record.id,
                    );
                    if (
                      existingImages &&
                      existingImages.length > 0 &&
                      existingImages[0].data
                    ) {
                      // 已有快取，直接更新 UI
                      logger.debug(`✅ 已有快取，直接使用: ${record.id}`);
                      const cachedBase64 = existingImages[0].data;
                      setRecords((prev) =>
                        prev.map((r) =>
                          r.id === record.id
                            ? { ...r, image: cachedBase64 }
                            : r,
                        ),
                      );
                      continue;
                    }

                    // 下載並快取圖片
                    logger.debug(`⬇️ 下載圖片中: ${record.id}`);
                    const result = await fetchImageAsBase64(record.image);

                    if (result && result.base64) {
                      const { base64, mimeType } = result;
                      logger.debug(
                        `💾 儲存圖片到 IndexedDB: ${record.id}, type: ${mimeType}`,
                      );

                      // 嘗試從 URL 提取檔名
                      let filename = "image";
                      try {
                        const urlObj = new URL(record.image);
                        const pathname = urlObj.pathname;
                        const extracted = pathname.substring(
                          pathname.lastIndexOf("/") + 1,
                        );
                        if (extracted && extracted.length < 50) {
                          filename = extracted;
                        }
                      } catch {
                        // ignore
                      }

                      // 根據 MIME type 強制附加或修正副檔名
                      let ext = ".jpg";
                      if (mimeType === "image/png") ext = ".png";
                      else if (mimeType === "image/webp") ext = ".webp";
                      else if (mimeType === "image/gif") ext = ".gif";

                      // 如果檔名沒有副檔名，或是副檔名不匹配，則附加
                      if (!filename.toLowerCase().endsWith(ext)) {
                        // 簡單檢查是否已有任何圖片副檔名
                        if (!/\.(jpg|jpeg|png|webp|gif)$/i.test(filename)) {
                          filename += ext;
                        }
                      }

                      await financeDB.saveImage(record.id, base64, filename);

                      // 🆕 立即更新 UI，使用快取的 base64
                      setRecords((prev) =>
                        prev.map((r) =>
                          String(r.id) === String(record.id)
                            ? { ...r, image: base64 }
                            : r,
                        ),
                      );
                      logger.debug(
                        `✅ 已快取圖片: record ${record.id} (${filename})`,
                      );
                    } else {
                      console.warn(`❌ 下載圖片失敗 (返回 null): ${record.id}`);
                    }
                  } catch (err) {
                    console.warn(`❌ 快取圖片失敗 (record ${record.id}):`, err);
                  }
                }
                logger.debug(`🖼️ 圖片快取完成`);
              })();
            }
          } catch (error) {
            console.error("保存到 IndexedDB 失敗:", error);
          }

          if (!isBackground) {
            const unsyncedCount = mergedRecords.filter(
              (record) => record.synced !== true,
            ).length;
            showToast(
              unsyncedCount > 0
                ? `雲端資料已更新，仍有 ${unsyncedCount} 筆本機變更待同步`
                : "資料同步完成",
              unsyncedCount > 0 ? "info" : "success",
            );
          }
        }
      } catch (e) {
        console.error("Sync error:", e);
        if (!isBackground)
          showToast(e.message || "同步失敗，請檢查網路", "error");
      } finally {
        if (!isBackground) setIsSyncing(false);
      }
    },
    [gasUrl, gasToken, showToast, fetchImageAsBase64, user],
  );

  // 保存記錄到 IndexedDB（主要存儲）
  useEffect(() => {
    if (!isDBReady) return;

    const debounceTimer = setTimeout(() => {
      try {
        // 保存到 IndexedDB（主要存儲）
        // 只清除 base64 圖片數據，保留 URL 引用以便重新下載
        const recordsToSave = records.map((r) => {
          // 如果圖片是 URL（http 開頭），保留它
          // 如果是 base64 數據，清除它（因為已單獨存儲）
          const imageValue =
            r.image && typeof r.image === "string" && r.image.startsWith("http")
              ? r.image // 保留 URL
              : null; // 清除 base64 數據

          return {
            ...r,
            image: imageValue,
            // `syncing` is a transient UI state. A reload must never revive
            // an old spinner after the request has already ended.
            syncing: false,
            // 🆕 確保保留 hasCloudImage 標記，若原始資料有圖片（base64或URL）也視為有圖片
            hasCloudImage: r.hasCloudImage || !!r.image,
          };
        });

        financeDB.saveRecords(recordsToSave).catch((error) => {
          console.error("保存到 IndexedDB 失敗:", error);
        });
      } catch (e) {
        console.error("保存錯誤:", e);
      }
    }, 500);

    return () => clearTimeout(debounceTimer);
  }, [records, isDBReady]);

  // 🆕 初始載入時從 IndexedDB 獲取快取的圖片（僅初始化時執行一次）
  const hasLoadedImagesRef = useRef(false);

  useEffect(() => {
    if (!isDBReady || hasLoadedImagesRef.current || records.length === 0)
      return;

    const loadImagesFromIndexedDB = async () => {
      // 找出有圖片 URL 但可能有 IndexedDB 快取的記錄
      const recordsToCheck = records.filter(
        (r) =>
          r.hasCloudImage ||
          (r.image &&
            typeof r.image === "string" &&
            r.image.startsWith("http")),
      );

      if (recordsToCheck.length === 0) {
        hasLoadedImagesRef.current = true;
        return;
      }

      try {
        const updatedRecords = [];

        for (const record of recordsToCheck) {
          const cachedImages = await financeDB.getImagesByRecordId(record.id);
          if (cachedImages && cachedImages.length > 0 && cachedImages[0].data) {
            // 有快取的 base64 圖片，使用它
            updatedRecords.push({
              id: record.id,
              image: cachedImages[0].data,
            });
          }
        }

        if (updatedRecords.length > 0) {
          setRecords((prevRecords) =>
            prevRecords.map((r) => {
              // 強制使用 String 比較 ID，確保安全性
              const cached = updatedRecords.find(
                (u) => String(u.id) === String(r.id),
              );
              if (cached) {
                return { ...r, image: cached.image };
              }
              return r;
            }),
          );
          logger.debug(
            `✅ 從 IndexedDB 載入了 ${updatedRecords.length} 張快取圖片`,
          );
        }

        hasLoadedImagesRef.current = true;
      } catch (error) {
        console.error("Failed to load images from IndexedDB:", error);
        hasLoadedImagesRef.current = true;
      }
    };

    loadImagesFromIndexedDB();
  }, [isDBReady, records]); // 只在初始化完成且有記錄時執行

  useEffect(() => {
    // 只在非 modal 操作時自動滾動
    if (
      !editingRecord &&
      !skipAutoScrollRef.current &&
      !showReceiptModal &&
      messagesEndRef.current
    ) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
    // 重置 flag
    skipAutoScrollRef.current = false;
  }, [records, mode, noteImages, editingRecord, showReceiptModal]);

  // 🆕 點擊外部關閉使用者選單
  useEffect(() => {
    const handleClickOutside = (event) => {
      // 檢查點擊是否在選單按鈕或選單內
      const isMenuButton = menuButtonRef.current?.contains(event.target);
      const isMenu = event.target.closest(".user-menu-portal");
      if (showUserMenu && !isMenuButton && !isMenu) {
        setShowUserMenu(false);
      }
    };

    if (showUserMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [showUserMenu]);

  // 🆕 控制 Modal 打開時禁用頁面滾動
  useEffect(() => {
    if (showReceiptModal) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [showReceiptModal]);

  // 🆕 計算並更新選單位置
  const updateMenuPosition = useCallback(() => {
    if (menuButtonRef.current) {
      const rect = menuButtonRef.current.getBoundingClientRect();
      setMenuPosition({
        top: rect.bottom + 8,
        left: rect.left,
      });
    }
  }, []);

  // 🆕 當選單開啟時更新位置，並監聽滾動/resize
  useEffect(() => {
    if (showUserMenu) {
      updateMenuPosition();
      window.addEventListener("scroll", updateMenuPosition, true);
      window.addEventListener("resize", updateMenuPosition);
      return () => {
        window.removeEventListener("scroll", updateMenuPosition, true);
        window.removeEventListener("resize", updateMenuPosition);
      };
    }
  }, [showUserMenu, updateMenuPosition]);

  useEffect(() => {
    if (gasUrl && gasToken && user) {
      handleSyncData(true);
      const intervalId = setInterval(
        () => {
          logger.debug("⏰ 觸發背景同步…");
          handleSyncData(true);
        },
        10 * 60 * 1000,
      );
      return () => clearInterval(intervalId);
    }
  }, [gasUrl, gasToken, user, handleSyncData]);

  // --- 6. 核心操作邏輯 ---

  const scrollToRecord = (recordId) => {
    const element = document.getElementById(`record-${recordId}`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      element.classList.add("ring-2", "ring-sky-400", "ring-offset-2");
      setTimeout(() => {
        element?.classList.remove("ring-2", "ring-sky-400", "ring-offset-2");
      }, 2000);
    }
  };

  const getSearchResults = () => {
    if (!searchQuery.trim()) return [];
    const query = searchQuery.toLowerCase();
    return records
      .filter((r) => r.type === mode)
      .filter(
        (r) =>
          r.content?.toLowerCase().includes(query) ||
          r.amount?.toString().includes(query),
      );
  };

  const handleUserSetup = async () => {
    if (!setupName.trim()) return;
    const newUser = { name: setupName, avatar: setupAvatar };

    try {
      // 保存到 IndexedDB（主要存儲）
      await financeDB.saveUser(newUser);
    } catch (error) {
      console.error("保存使用者資料到 IndexedDB 失敗:", error);
    }

    setUser(newUser);
    showToast(`歡迎, ${setupName}!`);
  };

  const handleLogout = async () => {
    if (window.confirm("確定要登出並重設使用者身分嗎？(紀錄不會被刪除)")) {
      try {
        // 從 IndexedDB 刪除
        await financeDB.deleteUser();
      } catch (error) {
        console.error("從 IndexedDB 刪除使用者資料失敗:", error);
      }

      setUser(null);
      setSetupName("");
    }
  };

  const handleImageSelect = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    if (mode === "note") {
      const base64Promises = files.map(async (file) => {
        const processedFile = await processFileForHeic(file, () =>
          showToast("正在轉換 HEIC 圖片，請稍候...", "info"),
        );
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (event) => resolve(event.target.result);
          reader.readAsDataURL(processedFile);
        });
      });
      try {
        const newImages = await Promise.all(base64Promises);
        setNoteImages((prev) => [...prev, ...newImages]);
      } catch (err) {
        console.error("Image read error", err);
      }
      e.target.value = "";
      return;
    }

    if (apiKey) {
      // 🆕 批次模式：先處理成 base64 並加入待處理區，不立即辨識
      const base64Promises = files.map(async (file) => {
        const processedFile = await processFileForHeic(file, () =>
          showToast("正在轉換 HEIC 圖片，請稍候...", "info"),
        );
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (event) => resolve(event.target.result);
          reader.readAsDataURL(processedFile);
        });
      });

      try {
        const newImages = await Promise.all(base64Promises);
        setPendingImages((prev) => [...prev, ...newImages]);
        setShowReceiptModal(true);
      } catch (err) {
        console.error("Image read error", err);
      }
    } else {
      const file = files[0];
      const processedFile = await processFileForHeic(file, () =>
        showToast("正在轉換 HEIC 圖片...", "info"),
      );
      const reader = new FileReader();
      reader.onload = (e) => {
        setNoteImages([e.target.result]);
      };
      reader.readAsDataURL(processedFile);
    }
    e.target.value = "";
  };

  const removeNoteImage = (indexToRemove) => {
    setNoteImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleAppendImage = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    // 與 handleImageSelect 邏輯類似，加入 pending
    const base64Promises = files.map(async (file) => {
      const processedFile = await processFileForHeic(file, () =>
        showToast("正在轉換 HEIC 圖片，請稍候...", "info"),
      );
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve(event.target.result);
        reader.readAsDataURL(processedFile);
      });
    });

    try {
      const newImages = await Promise.all(base64Promises);
      setPendingImages((prev) => [...prev, ...newImages]);
    } catch (err) {
      console.error("Image append error", err);
    }
    e.target.value = "";
  };

  // 🆕 執行批次辨識
  const handleStartBatchAnalysis = async () => {
    if (pendingImages.length === 0) return;

    setIsScanning(true);
    setProcessingCount(0);

    // 將待處理圖片壓縮後移入已處理列表 (視覺上保留在 Modal 中並減少上傳體積)
    const imagesToProcess = await Promise.all(
      pendingImages.map((img) => compressImageDataUrl(img, 400).catch(() => img)),
    );
    setPendingImages([]);
    setReceiptImages((prev) => [...prev, ...imagesToProcess]);

    const startIdx = receiptImages.length;
    let successCount = 0;
    let failCount = 0;

    try {
      // 逐張辨識以更新進度，避免畫面停頓太久
      for (let i = 0; i < imagesToProcess.length; i++) {
        const img = imagesToProcess[i];
        try {
          setProcessingCount(i + 1);

          const result = await parseReceiptWithGemini(
            img,
            apiKey,
            undefined,
            tripConfig.currency.source,
            new Date(tripConfig.startDate).getFullYear(),
          );
          const globalImgIndex = startIdx + i;
          const normalized = normalizeReceiptAnalysis(result, {
            fallbackDate: todayStr,
          });

          const newItems = normalized.items.map((item, itemIdx) => ({
            id: Date.now() + globalImgIndex * 1000 + itemIdx,
            name: item.name,
            amount: item.amount,
            date: normalized.receiptDate,
            store: normalized.store,
            splitType: "shared",
            selected: true,
            sourceImage: img,
          }));

          setReceiptItems((prev) => [...prev, ...newItems]);
          successCount += 1;
        } catch (err) {
          failCount += 1;
          console.error(`Image ${i} analysis failed`, err);
        }
      }

      if (successCount > 0 && failCount === 0) {
        showToast(`已完成 ${successCount} 張發票辨識`);
      } else if (successCount > 0 && failCount > 0) {
        showToast(
          `完成 ${successCount} 張發票辨識，${failCount} 張失敗`,
          "error",
        );
      } else {
        showToast("發票辨識失敗，請確認照片清晰度後重試", "error");
      }
    } catch (error) {
      console.error("Scanning error:", error);
      showToast("部分發票辨識失敗", "error");
    } finally {
      setIsScanning(false);
      setProcessingCount(0);
    }
  };

  const handleRemoveReceiptImage = (indexToRemove) => {
    // 1. 移除圖片
    const imgToRemove = receiptImages[indexToRemove];
    setReceiptImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));

    // 2. 移除該圖片關聯的項目
    setReceiptItems((prev) =>
      prev.filter((item) => item.sourceImage !== imgToRemove),
    );
  };

  const addRecord = async (
    content,
    val,
    imageBase64,
    customType = null,
    customDate = null,
  ) => {
    const targetMode = customType || mode;
    const currentRate = rateData?.current ?? 0;

    // 使用選擇日期或本地時間格式化日期 (YYYY/M/D)
    const rawDate = customDate || recordDate;
    let localDate = todayStr;
    if (typeof rawDate === "string" && rawDate.trim()) {
      const m = rawDate.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (m) {
        localDate = `${Number(m[1])}/${Number(m[2])}/${Number(m[3])}`;
      }
    }

    // ✅ 圖片儲存到 IndexedDB，state 中先保留以立即顯示
    const newItem = {
      id: Date.now() + Math.random(),
      type: targetMode,
      ...(targetMode === "finance" ? { splitType } : { completed: false }),
      date: localDate,
      timestamp: new Date().toISOString(),
      user: user,
      content: content,
      amount: targetMode === "finance" ? parseFloat(val) : 0,
      twdAmount:
        targetMode === "finance"
          ? Math.round(parseFloat(val) * currentRate)
          : 0,
      targetAmount:
        targetMode === "finance"
          ? Math.round(parseFloat(val) * currentRate)
          : 0,
      rate: currentRate,
      image: imageBase64, // 臨時顯示，等 IndexedDB 儲存完成
      hasCloudImage: !!imageBase64,
      synced: false,
      syncAction: "add",
      syncing: Boolean(gasUrl && gasToken),
      syncError: null,
    };

    // ✅ 儲存到 IndexedDB
    if (imageBase64) {
      try {
        await financeDB.saveImage(newItem.id, imageBase64);
      } catch (err) {
        console.error("IndexedDB 儲存失敗:", err);
      }
    }

    // Finish the local transaction before presenting the record as saved.
    // The background snapshot is debounced and may not run before a reload.
    await financeDB.saveRecord({
      ...newItem,
      image: null,
      syncing: false,
    });
    setRecords((prev) => [...prev, newItem]);

    if (gasUrl && gasToken) {
      // ✅ 上傳至雲端
      uploadToGAS(
        {
          ...newItem,
          action: "add",
          imageBase64: imageBase64,
          store: newItem.content ? newItem.content.split("-")[0]?.trim() : "",
          item: newItem.content,
          userName: user.name,
          userAvatar: user.avatar,
        },
        gasUrl,
        gasToken,
      )
        .then(() => {
          setRecords((prev) =>
            prev.map((r) =>
              r.id === newItem.id
                ? {
                    ...r,
                    synced: true,
                    syncAction: null,
                    syncing: false,
                    syncError: null,
                  }
                : r,
            ),
          );
        })
        .catch((error) => {
          if (isPartialGasError(error, "IMAGE_UPLOAD_FAILED")) {
            setRecords((prev) =>
              prev.map((record) =>
                record.id === newItem.id
                  ? {
                      ...record,
                      synced: false,
                      syncAction: "add",
                      imageSyncPending: true,
                      syncing: false,
                      syncError: error.message,
                    }
                  : record,
              ),
            );
            showToast(error.message, "info");
            return;
          }
          logger.debug("新增紀錄仍待同步", newItem.id, error);
          setRecords((prev) =>
            prev.map((record) =>
              record.id === newItem.id
                ? {
                    ...record,
                    syncing: false,
                    syncError: error.message,
                  }
                : record,
            ),
          );
          showToast(
            `已記在本機；${error.message || "雲端同步失敗，稍後會自動重試"}`,
            "error",
          );
        });
    }

    // 返回 timestamp 以供後續使用（如滾動）
    return newItem.timestamp;
  };

  const handleManualSubmit = async () => {
    if (mode === "finance" && !amount) {
      showToast("請輸入金額", "error");
      return;
    }
    if (mode === "note" && !inputText && noteImages.length === 0) return;

    setIsUploading(true);

    try {
      if (noteImages.length > 0) {
        // ✅ 記事模式：壓縮圖片後上傳至雲端
        for (let idx = 0; idx < noteImages.length; idx++) {
          const img = noteImages[idx];
          const content = idx === 0 ? inputText : "";

          // 壓縮圖片（減少雲端頻寬消耗）
          const compressedImg = await compressImageDataUrl(img, 400);
          await addRecord(content, amount, compressedImg);

          // 微小延遲避免請求過快
          if (idx < noteImages.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
        }
        showToast(
          `已在本機保存 ${noteImages.length} 則記事，雲端狀態請查看紀錄圖示`,
        );
      } else {
        await addRecord(inputText, amount, null);
      }

      setInputText("");
      setAmount("");
      setRecordDate(todayIso);
      setNoteImages([]);
    } catch (err) {
      console.error("提交失敗:", err);
      showToast("發送失敗，請重試", "error");
    } finally {
      setIsUploading(false);
    }
  };

  const handleBatchConfirm = async () => {
    const itemsToImport = receiptItems.filter((i) => i.selected && i.name);
    if (itemsToImport.length === 0) {
      setShowReceiptModal(false);
      return;
    }

    setIsUploading(true);

    try {
      const currentRate = rateData?.current ?? 0;
      const now = new Date();
      const localDate = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;

      const localItems = [];
      const uploadItems = [];

      // 用來追蹤哪些 sourceImage 已經被處理過（用於 Upload Payload 去重）
      const processedImages = new Set();

      let firstRecordTimestamp = null;
      let globalImgIndex = 0;

      for (const item of itemsToImport) {
        const itemImg = item.sourceImage || null;
        let imageForUpload = null;

        // 圖片去重邏輯：只對第一次出現的圖檔做上傳
        if (itemImg && !processedImages.has(itemImg)) {
          imageForUpload = itemImg;
          processedImages.add(itemImg);
        }

        const newItemId = Date.now() + Math.random() + globalImgIndex;
        globalImgIndex++;

        // 共用欄位
        const commonFields = {
          id: newItemId,
          type: "finance",
          splitType: item.splitType === "personal" ? "personal" : "shared",
          date: item.date || localDate,
          timestamp: new Date().toISOString(),
          user: user,
          content: item.name,
          amount: parseFloat(item.amount) || 0,
          twdAmount: Math.round((parseFloat(item.amount) || 0) * currentRate),
          targetAmount: Math.round(
            (parseFloat(item.amount) || 0) * currentRate,
          ),
          rate: currentRate,
          synced: false,
        };

        // Local Item: 對於本地顯示，如果該項目所屬的圖片是第一張，則本地也顯示第一張
        // 這樣列表上就不會每個項目都重複顯示圖片
        let imageForLocal = null;
        if (itemImg === imageForUpload) {
          imageForLocal = itemImg;
        }

        const localItem = {
          ...commonFields,
          image: imageForLocal,
          hasCloudImage: !!imageForLocal,
        };

        // Upload Item (傳給 GAS)
        const uploadItem = {
          ...commonFields,
          store:
            item.store ||
            (item.name ? item.name.split("-")[0]?.trim() : ""),
          imageBase64: imageForUpload, // 只有第一次出現時才有值
          userName: user.name,
          userAvatar: user.avatar,
        };

        localItems.push(localItem);
        uploadItems.push(uploadItem);

        if (!firstRecordTimestamp) firstRecordTimestamp = localItem.timestamp;
      }

      // 2. 更新 Local State & IndexedDB
      // 先寫入 IndexedDB
      for (const item of localItems) {
        if (item.image) {
          try {
            await financeDB.saveImage(item.id, item.image);
          } catch (err) {
            console.error("IndexedDB 儲存失敗:", err);
          }
        }
      }

      // Commit the import as one local transaction before showing success.
      await financeDB.saveRecordBatch(
        localItems.map((item) => ({ ...item, image: null, syncing: false })),
      );
      setRecords((prev) => [...prev, ...localItems]);

      // 3. 執行批次上傳
      if (gasUrl && gasToken) {
        uploadToGAS(
          {
            action: "addBatch",
            items: uploadItems,
            userName: user.name,
            userAvatar: user.avatar,
          },
          gasUrl,
          gasToken,
        )
          .then((res) => {
            setRecords((prev) =>
              prev.map((record) => {
                const matched = localItems.find(
                  (localItem) => localItem.id === record.id,
                );
                return matched
                  ? {
                      ...record,
                      synced: true,
                      syncAction: null,
                      imageSyncPending: false,
                    }
                  : record;
              }),
            );
            showToast(
              `雲端同步完成 (新增 ${res.createdCount ?? itemsToImport.length} 筆)`,
            );
          })
          .catch((error) => {
            if (isPartialGasError(error, "IMAGE_UPLOAD_FAILED")) {
              const failedIds = new Set(
                (error.response.imageFailureIds || []).map(String),
              );
              setRecords((prev) =>
                prev.map((record) => {
                  const matched = localItems.find(
                    (localItem) => localItem.id === record.id,
                  );
                  if (!matched) return record;
                  const imageSyncPending = failedIds.has(String(record.id));
                  return {
                    ...record,
                    synced: !imageSyncPending,
                    syncAction: imageSyncPending ? "add" : null,
                    imageSyncPending,
                  };
                }),
              );
              showToast(error.message, "info");
              return;
            }
            logger.debug("批次紀錄仍待同步", error);
            showToast(error.message || "雲端同步失敗，請稍後重試", "error");
          });
      }

      // 4. 清理並關閉 Modal
      setShowReceiptModal(false);
      setReceiptImages([]);
      setPendingImages([]);
      setReceiptItems([]);

      // 5. 滾動到第一筆新增的紀錄
      showToast(`已匯入 ${itemsToImport.length} 筆消費紀錄 (批次處理)`);

      requestAnimationFrame(() => {
        if (firstRecordTimestamp) {
          const element = document.getElementById(
            `record-${firstRecordTimestamp}`,
          );
          if (element) {
            setTimeout(() => {
              element.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 100);
          }
        }
      });
    } catch (error) {
      console.error("Batch Confirm Error:", error);
      showToast("批次匯入失敗", "error");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (id, type) => {
    if (!window.confirm("確定要刪除這筆紀錄嗎？(連動雲端刪除)")) return;

    const normalizedId = normalizeFinanceRecordId(id);
    const record = recordsRef.current.find(
      (item) => normalizeFinanceRecordId(item.id) === normalizedId,
    );
    const shouldDeleteFromCloud = record?.syncAction !== "add";
    if (shouldDeleteFromCloud) {
      writePendingDeletes(
        enqueuePendingDelete(readPendingDeletes(), { id: normalizedId, type }),
      );
    }

    // ✅ 刪除 IndexedDB 中的記錄和圖片
    try {
      await financeDB.deleteRecord(id);
    } catch (err) {
      console.error("從 IndexedDB 刪除失敗:", err);
      if (shouldDeleteFromCloud)
        writePendingDeletes(
          removePendingDelete(readPendingDeletes(), normalizedId),
        );
      showToast("無法刪除本機紀錄，請確認裝置儲存空間後重試", "error");
      return;
    }

    setRecords((prev) => {
      const nextRecords = prev.filter(
        (item) => normalizeFinanceRecordId(item.id) !== normalizedId,
      );
      recordsRef.current = nextRecords;
      return nextRecords;
    });
    if (gasUrl && gasToken && shouldDeleteFromCloud) {
      try {
        await uploadToGAS(
          { action: "delete", id: normalizedId, type },
          gasUrl,
          gasToken,
        );
        writePendingDeletes(
          removePendingDelete(readPendingDeletes(), normalizedId),
        );
      } catch (error) {
        if (isPartialGasError(error, "IMAGE_DELETE_FAILED")) {
          writePendingDeletes(
            removePendingDelete(readPendingDeletes(), normalizedId),
          );
          showToast(error.message, "info");
        } else {
          showToast("已從本機刪除，恢復連線後會重試雲端刪除", "error");
        }
      }
    }
  };

  const startEditing = (record) => {
    setEditingRecord(record);
    setEditContent(record.content || "");
    setEditAmount(record.amount || "");
  };

  const cancelEditing = () => {
    setEditingRecord(null);
    setEditContent("");
    setEditAmount("");
  };

  const saveEdit = async () => {
    if (!editingRecord) return;

    if (editingRecord.type === "finance" && !editAmount) {
      showToast("金額不能為空", "error");
      return;
    }

    const currentRate = rateData?.current ?? editingRecord.rate ?? 0;
    const newAmount =
      editingRecord.type === "finance" ? parseFloat(editAmount) : 0;
    const newTwdAmount =
      editingRecord.type === "finance"
        ? Math.round(newAmount * currentRate)
        : 0;

    // 1. 前端樂觀更新 (UI Update)
    const updatedRecords = records.map((r) => {
      if (r.id === editingRecord.id) {
        return {
          ...r,
          content: editContent,
          amount: newAmount,
          twdAmount: newTwdAmount,
          targetAmount: newTwdAmount,
          synced: false,
          syncAction: r.syncAction === "add" ? "add" : "edit",
        };
      }
      return r;
    });
    const changed = updatedRecords.find(
      (record) => record.id === editingRecord.id,
    );
    try {
      await financeDB.saveRecord({
        ...changed,
        image:
          typeof changed.image === "string" && changed.image.startsWith("http")
            ? changed.image
            : null,
        syncing: false,
      });
    } catch {
      showToast("無法儲存修改，請保留編輯內容並確認裝置儲存空間", "error");
      return;
    }
    setRecords(updatedRecords);
    showToast("已在本機更新，雲端狀態請查看紀錄圖示", "success");
    cancelEditing();

    // 2. 後端同步 (Cloud Sync)
    if (gasUrl && gasToken) {
      try {
        await uploadToGAS(
          {
            action: "edit",
            id: editingRecord.id,
            type: editingRecord.type,
            content: editContent,
            amount: newAmount,
            twdAmount: newTwdAmount,
            targetAmount: newTwdAmount,
            item: editContent,
            store: editContent.split("-")[0]?.trim(),
          },
          gasUrl,
          gasToken,
        );

        setRecords((prev) =>
          prev.map((r) =>
            r.id === editingRecord.id
              ? { ...r, synced: true, syncAction: null }
              : r,
          ),
        );
        showToast("同步更新成功");
      } catch (error) {
        console.error("Edit upload failed:", error);
        showToast("雲端更新失敗，請檢查網路", "error");
      }
    }
  };

  // --- 8. 渲染 UI ---

  if (!user) {
    return (
      <div
        ref={viewportPanelRef}
        className={`journal-finance flex flex-col items-center justify-center min-h-[60vh] p-6 space-y-6 animate-fadeIn`}
      >
        <div
          className={`journal-panel journal-finance-setup w-full max-w-sm backdrop-blur-2xl border rounded-[2rem] p-8 shadow-lg text-center space-y-6 ${isDarkMode ? "bg-slate-900/70 border-white/10 ring-1 ring-white/10 shadow-black/5" : "bg-white/70 border-white/40 ring-1 ring-black/5 shadow-black/5"}`}
        >
          <div className="space-y-2">
            <h2 className={`text-2xl font-bold ${theme.text}`}>
              歡迎使用旅程記帳
            </h2>
            <p className={`text-sm ${theme.textSec}`}>
              輸入暱稱即可開始，頭像可使用預設值
            </p>
          </div>
          <div className="space-y-4">
            <label
              htmlFor="userSetupName"
              className={`block text-sm font-bold ${theme.text}`}
            >
              暱稱
            </label>
            <input
              type="text"
              id="userSetupName"
              name="userSetupName"
              autoComplete="off"
              spellCheck={false}
              placeholder="例如：爸爸…"
              value={setupName}
              onChange={(e) => setSetupName(e.target.value)}
              style={{ fontSize: "16px" }}
              className={`w-full rounded-lg border p-3 text-center font-bold transition-[border-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 ${isDarkMode ? "bg-neutral-800 border-neutral-700 text-white focus-visible:border-sky-500 focus-visible:ring-sky-500/20" : "bg-stone-50 border-stone-300 text-stone-800 focus-visible:border-[#5D737E] focus-visible:ring-[#5D737E]/20"}`}
            />
            <button
              onClick={handleUserSetup}
              disabled={!setupName.trim()}
              className={`w-full py-3 rounded-lg font-bold text-white shadow-lg transition-[background-color,box-shadow,opacity,transform] active:scale-95
                ${setupName ? (isDarkMode ? "bg-sky-600 hover:bg-sky-700" : "bg-[#5D737E] hover:bg-[#4A606A]") : "bg-stone-300 cursor-not-allowed"}`}
            >
              開始記錄
            </button>
          </div>
          <details className="journal-avatar-options">
            <summary>
              <span aria-hidden="true">{setupAvatar}</span>
              <span>變更頭像（選填）</span>
            </summary>
            <div className="flex flex-wrap justify-center gap-2 p-2">
              {(showAllAvatars
                ? AVATAR_OPTIONS
                : AVATAR_OPTIONS.slice(0, INITIAL_AVATAR_COUNT)
              ).map(({ emoji, label }) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`選擇${label}頭像`}
                  aria-pressed={setupAvatar === emoji}
                  onClick={() => setSetupAvatar(emoji)}
                  className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg border p-2 text-2xl transition-[background-color,border-color,box-shadow,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${setupAvatar === emoji ? (isDarkMode ? "bg-sky-600/30 border-sky-500 scale-110 shadow-md" : "bg-sky-100 border-sky-400 scale-110 shadow-md") : isDarkMode ? "border-neutral-700 hover:bg-neutral-800/50" : "border-transparent hover:bg-black/5"}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-expanded={showAllAvatars}
              onClick={() => setShowAllAvatars((current) => !current)}
              className={`min-h-11 rounded-xl px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${isDarkMode ? "text-sky-300 hover:bg-white/10" : "text-sky-700 hover:bg-sky-50"}`}
            >
              {showAllAvatars
                ? "收合頭像"
                : `更多頭像（${AVATAR_OPTIONS.length - INITIAL_AVATAR_COUNT}）`}
            </button>
          </details>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={viewportPanelRef}
      className={`journal-finance px-4 pb-24 animate-fadeIn flex flex-col min-h-[calc(100vh-85px)] relative`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      {/* 🆕 滑動箭頭指示器 - 往左滑時顯示右側箭頭 */}
      <div
        className={`fixed right-2 top-1/2 z-50 pointer-events-none transition-all duration-200 ${
          swipeDirection === "left"
            ? "opacity-100 scale-100"
            : "opacity-0 scale-75"
        }`}
        style={{
          transform: `translateY(-50%) translateX(${swipeDirection === "left" ? -swipeDistance * 0.3 : 0}px)`,
        }}
      >
        <div
          className={`p-2.5 rounded-full shadow-lg backdrop-blur-md ${
            isDarkMode
              ? "bg-sky-500/90 ring-1 ring-sky-400/30"
              : "bg-sky-500/90 ring-1 ring-sky-400/50"
          }`}
        >
          <ChevronRight className="w-5 h-5 text-white" />
        </div>
      </div>

      {/* 🆕 滑動箭頭指示器 - 往右滑時顯示左側箭頭 */}
      <div
        className={`fixed left-2 top-1/2 z-50 pointer-events-none transition-all duration-200 ${
          swipeDirection === "right"
            ? "opacity-100 scale-100"
            : "opacity-0 scale-75"
        }`}
        style={{
          transform: `translateY(-50%) translateX(${swipeDirection === "right" ? swipeDistance * 0.3 : 0}px)`,
        }}
      >
        <div
          className={`p-2.5 rounded-full shadow-lg backdrop-blur-md ${
            isDarkMode
              ? "bg-sky-500/90 ring-1 ring-sky-400/30"
              : "bg-sky-500/90 ring-1 ring-sky-400/50"
          }`}
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </div>
      </div>
      {/* 主卡片容器：內容多時自然撐開 */}
      <div
        className={`journal-panel journal-finance-card flex-1 flex flex-col backdrop-blur-xl border rounded-[2rem] transition-all duration-300 ${isDarkMode ? "bg-slate-900/50 border-white/20 ring-1 ring-white/5 shadow-xl shadow-black/10" : "bg-white/75 border-white/60 ring-1 ring-black/5 shadow-xl shadow-black/10"}`}
      >
        {/* Header */}
        <div
          className={`journal-finance-header journal-record-toolbar shrink-0 p-4 border-b backdrop-blur-xl transition-all duration-300 ${isDarkMode ? "border-white/20 bg-neutral-800/50 ring-1 ring-white/5" : "border-stone-200/60 bg-white/70 ring-1 ring-black/5"}`}
        >
          <div className="journal-finance-toolbar journal-record-toolbar-row flex items-center justify-between">
            <div className="journal-finance-account journal-record-identity flex items-center gap-3">
              {/* 🆕 頭像按鈕 - 點擊顯示選單 */}
              {user && (
                <>
                  <button
                    ref={menuButtonRef}
                    onClick={() => setShowUserMenu(!showUserMenu)}
                    className="w-10 h-10 rounded-full flex items-center justify-center bg-stone-100 text-2xl shadow-sm border border-white/50 hover:scale-105 active:scale-95 transition-transform"
                    title="使用者選單"
                    aria-label="使用者選單"
                    aria-expanded={showUserMenu}
                  >
                    {user.avatar}
                  </button>

                  {/* 🆕 使用者選單下拉 - 使用 Portal 渲染到 body */}
                  {showUserMenu &&
                    createPortal(
                      <div
                        className={`user-menu-portal fixed z-[9999] min-w-[160px] rounded-xl border shadow-xl overflow-hidden animate-fadeIn ${
                          isDarkMode
                            ? "bg-neutral-900/85 border-white/10 backdrop-blur-lg ring-1 ring-white/5 shadow-lg"
                            : "bg-white/90 border-white/40 backdrop-blur-lg ring-1 ring-black/5 shadow-lg"
                        }`}
                        style={{
                          top: menuPosition.top,
                          left: menuPosition.left,
                        }}
                      >
                        <div
                          className={`px-4 py-3 border-b ${isDarkMode ? "border-white/10" : "border-stone-200/50"}`}
                        >
                          <div
                            className={`text-sm font-bold ${isDarkMode ? "text-white" : "text-stone-800"}`}
                          >
                            {user.name}
                          </div>
                          <div
                            className={`text-xs ${isDarkMode ? "text-neutral-400" : "text-stone-500"}`}
                          >
                            點選帳號按鈕或外側可關閉
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enableLocationTracking}
                          aria-label="雲端位置記錄"
                          onClick={() => {
                            toggleLocationTracking();
                            // setShowUserMenu(false); // 點擊開關不關閉選單，方便查看狀態
                          }}
                          className={`w-full text-left px-4 py-3 text-sm flex items-center justify-between transition-colors ${
                            isDarkMode
                              ? "text-neutral-300 hover:bg-neutral-800"
                              : "text-stone-600 hover:bg-stone-50"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <MapPin className="w-4 h-4" />
                            <span>雲端位置記錄</span>
                          </div>
                          <div
                            className={`w-9 h-5 rounded-full relative transition-colors ${enableLocationTracking ? "bg-green-500" : "bg-gray-300"}`}
                          >
                            <div
                              className={`absolute top-1 left-1 bg-white w-3 h-3 rounded-full transition-transform ${enableLocationTracking ? "translate-x-4" : ""}`}
                            />
                          </div>
                        </button>

                        {currentModeRecords.length > 0 && (
                          <button
                            onClick={handleToggleAllExpanded}
                            className={`w-full px-4 py-3 flex items-center gap-2 text-left text-sm transition-all active:scale-95 ${
                              allExpanded
                                ? isDarkMode
                                  ? "bg-sky-600/20 border-sky-500/50 text-sky-400"
                                  : "bg-sky-50 border-sky-200 text-sky-600"
                                : isDarkMode
                                  ? "bg-neutral-800/80 border-white/10 text-neutral-400 hover:text-sky-400 hover:border-sky-500/50"
                                  : "bg-white/60 border-white/30 text-stone-500 hover:text-sky-600 hover:border-sky-400/50"
                            }`}
                            title={allExpanded ? "全部收折" : "全部展開"}
                          >
                            <ChevronsUpDown className="w-3.5 h-3.5" />
                            <span>{allExpanded ? "全部收折" : "全部展開"}</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            handleLogout();
                            setShowUserMenu(false);
                          }}
                          className={`w-full px-4 py-3 flex items-center gap-2 text-left transition-colors ${
                            isDarkMode
                              ? "hover:bg-red-500/20 text-red-400"
                              : "hover:bg-red-50 text-red-600"
                          }`}
                        >
                          <LogOut className="w-4 h-4" />
                          <span className="text-sm font-medium">登出</span>
                        </button>
                      </div>,
                      document.body,
                    )}
                </>
              )}

              {user && (
                <div
                  className={`journal-finance-account-name journal-record-name text-base font-bold ${theme.text} self-center`}
                >
                  {user.name}
                </div>
              )}
            </div>

            {/* 模式切換與操作按鈕共用單行工具列。 */}
            <div className="journal-finance-tools journal-record-toolbar-controls flex items-center gap-1">
              <div
                className={`journal-finance-modes flex p-1 rounded-xl border gap-1 ${isDarkMode ? "bg-neutral-900/60 border-white/10" : "bg-stone-100/80 border-white/30"}`}
              >
                <button
                  onClick={() => setMode("finance")}
                  data-journal-mode="finance"
                  aria-pressed={mode === "finance"}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all whitespace-nowrap ${mode === "finance" ? (isDarkMode ? "bg-sky-600 text-white shadow-lg hover:shadow-sky-600/50 hover:bg-sky-700" : "bg-[#5D737E] text-white shadow-md hover:shadow-lg hover:bg-[#4A606A]") : isDarkMode ? "text-neutral-400 bg-transparent hover:text-neutral-200 hover:bg-neutral-700/30" : "text-stone-600 bg-transparent hover:text-stone-700 hover:bg-stone-200/50"}`}
                >
                  <DollarSign className="w-3.5 h-3.5 inline mr-0.5" />
                  記帳
                </button>
                <button
                  onClick={() => setMode("note")}
                  data-journal-mode="note"
                  aria-pressed={mode === "note"}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all whitespace-nowrap ${mode === "note" ? (isDarkMode ? "bg-orange-600 text-white shadow-lg hover:shadow-orange-600/50 hover:bg-orange-700" : "bg-orange-500 text-white shadow-md hover:shadow-lg hover:bg-orange-600") : isDarkMode ? "text-neutral-400 bg-transparent hover:text-neutral-200 hover:bg-neutral-700/30" : "text-stone-600 bg-transparent hover:text-stone-700 hover:bg-stone-200/50"}`}
                >
                  <MessageSquare className="w-3.5 h-3.5 inline mr-0.5" />
                  記事
                </button>
              </div>
              <div className="journal-finance-actions journal-record-tool-buttons flex items-center gap-1">
                <button
                  onClick={() => setShowSearch(!showSearch)}
                  className={`p-1.5 rounded-lg border transition-all active:scale-95 ${
                    showSearch
                      ? isDarkMode
                        ? "bg-sky-600 border-sky-500 text-white"
                        : "bg-sky-500 border-sky-400 text-white"
                      : isDarkMode
                        ? "bg-neutral-800/80 border-white/10 text-neutral-400 hover:text-sky-400 hover:border-sky-500/50"
                        : "bg-white/60 border-white/30 text-stone-500 hover:text-sky-600 hover:border-sky-400/50"
                  }`}
                  title="搜尋紀錄"
                  aria-label="搜尋紀錄"
                  aria-expanded={showSearch}
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleSyncData(false)}
                  disabled={isSyncing}
                  className={`p-1.5 rounded-lg border transition-all active:scale-95 backdrop-blur-md ${isDarkMode ? "bg-neutral-800/70 border-white/15 text-neutral-400 hover:text-sky-400 hover:border-sky-500/50 ring-1 ring-white/5" : "bg-white/80 border-white/40 text-stone-500 hover:text-[#5D737E] hover:border-[#5D737E]/50 ring-1 ring-black/5"}`}
                  title="同步資料"
                  aria-label="同步資料"
                >
                  <RefreshCcw
                    className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin text-sky-500" : ""}`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* 搜尋框 */}
          {showSearch && (
            <div className="mt-3 space-y-2">
              <div
                className={`flex items-center gap-2 p-2 rounded-xl border ${
                  isDarkMode
                    ? "bg-neutral-900/60 border-white/10"
                    : "bg-stone-100/80 border-white/30"
                }`}
              >
                <Search
                  className={`w-4 h-4 flex-shrink-0 ${isDarkMode ? "text-neutral-400" : "text-stone-500"}`}
                />
                <input
                  type="text"
                  id="financeSearch"
                  name="financeSearch"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`搜尋${mode === "finance" ? "消費" : "記事"}內容...`}
                  className={`flex-1 bg-transparent border-0 outline-none text-sm ${
                    isDarkMode
                      ? "text-neutral-200 placeholder:text-neutral-500"
                      : "text-stone-700 placeholder:text-stone-400"
                  }`}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="p-1 rounded-lg hover:bg-black/10 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {searchQuery && (
                <div
                  className={`max-h-40 overflow-y-auto rounded-xl border ${
                    isDarkMode
                      ? "bg-neutral-900/80 border-white/10"
                      : "bg-white/80 border-stone-200/50"
                  }`}
                >
                  {getSearchResults().length > 0 ? (
                    <div className="p-2 space-y-1">
                      {getSearchResults().map((result) => (
                        <button
                          key={result.timestamp}
                          onClick={() => {
                            scrollToRecord(result.timestamp);
                            setShowSearch(false);
                            setSearchQuery("");
                            // 展開該日期
                            setExpandedDates((prev) => ({
                              ...prev,
                              [result.date]: true,
                            }));
                          }}
                          className={`w-full text-left p-2 rounded-lg transition-all hover:scale-[1.02] ${
                            isDarkMode
                              ? "hover:bg-neutral-800 text-neutral-300"
                              : "hover:bg-stone-100 text-stone-700"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              {result.type === "finance" ? (
                                <DollarSign className="w-3 h-3 text-sky-500" />
                              ) : (
                                <MessageSquare className="w-3 h-3 text-orange-500" />
                              )}
                              <span
                                className={`text-xs font-medium ${
                                  isDarkMode
                                    ? "text-neutral-400"
                                    : "text-stone-500"
                                }`}
                              >
                                {result.date}
                              </span>
                            </div>
                            {result.type === "finance" && (
                              <span className="text-xs font-bold text-sky-500">
                                {formatCurrency(result.amount, sourceCurrency)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs line-clamp-1">
                            {result.content}
                          </p>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div
                      className={`p-4 text-center text-xs ${
                        isDarkMode ? "text-neutral-500" : "text-stone-400"
                      }`}
                    >
                      沒有找到符合的{mode === "finance" ? "消費" : "記事"}紀錄
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 紀錄區域獨立捲動，輸入區保持在卡片底部。 */}
        <div
          className={`journal-finance-log journal-record-log flex-1 p-4 space-y-3 flex flex-col backdrop-blur-md ${isDarkMode ? "bg-black/15" : "bg-[#F9F9F6]/70"}`}
        >
          {mode === "finance" &&
            (() => {
              const splitSummary = computeFinanceSplit(records);
              if (
                splitSummary.participants.length < 2 &&
                splitSummary.personalByUser.length === 0
              )
                return null;
              return (
                <div
                  className={`rounded-xl border backdrop-blur-md transition-all ${
                    isDarkMode
                      ? "bg-neutral-800/60 border-white/10 text-neutral-200"
                      : "bg-white/80 border-stone-200/70 text-stone-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setShowSplitPanel((prev) => !prev)}
                    aria-expanded={showSplitPanel}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold"
                  >
                    <span className="flex items-center gap-1.5">
                      <Users
                        className="w-3.5 h-3.5 text-sky-500"
                        aria-hidden="true"
                      />
                      {splitSummary.participants.length >= 2
                        ? `公費分帳（${splitSummary.participants.length} 人均攤）`
                        : "花費統計（含個人自付）"}
                    </span>
                    <span className="flex items-center gap-1 font-mono text-[11px] opacity-80">
                      {splitSummary.participants.length >= 2
                        ? `每人 ${formatCurrency(splitSummary.perPersonSource, sourceCurrency)}`
                        : `個人 ${formatCurrency(splitSummary.personalTotalSource, sourceCurrency)}`}
                      {showSplitPanel ? (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                  {showSplitPanel && (
                    <div
                      className={`border-t px-3 py-2.5 space-y-2 text-xs ${
                        isDarkMode ? "border-white/10" : "border-stone-200/70"
                      }`}
                    >
                      {splitSummary.participants.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-bold opacity-75">
                            公費均攤（共 {formatCurrency(splitSummary.totalSource, sourceCurrency)}）
                          </div>
                          {splitSummary.participants.map((p) => (
                            <div
                              key={p.name}
                              className="flex items-center justify-between"
                            >
                              <span className="flex items-center gap-1.5">
                                <span>{p.avatar}</span>
                                <span className="font-medium">{p.name}</span>
                              </span>
                              <span className="font-mono">
                                已付 {formatCurrency(p.sourceAmount, sourceCurrency)}
                                {splitSummary.participants.length >= 2 && (
                                  <span
                                    className={`ml-1.5 ${
                                      p.diffSource >= 0
                                        ? "text-emerald-500"
                                        : "text-amber-500"
                                    }`}
                                  >
                                    ({p.diffSource >= 0 ? "+" : ""}
                                    {formatCurrency(p.diffSource, sourceCurrency)})
                                  </span>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      {splitSummary.transfers.length > 0 && (
                        <div
                          className={`border-t pt-2 space-y-1 ${
                            isDarkMode ? "border-white/10" : "border-stone-200/70"
                          }`}
                        >
                          <div className="font-bold opacity-75">公費結算建議</div>
                          {splitSummary.transfers.map((t, idx) => (
                            <div
                              key={`${t.from}-${t.to}-${idx}`}
                              className="flex items-center justify-between font-mono"
                            >
                              <span>
                                {t.from} → {t.to}
                              </span>
                              <span className="font-bold text-sky-500">
                                {formatCurrency(t.sourceAmount, sourceCurrency)}
                                {t.targetAmount > 0
                                  ? ` (≈ ${formatCurrency(t.targetAmount, targetCurrency)})`
                                  : ""}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      {splitSummary.personalByUser.length > 0 && (
                        <div
                          className={`border-t pt-2 space-y-1 ${
                            isDarkMode ? "border-white/10" : "border-stone-200/70"
                          }`}
                        >
                          <div className="font-bold opacity-75">
                            個人自付（不列入分帳 · 共{" "}
                            {formatCurrency(splitSummary.personalTotalSource, sourceCurrency)}）
                          </div>
                          {splitSummary.personalByUser.map((p) => (
                            <div
                              key={`personal-${p.name}`}
                              className="flex items-center justify-between"
                            >
                              <span className="flex items-center gap-1.5">
                                <span>{p.avatar}</span>
                                <span className="font-medium">{p.name}</span>
                              </span>
                              <span className="font-mono opacity-85">
                                {formatCurrency(p.sourceAmount, sourceCurrency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          {records.filter((r) => r.type === mode).length === 0 && (
            <div className="journal-finance-empty journal-record-empty">
              <span className="journal-finance-empty__eyebrow">旅途手帳</span>
              <div className="journal-finance-empty__icon" aria-hidden="true">
                {mode === "finance" ? <Wallet /> : <Edit3 />}
              </div>
              <h3>
                {mode === "finance"
                  ? "從第一筆花費，收藏旅途日常"
                  : "把今天值得記住的事，留在這裡"}
              </h3>
              <p>
                {mode === "finance"
                  ? "一杯咖啡、一段車程，讓每一筆開銷都有跡可循。"
                  : "路上的風景、偶遇的小店，或一句想留下的心情。"}
              </p>
              <button
                type="button"
                className="journal-finance-empty__action"
                onClick={() =>
                  document
                    .getElementById(
                      mode === "finance" ? "financeAmount" : "financeTextInput",
                    )
                    ?.focus()
                }
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                {mode === "finance" ? "記下第一筆花費" : "寫下第一則記事"}
              </button>
              <span className="journal-finance-empty__hint">
                {mode === "finance"
                  ? "也可以點下方相機，上傳收據辨識"
                  : "也可以點下方相機，附上旅途照片"}
              </span>
            </div>
          )}

          {/* 按日期分組顯示紀錄 */}
          {(() => {
            const filteredRecords = records.filter((r) => r.type === mode);

            // 將日期標準化為 YYYY/M/D 格式以確保正確分組
            const normalizeDate = (dateStr) => {
              if (!dateStr) return "未知日期";
              // 嘗試解析各種日期格式
              const d = new Date(dateStr.replace(/-/g, "/"));
              if (isNaN(d.getTime())) return dateStr;
              return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
            };

            const groupedByDate = filteredRecords.reduce((acc, record) => {
              const date = normalizeDate(record.date);
              if (!acc[date]) acc[date] = [];
              acc[date].push(record);
              return acc;
            }, {});
            // 排序：舊到新（最新的在最下面）
            const sortedDates = Object.keys(groupedByDate).sort(
              (a, b) =>
                new Date(a.replace(/\//g, "-")) -
                new Date(b.replace(/\//g, "-")),
            );

            return sortedDates.map((date) => {
              const dateRecords = groupedByDate[date];
              // 當日預設展開，其他日期按 expandedDates 狀態
              const isExpanded =
                date === todayStr
                  ? expandedDates[date] !== false
                  : expandedDates[date] || false;
              const dayTotal =
                mode === "finance"
                  ? dateRecords.reduce((sum, r) => sum + (r.amount || 0), 0)
                  : dateRecords.length;
              const conversionComplete = dateRecords.every(
                hasRecordedConversion,
              );
              const dayTargetTotal =
                mode === "finance"
                  ? dateRecords.reduce(
                      (sum, r) => sum + (r.targetAmount ?? r.twdAmount ?? 0),
                      0,
                    )
                  : 0;

              return (
                <div key={date} className="space-y-2">
                  {/* 日期標頭 - 可點擊收折 */}
                  <button
                    onClick={() =>
                      setExpandedDates((prev) => ({
                        ...prev,
                        [date]: !prev[date],
                      }))
                    }
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all active:scale-[0.99] border backdrop-blur-md ${isDarkMode ? "bg-neutral-800/50 border-white/15 hover:bg-neutral-700/60 ring-1 ring-white/5" : "bg-white/70 border-white/40 hover:bg-white/90 ring-1 ring-black/5"}`}
                  >
                    <div className="flex items-center gap-2">
                      {isExpanded ? (
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${isDarkMode ? "text-sky-400" : "text-[#5D737E]"}`}
                        />
                      ) : (
                        <ChevronRight
                          className={`w-4 h-4 transition-transform ${isDarkMode ? "text-sky-400" : "text-[#5D737E]"}`}
                        />
                      )}
                      <span className={`text-sm font-bold ${theme.text}`}>
                        {date}
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full ${isDarkMode ? "bg-neutral-700/80 text-neutral-400" : "bg-stone-100 text-stone-500"}`}
                      >
                        {dateRecords.length} 筆
                      </span>
                    </div>
                    {mode === "finance" && (
                      <div className="text-right">
                        <span
                          className={`text-sm font-mono font-bold ${isDarkMode ? "text-sky-400" : "text-[#5D737E]"}`}
                        >
                          {formatCurrency(dayTotal, sourceCurrency)}
                        </span>
                        <span className={`text-[10px] ml-1.5 ${theme.textSec}`}>
                          {conversionComplete
                            ? `≈ ${formatCurrency(dayTargetTotal, targetCurrency)}`
                            : "含尚未換算的紀錄"}
                        </span>
                      </div>
                    )}
                  </button>

                  {/* 展開時顯示該日期的所有紀錄 */}
                  {isExpanded &&
                    dateRecords.map((record) => (
                      // Flex 容器
                      <div
                        key={record.id}
                        className={`group flex gap-3 ${record.user?.name === user.name ? "flex-row-reverse" : "flex-row"}`}
                      >
                        {/* 1. 頭像區域 */}
                        <div className="flex-shrink-0 flex flex-col items-center gap-1">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-lg shadow-sm border transition-all ${isDarkMode ? "bg-neutral-800 border-neutral-700" : "bg-white border-stone-200"}`}
                          >
                            {record.user?.avatar}
                          </div>
                          <span
                            className={`journal-record-meta leading-tight max-w-[4rem] truncate text-center font-medium ${theme.textSec}`}
                          >
                            {record.user?.name}
                          </span>
                        </div>

                        {/* 2. 內容卡片區域 - 統一使用半透明風格（與 AI 導遊回覆一致） */}
                        <div
                          className={`journal-record-content min-w-0 flex flex-col max-w-[75%] ${record.user?.name === user.name ? "items-end" : "items-start"}`}
                        >
                          <div
                            id={`record-${record.timestamp}`}
                            className={`journal-finance-record relative overflow-hidden shadow-sm transition-all border p-3.5 text-sm leading-relaxed
                                ${
                                  isDarkMode
                                    ? "bg-neutral-800/85 backdrop-blur-lg text-neutral-200 border-neutral-700/60 ring-1 ring-neutral-600/30 shadow-md"
                                    : "bg-white/85 backdrop-blur-lg text-stone-700 border-white/40 ring-1 ring-black/5 shadow-md"
                                }
                                ${record.user?.name === user.name ? "rounded-2xl rounded-tr-none" : "rounded-2xl rounded-tl-none"}
                                ${record.type === "finance" ? "w-full max-w-[18rem]" : ""}
                           `}
                          >
                            {/* === 記帳模式 === */}
                            {record.type === "finance" ? (
                              <div className="flex flex-col gap-1.5">
                                <div className="flex justify-between items-start gap-3">
                                  <div className="flex-1 min-w-0">
                                    <MarqueeText
                                      text={record.content || "未製品項"}
                                      className={`text-sm font-bold leading-tight ${theme.text}`}
                                    />
                                    <div className="flex items-center gap-1.5 mt-1">
                                      {record.splitType === "personal" && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                            isDarkMode
                                              ? "bg-amber-500/20 text-amber-300"
                                              : "bg-amber-100 text-amber-700"
                                          }`}
                                        >
                                          個人
                                        </span>
                                      )}
                                      <span
                                        className={`journal-record-meta ${theme.textSec}`}
                                      >
                                        {formatTime(record.timestamp)}
                                      </span>
                                      <RecordSyncIndicator
                                        synced={record.synced}
                                        syncing={record.syncing}
                                        syncError={record.syncError}
                                      />
                                    </div>
                                  </div>

                                  <div className="text-right flex-shrink-0">
                                    <div
                                      className={`text-base font-mono font-bold tabular-nums leading-tight ${isDarkMode ? "text-sky-400" : "text-[#5D737E]"}`}
                                    >
                                      {formatCurrency(
                                        record.amount,
                                        sourceCurrency,
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <div
                                  className={`journal-record-meta text-right tabular-nums ${theme.textSec}`}
                                >
                                  {hasRecordedConversion(record)
                                    ? `≈ ${formatCurrency(record.targetAmount ?? record.twdAmount, targetCurrency)}`
                                    : "尚未取得匯率，未換算"}
                                </div>

                                {record.image && (
                                  <button
                                    type="button"
                                    className="mt-2 block w-full rounded-lg"
                                    aria-label="開啟記帳附件預覽"
                                    onClick={() =>
                                      setFullPreviewImage(record.image)
                                    }
                                  >
                                    <img
                                      src={record.image}
                                      alt="記帳附件"
                                      width="640"
                                      height="256"
                                      loading="lazy"
                                      className="w-full h-32 object-cover rounded-lg border border-white/20 shadow-sm cursor-zoom-in hover:opacity-90 transition-opacity"
                                    />
                                  </button>
                                )}
                              </div>
                            ) : (
                              /* === 記事模式 === */
                              <>
                                {record.content && (
                                  <div className="flex items-start gap-2">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const nextCompleted = !record.completed;
                                        const updated = {
                                          ...record,
                                          completed: nextCompleted,
                                        };
                                        setRecords((prev) =>
                                          prev.map((r) =>
                                            r.id === record.id ? updated : r,
                                          ),
                                        );
                                        await financeDB
                                          .saveRecord({
                                            ...updated,
                                            image: null,
                                            syncing: false,
                                          })
                                          .catch(() => {});
                                      }}
                                      aria-label={
                                        record.completed
                                          ? "標記為未完成"
                                          : "標記為已完成"
                                      }
                                      className={`mt-0.5 flex-shrink-0 transition-colors ${
                                        record.completed
                                          ? "text-emerald-500"
                                          : isDarkMode
                                            ? "text-neutral-400 hover:text-emerald-400"
                                            : "text-stone-400 hover:text-emerald-600"
                                      }`}
                                    >
                                      {record.completed ? (
                                        <CheckCircle2 className="w-4 h-4" />
                                      ) : (
                                        <Circle className="w-4 h-4" />
                                      )}
                                    </button>
                                    <div
                                      className={`flex-1 min-w-0 text-sm break-words ${theme.text} ${
                                        record.completed
                                          ? "line-through opacity-60"
                                          : ""
                                      }`}
                                    >
                                      <StructuredNoteText
                                        text={record.content}
                                        isDarkMode={isDarkMode}
                                        collapsible
                                      />
                                    </div>
                                  </div>
                                )}
                                {record.image && (
                                  <button
                                    type="button"
                                    className="mt-2 block max-w-full rounded-lg"
                                    aria-label="開啟記事附件預覽"
                                    onClick={() =>
                                      setFullPreviewImage(record.image)
                                    }
                                  >
                                    <img
                                      src={record.image}
                                      alt="記事附件"
                                      width="640"
                                      height="320"
                                      loading="lazy"
                                      className="max-h-40 rounded-lg border border-white/20 object-cover shadow-sm cursor-zoom-in"
                                    />
                                  </button>
                                )}
                                <div className="flex items-center justify-end gap-1 mt-1.5">
                                  <span
                                    className={`journal-record-meta ${theme.textSec}`}
                                  >
                                    {formatTime(record.timestamp)}
                                  </span>
                                  <RecordSyncIndicator
                                    synced={record.synced}
                                    syncing={record.syncing}
                                    syncError={record.syncError}
                                  />
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        {/* 3. 操作按鈕區域 */}
                        {record.user?.name === user.name && (
                          <div className="journal-record-actions flex shrink-0 flex-col justify-center gap-2 opacity-100 transition-opacity duration-200">
                            <button
                              type="button"
                              onClick={() => startEditing(record)}
                              aria-label="編輯紀錄"
                              className={`p-2 rounded-full border transition-colors shadow-sm ${isDarkMode ? "bg-neutral-800 border-neutral-700 hover:text-sky-400 hover:border-sky-500" : "bg-white border-stone-200 hover:text-sky-600 hover:border-sky-400"}`}
                              title="編輯"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleDelete(record.id, record.type)
                              }
                              aria-label="刪除紀錄"
                              className={`p-2 rounded-full border transition-colors shadow-sm ${isDarkMode ? "bg-neutral-800 border-neutral-700 hover:text-red-400 hover:border-red-500" : "bg-white border-stone-200 hover:text-red-600 hover:border-red-400"}`}
                              title="刪除"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              );
            });
          })()}
          <div ref={messagesEndRef} />
        </div>

        {/* Footer 輸入區 - 固定在卡片內容的最下方 */}
        <div
          className={`journal-chat-input shrink-0 border-t backdrop-blur-2xl transition-all duration-300 ${isDarkMode ? "bg-neutral-900/80 border-white/10" : "bg-white/70 border-stone-200/50"}`}
        >
          <div className="journal-record-input-stack px-3 py-2.5 space-y-2">
            {/* 圖片預覽區 */}
            {noteImages.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                {noteImages.map((img, idx) => (
                  <div
                    key={idx}
                    className="relative flex-shrink-0 group animate-slideUp"
                  >
                    <img
                      src={img}
                      alt={`待新增圖片 ${idx + 1}`}
                      width="48"
                      height="48"
                      className="h-12 w-auto rounded-lg border shadow-sm object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeNoteImage(idx)}
                      aria-label={`移除待新增圖片 ${idx + 1}`}
                      className={`absolute -top-2 -right-2 p-1 rounded-full text-white shadow-md active:scale-90 transition-all ${isDarkMode ? "bg-red-500 hover:bg-red-600" : "bg-red-500 hover:bg-red-600"}`}
                      title="移除圖片"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 隱藏的檔案選擇器 */}
            <input
              type="file"
              id="financeImageUpload"
              name="financeImageUpload"
              ref={fileInputRef}
              onChange={handleImageSelect}
              accept="image/*"
              className="hidden"
              multiple
            />

            {/* 補記日期與記事快捷列 */}
            <div className="journal-record-meta-row flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <Calendar
                  className={`w-3.5 h-3.5 ${
                    recordDate !== todayIso
                      ? "text-amber-500"
                      : isDarkMode
                        ? "text-neutral-400"
                        : "text-stone-500"
                  }`}
                  aria-hidden="true"
                />
                <label htmlFor="financeRecordDate" className="sr-only">
                  紀錄日期
                </label>
                <input
                  id="financeRecordDate"
                  type="date"
                  value={recordDate}
                  onChange={(e) => setRecordDate(e.target.value || todayIso)}
                  className={`rounded-lg border px-2 py-0.5 text-xs outline-none ${
                    recordDate !== todayIso
                      ? isDarkMode
                        ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                        : "border-amber-400 bg-amber-50 text-amber-700"
                      : isDarkMode
                        ? "border-neutral-700 bg-neutral-800/80 text-neutral-300"
                        : "border-stone-200 bg-stone-100/80 text-stone-600"
                  }`}
                />
                {recordDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => setRecordDate(todayIso)}
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                      isDarkMode
                        ? "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                        : "bg-stone-200/80 text-stone-600 hover:bg-stone-300/80"
                    }`}
                  >
                    回今天
                  </button>
                )}
              </div>
              {mode === "finance" && (
                <div
                  role="group"
                  aria-label="分帳歸屬"
                  className={`flex rounded-lg border p-0.5 text-[11px] font-bold ${
                    isDarkMode
                      ? "border-neutral-700 bg-neutral-800/80"
                      : "border-stone-200 bg-stone-100/80"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSplitType("shared")}
                    aria-pressed={splitType === "shared"}
                    className={`rounded-md px-2 py-0.5 transition-colors ${
                      splitType === "shared"
                        ? isDarkMode
                          ? "bg-sky-600 text-white"
                          : "bg-[#5D737E] text-white"
                        : isDarkMode
                          ? "text-neutral-400"
                          : "text-stone-600"
                    }`}
                  >
                    公費
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitType("personal")}
                    aria-pressed={splitType === "personal"}
                    className={`rounded-md px-2 py-0.5 transition-colors ${
                      splitType === "personal"
                        ? "bg-amber-500 text-white"
                        : isDarkMode
                          ? "text-neutral-400"
                          : "text-stone-600"
                    }`}
                  >
                    個人
                  </button>
                </div>
              )}
              {mode === "note" && onOpenProductLookup && (
                <button
                  type="button"
                  onClick={onOpenProductLookup}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-all active:scale-95 ${
                    isDarkMode
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                      : "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                  查商品
                </button>
              )}
            </div>

            {/* 輸入控制區 */}
            <div className="journal-record-controls flex items-end gap-2">
              {/* 相機按鈕 */}
              <button
                onClick={() => fileInputRef.current?.click()}
                className={`p-2.5 rounded-2xl border transition-all flex-shrink-0 active:scale-95 ${isDarkMode ? "bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-neutral-200" : "bg-stone-100 border-stone-200 text-stone-500 hover:text-stone-700"}`}
                title="上傳圖片"
              >
                <Camera className="w-5 h-5" />
              </button>

              {/* 輸入框容器 - 金額與項目合併在同一輸入框 */}
              <div
                className={`journal-record-fields flex-1 min-w-0 flex items-start rounded-2xl ${isDarkMode ? "bg-neutral-900/80 border border-neutral-700" : "bg-stone-100"}`}
              >
                {mode === "finance" && (
                  <div className="journal-record-amount">
                    <label
                      htmlFor="financeAmount"
                      className="journal-field-label"
                    >
                      金額（{tripConfig.currency.source}）
                    </label>
                    <input
                      type="number"
                      id="financeAmount"
                      name="financeAmount"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="金額"
                      style={{ fontSize: "16px" }}
                      className={`flex-shrink-0 w-20 border-0 bg-transparent px-3 py-2.5 focus:outline-none focus:ring-0 transition-all placeholder:text-opacity-60 leading-tight font-mono
                                ${isDarkMode ? "text-white placeholder:text-neutral-400" : "text-stone-700 placeholder:text-stone-400"}`}
                    />
                  </div>
                )}
                {mode === "finance" && (
                  <div
                    className={`w-px h-5 ${isDarkMode ? "bg-neutral-600" : "bg-stone-300"}`}
                  ></div>
                )}
                <div className="journal-record-description">
                  <label
                    htmlFor="financeTextInput"
                    className="journal-field-label"
                  >
                    {mode === "finance" ? "項目說明" : "記事內容"}
                  </label>
                  <textarea
                    id="financeTextInput"
                    name="financeTextInput"
                    value={inputText}
                    onChange={(e) => {
                      setInputText(e.target.value);
                      e.target.style.height = "auto";
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 40)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (shouldSubmitTextInput(e)) {
                        e.preventDefault();
                        handleManualSubmit();
                        e.target.style.height = "auto";
                      }
                    }}
                    rows={1}
                    placeholder={mode === "finance" ? "項目說明…" : "記事內容…"}
                    style={{ fontSize: "16px" }}
                    className={`w-full min-w-0 border-0 bg-transparent px-3 py-2.5 focus:outline-none focus:ring-0 transition-all placeholder:text-opacity-60 resize-none max-h-[40px] leading-snug
                            ${isDarkMode ? "text-white placeholder:text-neutral-400" : "text-stone-700 placeholder:text-stone-400"}`}
                  />
                </div>
              </div>

              {/* 發送按鈕 */}
              <button
                type="button"
                aria-label="送出紀錄"
                onClick={() => {
                  handleManualSubmit();
                  const textarea = document.querySelector("textarea");
                  if (textarea) textarea.style.height = "auto";
                }}
                disabled={
                  isUploading ||
                  isScanning ||
                  (mode === "finance" && !amount) ||
                  (mode === "note" &&
                    !inputText.trim() &&
                    noteImages.length === 0)
                }
                className={`p-2.5 rounded-2xl transition-all flex-shrink-0 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed
                        ${
                          isUploading ||
                          isScanning ||
                          (mode === "finance" && !amount) ||
                          (mode === "note" &&
                            !inputText.trim() &&
                            noteImages.length === 0)
                            ? isDarkMode
                              ? "bg-neutral-800 border border-neutral-700 text-neutral-500"
                              : "bg-stone-300 text-stone-400"
                            : isDarkMode
                              ? "bg-gradient-to-r from-orange-600 to-amber-600 text-white hover:from-orange-500 hover:to-amber-500 shadow-lg"
                              : "bg-stone-500 text-white hover:bg-stone-600"
                        }`}
              >
                {isUploading ? (
                  <Loader className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* --- 發票批次確認 Modal - 使用 Portal 確保獨立顯示 --- */}
      {showReceiptModal &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-modal-title"
            className="fixed inset-0 z-[9999] flex items-center justify-center px-4 bg-black/50 backdrop-blur-sm animate-fadeIn transform-gpu"
            style={{ willChange: "opacity, transform" }}
          >
            <div
              className={`w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden border ${isDarkMode ? "bg-neutral-900 border-neutral-700" : "bg-white border-stone-200/50"}`}
            >
              {/* Modal Header */}
              <div className="p-4 border-b flex items-center justify-between shrink-0 bg-opacity-50 backdrop-blur-lg">
                <h3
                  id="receipt-modal-title"
                  className={`text-lg font-bold flex items-center gap-2 ${theme.text}`}
                >
                  {isScanning ? (
                    <Loader className="w-5 h-5 animate-spin text-sky-500" />
                  ) : (
                    <Scan className="w-5 h-5 text-sky-500" />
                  )}
                  {isScanning ? "正在分析…" : "確認發票明細"}
                </h3>
                {!isScanning && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowReceiptModal(false);
                      setReceiptImages([]);
                      setPendingImages([]);
                    }}
                    className={`p-2 rounded-full transition-colors ${
                      isDarkMode
                        ? "hover:bg-neutral-700 text-neutral-300 hover:text-neutral-100"
                        : "hover:bg-stone-200 text-stone-500 hover:text-stone-700"
                    }`}
                    aria-label="關閉發票明細"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-4 scrollbar-hide">
                <div className="mb-4 flex gap-2 overflow-x-auto pb-2 scrollbar-hide min-h-[96px]">
                  {/* 1. 已辨識/處理中的圖片 */}
                  {receiptImages.map((img, idx) => (
                    <div
                      key={`processed-${idx}`}
                      className="relative flex-shrink-0 w-24 h-24 rounded-lg overflow-hidden border shadow-sm group"
                    >
                      <img
                        src={img}
                        alt={`已辨識發票 ${idx + 1}`}
                        width="96"
                        height="96"
                        className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                        decoding="async"
                      />
                      <div className="absolute top-1 right-1 bg-green-500/80 text-white text-[9px] px-1.5 py-0.5 rounded-full backdrop-blur-lg">
                        OK
                      </div>
                      {/* 刪除按鈕 (僅在非掃描時可用) */}
                      {!isScanning && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveReceiptImage(idx);
                          }}
                          className="journal-receipt-remove absolute top-1 left-1 p-1 rounded-full bg-red-500 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600 shadow-sm"
                          aria-label={`移除已辨識發票 ${idx + 1}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}

                  {/* 2. 待掃描圖片 (Pending) */}
                  {pendingImages.map((img, idx) => (
                    <div
                      key={`pending-${idx}`}
                      className="relative flex-shrink-0 w-24 h-24 rounded-lg overflow-hidden border-2 border-dashed border-sky-400 shadow-sm group animate-pulse-slow"
                    >
                      <img
                        src={img}
                        alt={`待辨識發票 ${idx + 1}`}
                        width="96"
                        height="96"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-1 right-1 bg-orange-500/80 text-white text-[9px] px-1.5 py-0.5 rounded-full backdrop-blur-lg">
                        待辨識
                      </div>
                      {!isScanning && (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingImages((prev) =>
                              prev.filter((_, i) => i !== idx),
                            );
                          }}
                          className="absolute top-1 left-1 p-1 rounded-full bg-red-500 text-white shadow-sm"
                          aria-label={`移除待辨識發票 ${idx + 1}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}

                      {/* 如果正在掃描且這張正在處理中 (示意，實際上 pendingImages 在掃描開始時會清空轉移)
                          但為了視覺效果，我們可以在 handleStartBatchAnalysis 中保留 pendingImages 這裡的邏輯 
                          (目前實作是 pending -> receiptImages，所以這裡只會顯示還沒按開始的)
                      */}
                    </div>
                  ))}

                  {/* 加拍按鈕 */}
                  {!isScanning && (
                    <button
                      onClick={() => appendInputRef.current?.click()}
                      className={`flex-shrink-0 w-24 h-24 rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${isDarkMode ? "border-neutral-600 bg-neutral-800/30 text-neutral-400 hover:text-sky-400 hover:border-sky-500" : "border-stone-400 bg-stone-50 text-stone-500 hover:text-sky-500 hover:border-sky-400"}`}
                    >
                      <Camera className="w-6 h-6" />
                      <span className="text-[10px] font-bold">加拍一張</span>
                    </button>
                  )}
                  {/* 輸入Input (共用) */}
                  <input
                    type="file"
                    id="appendReceiptImage"
                    name="appendReceiptImage"
                    ref={appendInputRef}
                    onChange={handleAppendImage}
                    accept="image/*"
                    className="hidden"
                    multiple
                  />

                  {isScanning && (
                    <div className="flex-shrink-0 w-24 h-24 rounded-xl bg-gray-500/10 flex flex-col items-center justify-center border border-transparent gap-2">
                      <Loader className="w-6 h-6 opacity-30 animate-spin" />
                      <span className="text-[10px] opacity-50">
                        {processingCount > 0
                          ? `處理中 ${processingCount}...`
                          : "準備中..."}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  {receiptItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className={`flex items-center gap-3 p-3 rounded-lg border transition-all ${isDarkMode ? "bg-neutral-800/50 border-neutral-700" : "bg-stone-50/80 border-stone-300"} ${!item.selected && "opacity-50"}`}
                    >
                      <button
                        onClick={() => {
                          const newItems = [...receiptItems];
                          newItems[idx].selected = !newItems[idx].selected;
                          setReceiptItems(newItems);
                        }}
                        className={`w-6 h-6 rounded-full border flex items-center justify-center transition-colors ${item.selected ? "bg-sky-500 border-sky-500 text-white" : "border-gray-400"}`}
                      >
                        {item.selected && <Check className="w-3.5 h-3.5" />}
                      </button>

                      <div className="flex-1 space-y-1">
                        <input
                          type="text"
                          id={`receiptItemName-${idx}`}
                          name={`receiptItemName-${idx}`}
                          value={item.name}
                          onChange={(e) => {
                            const newItems = [...receiptItems];
                            newItems[idx].name = e.target.value;
                            setReceiptItems(newItems);
                          }}
                          className={`w-full bg-transparent outline-none text-sm font-bold border-b border-transparent focus:border-sky-500 ${theme.text}`}
                          placeholder="品項名稱"
                        />
                        <div
                          className={`flex items-center gap-2 text-sm font-semibold ${
                            isDarkMode ? "text-sky-400" : "text-sky-600"
                          }`}
                        >
                          <span className="mr-1" translate="no">
                            {sourceCurrencySymbol}
                          </span>
                          <input
                            type="number"
                            id={`receiptItemAmount-${idx}`}
                            name={`receiptItemAmount-${idx}`}
                            value={item.amount}
                            onChange={(e) => {
                              const newItems = [...receiptItems];
                              newItems[idx].amount = e.target.value;
                              setReceiptItems(newItems);
                            }}
                            className={`bg-transparent outline-none w-20 border-b border-transparent focus:border-sky-500 ${
                              isDarkMode ? "text-white" : "text-stone-700"
                            }`}
                            placeholder="金額"
                          />
                          <input
                            type="text"
                            aria-label={`發票項目 ${idx + 1} 日期`}
                            value={item.date || todayStr}
                            onChange={(e) => {
                              const newItems = [...receiptItems];
                              newItems[idx].date = e.target.value;
                              setReceiptItems(newItems);
                            }}
                            className={`ml-auto w-24 bg-transparent text-right text-xs font-normal outline-none border-b border-transparent focus:border-sky-500 ${
                              isDarkMode ? "text-neutral-400" : "text-stone-500"
                            }`}
                            placeholder="YYYY/M/D"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const newItems = [...receiptItems];
                              newItems[idx].splitType =
                                newItems[idx].splitType === "personal"
                                  ? "shared"
                                  : "personal";
                              setReceiptItems(newItems);
                            }}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              item.splitType === "personal"
                                ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                                : isDarkMode
                                  ? "bg-sky-500/20 text-sky-300"
                                  : "bg-sky-100 text-sky-700"
                            }`}
                          >
                            {item.splitType === "personal" ? "個人" : "公費"}
                          </button>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          const newItems = receiptItems.filter(
                            (_, i) => i !== idx,
                          );
                          setReceiptItems(newItems);
                        }}
                        className="p-2 text-red-400 hover:bg-red-500/10 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                {!isScanning && (
                  <button
                    type="button"
                    onClick={() =>
                      setReceiptItems([
                        ...receiptItems,
                        {
                          id: Date.now(),
                          name: "",
                          amount: "",
                          selected: true,
                        },
                      ])
                    }
                    className={`w-full mt-4 py-3 border border-dashed rounded-lg flex items-center justify-center gap-2 text-sm font-bold opacity-70 hover:opacity-100 transition-all ${isDarkMode ? "border-neutral-600 text-neutral-500 hover:border-sky-500 hover:text-sky-400" : "border-stone-400 text-stone-600 hover:border-[#5D737E] hover:text-[#5D737E]"}`}
                  >
                    <Plus className="w-4 h-4" /> 新增項目
                  </button>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-4 pb-8 border-t bg-opacity-50 backdrop-blur-lg shrink-0 space-y-2">
                {receiptItems.length > 0 && pendingImages.length === 0 && (
                  <div
                    className={`flex items-center justify-between text-xs font-medium ${theme.textSec}`}
                  >
                    <span>
                      已勾選 {receiptItems.filter((i) => i.selected).length} 筆
                    </span>
                    <span className="font-mono font-bold text-sky-500">
                      合計{" "}
                      {formatCurrency(
                        receiptItems
                          .filter((i) => i.selected)
                          .reduce(
                            (sum, i) => sum + (parseFloat(i.amount) || 0),
                            0,
                          ),
                        sourceCurrency,
                      )}
                      {rateData?.current > 0 &&
                        ` (≈ ${formatCurrency(
                          Math.round(
                            receiptItems
                              .filter((i) => i.selected)
                              .reduce(
                                (sum, i) => sum + (parseFloat(i.amount) || 0),
                                0,
                              ) * rateData.current,
                          ),
                          targetCurrency,
                        )})`}
                    </span>
                  </div>
                )}
                <button
                  onClick={() => {
                    if (pendingImages.length > 0) {
                      handleStartBatchAnalysis();
                    } else {
                      handleBatchConfirm();
                    }
                  }}
                  disabled={
                    isScanning ||
                    (receiptItems.filter((i) => i.selected).length === 0 &&
                      pendingImages.length === 0)
                  }
                  className={`w-full py-3.5 rounded-lg font-bold text-white shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2
                        ${isScanning || (receiptItems.filter((i) => i.selected).length === 0 && pendingImages.length === 0) ? "bg-stone-400 opacity-50 cursor-not-allowed" : isDarkMode ? "bg-sky-600 hover:bg-sky-700" : "bg-[#5D737E] hover:bg-[#4A606A]"}`}
                >
                  {isScanning
                    ? `正在分析 ${processingCount}...`
                    : pendingImages.length > 0
                      ? `✨ 開始辨識 (${pendingImages.length} 張)`
                      : `確認匯入 ${receiptItems.filter((i) => i.selected).length} 筆項目`}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {showLocationConsent &&
        createPortal(
          <div className="fixed inset-0 z-[10000] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/70 px-4 py-8 backdrop-blur-sm">
            <section
              ref={locationConsentDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="location-consent-title"
              aria-describedby="location-consent-description"
              tabIndex={-1}
              className={`w-full max-w-sm rounded-3xl border p-6 shadow-2xl ${
                isDarkMode
                  ? "border-white/10 bg-neutral-900 text-neutral-100"
                  : "border-stone-200 bg-white text-stone-800"
              }`}
            >
              <div
                className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl ${
                  isDarkMode
                    ? "bg-sky-500/15 text-sky-300"
                    : "bg-sky-50 text-sky-700"
                }`}
              >
                <MapPin aria-hidden="true" className="h-6 w-6" />
              </div>
              <h2
                id="location-consent-title"
                className="text-balance text-xl font-bold"
              >
                開啟雲端位置記錄？
              </h2>
              <div
                id="location-consent-description"
                className={`mt-3 space-y-3 text-sm leading-relaxed ${
                  isDarkMode ? "text-neutral-300" : "text-stone-600"
                }`}
              >
                <p>
                  開啟後，網站會將你的暱稱、頭像、經緯度、定位精度，以及裝置與瀏覽器類型傳送至目前設定的
                  Google Apps Script。
                </p>
                <p>
                  這項功能只用於旅伴位置分享，不影響本機天氣定位；你可以隨時從使用者選單關閉。
                </p>
              </div>
              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowLocationConsent(false)}
                  className={`min-h-11 flex-1 rounded-xl px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    isDarkMode
                      ? "bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                      : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                  }`}
                >
                  暫不開啟
                </button>
                <button
                  type="button"
                  onClick={confirmLocationTracking}
                  className="min-h-11 flex-1 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white transition-colors hover:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
                >
                  同意並開啟
                </button>
              </div>
            </section>
          </div>,
          document.body,
        )}

      {/* --- 編輯紀錄 Modal - 使用 Portal 確保獨立顯示 --- */}
      {editingRecord &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center px-4 bg-black/85 backdrop-blur-lg animate-fadeIn">
            <div
              className={`w-full max-w-sm rounded-2xl shadow-2xl p-6 border ${isDarkMode ? "bg-neutral-900 border-neutral-700" : "bg-white border-stone-200/50"}`}
            >
              <h3
                className={`text-lg font-bold mb-4 flex items-center gap-2 ${theme.text}`}
              >
                <Edit3 className="w-5 h-5 text-sky-500" />
                編輯紀錄
              </h3>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="editContent"
                    className={`text-xs font-bold mb-1 block ${theme.textSec}`}
                  >
                    內容 / 品項
                  </label>
                  <input
                    type="text"
                    id="editContent"
                    name="editContent"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className={`w-full p-3 rounded-lg border bg-transparent outline-none focus:ring-2 transition-all ${isDarkMode ? "border-neutral-700 text-white focus:border-sky-500 focus:ring-sky-500/20" : "border-stone-300 text-stone-800 focus:border-[#5D737E] focus:ring-[#5D737E]/20"}`}
                  />
                </div>
                {editingRecord.type === "finance" && (
                  <div>
                    <label
                      htmlFor="editAmount"
                      className={`text-xs font-bold mb-1 block ${theme.textSec}`}
                    >
                      金額（{tripConfig.currency.source}）
                    </label>
                    <input
                      type="number"
                      id="editAmount"
                      name="editAmount"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      className={`w-full p-3 rounded-lg border bg-transparent outline-none font-mono focus:ring-2 transition-all ${isDarkMode ? "border-neutral-700 text-white focus:border-sky-500 focus:ring-sky-500/20" : "border-stone-300 text-stone-800 focus:border-[#5D737E] focus:ring-[#5D737E]/20"}`}
                    />
                  </div>
                )}
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  onClick={cancelEditing}
                  className={`flex-1 py-3 rounded-lg font-bold text-sm transition-colors ${isDarkMode ? "bg-neutral-800 text-neutral-400 hover:bg-neutral-700" : "bg-stone-100 text-stone-600 hover:bg-stone-200"}`}
                >
                  取消
                </button>
                <button
                  onClick={saveEdit}
                  className={`flex-1 py-3 rounded-lg font-bold text-sm text-white shadow-lg transition-colors flex items-center justify-center gap-2 ${isDarkMode ? "bg-sky-600 hover:bg-sky-700" : "bg-[#5D737E] hover:bg-[#4A606A]"}`}
                >
                  <Save className="w-4 h-4" /> 儲存
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

export default FinanceScreen;
