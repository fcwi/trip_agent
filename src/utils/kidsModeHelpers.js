export const KIDS_EMERGENCY_STORAGE_KEY = "trip_agent_kids_emergency_contact";

export function getDefaultKidsBackpackItems(season = "spring") {
  const base = [
    { id: "bottle", emoji: "🥤", label: "我的小水壺", checked: false },
    { id: "jacket", emoji: "🧥", label: "保暖小外套", checked: false },
    { id: "hat", emoji: "🧢", label: "遮陽／保暖帽子", checked: false },
    { id: "plushie", emoji: "🧸", label: "最喜歡的安撫小玩偶", checked: false },
    { id: "snacks", emoji: "🍪", label: "旅途小點心", checked: false },
    { id: "tissues", emoji: "🧻", label: "面紙與濕紙巾", checked: false },
  ];
  if (season === "winter") {
    base.push(
      { id: "gloves", emoji: "🧤", label: "防水小手套", checked: false },
      { id: "scarf", emoji: "🧣", label: "暖暖圍巾", checked: false },
    );
  }
  return base;
}

export function getKidsWeatherOutfitTip(weather = {}, season = "spring") {
  const code = Number(weather?.weatherCode);
  const maxTemp = Number.parseFloat(weather?.maxTemp ?? weather?.temp);

  const isSnow = [71, 73, 75, 77, 85, 86].includes(code);
  const isRain = [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(code);

  if (isSnow || season === "winter") {
    return {
      emoji: "❄️🧤",
      title: "雪國探險小精靈提醒",
      tip: "外面冷呼呼！記得穿暖暖的大外套、戴手套和毛帽，走路要像小企鵝一樣慢慢走才不會滑倒喔！",
    };
  }
  if (isRain) {
    return {
      emoji: "☔🦆",
      title: "雨天小精靈提醒",
      tip: "今天可能會下雨，記得帶小雨傘或穿雨衣，踩水坑要小心鞋子濕掉喔！",
    };
  }
  if (Number.isFinite(maxTemp) && maxTemp <= 12) {
    return {
      emoji: "🧣🧥",
      title: "微涼小精靈提醒",
      tip: "風吹起來涼涼的，出門記得穿好小外套跟圍巾才不會著涼！",
    };
  }
  if (Number.isFinite(maxTemp) && maxTemp >= 25) {
    return {
      emoji: "☀️🧢",
      title: "太陽公公小精靈提醒",
      tip: "天氣暖洋洋的！記得戴上小帽子、多喝水，補充體力繼續探險！",
    };
  }
  return {
    emoji: "🌤️🎒",
    title: "出發小精靈提醒",
    tip: "今天是很適合去散步探險的天氣，背好小背包跟著大家一起出發吧！",
  };
}

export function computeKidsStampProgress(itineraryData = [], stampedMap = {}) {
  const days = Array.isArray(itineraryData) ? itineraryData : [];
  let totalStops = 0;
  let collectedStops = 0;

  const byDay = days.map((day, dayIndex) => {
    const events = Array.isArray(day?.events) ? day.events : [];
    const total = events.length;
    let collected = 0;
    events.forEach((_, eventIndex) => {
      if (stampedMap?.[`${dayIndex}-${eventIndex}`]) {
        collected += 1;
      }
    });
    totalStops += total;
    collectedStops += collected;
    return {
      dayIndex,
      total,
      collected,
      isComplete: total > 0 && collected === total,
    };
  });

  const percent =
    totalStops > 0 ? Math.round((collectedStops / totalStops) * 100) : 0;

  let badge = { emoji: "🌱", title: "準備出發" };
  if (percent === 100 && totalStops > 0) {
    badge = { emoji: "👑", title: "滿星大冒險家" };
  } else if (percent >= 80) {
    badge = { emoji: "🏆", title: "超級冒險王" };
  } else if (percent >= 40) {
    badge = { emoji: "🌟", title: "星星收集手" };
  } else if (collectedStops > 0) {
    badge = { emoji: "🧭", title: "小小探險家" };
  }

  return {
    totalStops,
    collectedStops,
    percent,
    byDay,
    badge,
  };
}

export function getKidsEmergencyPhrases(tripConfig) {
  const code = String(tripConfig?.language?.code || "").toLowerCase();
  const englishHelpText =
    "I am lost. Please help me contact my family or this hotel.";

  if (code.startsWith("ja")) {
    return {
      langLabel: "日文求助",
      localHelpText:
        "迷子になりました。家族かこのホテルに連絡してもらえますか？",
      englishHelpText,
    };
  }
  if (code.startsWith("ko")) {
    return {
      langLabel: "韓文求助",
      localHelpText:
        "길을 잃었어요. 가족이나 이 호텔에 연락해 주시겠어요?",
      englishHelpText,
    };
  }
  return {
    langLabel: "英文求助",
    localHelpText: englishHelpText,
    englishHelpText,
  };
}
