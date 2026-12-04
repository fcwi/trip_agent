import React, { memo } from "react";
import FlightTicket from "./Itinerary/FlightTicket.jsx";
import TravelPassVault from "./TravelPassVault.jsx";
import {
  Plane,
  Phone,
  MapPin,
  AlertCircle,
  ChevronUp,
  ChevronDown,
} from "lucide-react";

const FlightInfoCard = memo(
  ({
    isDarkMode,
    theme,
    colors,
    tripConfig,
    isFlightInfoExpanded,
    setIsFlightInfoExpanded,
    handleCopy,
    editorial = false,
    viewMode = "standard",
  }) => {
    const isSenior = viewMode === "senior";
    const emergencyBlock = (
      <div
        className={`rounded-xl p-3 border flex items-start gap-2.5 ${
          isSenior
            ? isDarkMode
              ? "mt-3 border-2 border-red-700/60 bg-red-950/35"
              : "mt-3 border-2 border-red-300 bg-red-50/75"
            : isDarkMode
              ? "bg-red-900/10 border-red-900/20"
              : "bg-red-50/40 border-red-100"
        }`}
      >
        <AlertCircle
          className={`flex-shrink-0 mt-0.5 ${isSenior ? "w-5 h-5" : "w-4 h-4"} ${colors.red}`}
        />
        <div
          className={`leading-relaxed ${
            isSenior
              ? `text-base ${isDarkMode ? "text-red-100" : "text-red-900"}`
              : `text-xs ${isDarkMode ? "text-red-200/80" : "text-red-800/80"}`
          }`}
        >
          <span className="font-bold block mb-0.5">緊急聯絡：</span>
          報警 {tripConfig.emergency.police} | 救護車{" "}
          {tripConfig.emergency.ambulance} <br />
          {tripConfig.emergency.contact}
        </div>
      </div>
    );

    return (
      <div
        className={
          editorial
            ? "travel-panel travel-flight-info"
            : `backdrop-blur-2xl border rounded-[2rem] p-5 ${theme.cardShadow} animate-fadeIn transition-colors duration-300 ${theme.cardBg} ${theme.cardBorder}`
        }
        style={editorial ? undefined : theme.ambientStyle}
      >
        {/* 標題區 */}
        <h2>
          <button
            type="button"
            aria-expanded={isFlightInfoExpanded}
            aria-controls="flight-info-details"
            onClick={() => setIsFlightInfoExpanded(!isFlightInfoExpanded)}
            className={`flex min-h-11 w-full items-center justify-between text-left cursor-pointer group ${isFlightInfoExpanded ? "mb-4 border-b pb-2" : ""} ${isDarkMode ? "border-neutral-700/50" : "border-stone-200/50"}`}
          >
            <span
              className={`text-sm font-bold flex items-center gap-2 drop-shadow-sm ${theme.text}`}
            >
              <Plane className={`w-4 h-4 ${theme.accent}`} /> 航班與緊急資訊
            </span>
            <span
              className={`p-1 rounded-full transition-colors ${isDarkMode ? "group-hover:bg-neutral-700" : "group-hover:bg-stone-100"}`}
            >
              {isFlightInfoExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </button>
        </h2>

        {editorial && (
          <>
            <div className="journal-flight-tickets">
              <FlightTicket flight={tripConfig.flights.outbound} label="去程" />
              <FlightTicket
                flight={tripConfig.flights.inbound}
                label="回程"
                returnFlight
              />
            </div>
            <TravelPassVault isDarkMode={isDarkMode} />
          </>
        )}

        {isFlightInfoExpanded && (
          <div id="flight-info-details" className="animate-fadeIn">
            <div className="travel-flight-info__grid grid grid-cols-2 gap-4 mb-4">
              {/* 航班資訊 */}
              {!editorial && (
                <div
                  className={`rounded-xl p-3 border flex flex-col gap-2 backdrop-blur-md ${isDarkMode ? "bg-neutral-800/30 border-neutral-700/60 ring-1 ring-white/5" : "bg-white/60 border-stone-200/60 ring-1 ring-black/5"}`}
                >
                  <div className={`text-xs font-bold ${theme.textSec}`}>
                    去程 ({tripConfig.flights.outbound.code})
                  </div>
                  <div className="text-sm font-bold tracking-wide">
                    {tripConfig.flights.outbound.time}
                  </div>
                  <div
                    className={`w-full h-px my-0.5 ${isDarkMode ? "bg-neutral-700" : "bg-stone-200"}`}
                  />
                  <div className={`text-xs font-bold ${theme.textSec}`}>
                    回程 ({tripConfig.flights.inbound.code})
                  </div>
                  <div className="text-sm font-bold tracking-wide">
                    {tripConfig.flights.inbound.time}
                  </div>
                </div>
              )}

              {/* 飯店與地址 */}
              <div
                className={`rounded-xl p-3 border flex flex-col justify-center gap-2 backdrop-blur-md ${isDarkMode ? "bg-neutral-800/30 border-neutral-700/60 ring-1 ring-white/5" : "bg-white/60 border-stone-200/60 ring-1 ring-black/5"}`}
              >
                {tripConfig.hotels.map((hotel, index) => (
                  <React.Fragment key={index}>
                    <div className="flex flex-col gap-1">
                      <div className={`${isSenior ? "text-base" : "text-xs"} font-bold ${theme.textSec}`}>
                        {hotel.name}
                      </div>
                      <div className={`${isSenior ? "text-base" : "text-xs"} font-bold flex items-center gap-1.5`}>
                        <Phone className={isSenior ? "w-4 h-4" : "w-3 h-3"} />
                        {/^[+\d][\d\s()-]+$/.test(hotel.phone || "") ? (
                          <a
                            href={`tel:${hotel.phone.replace(/[\s()-]/g, "")}`}
                          >
                            {hotel.phone}
                          </a>
                        ) : (
                          <span>{hotel.phone || "電話請依出發通知"}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`複製${hotel.name}地址`}
                        onClick={() => handleCopy(hotel.address)}
                        className={`travel-flight-info__address ${isSenior ? "text-base" : "text-xs"} flex items-start gap-1.5`}
                      >
                        <MapPin className={`${isSenior ? "w-4 h-4 mt-1" : "w-3 h-3 mt-0.5"} flex-shrink-0`} />
                        <span className="underline decoration-dotted">
                          {hotel.address}
                        </span>
                      </button>
                      {hotel.note && (
                        <p className="travel-muted text-sm leading-relaxed">
                          {hotel.note}
                        </p>
                      )}
                      {hotel.officialUrl && (
                        <a
                          className="travel-text-button"
                          href={hotel.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          飯店官網
                          <span className="sr-only">：{hotel.name}</span>
                        </a>
                      )}
                    </div>
                    {index < tripConfig.hotels.length - 1 && (
                      <div
                        className={`w-full h-px my-0.5 ${isDarkMode ? "bg-neutral-700" : "bg-stone-200"}`}
                      />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* 緊急聯絡 */}
            {!isSenior && emergencyBlock}
          </div>
        )}
        {isSenior && emergencyBlock}
      </div>
    );
  },
);

export default memo(FlightInfoCard);
