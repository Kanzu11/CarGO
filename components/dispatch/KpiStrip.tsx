"use client";

import { HydrationGate } from "@/components/system/HydrationGate";
import { StatusDot } from "@/components/ui/StatusDot";
import { cn } from "@/lib/cn";
import { getStrings } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";

export interface KpiStripProps {
  compact?: boolean;
  className?: string;
}

/**
 * Compact active-fleet pill for dispatch views (without noisy volume metrics).
 */
export function KpiStrip({ compact = false, className }: KpiStripProps) {
  const kpis = useFleetStore((s) => s.kpis);
  const locale = useFleetStore((s) => s.locale);
  const s = getStrings(locale);

  return (
    <HydrationGate fallback={null}>
      <div
        aria-label="Live fleet KPIs"
        className={cn(
          "liquid-glass-pill items-center gap-1.5 rounded-xl px-2.5",
          compact ? "flex h-8 w-full justify-between" : "hidden xl:inline-flex h-8",
          className,
        )}
      >
        <StatusDot tone="live" size={6} />
        <span className="text-[11px] font-medium text-muted">{s.activeFleet}</span>
        <span className="num text-[12px] font-semibold text-ink">
          {kpis.activeFleet}/{kpis.totalFleet}
        </span>
      </div>
    </HydrationGate>
  );
}
