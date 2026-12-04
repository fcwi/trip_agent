import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

const SECTION_BADGE_STYLES = [
  "bg-amber-500/15 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200",
  "bg-sky-500/15 text-sky-800 dark:bg-sky-400/20 dark:text-sky-200",
  "bg-emerald-500/15 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200",
];

function renderInlineTokens(text) {
  return String(text || "")
    .split(/(https?:\/\/[^\s]+)|(\*\*[^*]+\*\*)/g)
    .map((part, idx) => {
      if (!part) return null;
      if (/^https?:\/\//.test(part)) {
        return (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-sky-600 underline hover:text-sky-500 dark:text-sky-400"
          >
            {part}
          </a>
        );
      }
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

function parseSections(lines) {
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
  return sections;
}

function renderSectionList(sections, isDarkMode) {
  const hasStructuredHeadings = sections.some((s) => Boolean(s.title));
  if (!hasStructuredHeadings) {
    return (
      <div className="space-y-1 text-sm leading-relaxed">
        {sections.flatMap((section, sIdx) =>
          section.items.map((item, iIdx) =>
            item.type === "bullet" ? (
              <div
                key={`${sIdx}-${iIdx}`}
                className={`flex items-start gap-2 ${item.nested ? "pl-4 opacity-90" : ""}`}
              >
                <span aria-hidden="true" className="mt-0.5 text-amber-500">
                  •
                </span>
                <div className="min-w-0 flex-1">
                  {renderInlineTokens(item.text)}
                </div>
              </div>
            ) : (
              <p key={`${sIdx}-${iIdx}`}>{renderInlineTokens(item.text)}</p>
            ),
          ),
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {sections.map((section, sectionIndex) => (
        <div
          key={`${section.title || "intro"}-${sectionIndex}`}
          className={`rounded-xl border p-2.5 ${
            isDarkMode
              ? "border-white/10 bg-neutral-900/50"
              : "border-stone-200/80 bg-white/90"
          }`}
        >
          {section.title && (
            <div className="mb-1.5">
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
                    {renderInlineTokens(item.text)}
                  </div>
                </div>
              ) : (
                <p key={itemIndex}>{renderInlineTokens(item.text)}</p>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function StructuredNoteText({
  text,
  isDarkMode = false,
  collapsible = false,
  defaultExpanded = false,
}) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const rawText = String(text || "");
  const allLines = rawText.split(/\r?\n/);
  const nonEmptyLines = allLines.filter((l) => l.trim().length > 0);
  const shouldCollapse =
    collapsible && (nonEmptyLines.length > 4 || rawText.length > 160);

  const displayLines =
    shouldCollapse && !isExpanded ? nonEmptyLines.slice(0, 3) : allLines;
  const sections = parseSections(displayLines);

  return (
    <div className="space-y-2">
      {renderSectionList(sections, isDarkMode)}
      {shouldCollapse && (
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
          className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
            isDarkMode
              ? "border-white/15 bg-white/10 text-sky-300 hover:bg-white/15"
              : "border-stone-300 bg-white text-sky-700 hover:bg-stone-100"
          }`}
        >
          {isExpanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>收合內容</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>展開全文（共 {nonEmptyLines.length} 行）</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
