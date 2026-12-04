import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSeniorDaySpeechText,
  generateParentMathChallenge,
  getAllowedTabsForMode,
  getSeniorQuickPhrases,
  isTabAllowedInMode,
  isValidViewMode,
  resolveViewMode,
  verifyParentMathAnswer,
} from "../src/utils/viewMode.js";
import {
  computeKidsStampProgress,
  getDefaultKidsBackpackItems,
  getKidsEmergencyPhrases,
  getKidsWeatherOutfitTip,
} from "../src/utils/kidsModeHelpers.js";

test("resolveViewMode prioritizes URL param over stored mode and falls back to standard", () => {
  assert.equal(isValidViewMode("senior"), true);
  assert.equal(isValidViewMode("kids"), true);
  assert.equal(isValidViewMode("unknown"), false);

  assert.equal(resolveViewMode("?mode=senior", "kids"), "senior");
  assert.equal(resolveViewMode("?mode=kids", "standard"), "kids");
  assert.equal(resolveViewMode("?mode=invalid", "senior"), "senior");
  assert.equal(resolveViewMode("", "invalid"), "standard");
});

test("getAllowedTabsForMode & isTabAllowedInMode enforce mode tab visibility", () => {
  assert.deepEqual(getAllowedTabsForMode("standard"), [
    "itinerary",
    "finance",
    "ai",
    "shops",
    "guides",
  ]);
  assert.deepEqual(getAllowedTabsForMode("senior"), ["itinerary", "ai", "guides"]);
  assert.deepEqual(getAllowedTabsForMode("kids"), ["itinerary"]);

  assert.equal(isTabAllowedInMode("ai", "senior"), true);
  assert.equal(isTabAllowedInMode("finance", "senior"), false);
  assert.equal(isTabAllowedInMode("shops", "kids"), false);
  assert.equal(isTabAllowedInMode("itinerary", "kids"), true);
});

test("Parent math gate generates bounded challenge and verifies integer input", () => {
  const challenge = generateParentMathChallenge(() => 0.5);
  assert.equal(challenge.a, 7);
  assert.equal(challenge.b, 7);
  assert.equal(challenge.answer, 14);
  assert.equal(challenge.prompt, "7 + 7 = ?");

  assert.equal(verifyParentMathAnswer(challenge, "14"), true);
  assert.equal(verifyParentMathAnswer(challenge, " 14 "), true);
  assert.equal(verifyParentMathAnswer(challenge, "15"), false);
  assert.equal(verifyParentMathAnswer(challenge, "14abc"), false);
  assert.equal(verifyParentMathAnswer(challenge, ""), false);
});

test("buildSeniorDaySpeechText and getSeniorQuickPhrases produce clear senior helpers", () => {
  const speech = buildSeniorDaySpeechText({
    day: {
      day: "Day 1",
      date: "1/20",
      title: "抵達仙台",
      stay: "仙台飯店",
      events: [{ time: "14:00", title: "入住休息" }],
    },
    locationName: "仙台",
    displayWeather: { temp: "3°C", desc: "晴時多雲", advice: "記得穿暖" },
  });
  assert.match(speech, /Day 1/);
  assert.match(speech, /仙台/);
  assert.match(speech, /入住休息/);
  assert.match(speech, /仙台飯店/);

  const phrases = getSeniorQuickPhrases({ language: { name: "日文" } });
  assert.equal(phrases.length, 5);
  assert.ok(phrases.every((item) => item.prompt.includes("日文")));
});

test("Kids helpers compute backpack, weather outfit, stamps, and emergency phrases", () => {
  const winterItems = getDefaultKidsBackpackItems("winter");
  const springItems = getDefaultKidsBackpackItems("spring");
  assert.ok(winterItems.length > springItems.length);

  const snowTip = getKidsWeatherOutfitTip({ weatherCode: 73 }, "winter");
  assert.match(snowTip.title, /雪國/);

  const rainTip = getKidsWeatherOutfitTip({ weatherCode: 61 }, "spring");
  assert.match(rainTip.title, /雨天/);

  const progress = computeKidsStampProgress(
    [{ events: [{}, {}] }, { events: [{}, {}] }],
    { "0-0": true, "0-1": true, "1-0": true },
  );
  assert.equal(progress.totalStops, 4);
  assert.equal(progress.collectedStops, 3);
  assert.equal(progress.percent, 75);
  assert.equal(progress.badge.title, "星星收集手");
  assert.equal(progress.byDay[0].isComplete, true);
  assert.equal(progress.byDay[1].isComplete, false);

  const jaPhrase = getKidsEmergencyPhrases({ language: { code: "ja-JP" } });
  assert.equal(jaPhrase.langLabel, "日文求助");
  const koPhrase = getKidsEmergencyPhrases({ language: { code: "ko-KR" } });
  assert.equal(koPhrase.langLabel, "韓文求助");
  const fallbackPhrase = getKidsEmergencyPhrases({});
  assert.equal(fallbackPhrase.langLabel, "英文求助");
});
