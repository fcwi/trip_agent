import { useState } from "react";
import { Backpack, Check, RotateCcw, Sparkles, Star } from "lucide-react";
import { getDefaultKidsBackpackItems } from "../utils/kidsModeHelpers.js";
import { tripStorage } from "../utils/tripStorage.js";

function loadBackpackItems(season) {
  const defaults = getDefaultKidsBackpackItems(season);
  try {
    const raw = tripStorage.getItem("kids-backpack");
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved) || saved.length === 0) return defaults;
    return defaults.map((item) => {
      const match = saved.find((s) => s.id === item.id);
      return match ? { ...item, checked: Boolean(match.checked) } : item;
    });
  } catch {
    return defaults;
  }
}

export default function KidsBackpackCard({ season = "spring" }) {
  const [items, setItems] = useState(() => loadBackpackItems(season));

  const persist = (next) => {
    setItems(next);
    try {
      tripStorage.setItem("kids-backpack", JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleItem = (id) => {
    persist(
      items.map((item) =>
        item.id === id ? { ...item, checked: !item.checked } : item,
      ),
    );
  };

  const completedCount = items.filter((item) => item.checked).length;
  const allDone = items.length > 0 && completedCount === items.length;

  return (
    <section
      className="travel-panel space-y-3"
      aria-labelledby="kids-backpack-heading"
    >
      <div className="travel-section-heading">
        <h2 id="kids-backpack-heading" className="flex items-center gap-2">
          <Backpack aria-hidden="true" className="h-5 w-5 text-amber-500" />
          <span>小小旅人行前背包</span>
        </h2>
        <button
          type="button"
          onClick={() => persist(getDefaultKidsBackpackItems(season))}
          aria-label="重設行前背包"
          className="inline-flex min-h-10 items-center gap-1 rounded-full border border-stone-300 px-3 text-xs font-bold dark:border-neutral-700"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          重設
        </button>
      </div>

      <p className="flex items-center gap-1.5 text-sm font-bold opacity-85">
        <span>完成進度：{completedCount} / {items.length}</span>
        <Star aria-hidden="true" className="h-4 w-4 fill-amber-400 text-amber-500" />
      </p>

      {allDone && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border-2 border-emerald-400 bg-emerald-50 px-4 py-3 text-sm font-black text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100"
        >
          <Sparkles aria-hidden="true" className="h-5 w-5 text-emerald-500" />
          <span>太棒了！你的探險背包已經準備好出發囉！</span>
        </div>
      )}

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              aria-pressed={item.checked}
              onClick={() => toggleItem(item.id)}
              className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-2.5 text-left text-base font-bold transition-all ${
                item.checked
                  ? "border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-950/50 dark:text-emerald-100"
                  : "border-amber-200 bg-white/80 text-stone-800 dark:border-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-100"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span aria-hidden="true" className="text-xl">
                  {item.emoji}
                </span>
                <span className={item.checked ? "line-through opacity-75" : ""}>
                  {item.label}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${
                  item.checked
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : "border-stone-300 dark:border-neutral-600"
                }`}
              >
                {item.checked && <Check className="h-4 w-4" />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
