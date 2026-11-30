import { TIERS, TIER_ORDER } from "@/lib/tiers";
import type { Tier } from "@/types/fleet";

export interface FareQuote {
  tier: Tier;
  distanceKm: number;
  etaMinutes: number;
  fareEtb: number;
}

export interface FareBreakdown {
  baseEtb: number;
  distanceEtb: number;
  timeEtb: number;
  minimumApplied: boolean;
  multiplier: number;
  totalEtb: number;
}

function normalizeMultiplier(multiplier: number): number {
  if (!Number.isFinite(multiplier)) return 1;
  return Math.max(0.5, Math.min(3, multiplier));
}

/**
 * Itemized breakdown of a locked upfront ETB fare (base + distance + estimated time),
 * optionally scaled by an admin fare multiplier.
 */
export function breakdownFare(tier: Tier, distanceKm: number, multiplier = 1): FareBreakdown {
  const meta = TIERS[tier];
  const safeDistance = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0);
  const safeMultiplier = normalizeMultiplier(multiplier);
  const minutes = (safeDistance / meta.avgSpeedKmh) * 60;
  const baseEtb = Math.round(meta.baseEtb * safeMultiplier);
  const distanceEtb = Math.round(meta.perKmEtb * safeDistance * safeMultiplier);
  const timeEtb = Math.round(meta.perMinEtb * minutes * safeMultiplier);
  const rawTotal = (meta.baseEtb + meta.perKmEtb * safeDistance + meta.perMinEtb * minutes) * safeMultiplier;
  const rawRounded = Math.round(rawTotal / 5) * 5;
  const minScaled = Math.round((meta.minimumEtb * safeMultiplier) / 5) * 5;
  const totalEtb = Math.max(minScaled, rawRounded);
  return {
    baseEtb,
    distanceEtb,
    timeEtb,
    minimumApplied: totalEtb > rawRounded,
    multiplier: safeMultiplier,
    totalEtb,
  };
}

/**
 * Deterministic upfront locked ETB fare calculator.
 * Rounded to the nearest 5 ETB and clamped to the tier minimum so riders and
 * drivers see a clear, zero-haggling price.
 */
export function lockedFare(tier: Tier, distanceKm: number, multiplier = 1): number {
  return breakdownFare(tier, distanceKm, multiplier).totalEtb;
}

/** Real-world travel time in whole minutes for a given tier and distance. */
export function estimateTravelMinutes(tier: Tier, distanceKm: number): number {
  const meta = TIERS[tier];
  const safeDistance = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0);
  const minutes = (safeDistance / meta.avgSpeedKmh) * 60;
  return Math.max(2, Math.round(minutes));
}

/** Computes upfront quotes across all 4 Ethiopian vehicle tiers. */
export function quoteAllTiers(distanceKm: number, multiplier = 1): Record<Tier, FareQuote> {
  const quotes = {} as Record<Tier, FareQuote>;
  for (const tier of TIER_ORDER) {
    quotes[tier] = {
      tier,
      distanceKm: Number(distanceKm.toFixed(2)),
      etaMinutes: estimateTravelMinutes(tier, distanceKm),
      fareEtb: lockedFare(tier, distanceKm, multiplier),
    };
  }
  return quotes;
}
