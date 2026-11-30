"use client";

import Link from "next/link";
import { CarFront, LogIn, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { FleetSidebar } from "@/components/dispatch/FleetSidebar";
import { Inspector } from "@/components/dispatch/Inspector";
import { OpsTopBar } from "@/components/dispatch/OpsTopBar";
import { ClientMap } from "@/components/map/ClientMap";
import { HydrationGate } from "@/components/system/HydrationGate";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getStrings } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";

/**
 * Full-viewport (`100dvh`, zero page scroll) Ops Command Center at `/dispatch`.
 * Strictly protected on-screen for Super Admin (`kanzedinakmel0@gmail.com`) with
 * iPhone Liquid Glass floating panels over the full-bleed 3D city map.
 */
export function OpsShell() {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const vehicles = useFleetStore((s) => s.vehicles);
  const locale = useFleetStore((s) => s.locale);
  const selectedVehicleId = useFleetStore((s) => s.selectedVehicleId);
  const selectVehicle = useFleetStore((s) => s.selectVehicle);
  const sidebarCollapsed = useFleetStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useFleetStore((s) => s.setSidebarCollapsed);
  const authUser = useFleetStore((s) => s.authUser);
  const openAuthModal = useFleetStore((s) => s.openAuthModal);

  const s = getStrings(locale);
  const isSuperAdmin = authUser?.role === "super_admin";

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
    <main className="relative h-dvh w-full overflow-hidden bg-surface">
      <ClientMap
        variant="dispatch"
        showAllTrips={isSuperAdmin}
        followVehicleId={isSuperAdmin ? selectedVehicleId : null}
        onVehicleClick={(id) => {
          if (isSuperAdmin) selectVehicle(id);
        }}
        controlsClassName="top-16"
      />

      <OpsTopBar />

      <HydrationGate fallback={null}>
        {isSuperAdmin ? (
          <>
            {/* Mobile backdrop scrim */}
            {!sidebarCollapsed && !isDesktop && (
              <button
                type="button"
                aria-label="Close fleet sidebar"
                onClick={() => setSidebarCollapsed(true)}
                className="fixed inset-0 z-40 bg-black/45 md:hidden"
              />
            )}

            {/* Floating Liquid Glass FleetSidebar */}
            {!sidebarCollapsed && (
              <div className="fixed inset-y-0 left-0 z-50 flex p-2 md:pointer-events-none md:inset-y-auto md:top-[68px] md:bottom-3 md:left-3 md:z-30 md:p-0">
                <div className="pointer-events-auto flex h-full overflow-hidden rounded-2xl">
                  <FleetSidebar
                    onCloseMobile={!isDesktop ? () => setSidebarCollapsed(true) : undefined}
                  />
                </div>
              </div>
            )}

            {/* Mobile quick-open button */}
            {sidebarCollapsed && !selectedVehicle && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="liquid-glass-strong fixed bottom-4 left-3 z-20 inline-flex h-10 items-center gap-2 rounded-2xl px-3.5 text-[12px] font-semibold text-ink hover:bg-white md:hidden"
              >
                <Icon icon={CarFront} size={15} className="text-live" />
                <span>{s.fleetUnits}</span>
                <span className="num rounded-lg bg-brand/10 px-1.5 py-0.5 text-[11px] font-semibold text-ink">
                  {vehicles.length}
                </span>
              </button>
            )}

            {/* Telemetry Inspector (mobile bottom sheet / desktop floating right card) */}
            {selectedVehicle && (
              <div className="fixed inset-x-0 bottom-0 z-40 flex max-h-[58dvh] w-full overflow-hidden rounded-t-[24px] md:inset-x-auto md:top-[68px] md:right-3 md:bottom-3 md:max-h-none md:w-[340px] md:rounded-2xl">
                <Inspector vehicle={selectedVehicle} />
              </div>
            )}
          </>
        ) : (
          /* Exclusive Super Admin Guard overlay */
          <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-4">
            <div className="liquid-glass-strong pointer-events-auto w-full max-w-[380px] rounded-3xl p-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-white">
                <Icon icon={ShieldCheck} size={22} />
              </div>
              <h1 className="text-[18px] font-semibold text-ink">{s.adminOnlyTitle}</h1>
              <p className="mt-1.5 text-[13px] text-muted">{s.adminOnlyDesc}</p>
              <div className="mt-5 space-y-2">
                <Button
                  variant="primary"
                  block
                  size="lg"
                  leadingIcon={LogIn}
                  onClick={() => openAuthModal(false)}
                >
                  {s.signIn}
                </Button>
                <Link
                  href="/"
                  className="liquid-glass-pill inline-flex h-10 w-full items-center justify-center rounded-xl text-[13px] font-medium text-ink hover:bg-white"
                >
                  {s.backToRider}
                </Link>
              </div>
            </div>
          </div>
        )}
      </HydrationGate>
    </main>
  );
}
