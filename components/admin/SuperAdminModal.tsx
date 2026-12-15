"use client";

import Link from "next/link";
import { AlertTriangle, Download, LayoutDashboard, Plus, ShieldCheck, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { buildFleetTelemetryCsv } from "@/lib/dispatchFilters";
import { getStrings } from "@/lib/i18n";
import { TIER_ORDER } from "@/lib/tiers";
import { useFleetStore } from "@/store/useFleetStore";
import { toast } from "@/store/useToastStore";

const MULTIPLIER_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0.8, label: "0.8× Promo" },
  { value: 1.0, label: "1.0× Std" },
  { value: 1.25, label: "1.25× Peak" },
  { value: 1.5, label: "1.5× Surge" },
];

/**
 * Exclusive Super Admin operations drawer strictly gated behind `role === "super_admin"`.
 */
export function SuperAdminModal() {
  const locale = useFleetStore((s) => s.locale);
  const authUser = useFleetStore((s) => s.authUser);
  const adminModalOpen = useFleetStore((s) => s.adminModalOpen);
  const setAdminModalOpen = useFleetStore((s) => s.setAdminModalOpen);
  const cityId = useFleetStore((s) => s.cityId);
  const mode = useFleetStore((s) => s.mode);
  const setMode = useFleetStore((s) => s.setMode);
  const vehicles = useFleetStore((s) => s.vehicles);
  const trips = useFleetStore((s) => s.trips);
  const trafficEnabled = useFleetStore((s) => s.trafficEnabled);
  const setTrafficEnabled = useFleetStore((s) => s.setTrafficEnabled);
  const fareMultiplier = useFleetStore((s) => s.fareMultiplier);
  const adminSetFareMultiplier = useFleetStore((s) => s.adminSetFareMultiplier);
  const adminSpawnVehicle = useFleetStore((s) => s.adminSpawnVehicle);
  const adminClearAllAlerts = useFleetStore((s) => s.adminClearAllAlerts);
  const systemAnnouncement = useFleetStore((s) => s.systemAnnouncement);
  const adminSetAnnouncement = useFleetStore((s) => s.adminSetAnnouncement);

  const [announcementDraft, setAnnouncementDraft] = useState(systemAnnouncement ?? "");

  if (!adminModalOpen || authUser?.role !== "super_admin") return null;

  const s = getStrings(locale);
  const alertCount = vehicles.filter((v) => v.status === "alert" || v.flagged).length;

  const handleExportCsv = () => {
    const csv = buildFleetTelemetryCsv(cityId, vehicles, trips);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cargo-admin-${cityId}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast(`Exported ${vehicles.length} units (${cityId.toUpperCase()})`, { tone: "live" });
  };

  const handlePublishAnnouncement = (e: FormEvent) => {
    e.preventDefault();
    adminSetAnnouncement(announcementDraft);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Super Admin Console"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
    >
      <div className="liquid-glass-strong max-h-[85dvh] w-full max-w-[440px] scroll-y animate-sheet-in rounded-3xl p-4 sm:p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-black/10 pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Icon icon={ShieldCheck} size={17} className="shrink-0 text-live" />
              <h2 className="truncate text-[16px] font-semibold text-ink">{s.superAdmin}</h2>
              <Badge tone="live">Verified</Badge>
            </div>
            <p className="truncate text-[12px] text-muted">{authUser.email}</p>
          </div>
          <button
            type="button"
            onClick={() => setAdminModalOpen(false)}
            aria-label="Close Super Admin console"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-black/5 hover:text-ink"
          >
            <Icon icon={X} size={16} />
          </button>
        </div>

        <div className="mt-3 space-y-4">
          {/* 0. Super Admin View As Switcher (Rider / Driver) */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              {s.viewAsLabel}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(["rider", "driver"] as const).map((targetMode) => {
                const active = mode === targetMode;
                return (
                  <button
                    key={targetMode}
                    type="button"
                    onClick={() => setMode(targetMode)}
                    className={
                      active
                        ? "h-8 rounded-xl bg-brand px-2 text-[12px] font-semibold text-white"
                        : "h-8 rounded-xl border border-black/10 bg-white/75 px-2 text-[12px] font-medium text-ink hover:bg-white"
                    }
                  >
                    {targetMode === "rider" ? s.rider : s.driver}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. Dynamic Fare Multiplier */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                {s.fareMultiplierLabel}
              </p>
              <span className="num text-[12px] font-semibold text-live">{fareMultiplier}×</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {MULTIPLIER_OPTIONS.map((opt) => {
                const active = fareMultiplier === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => adminSetFareMultiplier(opt.value)}
                    className={
                      active
                        ? "h-8 rounded-xl bg-brand px-1.5 text-[11px] font-semibold text-white"
                        : "h-8 rounded-xl border border-black/10 bg-white/75 px-1.5 text-[11px] font-medium text-ink hover:bg-white"
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Deploy Live 3D Fleet Units */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                {s.deployUnitLabel}
              </p>
              <Badge className="num">{vehicles.length} live</Badge>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {TIER_ORDER.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => adminSpawnVehicle(tier)}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-black/10 bg-white/75 px-2 text-[11px] font-semibold text-ink capitalize hover:bg-white"
                >
                  <Icon icon={Plus} size={12} />
                  <span>{tier}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 3. City Operations & Fleet Health */}
          <div className="space-y-2 rounded-2xl border border-white/70 bg-white/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <Switch
                size="sm"
                tone="live"
                checked={trafficEnabled}
                onChange={setTrafficEnabled}
                label={s.simulateTraffic}
              />
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={Download}
                onClick={handleExportCsv}
              >
                {s.exportCsv}
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={AlertTriangle}
                onClick={adminClearAllAlerts}
              >
                {s.clearAllAlerts} ({alertCount})
              </Button>
              <Link
                href="/dispatch"
                onClick={() => setAdminModalOpen(false)}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white/80 px-3 text-[13px] font-medium text-ink hover:bg-white"
              >
                <Icon icon={LayoutDashboard} size={14} />
                <span>Dispatch</span>
              </Link>
            </div>
          </div>

          {/* 4. Live Rider Announcement Banner */}
          <form onSubmit={handlePublishAnnouncement} className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              {s.announcementLabel}
            </p>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                maxLength={120}
                placeholder="e.g. Zero surge across Bole until 9 PM"
                className="h-9 min-w-0 flex-1 rounded-xl border border-black/10 bg-white/80 px-2.5 text-[12px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
              <Button type="submit" size="sm" variant="primary">
                {s.publish}
              </Button>
              {systemAnnouncement && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setAnnouncementDraft("");
                    adminSetAnnouncement(null);
                  }}
                >
                  {s.clear}
                </Button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
