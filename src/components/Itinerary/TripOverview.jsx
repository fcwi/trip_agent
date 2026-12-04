import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  ChevronRight,
  LocateFixed,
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
import { getOverviewSectionOrder } from "../../utils/overviewLayout.js";
import { getLandingOverview } from "../../utils/landingOverview.js";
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
  } = props;
  const [isSpeakingOverview, setIsSpeakingOverview] = useState(false);
  const [isKidsEmergencyOpen, setIsKidsEmergencyOpen] = useState(false);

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

  const handleToggleSeniorSpeech = () => {
    if (isSpeakingOverview) {
      stopSpeaking();
      setIsSpeakingOverview(false);
      return;
    }
    const targetDay = landingOverview.day || itineraryData?.[0];
    const speech = buildSeniorDaySpeechText({
      day: targetDay,
      locationName: landingOverview.locationName,
      displayWeather: userWeather,
    });
    speakText(speech, {
      onStart: () => setIsSpeakingOverview(true),
      onEnd: () => setIsSpeakingOverview(false),
      onError: () => setIsSpeakingOverview(false),
    });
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
        <ViewModeBar
          viewMode={viewMode}
          onRequestModeChange={onRequestModeChange}
        />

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
          <p className="text-sm font-bold">
            已收集 {stampProgress.collectedStops} / {stampProgress.totalStops}{" "}
            顆探險星星（{stampProgress.percent}%）
          </p>
          <progress
            aria-label="探險集章進度"
            value={stampProgress.collectedStops}
            max={Math.max(1, stampProgress.totalStops)}
            className="h-3 w-full overflow-hidden rounded-full"
          />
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
      <ViewModeBar
        viewMode={viewMode}
        onRequestModeChange={onRequestModeChange}
      />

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
        </div>
      )}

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
