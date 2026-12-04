import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeProductWithGemini,
  buildProductLookupPayload,
  dataUrlToFile,
  extractProductTitle,
  formatProductNoteContent,
  formatProductShareText,
} from "../src/utils/productLookupHelper.js";

test("buildProductLookupPayload includes grounding, fast flash-lite config, and optional local price", () => {
  const payload = buildProductLookupPayload({
    imageDataUrl: "data:image/webp;base64,UklGRg==",
    localPrice: "1980",
    note: "東京車站伴手禮店",
    tripConfig: {
      title: "東京自由行",
      currency: { source: "JPY", target: "TWD" },
    },
    hasLocationPermission: false,
  });

  assert.equal(payload.generationConfig.temperature, 0.2);
  assert.equal(payload.generationConfig.maxOutputTokens, 1024);
  assert.equal(payload.generationConfig.thinkingConfig, undefined);
  assert.deepEqual(payload.tools, [{ google_search: {} }]);
  assert.equal(payload.contents[0].parts[0].inlineData.mimeType, "image/webp");
  assert.match(payload.contents[0].parts[1].text, /1980 JPY/);
  assert.match(payload.contents[0].parts[1].text, /東京車站伴手禮店/);
});

test("formatProductNoteContent formats price, summary, and up to two sources", () => {
  const text = formatProductNoteContent({
    text: "【商品介紹】\n抹茶夾心餅乾",
    localPrice: "1200",
    currencySource: "JPY",
    grounding: {
      sources: [
        { title: "官網", uri: "https://example.com/1" },
        { title: "百貨", uri: "https://example.com/2" },
        { title: "多餘", uri: "https://example.com/3" },
      ],
    },
  });

  assert.match(text, /現場標價：1200 JPY/);
  assert.match(text, /抹茶夾心餅乾/);
  assert.match(text, /https:\/\/example\.com\/1/);
  assert.match(text, /https:\/\/example\.com\/2/);
  assert.equal(text.includes("https://example.com/3"), false);
});

test("buildProductLookupPayload supports two images and extractProductTitle extracts concise title", () => {
  const payload = buildProductLookupPayload({
    imageDataUrls: [
      "data:image/jpeg;base64,front==",
      "data:image/png;base64,back==",
    ],
    tripConfig: { title: "東京", currency: { source: "JPY", target: "TWD" } },
  });

  assert.equal(payload.contents[0].parts.length, 3);
  assert.equal(payload.contents[0].parts[0].inlineData.data, "front==");
  assert.equal(payload.contents[0].parts[1].inlineData.mimeType, "image/png");
  assert.equal(payload.contents[0].parts[1].inlineData.data, "back==");

  const title = extractProductTitle(
    "【商品介紹】\n- **大正製藥 新表飛鳴 S 細粒**\n【參考價格與比價】\n約 1200 JPY",
  );
  assert.equal(title, "大正製藥 新表飛鳴 S 細粒");
});

test("formatProductShareText and dataUrlToFile prepare IM share payload cleanly", () => {
  const shareText = formatProductShareText({
    text: "【商品介紹】\n抹茶夾心餅乾\n【參考價格與比價】\n約 1200 JPY",
    localPrice: "1200",
    currencySource: "JPY",
    convertedPriceText: "≈ NT$252",
    grounding: {
      sources: [{ title: "官網", uri: "https://example.com/item" }],
    },
  });

  assert.match(shareText, /^🛍️ 抹茶夾心餅乾/);
  assert.match(shareText, /現場標價：1200 JPY \(≈ NT\$252\)/);
  assert.match(shareText, /https:\/\/example\.com\/item/);

  const file = dataUrlToFile("data:image/png;base64,iVBORw0KGgo=", "snack");
  assert.equal(file.name, "snack.png");
  assert.equal(file.type, "image/png");
  assert.ok(file.size > 0);
});

test("analyzeProductWithGemini falls back to gemini-4-hydrogen on 502 transient failures", async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    if (calls.length === 1) {
      return new Response(
        JSON.stringify({
          error: "Upstream request failed",
          upstreamStatus: 503,
        }),
        { status: 502, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "【商品介紹】\n測試商品" }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const result = await analyzeProductWithGemini({
    imageDataUrls: ["data:image/jpeg;base64,abc="],
    tripConfig: { title: "東京", currency: { source: "JPY", target: "TWD" } },
    apiKey: "server",
    fetchImpl: fakeFetch,
  });

  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /gemini-flash-lite-latest/);
  assert.deepEqual(calls[0].body.tools, [{ google_search: {} }]);
  assert.match(calls[1].url, /gemini-4-hydrogen/);
  assert.equal(calls[1].body.generationConfig.temperature, undefined);
  assert.equal(calls[1].body.generationConfig.thinkingConfig?.thinkingLevel, "LOW");
  assert.match(result.text, /測試商品/);
});

test("analyzeProductWithGemini does not retry on 401 and returns clear Chinese error", async () => {
  let count = 0;
  const fakeFetch = async () => {
    count += 1;
    return new Response(JSON.stringify({ error: "Login required" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  };

  await assert.rejects(
    () =>
      analyzeProductWithGemini({
        imageDataUrls: ["data:image/jpeg;base64,abc="],
        tripConfig: { title: "東京", currency: { source: "JPY", target: "TWD" } },
        apiKey: "server",
        fetchImpl: fakeFetch,
      }),
    /登入已逾時/,
  );
  assert.equal(count, 1);
});

test("analyzeProductWithGemini surfaces upstreamStatus and upstreamReason diagnostics", async () => {
  const quotaFetch = async () =>
    new Response(
      JSON.stringify({
        error: "Upstream request failed",
        upstreamStatus: 429,
        upstreamReason: "RESOURCE_EXHAUSTED",
      }),
      { status: 502, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(
    () =>
      analyzeProductWithGemini({
        imageDataUrls: ["data:image/jpeg;base64,abc="],
        tripConfig: { title: "東京", currency: { source: "JPY", target: "TWD" } },
        apiKey: "server",
        fetchImpl: quotaFetch,
      }),
    /429 RESOURCE_EXHAUSTED/,
  );

  const notFoundFetch = async () =>
    new Response(
      JSON.stringify({
        error: "Upstream request failed",
        upstreamStatus: 404,
        upstreamReason: "NOT_FOUND",
      }),
      { status: 502, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(
    () =>
      analyzeProductWithGemini({
        imageDataUrls: ["data:image/jpeg;base64,abc="],
        tripConfig: { title: "東京", currency: { source: "JPY", target: "TWD" } },
        apiKey: "server",
        fetchImpl: notFoundFetch,
      }),
    /404 NOT_FOUND/,
  );
});

test("analyzeProductWithGemini supports manual preferredModel gemini4hydrogen", async () => {
  const calls = [];
  const hydrogenFetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "【商品介紹】\n限定商品" }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const result = await analyzeProductWithGemini({
    imageDataUrls: ["data:image/jpeg;base64,abc="],
    tripConfig: { title: "東京", currency: { source: "JPY", target: "TWD" } },
    apiKey: "server",
    fetchImpl: hydrogenFetch,
    preferredModel: "gemini4hydrogen",
  });

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /gemini-4-hydrogen/);
  assert.equal(calls[0].body.generationConfig.temperature, undefined);
  assert.equal(calls[0].body.generationConfig.thinkingConfig?.thinkingLevel, "LOW");
  assert.equal(result.modelId, "gemini-4-hydrogen");
  assert.match(result.text, /限定商品/);
});
