import { useCallback, useEffect, useState } from "react";
import {
  isValidViewMode,
  resolveViewMode,
  VIEW_MODE_STORAGE_KEY,
} from "../utils/viewMode.js";

function readInitialMode() {
  if (typeof window === "undefined") return "standard";
  let stored = null;
  try {
    stored = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
  } catch {
    stored = null;
  }
  return resolveViewMode(window.location.search, stored);
}

export function useViewMode() {
  const [viewMode, setViewModeState] = useState(readInitialMode);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.viewMode = viewMode;
    }
  }, [viewMode]);

  const setViewMode = useCallback((nextMode) => {
    const safeMode = isValidViewMode(nextMode) ? nextMode : "standard";
    setViewModeState(safeMode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, safeMode);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    try {
      const url = new URL(window.location.href);
      if (safeMode === "standard") {
        url.searchParams.delete("mode");
      } else {
        url.searchParams.set("mode", safeMode);
      }
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    } catch {
      // Ignore URL update errors
    }
  }, []);

  return { viewMode, setViewMode };
}
