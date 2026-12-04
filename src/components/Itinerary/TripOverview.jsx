import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  ChevronRight,
  LocateFixed,
  Maximize2,
  RotateCcw,
  StopCircle,
  Volume2,
} from "lucide-react";
import TripCover from "./TripCover.jsx";
import TripDayIndex from "./TripDayIndex.jsx";
import OverviewWeather from "./OverviewWeather.jsx";
import TodayOverviewCard from "../TodayOverviewCard.jsx";
import FlightInfoCard from "../FlightInfoCard.jsx";
import ChecklistCard from "../ChecklistCard.jsx";
import ViewModeBar from "../ViewModeBar.jsx";
import KidsBackpackCard from "../KidsBackpackCard.jsx";
import KidsEmergencyCardModal from "../KidsEmergencyCardModal.jsx";
import ParentGateModal from "../ParentGateModal.jsx";
import SeniorAddressCardModal from "../SeniorAddressCardModal.jsx";
import { getOverviewSectionOrder } from "../../utils/overviewLayout.js";
import { getLandingOverview } from "../../utils/landingOverview.js";
import { findDayHotelDetails } from "../../utils/itineraryWeather.js";
import {
  computeKidsStampProgress,
  getKidsWeatherOutfitTip,
} from "../../utils/kidsModeHelpers.js";
import { buildSeniorDaySpeechText } from "../../utils/viewMode.js";
import { speakText, stopSpeaking } from "../../utils/speechHelpers.js";
import { JournalStar } from "./JournalMarks.jsx";

function findHighlightDayIndex(spot, itineraryData = [], fallbackIndex = 0) {
  const tokens = String(spot)
    .split(/[\s・·、,/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const found = itineraryData.findIndex((day) => {
    const haystack = [
      day.title,
      day.caption,
      ...(day.events || []).map((e) => e.title),
    ]
      .filter(Boolean)
      .join(" ");
    return tokens.some((token) => haystack.includes(token));
  });
  if (found >= 0) return found;
  return itineraryData.length
    ? Math.min(fallbackIndex, itineraryData.length - 1)
    : 0;
}

export default function TripOverview(props) {
  const {
    tripConfig,
    itineraryData,
    changeDay,
    tripStatus,
    checklist,
    setChecklist,
    resetChecklist,
    isDarkMode,
    theme,
    colors,
    temporalContext,
    userWeather,
    viewMode = "standard",
    onRequestModeChange,
    isSharing = false,
    onShareLocation,
    kidsStamps = {},
    onResetKidsStamps,
  } = props;
  const [isSpeakingOverview, setIsSpeakingOverview] = useState(false);
  const [speechHint, setSpeechHint] = useState("");
  const [isDriverCardOpen, setIsDriverCardOpen] = useState(false);
  const [isKidsEmergencyOpen, setIsKidsEmergencyOpen] = useState(false);
  const [isResetStampsGateOpen, setIsResetStampsGateOpen] = useState(false);

  useEffect(() => () => stopSpeaking(), []);

  const landingOverview = useMemo(
    () =>
      getLandingOverview({
        itineraryData,
        tripConfig,
        checklistData: checklist,
        temporalContext,
      }),
    [checklist, itineraryData, temporalContext, tripConfig],
  );

  const stampProgress = useMemo(
    () => computeKidsStampProgress(itineraryData, kidsStamps),
    [itineraryData, kidsStamps],
  );

  const overviewHotelDetails = useMemo(() => {
    const dayHotel = findDayHotelDetails(
      landingOverview.day || itineraryData?.[0],
      tripConfig,
    );
    if (dayHotel) return dayHotel;
    const firstHotel = Array.isArray(tripConfig?.hotels)
      ? tripConfig.hotels[0]
      : null;
    if (!firstHotel) return null;
    const phone = firstHotel.phone || "";
    const validPhone = /^[+\d][\d\s()-]+$/.test(phone);
    return {
      name: firstHotel.name,
      address: firstHotel.address || "",
      phone,
      telHref: validPhone ? `tel:${phone.replace(/[\s()-]/g, "")}` : null,
    };
  }, [itineraryData, landingOverview.day, tripConfig]);

  const handleToggleSeniorSpeech = () => {
    if (isSpeakingOverview) {
      stopSpeaking();
      setIsSpeakingOverview(false);
      return;
    }
    setSpeechHint("");
    const targetDay = landingOverview.day || itineraryData?.[0];
    const speech = buildSeniorDaySpeechText({
      day: targetDay,
      locationName: landingOverview.locationName,
      displayWeather: userWeather,
    });
    const started = speakText(speech, {
      onStart: () => setIsSpeakingOverview(true),
      onEnd: () => setIsSpeakingOverview(false),
      onError: () => {
        setIsSpeakingOverview(false);
        setSpeechHint("此裝置目前無法播放語音");
      },
    });
    if (!started) {
      setSpeechHint("此裝置目前不支援語音朗讀");
    }
  };

  if (viewMode === "kids") {
    const outfitTip = getKidsWeatherOutfitTip(
      userWeather,
      tripConfig.artwork?.season,
    );
    const nextEvent = landingOverview.nextEvent;

    return (
      <div
        className="travel-overview journal-overview space-y-4"
        data-trip-phase={tripStatus}
      >
        <section
          className="kids-banner-card space-y-3"
          aria-labelledby="kids-adventure-heading"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold opacity-80">
                {landingOverview.eyebrow}
              </p>
              <h2 id="kids-adventure-heading" className="text-2xl font-black">
                {landingOverview.day?.title || tripConfig.title}
              </h2>
            </div>
            <span aria-hidden="true" className="text-3xl">
              {outfitTip.emoji}
            </span>
          </div>

          <div className="rounded-2xl bg-white/75 p-3 text-sm font-bold dark:bg-slate-900/60">
            <p className="font-black">{outfitTip.title}</p>
            <p className="mt-1 opacity-90">{outfitTip.tip}</p>
          </div>

          {nextEvent && (
            <div className="rounded-2xl bg-white/75 p-3 text-sm font-bold dark:bg-slate-900/60">
              <p className="text-xs opacity-75">{landingOverview.nextTiming}</p>
              <p className="mt-0.5 text-base font-black">
                {nextEvent.time} · {nextEvent.title}
              </p>
            </div>
          )}

          <button
            type="button"
            className="travel-primary-button w-full justify-center"
            onClick={() =>
              changeDay(
                landingOverview.status === "after"
                  ? 0
                  : landingOverview.nextDayIndex,
              )
            }
          >
            {landingOverview.actionLabel}
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>
        </section>

        <button
          type="button"
          className="kids-sos-button"
          onClick={() => setIsKidsEmergencyOpen(true)}
        >
          <AlertTriangle aria-hidden="true" className="h-5 w-5" />
          <span>我找不到爸媽了（走散急救卡）</span>
        </button>

        <section
          className="kids-passport-card space-y-2.5"
          aria-labelledby="kids-passport-heading"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="kids-passport-heading"
              className="flex items-center gap-2 text-lg font-black"
            >
              <Award aria-hidden="true" className="h-5 w-5" />
              <span>探險集章護照</span>
            </h2>
            <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-black dark:bg-emerald-950">
              {stampProgress.badge.emoji} {stampProgress.badge.title}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold">
              已收集 {stampProgress.collectedStops} / {stampProgress.totalStops}{" "}
              顆探險星星（{stampProgress.percent}%）
            </p>
            {stampProgress.collectedStops > 0 &&
              typeof onResetKidsStamps === "function" && (
                <button
                  type="button"
                  onClick={() => setIsResetStampsGateOpen(true)}
                  aria-label="重設集章進度"
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-emerald-600/40 bg-white/80 px-3 text-xs font-bold text-emerald-900 hover:bg-white dark:border-emerald-400/40 dark:bg-emerald-950/70 dark:text-emerald-100"
                >
                  <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                  重設集章
                </button>
              )}
          </div>
          <div
            role="progressbar"
            aria-label="探險集章進度"
            aria-valuenow={stampProgress.collectedStops}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, stampProgress.totalStops)}
            className="kids-progress-track"
          >
            <div
              className="kids-progress-fill"
              style={{ width: `${stampProgress.percent}%` }}
            />
          </div>
        </section>

        <TripCover {...props} />

        <TripDayIndex
          {...props}
          viewMode="kids"
          kidsStampByDay={stampProgress.byDay}
        />

        <KidsBackpackCard season={tripConfig.artwork?.season} />

        <KidsEmergencyCardModal
          isOpen={isKidsEmergencyOpen}
          onClose={() => setIsKidsEmergencyOpen(false)}
          tripConfig={tripConfig}
          isDarkMode={isDarkMode}
        />

        <ParentGateModal
          isOpen={isResetStampsGateOpen}
          onClose={() => setIsResetStampsGateOpen(false)}
          isDarkMode={isDarkMode}
          title="重設探險集章"
          description="重設後所有已收集的星星都會歸零，請先回答算術題確認："
          onSuccess={() => onResetKidsStamps?.()}
        />
      </div>
    );
  }

  const sections = {
    today: <TodayOverviewCard {...props} checklistData={checklist} />,
    days: <TripDayIndex {...props} />,
    weather: <OverviewWeather {...props} />,
    flights: <FlightInfoCard {...props} editorial />,
    checklist: (
      <ChecklistCard
        {...{
          isDarkMode,
          theme,
          colors,
          checklist,
          setChecklist,
          resetChecklist,
        }}
      />
    ),
    memories:
      viewMode !== "senior" &&
      tripConfig.tripHighlights?.length > 0 && (
        <section className="travel-panel" aria-labelledby="trip-memories-heading">
          <div className="travel-section-heading">
            <h2 id="trip-memories-heading">旅程足跡</h2>
          </div>
          <ul className="travel-highlights">
            {tripConfig.tripHighlights.map((spot, index) => {
              const targetDay = findHighlightDayIndex(
                spot,
                itineraryData,
                index,
              );
              return (
                <li key={index}>
                  {typeof changeDay === "function" ? (
                    <button
                      type="button"
                      className="journal-highlight-link"
                      onClick={() => changeDay(targetDay)}
                      aria-label={`${spot}，查看 Day ${targetDay + 1} 行程`}
                    >
                      <JournalStar className="journal-footprint-star" />
                      <span>{spot}</span>
                      <ChevronRight
                        aria-hidden="true"
                        className="journal-highlight-arrow"
                      />
                    </button>
                  ) : (
                    <>
                      <JournalStar className="journal-footprint-star" />
                      <span>{spot}</span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ),
  };
  return (
    <div
      className="travel-overview journal-overview"
      data-trip-phase={tripStatus}
    >
      {viewMode === "standard" && (
        <ViewModeBar
          viewMode={viewMode}
          onRequestModeChange={onRequestModeChange}
        />
      )}

      {viewMode === "senior" && (
        <div className="senior-action-bar" role="region" aria-label="長輩快速工具">
          {typeof onShareLocation === "function" && (
            <button
              type="button"
              disabled={isSharing}
              onClick={onShareLocation}
              className="senior-action-btn senior-action-btn--primary"
            >
              <LocateFixed aria-hidden="true" className="h-5 w-5" />
              <span>{isSharing ? "正在定位分享…" : "分享目前位置給大家"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleSeniorSpeech}
            className="senior-action-btn senior-action-btn--secondary"
          >
            {isSpeakingOverview ? (
              <>
                <StopCircle aria-hidden="true" className="h-5 w-5" />
                <span>停止語音朗讀</span>
              </>
            ) : (
              <>
                <Volume2 aria-hidden="true" className="h-5 w-5" />
                <span>語音朗讀今日行程</span>
              </>
            )}
          </button>
          {overviewHotelDetails && (
            <button
              type="button"
              onClick={() => setIsDriverCardOpen(true)}
              className="senior-action-btn senior-action-btn--secondary"
            >
              <Maximize2 aria-hidden="true" className="h-5 w-5" />
              <span>給司機看今晚飯店</span>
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

      <SeniorAddressCardModal
        isOpen={isDriverCardOpen}
        onClose={() => setIsDriverCardOpen(false)}
        hotelDetails={overviewHotelDetails}
        tripConfig={tripConfig}
      />

      {getOverviewSectionOrder(tripStatus)
        .flatMap((key) => (key === "today" ? [key, "cover"] : [key]))
        .filter(
          (key) =>
            (key === "cover" && viewMode !== "senior") ||
            (key !== "cover" && sections[key]),
        )
        .map((key) =>
          key === "cover" ? (
            <TripCover key={key} {...props} />
          ) : (
            <div
              key={key}
              className={`journal-overview-section journal-overview-section--${key}`}
              data-overview-section={key}
            >
              {sections[key]}
            </div>
          ),
        )}
    </div>
  );
}
