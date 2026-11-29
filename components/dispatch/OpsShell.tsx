"use client";

import { CarFront } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { FleetSidebar } from "@/components/dispatch/FleetSidebar";
import { Inspector } from "@/components/dispatch/Inspector";
import { OpsTopBar } from "@/components/dispatch/OpsTopBar";
import { ClientMap } from "@/components/map/ClientMap";
import { Icon } from "@/components/ui/Icon";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getStrings } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";

/**
 * Full-viewport (`100dvh`, zero page scroll) Ops Command Center at `/dispatch`.
 * Shares the exact same Zustand fleet store & simulator as `/`.
 */
export function OpsShell() {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const vehicles = useFleetStore((s) => s.vehicles);
  const locale = useFleetStore((s) => s.locale);
  const selectedVehicleId = useFleetStore((s) => s.selectedVehicleId);
  const selectVehicle = useFleetStore((s) => s.selectVehicle);
  const sidebarCollapsed = useFleetStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useFleetStore((s) => s.setSidebarCollapsed);

  const s = getStrings(locale);

  const initializedMobileRef = useRef(false);
  useEffect(() => {
    if (initializedMobileRef.current) return;
    initializedMobileRef.current = true;
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      useFleetStore.getState().setSidebarCollapsed(true);
    }
  }, []);

  const selectedVehicle = useMemo(
    () => (selectedVehicleId ? vehicles.find((v) => v.id === selectedVehicleId) : undefined),
    [vehicles, selectedVehicleId],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedVehicleId) {
          selectVehicle(null);
        } else if (!isDesktop && !sidebarCollapsed) {
          setSidebarCollapsed(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedVehicleId, selectVehicle, isDesktop, sidebarCollapsed, setSidebarCollapsed]);

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden bg-surface">
      <OpsTopBar />

      {/* Main 3-column workspace: [FleetSidebar drawer | Hybrid Satellite Map | Telemetry Inspector] */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!sidebarCollapsed && !isDesktop && (
          <button
            type="button"
            aria-label="Close fleet sidebar"
            onClick={() => setSidebarCollapsed(true)}
            className="absolute inset-0 z-20 bg-black/45 md:hidden"
          />
        )}

        {!sidebarCollapsed && (
          <div className="absolute inset-y-0 left-0 z-30 flex h-full md:static md:z-auto">
            <FleetSidebar
              onCloseMobile={!isDesktop ? () => setSidebarCollapsed(true) : undefined}
            />
          </div>
        )}

        <section
          aria-label="Live fleet geospatial map"
          className="relative h-full min-w-0 flex-1 overflow-hidden"
        >
          <ClientMap
            variant="dispatch"
            showAllTrips
            followVehicleId={selectedVehicleId}
            onVehicleClick={(id) => selectVehicle(id)}
            controlsClassName="top-3"
          />

          {sidebarCollapsed && !selectedVehicle && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="absolute bottom-3 left-3 z-10 inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 text-[12px] font-medium text-ink hover:bg-surface md:hidden"
            >
              <Icon icon={CarFront} size={14} />
              <span>{s.fleetUnits}</span>
              <span className="num rounded bg-surface px-1.5 py-px text-[11px] font-semibold text-ink">
                {vehicles.length}
              </span>
            </button>
          )}
        </section>

        {selectedVehicle && (
          <div className="absolute inset-x-0 bottom-0 z-30 flex max-h-[58dvh] w-full overflow-hidden rounded-t-xl border-t border-line bg-canvas md:static md:z-auto md:h-full md:max-h-none md:w-[340px] md:shrink-0 md:rounded-none md:border-t-0">
            <Inspector vehicle={selectedVehicle} />
          </div>
        )}
      </div>
    </main>
  );
}
