"use client";

import { ChevronDown, ChevronUp, Megaphone } from "lucide-react";
import { useMemo, useState } from "react";
import { DriverPanel } from "@/components/driver/DriverPanel";
import { ClientMap } from "@/components/map/ClientMap";
import { TopBar } from "@/components/mobile/TopBar";
import { PwaInstallPrompt } from "@/components/pwa/PwaInstallPrompt";
import { RiderSheet } from "@/components/rider/RiderSheet";
import { HydrationGate } from "@/components/system/HydrationGate";
import { Icon } from "@/components/ui/Icon";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useRoadRoute } from "@/hooks/useRoadRoute";
import { useUserLocation } from "@/hooks/useUserLocation";
import { resolveAppModeForUser } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { getStrings, localizePlaceName } from "@/lib/i18n";
import { isActiveTripPhase } from "@/lib/tripMachine";
import { useFleetStore } from "@/store/useFleetStore";
import type { LngLat } from "@/types/fleet";

/**
 * Full-screen (`100dvh`) mobile-first Rider & Driver shell for `/`.
 * Requests real browser geolocation permission while preserving simulated fallback.
 */
export function MobileShell() {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const { requestLocation } = useUserLocation();
  const [sheetMinimized, setSheetMinimized] = useState(false);

  const cityId = useFleetStore((s) => s.cityId);
  const locale = useFleetStore((s) => s.locale);
  const mode = useFleetStore((s) => s.mode);
  const authUser = useFleetStore((s) => s.authUser);
  const riderStep = useFleetStore((s) => s.riderStep);
  const pickup = useFleetStore((s) => s.pickup);
  const destination = useFleetStore((s) => s.destination);
  const pickingTarget = useFleetStore((s) => s.pickingTarget);
  const setPickupFromCoords = useFleetStore((s) => s.setPickupFromCoords);
  const setDestinationFromCoords = useFleetStore((s) => s.setDestinationFromCoords);
  const trips = useFleetStore((s) => s.trips);
  const activeRiderTripId = useFleetStore((s) => s.activeRiderTripId);
  const activeDriverTripId = useFleetStore((s) => s.activeDriverTripId);
  const driverOnline = useFleetStore((s) => s.driverOnline);
  const driverOffer = useFleetStore((s) => s.driverOffer);
  const vehicles = useFleetStore((s) => s.vehicles);
  const systemAnnouncement = useFleetStore((s) => s.systemAnnouncement);

  const s = getStrings(locale);
  const effectiveMode = resolveAppModeForUser(authUser, mode);

  const activeRiderTrip = useMemo(
    () => (activeRiderTripId ? trips.find((t) => t.id === activeRiderTripId) : undefined),
    [trips, activeRiderTripId],
  );

  const activeDriverTrip = useMemo(
    () => (activeDriverTripId ? trips.find((t) => t.id === activeDriverTripId) : undefined),
    [trips, activeDriverTripId],
  );

  const playerVehicle = useMemo(
    () => vehicles.find((v) => v.isPlayerDriver) ?? vehicles[0],
    [vehicles],
  );

  const handleMapLocationPick = useMemo(() => {
    if (effectiveMode !== "rider" || riderStep !== "location") return undefined;
    return pickingTarget === "pickup" ? setPickupFromCoords : setDestinationFromCoords;
  }, [effectiveMode, riderStep, pickingTarget, setPickupFromCoords, setDestinationFromCoords]);

  const riderRoadRoute = useRoadRoute(
    cityId,
    effectiveMode === "rider" && destination ? pickup.coords : null,
    effectiveMode === "rider" && destination ? destination.coords : null,
  );

  const previewRoute = useMemo(() => {
    if (effectiveMode === "rider") {
      if (riderStep === "trip" && activeRiderTrip && isActiveTripPhase(activeRiderTrip.phase)) {
        return undefined;
      }
      return riderRoadRoute?.coords;
    }
    if (driverOffer && !activeDriverTrip) {
      return driverOffer.route;
    }
    return undefined;
  }, [effectiveMode, riderStep, activeRiderTrip, riderRoadRoute, driverOffer, activeDriverTrip]);

  const followVehicleId = useMemo(() => {
    if (effectiveMode === "rider") {
      if (
        activeRiderTrip &&
        (activeRiderTrip.phase === "DRIVER_ASSIGNED" ||
          activeRiderTrip.phase === "ARRIVING" ||
          activeRiderTrip.phase === "IN_PROGRESS")
      ) {
        return activeRiderTrip.vehicleId ?? null;
      }
      return null;
    }

    if (activeDriverTrip && isActiveTripPhase(activeDriverTrip.phase)) {
      return activeDriverTrip.vehicleId ?? playerVehicle?.id ?? null;
    }
    if (driverOnline) {
      return playerVehicle?.id ?? null;
    }
    return null;
  }, [effectiveMode, activeRiderTrip, activeDriverTrip, driverOnline, playerVehicle]);

  const fitBoundsData = useMemo(() => {
    if (effectiveMode === "rider" && riderStep === "tier" && previewRoute && previewRoute.length >= 2) {
      return {
        coords: previewRoute,
        key: `${cityId}:${pickup.id}:${destination?.id ?? "none"}:tier`,
      };
    }
    if (effectiveMode === "driver" && driverOffer && !activeDriverTrip) {
      return {
        coords: [...driverOffer.approachRoute, ...driverOffer.route] as LngLat[],
        key: `offer:${driverOffer.id}`,
      };
    }
    return { coords: null, key: undefined };
  }, [effectiveMode, riderStep, previewRoute, cityId, pickup.id, destination?.id, driverOffer, activeDriverTrip]);

  const mapPadding = useMemo(() => {
    if (isDesktop) {
      return { top: 64, left: 424, bottom: 20, right: 20 };
    }
    if (sheetMinimized) {
      return { top: 64, bottom: 76, left: 0, right: 0 };
    }
    const mobileBottom =
      effectiveMode === "driver" ? 260 : riderStep === "trip" ? 245 : 300;
    return { top: 64, bottom: mobileBottom, left: 0, right: 0 };
  }, [isDesktop, sheetMinimized, effectiveMode, riderStep]);

  const sheetSummary =
    effectiveMode === "driver"
      ? `${s.driver} · ${driverOnline ? s.online : s.offline}`
      : destination
        ? `${localizePlaceName(pickup, locale)} → ${localizePlaceName(destination, locale)}`
        : localizePlaceName(pickup, locale);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-surface">
      <ClientMap
        variant="mobile"
        showCrosshair={false}
        showAllTrips={false}
        followVehicleId={followVehicleId}
        previewRoute={previewRoute}
        fitBoundsCoords={fitBoundsData.coords}
        fitBoundsKey={fitBoundsData.key}
        padding={mapPadding}
        onMapClick={handleMapLocationPick}
        controlsClassName="top-16"
      />

      <TopBar />
      <PwaInstallPrompt />

      {/* Thumb-friendly Liquid Glass Bottom Sheet (mobile) / Floating Panel (desktop) */}
      <section
        aria-label={effectiveMode === "driver" ? s.driver : s.rider}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 md:inset-x-auto md:bottom-3 md:left-3 md:w-[400px]"
      >
        {systemAnnouncement && (
          <div className="liquid-glass-strong pointer-events-auto mx-2.5 mb-2 flex items-center gap-2 rounded-2xl px-3 py-2 text-[12px] font-medium text-ink md:mx-0">
            <Icon icon={Megaphone} size={14} className="shrink-0 text-live" />
            <span className="min-w-0 flex-1 truncate">{systemAnnouncement}</span>
          </div>
        )}

        <div
          className={cn(
            "liquid-glass-strong pointer-events-auto rounded-t-[24px] px-3 pb-safe md:max-h-[calc(100dvh-96px)] md:scroll-y md:rounded-[24px] md:px-4 md:pt-3",
            sheetMinimized ? "pt-1.5" : "max-h-[58dvh] scroll-y pt-2",
          )}
        >
          {/* Mobile peek/collapse toggle bar so users can view the 3D map freely */}
          <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-line pb-1.5 md:hidden">
            <button
              type="button"
              onClick={() => setSheetMinimized((prev) => !prev)}
              aria-expanded={!sheetMinimized}
              aria-label={sheetMinimized ? "Expand booking sheet" : "Minimize booking sheet"}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <span className="h-1 w-6 shrink-0 rounded-full bg-line-strong" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">
                {sheetSummary}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSheetMinimized((prev) => !prev)}
              aria-label={sheetMinimized ? "Expand booking sheet" : "Minimize booking sheet"}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:bg-canvas"
            >
              <Icon icon={sheetMinimized ? ChevronUp : ChevronDown} size={15} />
            </button>
          </div>

          <div className={cn(sheetMinimized && "hidden md:block")}>
            <HydrationGate
              fallback={
                <div className="space-y-3 py-2">
                  <div className="h-14 rounded-lg border border-line bg-surface" />
                  <div className="h-10 rounded-lg border border-line bg-surface" />
                  <div className="h-12 rounded-lg bg-brand/10" />
                </div>
              }
            >
              {effectiveMode === "driver" ? <DriverPanel /> : <RiderSheet onRequestGps={() => requestLocation(true)} />}
            </HydrationGate>
          </div>
        </div>
      </section>
    </main>
  );
}
