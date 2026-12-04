import React, { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, Eye, Sparkles } from "lucide-react";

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
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  if (typeof onRequestModeChange !== "function") return null;

  return (
    <div ref={containerRef} className="view-mode-bar-wrap">
      <button
        type="button"
        className="view-mode-trigger"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <Eye aria-hidden="true" className="h-4 w-4 opacity-80" />
        <span>長輩／兒童模式</span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="選擇閱讀模式"
          className="view-mode-menu"
        >
          {MODE_OPTIONS.map(({ id, label, sub, icon }) => {
            const isActive = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                className={`view-mode-menu__item ${isActive ? "is-active" : ""}`}
                onClick={() => {
                  setIsOpen(false);
                  onRequestModeChange(id);
                }}
              >
                <span className="view-mode-menu__icon">
                  {React.createElement(icon, {
                    "aria-hidden": true,
                    className: "h-4 w-4",
                  })}
                </span>
                <span className="view-mode-menu__text">
                  <strong>{label}</strong>
                  <small>{sub}</small>
                </span>
                {isActive && (
                  <Check aria-hidden="true" className="h-4 w-4 flex-none" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
