"use client";

import { cn } from "@/lib/cn";
import { formatEtb, getStrings, localizeTier } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";
import type { Tier } from "@/types/fleet";

import { Vehicle3dPreview } from "./Vehicle3dPreview";

const TIER_ACCENTS: Record<Tier, { idle: string; selected: string; activeRow: string }> = {
  bajaj: {
    idle: "border-[#A7F3D0] bg-live-soft text-live",
    selected: "border-live bg-live text-white",
    activeRow: "border-live border-l-4 bg-live-soft/35",
  },
  economy: {
    idle: "border-line bg-surface text-ink",
    selected: "border-brand bg-brand text-white",
    activeRow: "border-brand border-l-4 bg-surface",
  },
  minivan: {
    idle: "border-[#FDE68A] bg-warn-soft text-warn",
    selected: "border-warn bg-warn text-white",
    activeRow: "border-warn border-l-4 bg-warn-soft/35",
  },
  cargo: {
    idle: "border-[#BAE6FD] bg-[#E0F2FE] text-[#0369A1]",
    selected: "border-[#0369A1] bg-[#0369A1] text-white",
    activeRow: "border-[#0369A1] border-l-4 bg-[#E0F2FE]/45",
  },
};

export interface TierRowProps {
  tier: Tier;
  etaMin: number;
  fareEtb: number;
  selected: boolean;
  onSelect: () => void;
}

/**
 * Scannable flat vehicle tier option displaying icon, capacity, live ETA, and locked ETB fare.
 */
export function TierRow({ tier, etaMin, fareEtb, selected, onSelect }: TierRowProps) {
  const locale = useFleetStore((s) => s.locale);
  const meta = localizeTier(tier, locale);
  const s = getStrings(locale);
  const accent = TIER_ACCENTS[tier];

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors sm:gap-3 sm:px-3",
        selected ? accent.activeRow : "border-line bg-canvas hover:bg-surface",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          className={cn(
            "relative flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border p-0.5 transition-all",
            selected
              ? cn(accent.selected, "shadow-inner")
              : cn(accent.idle, "bg-slate-900/5 dark:bg-white/5"),
          )}
        >
          <Vehicle3dPreview tier={tier} selected={selected} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold text-ink">{meta.name}</span>
            <span className="shrink-0 text-[12px] text-muted">· {meta.capacityLabel}</span>
          </div>
          <p className="truncate text-[12px] text-muted">
            <span className="num font-medium text-live">
              {etaMin} {s.min}
            </span>{" "}
            {s.away} · {meta.tagline}
          </p>
        </div>
      </div>

      <div className="shrink-0 text-right">
        <p className="num text-[15px] font-semibold text-ink">{formatEtb(fareEtb, locale)}</p>
        <p className="text-[11px] font-medium text-muted">{s.locked}</p>
      </div>
    </button>
  );
}
