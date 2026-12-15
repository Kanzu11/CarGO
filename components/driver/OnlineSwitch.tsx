"use client";

import { Vehicle3dPreview } from "@/components/rider/Vehicle3dPreview";
import { Badge } from "@/components/ui/Badge";
import { Switch } from "@/components/ui/Switch";
import { formatVehicleLabel } from "@/lib/auth";
import { formatEtb, getStrings, localizeTier } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";

/**
 * Driver Mode shift header: registered 3D car card, Online/Offline switch + today's ETB earnings.
 */
export function OnlineSwitch() {
  const locale = useFleetStore((s) => s.locale);
  const authUser = useFleetStore((s) => s.authUser);
  const driverOnline = useFleetStore((s) => s.driverOnline);
  const setDriverOnline = useFleetStore((s) => s.setDriverOnline);
  const driverEarningsEtb = useFleetStore((s) => s.driverEarningsEtb);
  const driverTripsCompleted = useFleetStore((s) => s.driverTripsCompleted);
  const vehicles = useFleetStore((s) => s.vehicles);

  const s = getStrings(locale);
  const playerVehicle = vehicles.find((v) => v.isPlayerDriver) ?? vehicles[0];
  const vehicleTitle = authUser?.vehicle
    ? formatVehicleLabel(authUser.vehicle)
    : playerVehicle?.vehicleLabel ??
      (playerVehicle ? localizeTier(playerVehicle.tier, locale).tagline : "");

  return (
    <div className="space-y-2.5">
      <Switch
        checked={driverOnline}
        onChange={setDriverOnline}
        label={driverOnline ? s.online : s.offline}
        description={driverOnline ? s.acceptingRides : s.goOnlineHint}
        tone="live"
        className="min-w-0"
      />

      {playerVehicle && (
        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-2.5 py-2">
          <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas p-0.5">
            <Vehicle3dPreview tier={playerVehicle.tier} selected={driverOnline} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-semibold text-ink">
                {localizeTier(playerVehicle.tier, locale).name}
              </span>
              <Badge mono>{playerVehicle.plate}</Badge>
              <Badge tone="live">{playerVehicle.driver.rating.toFixed(1)}★</Badge>
            </div>
            <p className="truncate text-[11px] text-muted">{vehicleTitle}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-line bg-surface px-3 py-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
            {s.todaysEarnings}
          </p>
          <p className="num mt-0.5 text-[17px] font-semibold text-ink">
            {formatEtb(driverEarningsEtb, locale)}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-3 py-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
            {s.completedTrips}
          </p>
          <p className="num mt-0.5 text-[17px] font-semibold text-ink">
            {driverTripsCompleted}
          </p>
        </div>
      </div>
    </div>
  );
}
