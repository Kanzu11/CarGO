"use client";

import { useEffect, useRef } from "react";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import type { BoundsBox } from "@/components/map/buildingSculptor";
import {
  FLEET_3D_SOURCE_ID,
  FLEET_POINTS_SOURCE_ID,
  PINS_PULSE_LAYER_ID,
  USER_PULSE_LAYER_ID,
} from "@/components/map/mapLayers";
import type { PerfTier } from "@/components/map/usePerfTier";
import {
  buildFleet3dFeatureCollection,
  buildFleetPointFeatureCollection,
  type InterpolatedVehicle,
} from "@/components/map/vehicleModels";
import { clamp, lerpAngleDeg, lerpLngLat } from "@/lib/geo";
import { getTelemetryFramesMap, useFleetStore } from "@/store/useFleetStore";
import type { LngLat } from "@/types/fleet";

export interface AnimatedVehicleSnapshot {
  position: LngLat;
  bearing: number;
}

export interface UseAnimatedFleetLayerOptions {
  map: MapLibreMap | null;
  mapReady: boolean;
  perfTier?: PerfTier;
  onLowFps: () => void;
}

/**
 * Drives smooth vehicle interpolation over 1 Hz authoritative telemetry frames
 * with viewport culling, adaptive pan throttling, and GPU-transitioned pin rings
 * so MapLibre pan/tilt remains stutter-free.
 */
export function useAnimatedFleetLayer({
  map,
  mapReady,
  perfTier = "full",
  onLowFps,
}: UseAnimatedFleetLayerOptions): React.RefObject<Map<string, AnimatedVehicleSnapshot>> {
  const livePositionsRef = useRef<Map<string, AnimatedVehicleSnapshot>>(new Map());
  const onLowFpsRef = useRef(onLowFps);
  const perfTierRef = useRef<PerfTier>(perfTier);

  useEffect(() => {
    onLowFpsRef.current = onLowFps;
    perfTierRef.current = perfTier;
  }, [onLowFps, perfTier]);

  useEffect(() => {
    if (!map || !mapReady) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastPulseTs = 0;
    let last3dTs = 0;
    let lastHitPointsTs = 0;
    let lastUploadSig = "";
    let slowAccumMs = 0;
    let downgraded = false;

    const tick = (ts: number) => {
      const frameDelta = ts - lastTs;
      lastTs = ts;

      if (!document.hidden) {
        if (frameDelta > 38) {
          slowAccumMs += frameDelta;
          if (!downgraded && slowAccumMs >= 3200) {
            downgraded = true;
            onLowFpsRef.current();
          }
        } else {
          slowAccumMs = Math.max(0, slowAccumMs - frameDelta * 0.5);
        }

        // Low-frequency pulse keyframes interpolated smoothly on GPU via paint transitions
        if (ts - lastPulseTs >= 220) {
          lastPulseTs = ts;
          const phase = (ts % 1800) / 1800;
          const easeOut = 1 - (1 - phase) * (1 - phase);
          const radius = 8 + easeOut * 21;
          const fillOp = (1 - phase) * 0.36;
          const strokeOp = (1 - phase) * 0.85;
          for (const pulseLayer of [PINS_PULSE_LAYER_ID, USER_PULSE_LAYER_ID]) {
            if (map.getLayer(pulseLayer)) {
              map.setPaintProperty(pulseLayer, "circle-radius", radius);
              map.setPaintProperty(pulseLayer, "circle-opacity", fillOp);
              map.setPaintProperty(pulseLayer, "circle-stroke-opacity", strokeOp);
            }
          }
        }

        const state = useFleetStore.getState();
        const frames = getTelemetryFramesMap();
        const now = Date.now();
        const tierFilter = state.tierFilter;

        const interpolated: InterpolatedVehicle[] = [];
        const liveMap = livePositionsRef.current;
        liveMap.clear();

        let movedCount = 0;
        for (const v of state.vehicles) {
          if (tierFilter !== "all" && v.tier !== tierFilter) continue;

          const frame = frames.get(v.id);
          let pos = v.position;
          let bearing = v.bearing;
          let status = v.status;

          if (frame) {
            const span = Math.max(1, frame.t1 - frame.t0);
            const u = clamp((now - frame.t0) / span, 0, 1);
            if (u < 0.99 && (frame.from[0] !== frame.to[0] || frame.from[1] !== frame.to[1])) {
              movedCount++;
            }
            pos = lerpLngLat(frame.from, frame.to, u);
            bearing = lerpAngleDeg(frame.fromBearing, frame.toBearing, u);
            status = frame.status;
          }

          liveMap.set(v.id, { position: pos, bearing });

          interpolated.push({
            id: v.id,
            tier: v.tier,
            status,
            position: pos,
            bearing,
            plate: v.plate,
            selected: state.selectedVehicleId === v.id,
            isPlayerDriver: v.isPlayerDriver,
          });
        }

        const is3d = state.map3dEnabled;
        const movingCamera = map.isMoving();

        if (!is3d || ts - lastHitPointsTs >= 180) {
          lastHitPointsTs = ts;
          const pointsSource = map.getSource(FLEET_POINTS_SOURCE_ID) as GeoJSONSource | undefined;
          if (pointsSource) {
            pointsSource.setData(buildFleetPointFeatureCollection(interpolated));
          }
        }

        const minIntervalMs = movingCamera
          ? 95
          : perfTierRef.current === "lite"
            ? 85
            : 55;

        if (is3d && ts - last3dTs >= minIntervalMs) {
          const mapBounds = map.getBounds();
          const bounds: BoundsBox = {
            west: mapBounds.getWest(),
            south: mapBounds.getSouth(),
            east: mapBounds.getEast(),
            north: mapBounds.getNorth(),
          };
          const zoom = map.getZoom();
          const uploadSig = `${Math.round(zoom * 4)}:${Math.round(bounds.west * 500)}:${Math.round(bounds.south * 500)}:${state.selectedVehicleId ?? ""}:${state.tierFilter}:${interpolated.length}:${perfTierRef.current}`;

          // Skip redundant triangulation when traffic is paused & camera hasn't changed
          if (movedCount > 0 || uploadSig !== lastUploadSig) {
            last3dTs = ts;
            lastUploadSig = uploadSig;
            const fleet3dSource = map.getSource(FLEET_3D_SOURCE_ID) as GeoJSONSource | undefined;
            if (fleet3dSource) {
              fleet3dSource.setData(
                buildFleet3dFeatureCollection(interpolated, zoom, {
                  bounds,
                  detail: perfTierRef.current === "lite" ? "compact" : "full",
                }),
              );
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [map, mapReady]);

  return livePositionsRef;
}
