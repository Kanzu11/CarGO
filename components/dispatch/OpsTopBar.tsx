"use client";

import Link from "next/link";
import {
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react";
import { useMemo } from "react";
import { BrandMark } from "@/components/brand/Wordmark";
import { HydrationGate } from "@/components/system/HydrationGate";
import { Icon } from "@/components/ui/Icon";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { Select } from "@/components/ui/Select";
import { CITY_ORDER } from "@/lib/cities";
import { getStrings, localizeCityName } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";
import type { CityId } from "@/types/fleet";

/**
 * Clean floating iPhone Liquid Glass top capsule for `/dispatch` with zero
 * Live Volume or KPI clutter: Sidebar toggle, Brand, City picker, Traffic toggle,
 * Super Admin shortcut, EN/አማ switch, Account pill, and Mobile App link.
 */
export function OpsTopBar() {
  const cityId = useFleetStore((s) => s.cityId);
  const setCity = useFleetStore((s) => s.setCity);
  const locale = useFleetStore((s) => s.locale);
  const trafficEnabled = useFleetStore((s) => s.trafficEnabled);
  const setTrafficEnabled = useFleetStore((s) => s.setTrafficEnabled);
  const sidebarCollapsed = useFleetStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useFleetStore((s) => s.setSidebarCollapsed);
  const authUser = useFleetStore((s) => s.authUser);
  const openAuthModal = useFleetStore((s) => s.openAuthModal);
  const setAdminModalOpen = useFleetStore((s) => s.setAdminModalOpen);

  const s = getStrings(locale);

  const cityOptions = useMemo(
    () =>
      CITY_ORDER.map((id) => ({
        value: id,
        label: localizeCityName(id, locale),
      })),
    [locale],
  );

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-2.5 pt-2 pt-safe sm:px-4 sm:pt-2.5">
      <div className="liquid-glass pointer-events-auto mx-auto flex h-12 max-w-5xl items-center justify-between gap-1.5 rounded-2xl px-2 sm:gap-2 sm:px-2.5">
        {/* Left: sidebar toggle, CarGo mark, custom Liquid Glass City picker */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <HydrationGate fallback={null}>
            {authUser?.role === "super_admin" && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                aria-label={sidebarCollapsed ? "Expand fleet sidebar" : "Collapse fleet sidebar"}
                className="liquid-glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-white/90"
              >
                <Icon icon={sidebarCollapsed ? PanelLeftOpen : PanelLeftClose} size={15} />
              </button>
            )}
          </HydrationGate>

          <div className="flex shrink-0 items-center gap-1.5">
            <BrandMark size={22} />
            <span className="hidden text-[14px] font-semibold tracking-tight text-ink sm:inline">
              CarGo
            </span>
          </div>

          <HydrationGate
            fallback={
              <span className="liquid-glass-pill inline-flex h-8 items-center rounded-xl px-2.5 text-[12px] font-medium text-ink">
                Addis Ababa
              </span>
            }
          >
            <Select<CityId>
              label="Operations city"
              icon={MapPin}
              size="sm"
              value={cityId}
              onChange={setCity}
              options={cityOptions}
              className="w-[122px] sm:w-[148px]"
            />
          </HydrationGate>
        </div>

        {/* Right: Traffic pill (Super Admin only), Super Admin button, LocaleToggle, Account, Mobile link */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <HydrationGate fallback={null}>
            {authUser?.role === "super_admin" && (
              <>
                <button
                  type="button"
                  onClick={() => setTrafficEnabled(!trafficEnabled)}
                  aria-pressed={trafficEnabled}
                  aria-label="Simulate Traffic"
                  className={
                    trafficEnabled
                      ? "inline-flex h-8 items-center gap-1 rounded-xl bg-live px-2.5 text-[11px] font-semibold text-white"
                      : "liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-medium text-ink"
                  }
                >
                  <Icon icon={trafficEnabled ? Pause : Play} size={12} />
                  <span className="hidden sm:inline">{s.trafficShort}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAdminModalOpen(true)}
                  aria-label={s.adminConsole}
                  title={s.adminConsole}
                  className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-xl px-2 text-[11px] font-semibold text-live hover:bg-white/90 sm:px-2.5"
                >
                  <Icon icon={ShieldCheck} size={14} />
                  <span className="hidden md:inline">{s.adminConsole}</span>
                </button>
              </>
            )}
          </HydrationGate>

          <LocaleToggle className="liquid-glass-pill h-8 rounded-xl border-0" />

          <HydrationGate fallback={null}>
            <button
              type="button"
              onClick={() => openAuthModal(false)}
              aria-label={authUser ? s.account : s.signIn}
              className="liquid-glass-pill inline-flex h-8 items-center justify-center gap-1.5 rounded-xl px-2 text-[12px] font-medium text-ink hover:bg-white/90"
            >
              {authUser ? (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-white">
                  {authUser.initials}
                </span>
              ) : (
                <Icon icon={User} size={14} />
              )}
            </button>
          </HydrationGate>

          <Link
            href="/"
            aria-label={s.mobileApp}
            className="liquid-glass-pill inline-flex h-8 items-center gap-1 rounded-xl px-2 text-[12px] font-medium text-ink hover:bg-white/90 sm:px-2.5"
          >
            <Icon icon={Smartphone} size={14} />
            <span className="hidden sm:inline">{s.mobileAppShort}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
