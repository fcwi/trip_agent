import { createPortal } from "react-dom";
import { Hotel, Phone, X } from "lucide-react";
import { useModalAccessibility } from "../hooks/useModalAccessibility.js";

function getDriverInstruction(tripConfig) {
  const code = String(tripConfig?.language?.code || "").toLowerCase();
  if (code.startsWith("ja")) {
    return "運転手さん、こちらのホテルまでお願いします。";
  }
  if (code.startsWith("ko")) {
    return "기사님, 이 호텔로 가 주세요.";
  }
  return "Please take me to this hotel.";
}

export default function SeniorAddressCardModal({
  isOpen,
  onClose,
  hotelDetails,
  tripConfig,
}) {
  const dialogRef = useModalAccessibility(isOpen, onClose);

  if (!isOpen || !hotelDetails) return null;

  const driverPhrase = getDriverInstruction(tripConfig);

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="senior-driver-card-title"
        tabIndex={-1}
        className="flex max-h-[88vh] w-full max-w-lg flex-col gap-4 overflow-hidden rounded-3xl border-4 border-amber-400 bg-white p-5 text-stone-950 shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-amber-100 px-4 py-1.5 text-base font-extrabold text-amber-900">
            <Hotel aria-hidden="true" className="h-5 w-5 flex-none" />
            給司機／路人看
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉飯店大字卡"
            className="min-h-12 min-w-12 flex-none rounded-full border-2 border-stone-300 bg-stone-100 p-2.5 text-stone-800"
          >
            <X aria-hidden="true" className="h-6 w-6" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto py-1">
          <p className="rounded-2xl bg-sky-50 px-4 py-3 text-xl font-bold text-sky-950">
            {driverPhrase}
          </p>

          <div>
            <p className="text-sm font-bold text-stone-500">飯店名稱</p>
            <h2
              id="senior-driver-card-title"
              className="mt-1 text-2xl font-black leading-snug tracking-tight text-stone-950 sm:text-3xl"
            >
              {hotelDetails.name}
            </h2>
          </div>

          {hotelDetails.address && (
            <div className="rounded-2xl border-2 border-stone-300 bg-stone-50 p-4">
              <p className="text-sm font-bold text-stone-500">當地地址</p>
              <p className="mt-1 select-all text-xl font-extrabold leading-relaxed text-stone-950 sm:text-2xl">
                {hotelDetails.address}
              </p>
            </div>
          )}

          {hotelDetails.telHref && (
            <a
              href={hotelDetails.telHref}
              className="flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl border-2 border-emerald-600 bg-emerald-50 px-4 py-3 text-xl font-extrabold text-emerald-900"
            >
              <Phone aria-hidden="true" className="h-6 w-6" />
              撥打飯店電話
            </a>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-14 w-full shrink-0 rounded-2xl bg-stone-900 text-xl font-black text-white"
        >
          關閉大字卡
        </button>
      </section>
    </div>,
    document.body,
  );
}
