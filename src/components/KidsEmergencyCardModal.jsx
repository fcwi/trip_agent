import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Edit3,
  Hotel,
  Phone,
  ShieldCheck,
  StopCircle,
  Volume2,
  X,
} from "lucide-react";
import { useModalAccessibility } from "../hooks/useModalAccessibility.js";
import {
  getKidsEmergencyPhrases,
  KIDS_EMERGENCY_STORAGE_KEY,
} from "../utils/kidsModeHelpers.js";
import { speakText, stopSpeaking } from "../utils/speechHelpers.js";
import ParentGateModal from "./ParentGateModal.jsx";

function loadEmergencyContact() {
  try {
    const raw = window.localStorage.getItem(KIDS_EMERGENCY_STORAGE_KEY);
    if (!raw) return { parentName: "", parentPhone: "" };
    const parsed = JSON.parse(raw);
    return {
      parentName: String(parsed?.parentName || ""),
      parentPhone: String(parsed?.parentPhone || ""),
    };
  } catch {
    return { parentName: "", parentPhone: "" };
  }
}

export default function KidsEmergencyCardModal({
  isOpen,
  onClose,
  hotelDetails,
  tripConfig,
  isDarkMode,
}) {
  const [contact, setContact] = useState(loadEmergencyContact);
  const [isEditing, setIsEditing] = useState(false);
  const [isGateOpen, setIsGateOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftPhone, setDraftPhone] = useState("");
  const [isSpeakingHelp, setIsSpeakingHelp] = useState(false);
  const [speechHint, setSpeechHint] = useState("");

  useEffect(() => () => stopSpeaking(), []);

  const handleClose = () => {
    stopSpeaking();
    setIsSpeakingHelp(false);
    setSpeechHint("");
    setIsEditing(false);
    onClose?.();
  };

  const dialogRef = useModalAccessibility(isOpen, handleClose);

  if (!isOpen) return null;

  const phrases = getKidsEmergencyPhrases(tripConfig);
  const primaryHotel =
    hotelDetails ||
    (Array.isArray(tripConfig?.hotels) && tripConfig.hotels[0]) ||
    null;

  const handleSave = (event) => {
    event.preventDefault();
    const next = {
      parentName: draftName.trim(),
      parentPhone: draftPhone.trim(),
    };
    try {
      window.localStorage.setItem(KIDS_EMERGENCY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    setContact(next);
    setIsEditing(false);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kids-emergency-title"
        tabIndex={-1}
        className={`max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border-4 border-rose-400 p-5 shadow-2xl ${
          isDarkMode ? "bg-neutral-900 text-neutral-100" : "bg-white text-stone-900"
        }`}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2
            id="kids-emergency-title"
            className="flex items-center gap-2 text-xl font-black text-rose-600 dark:text-rose-400"
          >
            <AlertTriangle aria-hidden="true" className="h-6 w-6" />
            <span>走散急救卡</span>
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉走散急救卡"
            className="min-h-11 min-w-11 rounded-full p-2 hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 rounded-2xl bg-rose-50 p-3 text-sm font-bold text-rose-900 dark:bg-rose-950/60 dark:text-rose-100">
          如果找不到爸爸媽媽，別緊張！原地待在安全明亮的地方，把這張卡片拿給警察、店員或穿制服的叔叔阿姨看。
        </p>

        <div className="space-y-3">
          <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-stone-900 dark:border-amber-600/50 dark:bg-amber-950/40 dark:text-amber-50">
            <p className="text-xs font-bold opacity-75">{phrases.langLabel}</p>
            <p className="mt-1 text-lg font-black leading-snug">{phrases.localHelpText}</p>
            {phrases.localHelpText !== phrases.englishHelpText && (
              <p className="mt-2 border-t border-amber-300/60 pt-2 text-sm font-bold opacity-90">
                {phrases.englishHelpText}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                if (isSpeakingHelp) {
                  stopSpeaking();
                  setIsSpeakingHelp(false);
                  return;
                }
                setSpeechHint("");
                const started = speakText(phrases.localHelpText, {
                  lang: tripConfig?.language?.code || "en-US",
                  onStart: () => setIsSpeakingHelp(true),
                  onEnd: () => setIsSpeakingHelp(false),
                  onError: () => {
                    setIsSpeakingHelp(false);
                    setSpeechHint("此裝置目前無法播放語音");
                  },
                });
                if (!started) {
                  setSpeechHint("此裝置目前不支援語音朗讀");
                }
              }}
              aria-pressed={isSpeakingHelp}
              className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-amber-600"
            >
              {isSpeakingHelp ? (
                <>
                  <StopCircle aria-hidden="true" className="h-4 w-4" />
                  <span>停止唸出求助語</span>
                </>
              ) : (
                <>
                  <Volume2 aria-hidden="true" className="h-4 w-4" />
                  <span>唸出當地求助語</span>
                </>
              )}
            </button>
            {speechHint && (
              <p role="status" className="mt-1.5 text-xs font-bold text-amber-800 dark:text-amber-200">
                {speechHint}
              </p>
            )}
          </div>

          <div className="rounded-2xl border-2 border-sky-300 bg-sky-50 p-4 text-stone-900 dark:border-sky-600/50 dark:bg-sky-950/40 dark:text-sky-50">
            <p className="flex items-center gap-1.5 text-xs font-bold opacity-75">
              <Phone aria-hidden="true" className="h-4 w-4" />
              家長聯絡方式
            </p>
            {contact.parentName || contact.parentPhone ? (
              <div className="mt-1.5 space-y-2">
                {contact.parentName && (
                  <p className="text-lg font-black">{contact.parentName}</p>
                )}
                {contact.parentPhone && (
                  <a
                    href={`tel:${contact.parentPhone.replace(/\s+/g, "")}`}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-lg font-black text-white"
                  >
                    <Phone aria-hidden="true" className="h-5 w-5" />
                    {contact.parentPhone}
                  </a>
                )}
              </div>
            ) : (
              <p className="mt-1 text-sm font-bold opacity-80">
                尚未設定家長電話，請由爸爸媽媽點下方按鈕填寫。
              </p>
            )}
          </div>

          {primaryHotel && (
            <div className="rounded-2xl border-2 border-stone-200 bg-stone-50 p-4 text-stone-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100">
              <p className="flex items-center gap-1.5 text-xs font-bold opacity-75">
                <Hotel aria-hidden="true" className="h-4 w-4" />
                我們住的飯店
              </p>
              <p className="mt-1 text-lg font-black">{primaryHotel.name}</p>
              {primaryHotel.address && (
                <p className="mt-1 text-sm font-bold leading-relaxed opacity-85">
                  {primaryHotel.address}
                </p>
              )}
            </div>
          )}
        </div>

        {isEditing ? (
          <form
            onSubmit={handleSave}
            className="mt-4 space-y-3 rounded-2xl border border-stone-300 p-4 dark:border-neutral-700"
          >
            <p className="flex items-center gap-1.5 text-sm font-bold text-sky-600 dark:text-sky-400">
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
              編輯家長聯絡資料
            </p>
            <div>
              <label
                htmlFor="kids-parent-name"
                className="mb-1 block text-xs font-bold opacity-85"
              >
                家長稱呼
              </label>
              <input
                id="kids-parent-name"
                type="text"
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder="例如：爸爸 / 媽媽"
                className={`w-full rounded-xl border px-3 py-2.5 text-sm font-bold ${
                  isDarkMode
                    ? "border-neutral-700 bg-neutral-800 text-white"
                    : "border-stone-300 bg-white text-stone-900"
                }`}
              />
            </div>
            <div>
              <label
                htmlFor="kids-parent-phone"
                className="mb-1 block text-xs font-bold opacity-85"
              >
                聯絡電話（含國碼）
              </label>
              <input
                id="kids-parent-phone"
                type="tel"
                value={draftPhone}
                onChange={(event) => setDraftPhone(event.target.value)}
                placeholder="例如 +886..."
                className={`w-full rounded-xl border px-3 py-2.5 text-sm font-bold ${
                  isDarkMode
                    ? "border-neutral-700 bg-neutral-800 text-white"
                    : "border-stone-300 bg-white text-stone-900"
                }`}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-11 rounded-xl border border-stone-300 font-bold dark:border-neutral-700"
              >
                取消
              </button>
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-sky-600 font-bold text-white"
              >
                儲存聯絡人
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setIsGateOpen(true)}
              className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-stone-300 text-sm font-bold hover:bg-stone-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              <Edit3 aria-hidden="true" className="h-4 w-4" />
              家長編輯聯絡資料（需算術確認）
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-12 rounded-2xl bg-rose-600 text-base font-black text-white"
            >
              我知道了
            </button>
          </div>
        )}

        <ParentGateModal
          isOpen={isGateOpen}
          onClose={() => setIsGateOpen(false)}
          isDarkMode={isDarkMode}
          title="家長驗證"
          description="請先回答算術題，再編輯緊急聯絡電話："
          onSuccess={() => {
            setDraftName(contact.parentName);
            setDraftPhone(contact.parentPhone);
            setIsEditing(true);
          }}
        />
      </section>
    </div>,
    document.body,
  );
}
