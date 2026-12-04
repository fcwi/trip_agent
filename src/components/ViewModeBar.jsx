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

export default function ViewModeBar({
  viewMode = "standard",
  onRequestModeChange,
  compact = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const focusFrame = requestAnimationFrame(() => {
      const activeIndex = MODE_OPTIONS.findIndex((o) => o.id === viewMode);
      const target =
        itemRefs.current[activeIndex >= 0 ? activeIndex : 0] ||
        itemRefs.current[0];
      target?.focus();
    });
    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const items = itemRefs.current.filter(Boolean);
      if (items.length === 0) return;
      event.preventDefault();
      const currentIdx = items.indexOf(document.activeElement);
      let nextIdx = 0;
      if (event.key === "ArrowDown") {
        nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
      } else if (event.key === "ArrowUp") {
        nextIdx =
          currentIdx < 0 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length;
      } else if (event.key === "End") {
        nextIdx = items.length - 1;
      }
      items[nextIdx]?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, viewMode]);

  if (typeof onRequestModeChange !== "function") return null;

  const activeOption =
    MODE_OPTIONS.find((option) => option.id === viewMode) || MODE_OPTIONS[0];
  const triggerLabel = compact ? activeOption.label : "長輩／兒童模式";
  const TriggerIcon = compact ? activeOption.icon : Eye;

  return (
    <div ref={containerRef} className="view-mode-bar-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={`view-mode-trigger ${compact ? "view-mode-trigger--compact" : ""}`}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={compact ? `目前為${activeOption.label}，點擊切換閱讀模式` : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <TriggerIcon aria-hidden="true" className="h-4 w-4 opacity-80" />
        <span>{triggerLabel}</span>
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
          {MODE_OPTIONS.map(({ id, label, sub, icon }, index) => {
            const isActive = viewMode === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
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
