export const VIEW_MODES = ["standard", "senior", "kids"];
export const VIEW_MODE_STORAGE_KEY = "trip_agent_view_mode";

const ALLOWED_TABS_BY_MODE = {
  standard: ["itinerary", "finance", "ai", "shops", "guides"],
  senior: ["itinerary", "ai", "guides"],
  kids: ["itinerary"],
};

export function isValidViewMode(mode) {
  return VIEW_MODES.includes(mode);
}

export function resolveViewMode(search = "", storedMode = null) {
  const paramMode = new URLSearchParams(search).get("mode");
  if (isValidViewMode(paramMode)) return paramMode;
  if (isValidViewMode(storedMode)) return storedMode;
  return "standard";
}

export function getAllowedTabsForMode(mode) {
  return ALLOWED_TABS_BY_MODE[mode] || ALLOWED_TABS_BY_MODE.standard;
}

export function isTabAllowedInMode(tab, mode) {
  return getAllowedTabsForMode(mode).includes(tab);
}

export function generateParentMathChallenge(rng = Math.random) {
  const a = Math.floor(rng() * 6) + 4; // 4..9
  const b = Math.floor(rng() * 6) + 4; // 4..9
  return {
    a,
    b,
    answer: a + b,
    prompt: `${a} + ${b} = ?`,
  };
}

export function verifyParentMathAnswer(challenge, input) {
  if (!challenge || typeof challenge.answer !== "number") return false;
  const trimmed = String(input ?? "").trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isInteger(parsed) && parsed === challenge.answer;
}

export function buildSeniorDaySpeechText({
  day,
  locationName = "當地",
  displayWeather = null,
}) {
  if (!day) return "";
  const parts = [];
  const header = [day.day, day.date, day.title].filter(Boolean).join("，");
  if (header) parts.push(`${header}。地點在${locationName}。`);

  if (displayWeather?.temp && displayWeather?.desc && displayWeather.desc !== "無資料") {
    parts.push(`天氣預報：${displayWeather.desc}，氣溫 ${displayWeather.temp}。`);
  }
  if (displayWeather?.advice) {
    parts.push(displayWeather.advice);
  }

  const events = Array.isArray(day.events) ? day.events : [];
  if (events.length > 0) {
    parts.push(`今天共有 ${events.length} 個行程。`);
    events.forEach((event) => {
      const timeText = event.time ? `${event.time}，` : "";
      parts.push(`${timeText}${event.title || ""}。`);
    });
  }

  if (day.stay && !day.stay.includes("溫暖的家")) {
    parts.push(`今晚住宿：${day.stay}。`);
  }

  return parts.join(" ");
}

export function getSeniorQuickPhrases(tripConfig) {
  const targetLang = tripConfig?.language?.name || "當地語言";
  return [
    {
      id: "toilet",
      label: "廁所在哪裡？",
      prompt: `請幫我翻譯成${targetLang}並附上簡單發音：「請問洗手間／廁所在哪裡？」`,
    },
    {
      id: "bill",
      label: "請幫我結帳",
      prompt: `請幫我翻譯成${targetLang}並附上簡單發音：「不好意思，我要結帳，謝謝。」`,
    },
    {
      id: "no-ice-spicy",
      label: "不要冰／不要辣",
      prompt: `請幫我翻譯成${targetLang}並附上簡單發音：「請不要加冰塊，也不要辣，謝謝。」`,
    },
    {
      id: "how-much",
      label: "這個多少錢？",
      prompt: `請幫我翻譯成${targetLang}並附上簡單發音：「請問這個多少錢？」`,
    },
    {
      id: "taxi",
      label: "請幫我叫計程車",
      prompt: `請幫我翻譯成${targetLang}並附上簡單發音：「請問可以幫我叫計程車嗎？」`,
    },
  ];
}
