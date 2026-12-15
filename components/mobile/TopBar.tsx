"use client";

import { MapPin, ShieldCheck, User } from "lucide-react";
import { useMemo } from "react";
import { BrandMark } from "@/components/brand/Wordmark";
import { HydrationGate } from "@/components/system/HydrationGate";
import { Icon } from "@/components/ui/Icon";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { CITY_ORDER } from "@/lib/cities";
import { getStrings, localizeCityName } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";
import type { AppMode, CityId } from "@/types/fleet";

/**
 * Compact floating iPhone Liquid Glass navbar for `/`.
 * Left: CarGo mark + custom Liquid Glass City selector.
 * Right: Rider | Driver switch (Super Admin only) + EN/አማ toggle + Super Admin + Account / Sign in.
 */
export function TopBar() {
  const cityId = useFleetStore((s) => s.cityId);
  const setCity = useFleetStore((s) => s.setCity);
  const mode = useFleetStore((s) => s.mode);
  const setMode = useFleetStore((s) => s.setMode);
  const locale = useFleetStore((s) => s.locale);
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

  const modeOptions = useMemo<ReadonlyArray<{ value: AppMode; label: string }>>(
    () => [
      { value: "rider", label: s.rider },
      { value: "driver", label: s.driver },
    ],
    [s.rider, s.driver],
  );

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 px-2 pt-2 pt-safe sm:px-3 sm:pt-2.5 md:right-auto md:w-[460px]">
      <div className="liquid-glass pointer-events-auto flex h-12 items-center justify-between gap-1 rounded-2xl px-1.5 sm:gap-1.5 sm:px-2">
        <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
          <BrandMark size={22} />
          <HydrationGate
            fallback={
              <span className="liquid-glass-pill inline-flex h-8 items-center rounded-xl px-2.5 text-[12px] font-medium text-ink">
                Addis Ababa
              </span>
            }
          >
            <Select<CityId>
              label="Select Ethiopian city"
              icon={MapPin}
              size="sm"
              value={cityId}
              onChange={setCity}
              options={cityOptions}
              className="w-[108px] sm:w-[134px]"
            />
          </HydrationGate>
        </div>

        <div className="flex min-w-0 shrink-0 items-center gap-1">
          <HydrationGate
            fallback={
              <div className="liquid-glass-pill inline-flex h-8 w-[104px] rounded-xl" />
            }
          >
            {authUser?.role === "super_admin" ? (
              <Segmented<AppMode>
                label="App mode"
                size="sm"
                value={mode}
                onChange={setMode}
                options={modeOptions}
                className="border-0 bg-white/55"
              />
            ) : authUser?.role === "driver" ? (
              <span className="liquid-glass-pill inline-flex h-8 items-center rounded-xl px-2.5 text-[12px] font-semibold text-live">
                {s.driver}
              </span>
            ) : null}
          </HydrationGate>

          <LocaleToggle className="liquid-glass-pill h-8 rounded-xl border-0" />

          <HydrationGate fallback={null}>
            {authUser?.role === "super_admin" && (
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                aria-label={s.adminConsole}
                title={s.adminConsole}
                className="liquid-glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-live hover:bg-white/90"
              >
                <Icon icon={ShieldCheck} size={15} />
              </button>
            )}

            <button
              type="button"
              onClick={() => openAuthModal(false)}
              aria-label={authUser ? s.account : s.signIn}
              title={authUser ? `${authUser.name} (${authUser.email})` : s.signIn}
              className="liquid-glass-pill inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl px-2 text-[12px] font-medium text-ink hover:bg-white/90"
            >
              {authUser ? (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-white">
                  {authUser.initials}
                </span>
              ) : (
                <>
                  <Icon icon={User} size={14} />
                  <span className="hidden sm:inline">{s.signIn}</span>
                </>
              )}
            </button>
          </HydrationGate>
        </div>
      </div>
    </header>
  );
}
