import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { safeGroundingUrl } from "../../utils/aiGrounding.js";

export default function GroundingSources({ grounding }) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!grounding) return null;
  const sources = (grounding.sources || []).filter((source) =>
    safeGroundingUrl(source.uri),
  );
  const hasMaps = sources.some((source) => source.type === "maps");
  const hasSearch = sources.some((source) => source.type !== "maps");
  const attributionLabel = [
    hasSearch ? "Google Search" : "",
    hasMaps ? "Google Maps" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <aside className="journal-grounding" aria-label="回答查證來源">
      {sources.length ? (
        <>
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 py-1 text-left text-xs font-bold opacity-85 hover:opacity-100"
          >
            <span className="flex items-center gap-2">
              <span>參考來源（{sources.length}）</span>
              {attributionLabel && (
                <span
                  className={hasMaps ? "journal-maps-attribution opacity-75" : "opacity-70"}
                  translate="no"
                >
                  {attributionLabel}
                </span>
              )}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 flex-none transition-transform duration-150 ${isExpanded ? "rotate-180" : ""}`}
            />
          </button>

          {isExpanded && (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {sources.map((source, index) => (
                  <a
                    key={source.uri}
                    href={source.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-stone-300/70 bg-white/70 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-stone-200 dark:hover:bg-white/15"
                  >
                    <span className="opacity-65">[{index + 1}]</span>
                    <span className="truncate">{source.title}</span>
                  </a>
                ))}
              </div>
              <p className="text-[11px] opacity-70">
                回覆時間 {new Date(grounding.checkedAt).toLocaleString("zh-TW")}
                {" · "}營業與交通資訊可能異動，請以官方公告及現場資訊為準。
              </p>
              {grounding.searchSuggestions && (
                <iframe
                  title="Google Search 搜尋建議"
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  referrerPolicy="no-referrer"
                  srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'">${grounding.searchSuggestions}`}
                />
              )}
            </div>
          )}
        </>
      ) : (
        <p>本次未附即時查證來源；營業時間、票價與交通異動請另行確認。</p>
      )}
    </aside>
  );
}
