import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Hotel,
  ListOrdered,
  LocateFixed,
  Maximize2,
  Navigation,
  Phone,
  Shirt,
  Star,
  StopCircle,
  Volume2,
} from "lucide-react";
import { JournalTurn } from "./JournalMarks.jsx";
import JournalSticker from "./JournalSticker.jsx";
import TimelineEvent from "./TimelineEvent.jsx";
import {
  EVENT_CATEGORY_LABELS,
  resolveEventCategory,
} from "../../utils/itineraryHelpers.js";
import {
  findDayHotelDetails,
  getDayForecastSummary,
} from "../../utils/itineraryWeather.js";
import { DayStamp } from "./JournalIllustration.jsx";
import { eventMapUrl } from "../../utils/journalMap.js";
import { isValidLngLat } from "../../utils/mapHelpers.js";
import { buildSeniorDaySpeechText } from "../../utils/viewMode.js";
import { getKidsWeatherOutfitTip } from "../../utils/kidsModeHelpers.js";
import { speakText, stopSpeaking } from "../../utils/speechHelpers.js";
import SeniorAddressCardModal from "../SeniorAddressCardModal.jsx";
import KidsEmergencyCardModal from "../KidsEmergencyCardModal.jsx";

export default function DayItinerary({
  day,
  activeDay,
  changeDay,
  itineraryData,
  tripConfig,
  tripStatus,
  currentTripDayIndex,
  currentLocation,
  weatherForecast,
  displayWeather,
  getWeatherInfo,
  handleWeatherDetailOpen,
  expandedItems,
  toggleExpand,
  getMapLink,
  renderMap,
  isDarkMode = false,
  viewMode = "standard",
  isSharing = false,
  onShareLocation,
  kidsStamps = {},
  toggleKidsStamp,
}) {
  const timelineHeadingRef = useRef(null);
  const routeHeadingRef = useRef(null);
  const [mapStop, setMapStop] = useState(null);
  const [copiedStay, setCopiedStay] = useState(false);
  const [isSpeakingDay, setIsSpeakingDay] = useState(false);
  const [speechHint, setSpeechHint] = useState("");
  const [isDriverCardOpen, setIsDriverCardOpen] = useState(false);
  const [isKidsEmergencyOpen, setIsKidsEmergencyOpen] = useState(false);

  useEffect(() => () => stopSpeaking(), []);
  const handleCopyStay = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedStay(true);
      setTimeout(() => setCopiedStay(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };
  const jumpTo = (headingRef) => {
    const heading = headingRef.current;
    if (!heading) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  if (!day) return null;
  const selectedEvent = mapStop === null ? null : day.events[mapStop];
  const showMap = viewMode !== "kids" && Boolean(day.routeInfo || day.events.length);
  const dayCollectedStamps = day.events.filter(
    (_, idx) => Boolean(kidsStamps[`${activeDay}-${idx}`]),
  ).length;
  const kidsOutfitTip = getKidsWeatherOutfitTip(
    displayWeather,
    tripConfig.artwork?.season,
  );
  const handleToggleDaySpeech = () => {
    if (isSpeakingDay) {
      stopSpeaking();
      setIsSpeakingDay(false);
      return;
    }
    setSpeechHint("");
    const speech = buildSeniorDaySpeechText({
      day,
      locationName,
      displayWeather,
    });
    const started = speakText(speech, {
      onStart: () => setIsSpeakingDay(true),
      onEnd: () => setIsSpeakingDay(false),
      onError: () => {
        setIsSpeakingDay(false);
        setSpeechHint("此裝置目前無法播放語音");
      },
    });
    if (!started) {
      setSpeechHint("此裝置目前不支援語音朗讀");
    }
  };
  const legendCategories = Object.keys(EVENT_CATEGORY_LABELS).filter((cat) =>
    day.events.some((event) => resolveEventCategory(event) === cat),
  );
  const locationName =
    tripConfig.locations.find((location) => location.key === currentLocation)
      ?.name || "當地";
  const dayWeather = getDayForecastSummary({
    dayIndex: activeDay,
    itineraryData,
    tripConfig,
    weatherForecast,
    tripStatus,
    currentTripDayIndex,
    getWeatherInfo,
  });
  const multiDayForecasts = (itineraryData || [])
    .map((item, idx) => ({
      day: item,
      index: idx,
      weather: getDayForecastSummary({
        dayIndex: idx,
        itineraryData,
        tripConfig,
        weatherForecast,
        tripStatus,
        currentTripDayIndex,
        getWeatherInfo,
      }),
    }))
    .filter(({ weather }) => weather.hasForecast);
  const hotelDetails = findDayHotelDetails(day, tripConfig);
  const isProvisionalStay = Boolean(
    day.stayPending || /暫定/.test(day.stay || ""),
  );
  const cleanStayCopyTarget =
    hotelDetails?.address ||
    (day.stay || "").replace(/（暫定）|\(暫定\)/g, "").trim();
  const showUpcomingForecastHint =
    tripStatus === "before" &&
    !dayWeather.hasForecast &&
    displayWeather.desc === "無資料";
  return (
    <div
      className={`travel-day-layout ${showMap ? "travel-day-layout--with-route" : ""}`}
    >
      <div className="travel-day-main">
        <header
          className="travel-day-heading"
          data-journal-tone={activeDay % 3}
        >
          <div className="journal-day-picture">
            <DayStamp tripId={tripConfig.id} dayIndex={activeDay} />
          </div>
          <div className="journal-day-title">
            <p className="travel-eyebrow">
              {day.day} · {day.date}
            </p>
            <h2>{day.title}</h2>
            <p className="travel-muted">{locationName}</p>
            {day.stay &&
              !day.stay.includes("溫暖的家") &&
              (day.stayPending ? (
                <p className="travel-muted">
                  住宿區域：{day.stay}（飯店待確認）
                </p>
              ) : (
                <div className="journal-stay-row">
                  <a
                    className="travel-text-button"
                    href={getMapLink(day.stayMapQuery || day.stay.split("(")[0])}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Hotel aria-hidden="true" className="h-4 w-4 flex-none" />
                    {day.stay}
                    <JournalTurn
                      aria-hidden="true"
                      className="h-4 w-4 flex-none"
                    />
                  </a>
                  {isProvisionalStay && (
                    <span className="travel-badge">暫定規劃・待出發通知</span>
                  )}
                  <button
                    type="button"
                    className="journal-copy-chip"
                    onClick={() => handleCopyStay(cleanStayCopyTarget)}
                    aria-label={
                      hotelDetails?.address
                        ? `複製住宿日文地址 ${hotelDetails.address}`
                        : `複製住宿名稱 ${cleanStayCopyTarget}`
                    }
                  >
                    {copiedStay ? (
                      <>
                        <Check aria-hidden="true" className="h-3 w-3" />
                        <span>已複製</span>
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="h-3 w-3" />
                        <span>{hotelDetails?.address ? "複製日文地址" : "複製"}</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
          </div>
        </header>
        {viewMode === "senior" && (
          <div className="senior-action-bar" role="region" aria-label="長輩當日工具">
            <button
              type="button"
              onClick={handleToggleDaySpeech}
              className="senior-action-btn senior-action-btn--secondary"
            >
              {isSpeakingDay ? (
                <>
                  <StopCircle aria-hidden="true" className="h-5 w-5" />
                  <span>停止語音朗讀</span>
                </>
              ) : (
                <>
                  <Volume2 aria-hidden="true" className="h-5 w-5" />
                  <span>語音朗讀今日行程與天氣</span>
                </>
              )}
            </button>
            {typeof onShareLocation === "function" && (
              <button
                type="button"
                disabled={isSharing}
                onClick={onShareLocation}
                className="senior-action-btn senior-action-btn--primary"
              >
                <LocateFixed aria-hidden="true" className="h-5 w-5" />
                <span>{isSharing ? "正在定位分享…" : "分享我的目前位置"}</span>
              </button>
            )}
            {speechHint && (
              <p
                role="status"
                className="col-span-full text-sm font-bold text-sky-700 dark:text-sky-300"
              >
                {speechHint}
              </p>
            )}
          </div>
        )}
        {viewMode === "kids" && (
          <div className="space-y-3">
            <div className="kids-banner-card flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-black">{kidsOutfitTip.title}</p>
                <p className="mt-1 text-sm font-bold opacity-90">
                  {kidsOutfitTip.tip}
                </p>
              </div>
              <span aria-hidden="true" className="text-3xl">
                {kidsOutfitTip.emoji}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-950 dark:border-emerald-600/50 dark:bg-emerald-950/50 dark:text-emerald-100">
              <span className="flex items-center gap-1.5 text-sm font-black">
                <Star aria-hidden="true" className="h-4 w-4 fill-amber-400 text-amber-500" />
                本日探險集章：{dayCollectedStamps} / {day.events.length} 站
              </span>
              <button
                type="button"
                onClick={() => setIsKidsEmergencyOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-black text-white"
              >
                <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                走散急救卡
              </button>
            </div>
          </div>
        )}
        {viewMode !== "kids" && (
          <nav className="journal-day-shortcuts" aria-label="當日快速導覽">
            <button type="button" onClick={() => jumpTo(timelineHeadingRef)}>
              <ListOrdered aria-hidden="true" />
              當日安排
              <JournalTurn aria-hidden="true" />
            </button>
            {showMap && (
              <button
                type="button"
                onClick={() => {
                  setMapStop(null);
                  jumpTo(routeHeadingRef);
                }}
              >
                <Navigation aria-hidden="true" />
                當日路線
                <JournalTurn aria-hidden="true" />
              </button>
            )}
          </nav>
        )}
        {day.intro && (
          <div className="journal-day-note">
            <JournalSticker kind="notebook" />
            <p className="journal-day-intro">{day.intro}</p>
          </div>
        )}
        {day.timingNote && (
          <p className="journal-timing-note">{day.timingNote}</p>
        )}
        {viewMode !== "kids" && (
          <button
            type="button"
            className="travel-day-weather"
            onClick={handleWeatherDetailOpen}
            aria-label={`查看${locationName}詳細天氣資訊`}
          >
            <span className="travel-day-weather__icon" aria-hidden="true">
              {displayWeather.icon}
            </span>
            <span>
              <strong>
                {showUpcomingForecastHint
                  ? "出發前 14 日起提供即時預報"
                  : `${displayWeather.temp} · ${displayWeather.desc}`}
              </strong>
              <small>
                {showUpcomingForecastHint
                  ? tripConfig.artwork?.season === "winter"
                    ? "冬季參考氣溫約 -6°C ～ 3°C，建議防風保暖與防水鞋靴"
                    : "接近出發日時將自動更新當地預報"
                  : displayWeather.advice}
              </small>
              {dayWeather.hasForecast && (
                <small className="journal-weather-outfit">
                  <Shirt aria-hidden="true" className="h-3.5 w-3.5 flex-none" />
                  <span>穿搭建議：{dayWeather.clothingAdvice}</span>
                </small>
              )}
            </span>
            <JournalTurn className="h-4 w-4 flex-none" />
          </button>
        )}
        {multiDayForecasts.length > 1 && (
          <section
            className="journal-weather-strip"
            aria-label="接下來各日天氣與穿衣參考"
          >
            <div className="journal-weather-strip__header">
              <span>各日氣溫預覽（高溫／低溫）</span>
              <small>點擊可切換天數</small>
            </div>
            <div className="journal-weather-strip__list">
              {multiDayForecasts.map(({ day: item, index, weather }) => {
                const isCurrent = index === activeDay;
                return (
                  <button
                    key={item.day || index}
                    type="button"
                    aria-current={isCurrent ? "true" : undefined}
                    className={`journal-weather-strip__item ${isCurrent ? "is-active" : ""}`}
                    onClick={() => changeDay?.(index)}
                  >
                    <span className="journal-weather-strip__day">
                      {item.day}
                    </span>
                    <span className="journal-weather-strip__loc">
                      {weather.locationName}
                    </span>
                    {weather.icon && (
                      <span
                        className="journal-weather-strip__icon"
                        aria-hidden="true"
                      >
                        {weather.icon}
                      </span>
                    )}
                    <strong>{weather.tempText}</strong>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {day.notice && (
          <aside
            className={`travel-day-notice ${day.notice.type === "alert" ? "travel-day-notice--alert" : ""}`}
          >
            <AlertCircle aria-hidden="true" className="h-5 w-5 flex-none" />
            <div>
              <h3>{day.notice.type === "alert" ? "重要提醒" : "今日提醒"}</h3>
              <p>{day.notice.text}</p>
            </div>
          </aside>
        )}
        <section
          className="travel-panel travel-timeline"
          aria-labelledby="daily-timeline-heading"
        >
          <div className="travel-section-heading">
            <h2
              id="daily-timeline-heading"
              ref={timelineHeadingRef}
              tabIndex={-1}
            >
              {viewMode === "kids" ? "今日探險關卡" : "當日安排"}
            </h2>
            <span>
              {viewMode === "kids"
                ? `${day.events.length} 站`
                : `${day.events.length} 個行程節點`}
            </span>
          </div>
          {viewMode === "kids" &&
            day.events.length > 0 &&
            dayCollectedStamps === day.events.length && (
              <div
                role="status"
                className="mb-3 flex items-center gap-2 rounded-2xl border-2 border-emerald-400 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100"
              >
                <Star aria-hidden="true" className="h-5 w-5 fill-amber-400 text-amber-500" />
                <span>太厲害了！今天的探險關卡全部集章完成！</span>
              </div>
            )}
          {legendCategories.length > 0 && (
            <ul className="journal-timeline-legend" aria-hidden="true">
              {legendCategories.map((cat) => (
                <li key={cat} data-event-category={cat}>
                  <span className="journal-timeline-legend__dot" />
                  {EVENT_CATEGORY_LABELS[cat]}
                </li>
              ))}
            </ul>
          )}
          <ol>
            {day.events.map((event, index) => (
              <TimelineEvent
                key={index}
                event={event}
                dayIndex={activeDay}
                eventIndex={index}
                isOpen={expandedItems[`${activeDay}-${index}`]}
                toggleExpand={toggleExpand}
                viewMode={viewMode}
                isStamped={Boolean(kidsStamps[`${activeDay}-${index}`])}
                onToggleStamp={toggleKidsStamp}
                onPreviewMap={
                  showMap
                    ? () => {
                        setMapStop(index);
                        jumpTo(routeHeadingRef);
                      }
                    : undefined
                }
              />
            ))}
          </ol>
        </section>
        {hotelDetails && viewMode !== "kids" && (
          <section
            className="travel-panel journal-tonight-hotel"
            aria-labelledby="tonight-hotel-heading"
          >
            <div className="travel-section-heading">
              <h2 id="tonight-hotel-heading">今晚住宿</h2>
              {hotelDetails.pending && (
                <span className="journal-attention-badge journal-attention-badge--confirm">
                  飯店待確認
                </span>
              )}
            </div>
            <div className="journal-tonight-hotel__body">
              <p className="journal-tonight-hotel__name">
                <Hotel aria-hidden="true" className="h-4 w-4 flex-none" />
                <strong>{hotelDetails.name}</strong>
              </p>
              {(hotelDetails.checkIn || hotelDetails.checkOut) && (
                <p className="travel-muted text-sm">
                  {hotelDetails.checkIn ? `入住 ${hotelDetails.checkIn}` : ""}
                  {hotelDetails.checkIn && hotelDetails.checkOut ? " · " : ""}
                  {hotelDetails.checkOut ? `退房 ${hotelDetails.checkOut}` : ""}
                </p>
              )}
              {hotelDetails.address && (
                <p className="travel-muted text-sm">{hotelDetails.address}</p>
              )}
              <div className="journal-tonight-hotel__actions">
                {viewMode === "senior" && (
                  <button
                    type="button"
                    onClick={() => setIsDriverCardOpen(true)}
                    className="senior-action-btn senior-action-btn--secondary w-full"
                  >
                    <Maximize2 aria-hidden="true" className="h-5 w-5" />
                    <span>給司機看（放大飯店地址）</span>
                  </button>
                )}
                {hotelDetails.telHref ? (
                  <a
                    className="journal-view-toggle"
                    href={hotelDetails.telHref}
                  >
                    <Phone aria-hidden="true" className="h-4 w-4" />
                    撥打飯店電話
                  </a>
                ) : (
                  <span className="travel-muted text-xs">
                    電話請依出發通知
                  </span>
                )}
                <a
                  className="travel-primary-button"
                  href={getMapLink(hotelDetails.mapQuery)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation aria-hidden="true" className="h-4 w-4" />
                  在 Google Maps 搜尋住宿
                </a>
              </div>
            </div>
          </section>
        )}
        {typeof changeDay === "function" && itineraryData?.length > 1 && (
          <nav className="journal-day-pager" aria-label="切換前後天行程">
            <button
              type="button"
              disabled={activeDay <= 0}
              onClick={() => changeDay(activeDay - 1)}
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              <span>
                {activeDay > 0
                  ? `上一天 · ${itineraryData[activeDay - 1]?.day}`
                  : "已是首日"}
              </span>
            </button>
            <button
              type="button"
              disabled={activeDay >= itineraryData.length - 1}
              onClick={() => changeDay(activeDay + 1)}
            >
              <span>
                {activeDay < itineraryData.length - 1
                  ? `下一天 · ${itineraryData[activeDay + 1]?.day}`
                  : "已是末日"}
              </span>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </nav>
        )}
      </div>
      {showMap && (
        <aside
          className="travel-panel travel-day-route"
          aria-labelledby="day-route-heading"
        >
          <div className="travel-section-heading">
            <h2 id="day-route-heading" ref={routeHeadingRef} tabIndex={-1}>
              當日路線
            </h2>
          </div>
          {day.routeInfo?.summary && (
            <p className="travel-muted">{day.routeInfo.summary}</p>
          )}
          {selectedEvent && (
            <div
              className="journal-map-selection"
              role="group"
              aria-label="目前選擇的地點"
            >
              <p role="status">
                <strong>
                  第 {mapStop + 1} 站 · {selectedEvent.title}
                </strong>
                {!isValidLngLat(selectedEvent.lon, selectedEvent.lat) && (
                  <span className="block travel-muted">
                    此站尚無座標，可使用地名搜尋。
                  </span>
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="journal-view-toggle"
                  onClick={() => {
                    jumpTo(routeHeadingRef);
                    setMapStop(null);
                  }}
                >
                  看全天路線
                </button>
                <a
                  className="journal-view-toggle"
                  href={eventMapUrl(selectedEvent)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {isValidLngLat(selectedEvent.lon, selectedEvent.lat)
                    ? "在 Google Maps 開啟此站"
                    : "在 Google Maps 搜尋此站"}
                </a>
              </div>
            </div>
          )}
          <div
            className="travel-day-route__map"
            onTouchStart={(event) => event.stopPropagation()}
            onTouchMove={(event) => event.stopPropagation()}
            onTouchEnd={(event) => event.stopPropagation()}
          >
            {renderMap(mapStop)}
          </div>
          {day.routeInfo?.mapUrl && (
            <a
              className="travel-primary-button"
              href={day.routeInfo.mapUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Navigation aria-hidden="true" className="h-4 w-4" />
              開啟 Google Maps 查看路線
            </a>
          )}
        </aside>
      )}
      <SeniorAddressCardModal
        isOpen={isDriverCardOpen}
        onClose={() => setIsDriverCardOpen(false)}
        hotelDetails={hotelDetails}
        tripConfig={tripConfig}
      />
      <KidsEmergencyCardModal
        isOpen={isKidsEmergencyOpen}
        onClose={() => setIsKidsEmergencyOpen(false)}
        hotelDetails={hotelDetails}
        tripConfig={tripConfig}
        isDarkMode={isDarkMode}
      />
    </div>
  );
}
