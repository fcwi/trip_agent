import GroundingSources from "./AI/GroundingSources.jsx";
import JournalSticker from "./Itinerary/JournalSticker.jsx";
import React, { useState } from "react";
import { useModalAccessibility } from "../hooks/useModalAccessibility.js";
import {
  User,
  Loader,
  Maximize2,
  Volume2,
  X,
  ChevronDown,
  ChevronUp,
  BookmarkPlus,
  BookmarkCheck,
} from "lucide-react";

const ChatMessageList = ({
  aiMode,
  messages,
  isDarkMode,
  theme,
  currentTheme, // 當前主題配置
  renderMessage,
  handleSpeak,
  isLoading,
  onRetry,
  loadingText,
  chatEndRef,
  setFullPreviewImage,
  expandedMessages = {},
  toggleMessageExpand,
  messageRefs = { current: [] },
  onSaveToNote,
  savedNoteIds = {},
  viewMode = "standard",
}) => {
  const [bigDisplayText, setBigDisplayText] = useState("");
  const bigDisplayRef = useModalAccessibility(Boolean(bigDisplayText), () =>
    setBigDisplayText(""),
  );
  const isSenior = viewMode === "senior";
  // 根據主題配置定義聊天氣泡顏色
  const chatColors = currentTheme?.chatColors || {
    userBubble: {
      light:
        "bg-[#5D737E]/90 backdrop-blur-md text-white border-[#4A606A]/60 ring-1 ring-[#4A606A]/30",
      dark: "bg-sky-800/85 backdrop-blur-md text-white border-sky-700/60 ring-1 ring-sky-600/30",
    },
    modelBubble: {
      light:
        "bg-white/85 backdrop-blur-lg text-stone-700 border-white/40 ring-1 ring-black/5",
      dark: "bg-neutral-800/80 backdrop-blur-lg text-neutral-200 border-white/10 ring-1 ring-white/5",
    },
    bg: {
      light: "bg-[#F9F9F6]/50",
      dark: "bg-black/20",
    },
  };

  return (
    <div
      className={`journal-chat-log flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4 ${
        isDarkMode ? chatColors.bg.dark : chatColors.bg.light
      }`}
    >
      {messages.map((msg, idx) => (
        <div
          key={idx}
          className={`flex gap-3 ${msg.role === "user" ? "flex-row-reverse" : ""}`}
        >
          {/* 頭像欄位：區分使用者與 AI */}
          <div className="flex flex-col items-center gap-1 flex-shrink-0">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm border
                ${
                  msg.role === "user"
                    ? isDarkMode
                      ? "bg-sky-800 text-white border-sky-700"
                      : "bg-[#5D737E] text-white border-[#4A606A]"
                    : isDarkMode
                      ? "bg-neutral-800 text-sky-300 border-neutral-700"
                      : "bg-white text-[#5D737E] border-stone-200"
                }`}
            >
              {msg.role === "user" ? (
                <User className="w-5 h-5" />
              ) : (
                <JournalSticker kind="passport" className="w-7 h-7" />
              )}
            </div>

            {/* 朗讀與放大顯示按鈕：僅在 AI 回覆時顯示 */}
            {msg.role === "model" && (
              <>
                <button
                  type="button"
                  onClick={() => handleSpeak(msg.text)}
                  className={`flex items-center justify-center rounded-full transition-all ${
                    isSenior ? "min-h-11 min-w-11 p-2" : "p-1"
                  } ${
                    isDarkMode
                      ? "text-sky-300 hover:bg-neutral-700"
                      : "text-[#5D737E] hover:bg-stone-200"
                  }`}
                  title="朗讀訊息"
                  aria-label="朗讀訊息"
                >
                  <Volume2 className={isSenior ? "h-5 w-5" : "h-3.5 w-3.5"} />
                </button>
                {msg.text && (
                  <button
                    type="button"
                    onClick={() => setBigDisplayText(msg.text)}
                    className={`flex items-center justify-center rounded-full transition-all ${
                      isSenior ? "min-h-11 min-w-11 p-2" : "p-1"
                    } ${
                      isDarkMode
                        ? "text-sky-300 hover:bg-neutral-700"
                        : "text-[#5D737E] hover:bg-stone-200"
                    }`}
                    title="放大給對方看"
                    aria-label="放大給對方看"
                  >
                    <Maximize2 className={isSenior ? "h-5 w-5" : "h-3.5 w-3.5"} />
                  </button>
                )}
              </>
            )}
          </div>

          {/* 訊息氣泡：包含圖片預覽與文字內容 */}
          <div
            ref={(el) => (messageRefs.current[idx] = el)}
            className="journal-chat-message-content max-w-[75%] group relative transition-all duration-300"
          >
            <div
              data-message-role={msg.role}
              className={`journal-chat-bubble p-3.5 rounded-2xl ${
                isSenior ? "text-base" : "text-sm"
              } leading-relaxed whitespace-pre-wrap break-words shadow-md border transition-all duration-300
                ${
                  msg.role === "user"
                    ? isDarkMode
                      ? chatColors.userBubble.dark + " rounded-tr-none"
                      : chatColors.userBubble.light + " rounded-tr-none"
                    : isDarkMode
                      ? chatColors.modelBubble.dark +
                        " rounded-tl-none hover:shadow-lg"
                      : chatColors.modelBubble.light +
                        " rounded-tl-none hover:shadow-lg"
                }`}
            >
              {/* 圖片附件預覽 */}
              {msg.image &&
                (() => {
                  // 處理圖片可能是字串或物件的情況
                  const imageSrc =
                    typeof msg.image === "string"
                      ? msg.image
                      : msg.image.data || null;

                  return imageSrc ? (
                    <button
                      type="button"
                      onClick={() => setFullPreviewImage(imageSrc)}
                      className="mb-2 block max-w-full rounded-lg"
                      aria-label="開啟已傳送圖片預覽"
                    >
                      <img
                        src={imageSrc}
                        alt="已傳送的圖片"
                        width="640"
                        height="480"
                        loading="lazy"
                        className="h-auto max-w-full cursor-zoom-in rounded-lg border border-white/20 object-cover shadow-sm transition-transform active:scale-95"
                      />
                    </button>
                  ) : null;
                })()}
              {/* 渲染文字內容 (支援 Markdown 或特殊格式) */}
              {(() => {
                const textLength = msg.text?.length || 0;
                const isLongMessage = textLength > 150;
                const isExpanded = expandedMessages[idx];
                const shouldCollapse = isLongMessage && !isExpanded;

                return (
                  <div>
                    <div className={shouldCollapse ? "line-clamp-4" : ""}>
                      {renderMessage(msg.text)}
                    </div>
                    {msg.role === "model" && (
                      <GroundingSources grounding={msg.grounding} />
                    )}
                    {aiMode === "translate" &&
                      msg.role === "model" &&
                      msg.text &&
                      !msg.retryUserMessageId &&
                      !String(msg.id || "").startsWith("welcome_") &&
                      !String(msg.id || "").startsWith("model_error_") && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSpeak(msg.text)}
                            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                              isDarkMode
                                ? "border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                                : "border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100"
                            }`}
                          >
                            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                            唸出來
                          </button>
                          <button
                            type="button"
                            onClick={() => setBigDisplayText(msg.text)}
                            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                              isDarkMode
                                ? "border-white/15 bg-white/10 text-neutral-100 hover:bg-white/15"
                                : "border-stone-300 bg-stone-100 text-stone-700 hover:bg-stone-200"
                            }`}
                          >
                            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                            放大給對方看
                          </button>
                        </div>
                      )}
                    {onSaveToNote &&
                      msg.role === "model" &&
                      msg.text &&
                      !msg.retryUserMessageId &&
                      !String(msg.id || "").startsWith("welcome_") &&
                      !String(msg.id || "").startsWith("model_error_") && (
                        <button
                          type="button"
                          onClick={() => onSaveToNote(msg)}
                          disabled={!!savedNoteIds[msg.id]}
                          className={`journal-chat-expand mt-2 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all ${
                            savedNoteIds[msg.id]
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                              : isDarkMode
                                ? "border-white/15 bg-white/5 text-sky-300 hover:bg-white/10"
                                : "border-stone-300 bg-stone-50 text-[#5D737E] hover:bg-stone-100"
                          }`}
                        >
                          {savedNoteIds[msg.id] ? (
                            <>
                              <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              已存入記事
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              存入記事
                            </>
                          )}
                        </button>
                      )}
                    {msg.retryUserMessageId && onRetry && (
                      <button
                        type="button"
                        onClick={() => onRetry(msg.id)}
                        disabled={isLoading}
                        className="journal-chat-expand mt-2 min-h-11 rounded-lg border border-current px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-50"
                      >
                        重試
                      </button>
                    )}
                    {isLongMessage && (
                      <button
                        onClick={() => toggleMessageExpand(idx)}
                        className={`journal-chat-expand mt-2 flex items-center gap-1 text-xs font-medium transition-all hover:opacity-80 ${
                          msg.role === "user"
                            ? "text-white/90"
                            : isDarkMode
                              ? "text-sky-400"
                              : "text-[#5D737E]"
                        }`}
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            收起
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            展開完整內容 ({textLength} 字)
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      ))}

      {/* 載入中狀態指示器 */}
      {isLoading && (
        <div className="flex gap-3">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm border ${
              isDarkMode
                ? "bg-neutral-800 border-neutral-700"
                : "bg-white border-stone-200"
            }`}
          >
            <JournalSticker kind="passport" className="w-7 h-7" />
          </div>
          <div
            data-message-role="model"
            role="status"
            className={`journal-chat-bubble journal-chat-loading p-3 rounded-2xl rounded-tl-none border shadow-sm flex items-center gap-2 ${
              isDarkMode
                ? "bg-neutral-800/60 border-neutral-700"
                : "bg-white/80 border-stone-200"
            }`}
          >
            <Loader
              className={`w-4 h-4 animate-spin ${isDarkMode ? "text-sky-300" : "text-[#5D737E]"}`}
            />
            <span className={`text-xs ${theme.textSec}`}>
              {loadingText || "正在翻閱您的行程表..."}
            </span>
          </div>
        </div>
      )}
      <div ref={chatEndRef} />
      {bigDisplayText && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="放大顯示翻譯內容"
          className="fixed inset-0 z-[220] flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          onClick={() => setBigDisplayText("")}
        >
          <div
            ref={bigDisplayRef}
            tabIndex={-1}
            className={`relative max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-6 shadow-2xl ${
              isDarkMode
                ? "border-neutral-700 bg-[#202228] text-[#f0ede6]"
                : "border-[#dad6cc] bg-[#fdfcf9] text-[#1f1d1b]"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setBigDisplayText("")}
              aria-label="關閉放大顯示"
              className={`absolute right-3 top-3 flex min-h-11 min-w-11 items-center justify-center rounded-full border-2 transition-colors ${
                isDarkMode
                  ? "border-neutral-500 bg-neutral-800 text-neutral-100 hover:bg-neutral-700"
                  : "border-stone-400 bg-stone-100 text-stone-900 hover:bg-stone-200"
              }`}
            >
              <X className="h-5 w-5" />
            </button>
            <p className="mb-3 text-xs tracking-widest opacity-70">
              SHOW TO STAFF / DRIVER
            </p>
            <div className="pr-10 text-2xl font-medium leading-relaxed whitespace-pre-wrap break-words">
              {bigDisplayText}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(ChatMessageList);
