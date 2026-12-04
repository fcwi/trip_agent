import React from "react";
import { BookOpen, Eye, Sparkles } from "lucide-react";

const MODE_OPTIONS = [
  {
    id: "standard",
    label: "標準模式",
    sub: "完整手冊與工具",
    icon: BookOpen,
  },
  {
    id: "senior",
    label: "長輩模式",
    sub: "大字簡潔與語音",
    icon: Eye,
  },
  {
    id: "kids",
    label: "兒童模式",
    sub: "集章探險與故事",
    icon: Sparkles,
  },
];

export default function ViewModeBar({ viewMode = "standard", onRequestModeChange }) {
  if (typeof onRequestModeChange !== "function") return null;

  return (
    <section className="view-mode-bar" aria-label="閱讀模式選擇">
      {MODE_OPTIONS.map(({ id, label, sub, icon }) => {
        const isActive = viewMode === id;
        return (
          <button
            key={id}
            type="button"
            className="view-mode-bar__btn"
            aria-pressed={isActive}
            onClick={() => onRequestModeChange(id)}
          >
            <span className="flex items-center gap-1.5">
              {React.createElement(icon, {
                "aria-hidden": true,
                className: "h-4 w-4",
              })}
              <span>{label}</span>
            </span>
            <span className="view-mode-bar__sub">{sub}</span>
          </button>
        );
      })}
    </section>
  );
}
