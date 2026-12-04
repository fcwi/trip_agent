import assert from "node:assert/strict";
import test from "node:test";
import {
  getActiveModel,
  getModelForTask,
  getSearchTools,
  getNextAiLoadingText,
  formatToGeminiPart,
  extractAiReplyText,
  getAiErrorText,
  buildAiChatPayload,
  buildTranslationRequestText,
  normalizeTranslateInput,
  FALLBACK_AI_REPLY,
  GUIDE_LOADING_TEXTS,
} from "../src/utils/aiHelpers.js";

test("normalizeTranslateInput removes UI command wrappers", () => {
  assert.equal(normalizeTranslateInput("翻譯「這個多少錢？」"), "這個多少錢？");
  assert.equal(normalizeTranslateInput("請翻譯：廁所在哪裡？"), "廁所在哪裡？");
  assert.equal(
    normalizeTranslateInput("これはいくらですか？"),
    "これはいくらですか？",
  );
});

test("buildTranslationRequestText gives the model an explicit target", () => {
  const request = buildTranslationRequestText("翻譯「請給我兒童餐具」", {
    code: "ja-JP",
    name: "日文",
  });
  assert.match(request, /targetLanguage=日文/);
  assert.match(request, /targetLocale=ja-JP/);
  assert.match(request, /sourceText="請給我兒童餐具"/);
  assert.doesNotMatch(request, /翻譯「/);
});

test("getNextAiLoadingText uses translate copy and cycles guide texts", () => {
  assert.equal(getNextAiLoadingText("translate"), "正在進行雙向翻譯...");
  assert.equal(
    getNextAiLoadingText("guide", () => 0),
    GUIDE_LOADING_TEXTS[0],
  );
  assert.equal(
    getNextAiLoadingText("guide", () => 0.99),
    GUIDE_LOADING_TEXTS[GUIDE_LOADING_TEXTS.length - 1],
  );
});

test("formatToGeminiPart maps text and multimodal image payloads", () => {
  assert.deepEqual(formatToGeminiPart({ role: "user", text: "你好" }), {
    role: "user",
    parts: [{ text: "你好" }],
  });

  assert.deepEqual(
    formatToGeminiPart({
      role: "user",
      text: "",
      image: "data:image/png;base64,abc123",
    }),
    {
      role: "user",
      parts: [
        {
          inlineData: {
            mimeType: "image/png",
            data: "abc123",
          },
        },
      ],
    },
  );
});

test("extractAiReplyText and getAiErrorText keep original fallback copy", () => {
  assert.equal(extractAiReplyText({}), FALLBACK_AI_REPLY);
  assert.equal(
    extractAiReplyText({
      candidates: [{ content: { parts: [{ text: "翻譯結果" }] } }],
    }),
    "翻譯結果",
  );
  assert.equal(
    getAiErrorText(new Error("network")),
    "連線發生錯誤或是系統忙碌中，請稍後再試。",
  );
  assert.equal(
    getAiErrorText(new Error("API Key 無效或過期，請檢查加密設定。")),
    "API Key 錯誤，請檢查加密設定。",
  );
  assert.equal(
    getAiErrorText(new Error("API Error: 413")),
    "圖片檔案過大，請試著縮小圖片後再傳送。",
  );
});

test("buildAiChatPayload builds translate vs guide payloads equivalently", () => {
  const tripConfig = {
    title: "測試行程",
    startDate: "2099-01-01",
    language: { name: "韓文" },
  };
  const messages = [
    { role: "system", text: "welcome" },
    { role: "user", text: "上一句" },
  ];
  const userMsg = { role: "user", text: "附近有推薦嗎" };

  const translate = buildAiChatPayload({
    aiMode: "translate",
    messages,
    userMsg,
    messageText: "你好",
    tripConfig,
    itineraryData: [],
    itineraryFlat: "",
    shopsFlat: "",
    localTimeStr: "2026/01/01 12:00:00",
    tz: "Asia/Taipei",
    isTestMode: false,
    testDateTime: new Date(),
    hasLocationPermission: false,
    userWeather: { locationName: "定位中...", loading: true },
  });

  assert.equal(translate.generationConfig.temperature, 0);
  assert.match(translate.systemInstruction.parts[0].text, /繁體中文.*韓文/);
  assert.equal(translate.contents.length, 1);
  assert.match(
    translate.contents[0].parts[0].text,
    /sourceText="附近有推薦嗎"/,
  );
  assert.equal(translate.tools, undefined);

  const quickPrompt = buildAiChatPayload({
    aiMode: "translate",
    messages,
    userMsg: { role: "user", text: "翻譯「這個多少錢？」" },
    messageText: "翻譯「這個多少錢？」",
    tripConfig,
    itineraryData: [],
    itineraryFlat: "",
    shopsFlat: "",
    localTimeStr: "2026/01/01 12:00:00",
    tz: "Asia/Taipei",
    isTestMode: false,
    testDateTime: new Date(),
    hasLocationPermission: false,
    userWeather: { locationName: "定位中...", loading: true },
  });
  assert.match(
    quickPrompt.contents[0].parts[0].text,
    /sourceText="這個多少錢？"/,
  );

  const logs = [];
  const guide = buildAiChatPayload({
    aiMode: "guide",
    messages,
    userMsg,
    messageText: "附近有推薦嗎",
    tripConfig,
    itineraryData: [{ day: 1 }],
    itineraryFlat: "ITIN",
    shopsFlat: "SHOPS",
    localTimeStr: "2026/01/01 12:00:00",
    tz: "Asia/Taipei",
    isTestMode: false,
    testDateTime: new Date(),
    hasLocationPermission: true,
    userWeather: { locationName: "海雲台", loading: false },
    debugLog: (...args) => logs.push(args.join(" ")),
  });

  assert.equal(guide.generationConfig.temperature, undefined);
  assert.equal(guide.generationConfig.thinkingConfig?.thinkingLevel, "LOW");
  assert.match(guide.systemInstruction.parts[0].text, /海雲台/);
  assert.match(guide.systemInstruction.parts[0].text, /ITIN/);
  assert.match(guide.systemInstruction.parts[0].text, /查無此商場確切櫃位與樓層/);
  assert.deepEqual(guide.tools, [{ google_search: {} }, { googleMaps: {} }]);
  assert.match(guide.systemInstruction.parts[0].text, /尚未查證/);
  assert.match(logs.join("\n"), /Search Filter/);
});

test("uses Gemini Flash-Lite (Latest) with current search tools only when needed and routes guide/product to Gemini 4 Hydrogen", () => {
  assert.equal(getActiveModel().id, "gemini-flash-lite-latest");
  assert.equal(getModelForTask("guide").id, "gemini-4-hydrogen");
  assert.equal(getModelForTask("product").id, "gemini-4-hydrogen");
  assert.equal(getModelForTask("translate").id, "gemini-flash-lite-latest");
  assert.equal(getModelForTask("receipt").id, "gemini-flash-lite-latest");
  assert.deepEqual(getSearchTools("附近的餐廳在哪裡？"), {
    tools: [{ google_search: {} }],
  });
  assert.deepEqual(getSearchTools("謝謝"), {});
});

test("translate mode with image uses dedicated image/menu translation prompt and higher token limit", () => {
  const payload = buildAiChatPayload({
    aiMode: "translate",
    messages: [],
    userMsg: {
      role: "user",
      text: "",
      image: { data: "data:image/jpeg;base64,abc123" },
    },
    messageText: "",
    tripConfig: { language: "日本語", timeZone: "Asia/Tokyo" },
    itineraryData: [],
    itineraryFlat: "",
    shopsFlat: "",
    localTimeStr: "2026/12/4 12:00:00",
    tz: "Asia/Tokyo",
  });

  assert.equal(payload.generationConfig.temperature, 0);
  assert.equal(payload.generationConfig.maxOutputTokens, 1536);
  assert.equal(payload.tools, undefined);
  assert.match(payload.systemInstruction.parts[0].text, /菜單/);
  assert.equal(payload.contents[0].parts[1].inlineData.data, "abc123");
});
