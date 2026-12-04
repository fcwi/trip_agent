import { useState } from "react";
import { createPortal } from "react-dom";
import { ShieldCheck, X } from "lucide-react";
import { useModalAccessibility } from "../hooks/useModalAccessibility.js";
import {
  generateParentMathChallenge,
  verifyParentMathAnswer,
} from "../utils/viewMode.js";

export default function ParentGateModal({
  isOpen,
  onClose,
  onSuccess,
  isDarkMode,
  title = "家長確認",
  description = "為避免小朋友誤觸，請先回答下方算術題：",
}) {
  const [challenge, setChallenge] = useState(() => generateParentMathChallenge());
  const [answerInput, setAnswerInput] = useState("");
  const [errorText, setErrorText] = useState("");

  const handleClose = () => {
    setChallenge(generateParentMathChallenge());
    setAnswerInput("");
    setErrorText("");
    onClose?.();
  };

  const dialogRefWithReset = useModalAccessibility(isOpen, handleClose);

  if (!isOpen) return null;

  const handleSubmit = (event) => {
    event.preventDefault();
    if (verifyParentMathAnswer(challenge, answerInput)) {
      onSuccess?.();
      handleClose();
    } else {
      setErrorText("答案不正確，請再試一次");
      setAnswerInput("");
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/65 px-4 py-6 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <section
        ref={dialogRefWithReset}
        role="dialog"
        aria-modal="true"
        aria-labelledby="parent-gate-title"
        tabIndex={-1}
        className={`w-full max-w-sm rounded-3xl border p-6 shadow-2xl ${
          isDarkMode
            ? "border-neutral-700 bg-neutral-900 text-neutral-100"
            : "border-stone-200 bg-white text-stone-900"
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="parent-gate-title" className="flex items-center gap-2 text-lg font-bold">
            <ShieldCheck aria-hidden="true" className="h-5 w-5 text-sky-500" />
            <span>{title}</span>
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉家長確認"
            className="rounded-full p-2 hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-sm opacity-85">{description}</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div
            className={`rounded-2xl border py-4 text-center text-2xl font-black tracking-wider ${
              isDarkMode
                ? "border-sky-500/40 bg-sky-950/40 text-sky-200"
                : "border-sky-200 bg-sky-50 text-sky-900"
            }`}
          >
            {challenge.prompt}
          </div>

          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoFocus
            value={answerInput}
            onChange={(event) => {
              setAnswerInput(event.target.value);
              if (errorText) setErrorText("");
            }}
            placeholder="請輸入數字答案"
            aria-label="算術題答案"
            className={`w-full rounded-2xl border px-4 py-3 text-center text-xl font-bold outline-none focus:ring-2 focus:ring-sky-500 ${
              isDarkMode
                ? "border-neutral-700 bg-neutral-800 text-white"
                : "border-stone-300 bg-stone-50 text-stone-900"
            }`}
          />

          {errorText && (
            <p role="alert" className="text-center text-sm font-bold text-red-500">
              {errorText}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleClose}
              className={`min-h-12 rounded-2xl border font-bold ${
                isDarkMode
                  ? "border-neutral-700 bg-neutral-800 text-neutral-200"
                  : "border-stone-300 bg-stone-100 text-stone-700"
              }`}
            >
              取消
            </button>
            <button
              type="submit"
              className="min-h-12 rounded-2xl bg-sky-600 font-bold text-white hover:bg-sky-700"
            >
              確認解鎖
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}
