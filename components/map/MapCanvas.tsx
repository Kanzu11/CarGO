"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibreMap,
  setMaxParallelImageRequests,
  setWorkerUrl,
  type ErrorEvent,
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapControls } from "@/components/map/MapControls";
import { PickupCrosshair } from "@/components/map/PickupCrosshair";
import {
  apply3dBuildingsLayer,
  applyBasemapTheme,
  applyCameraMode,
  applyFlatSkyAndLight,
  applyMapLanguage,
  applyTerrainAndHillshade,
  buildInstantBootstrapStyle,
  CAMERA_PRESETS,
  CARTO_POSITRON_STYLE,
  injectSatelliteIntoStyle,
  isBuildingTileSource,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  mergeVectorBasemapIntoMap,
  OPENFREEMAP_POSITRON_STYLE,
  OVERTURE_BUILDINGS_SOURCE_ID,
  refreshSculptedRealBuildings,
  rewriteCartoGlyphUrl,
  setBuildingsVisibility,
  TERRAIN_SOURCE_ID,
} from "@/components/map/map3d";
import {
  ensureCargoLayers,
  ENV_LANDMARKS_LABEL_LAYER_ID,
  ENV_LANDMARKS_LAYER_ID,
  FLEET_HIT_LAYER_ID,
  FLEET_SPRITES_LAYER_ID,
  resolvePersonPinState,
  ROUTE_MAIN_LAYER_ID,
  syncFleetLayerMode,
  syncLandmarkLabelTheme,
  updateCityEnvironmentLayers,
  updateRoutesAndPins,
  updateUserLocationLayer,
} from "@/components/map/mapLayers";
import { useAnimatedFleetLayer } from "@/components/map/useAnimatedFleetLayer";
import { useFollowCamera } from "@/components/map/useFollowCamera";
import { usePerfTier } from "@/components/map/usePerfTier";
import { canSimulateTraffic } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { CITIES } from "@/lib/cities";
import { haversineMeters } from "@/lib/geo";
import { getStrings, localizeCityName } from "@/lib/i18n";
import { isActiveTripPhase } from "@/lib/tripMachine";
import { useFleetStore } from "@/store/useFleetStore";
import type { LngLat } from "@/types/fleet";

export interface MapPadding {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export interface MapCanvasProps {
  variant: "mobile" | "dispatch";
  showCrosshair?: boolean;
  showAllTrips?: boolean;
  followVehicleId?: string | null;
  previewRoute?: ReadonlyArray<LngLat>;
  fitBoundsCoords?: ReadonlyArray<LngLat> | null;
  fitBoundsKey?: string;
  padding?: MapPadding;
  onMapClick?: (coords: LngLat) => void;
  onVehicleClick?: (vehicleId: string) => void;
  onCrosshairSettled?: (coords: LngLat) => void;
  controlsClassName?: string;
  className?: string;
}

const BASE_STYLE_CACHE_KEY = "cargo-base-style-v1";

function getCachedBaseStyle(): StyleSpecification | null {
  try {
    const raw = window.localStorage.getItem(BASE_STYLE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StyleSpecification;
    if (parsed && parsed.version === 8 && parsed.sources && Array.isArray(parsed.layers)) {
      return parsed;
    }
  } catch {
    // Ignore storage read failures
  }
  return null;
}

function saveCachedBaseStyle(style: StyleSpecification | undefined): void {
  if (!style || style.version !== 8) return;
  try {
    const cleanSources = Object.fromEntries(
      Object.entries(style.sources ?? {}).filter(([k]) => !k.startsWith("cargo-")),
    );
    const cleanLayers = (style.layers ?? []).filter((l) => !l.id.startsWith("cargo-"));
    const serialized = JSON.stringify({ ...style, sources: cleanSources, layers: cleanLayers });
    if (serialized.length < 350_000) {
      window.localStorage.setItem(BASE_STYLE_CACHE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota failures
  }
}

function cityTargetZoom(cityZoom: number, variant: "mobile" | "dispatch"): number {
  return variant === "dispatch"
    ? Math.max(14.65, cityZoom)
    : Math.min(16.2, Math.max(15.25, cityZoom + 0.6));
}

export default function MapCanvas({
  variant,
  showCrosshair = false,
  showAllTrips = false,
  followVehicleId = null,
  previewRoute,
  fitBoundsCoords,
  fitBoundsKey,
  padding,
  onMapClick,
  onVehicleClick,
  onCrosshairSettled,
  controlsClassName,
  className,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const cityId = useFleetStore((s) => s.cityId);
  const locale = useFleetStore((s) => s.locale);
  const locationSource = useFleetStore((s) => s.locationSource);
  const userGeo = useFleetStore((s) => s.userGeo);
  const map3dEnabled = useFleetStore((s) => s.map3dEnabled);
  const setMap3dEnabled = useFleetStore((s) => s.setMap3dEnabled);
  const mapStyleMode = useFleetStore((s) => s.mapStyleMode);
  const setMapStyleMode = useFleetStore((s) => s.setMapStyleMode);
  const trafficEnabled = useFleetStore((s) => s.trafficEnabled);
  const setTrafficEnabled = useFleetStore((s) => s.setTrafficEnabled);
  const trips = useFleetStore((s) => s.trips);
  const activeRiderTripId = useFleetStore((s) => s.activeRiderTripId);
  const activeDriverTripId = useFleetStore((s) => s.activeDriverTripId);
  const pickup = useFleetStore((s) => s.pickup);
  const destination = useFleetStore((s) => s.destination);
  const mode = useFleetStore((s) => s.mode);
  const authUser = useFleetStore((s) => s.authUser);
  const riderStep = useFleetStore((s) => s.riderStep);

  const { perfTier, downgradeToLite } = usePerfTier();
  const [terrainBlocked, setTerrainBlocked] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [bearing, setBearing] = useState(() => CITIES[cityId].bearing);
  const [centerCoords, setCenterCoords] = useState<LngLat>(() => CITIES[cityId].center);

  // Refs for latest callbacks & values inside MapLibre event listeners
  const latestRef = useRef({
    map3dEnabled,
    mapStyleMode,
    perfTier,
    terrainBlocked,
    locale,
    showCrosshair,
    onMapClick,
    onVehicleClick,
    onCrosshairSettled,
  });

  useEffect(() => {
    latestRef.current = {
      map3dEnabled,
      mapStyleMode,
      perfTier,
      terrainBlocked,
      locale,
      showCrosshair,
      onMapClick,
      onVehicleClick,
      onCrosshairSettled,
    };
  });

  const lastCityRef = useRef(cityId);

  // Initialize MapLibre once on client mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialCity = CITIES[useFleetStore.getState().cityId];
    const initial3d = useFleetStore.getState().map3dEnabled;
    lastCityRef.current = initialCity.id;

    setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.mjs`);
    setMaxParallelImageRequests(latestRef.current.perfTier === "lite" ? 10 : 18);

    const cachedBaseStyle = getCachedBaseStyle();
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const cappedPixelRatio = Math.min(dpr, latestRef.current.perfTier === "lite" ? 1.25 : 1.6);
    const initialStyle = cachedBaseStyle
      ? injectSatelliteIntoStyle(cachedBaseStyle, latestRef.current.mapStyleMode)
      : buildInstantBootstrapStyle(latestRef.current.mapStyleMode);

    const map = new MapLibreMap({
      container,
      style: initialStyle,
      center: initialCity.center,
      zoom: cityTargetZoom(initialCity.zoom, variant),
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      pitch: initial3d ? initialCity.pitch : 0,
      bearing: initial3d ? initialCity.bearing : 0,
      maxPitch: 68,
      pixelRatio: cappedPixelRatio,
      validateStyle: false,
      refreshExpiredTiles: false,
      crossSourceCollisions: false,
      cancelPendingTileRequestsWhileZooming: true,
      fadeDuration: 60,
      maxTileCacheSize: 96,
      attributionControl: false,
      transformRequest: (url, resourceType) => ({
        url: resourceType === "Glyphs" ? rewriteCartoGlyphUrl(url) : url,
      }),
    });

    mapRef.current = map;
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");

    let loadedOnce = false;
    let fallbackUsed = false;
    let overtureMounted = false;
    let unmounted = false;
    const vectorAbort = new AbortController();

    const fallbackTimer = window.setTimeout(() => {
      if (!loadedOnce && !fallbackUsed && cachedBaseStyle) {
        fallbackUsed = true;
        map.setStyle(CARTO_POSITRON_STYLE);
      }
    }, 2800);

    let sculptTimer = 0;
    let overtureTimer = 0;
    let deferredTimer = 0;
    const scheduleSculptRefresh = () => {
      if (map.isMoving()) return;
      window.clearTimeout(sculptTimer);
      sculptTimer = window.setTimeout(() => {
        refreshSculptedRealBuildings(map, latestRef.current.map3dEnabled);
      }, 380);
    };

    const setupStyle = () => {
      if (map.getLayer(ROUTE_MAIN_LAYER_ID)) return;
      if (!cachedBaseStyle && !fallbackUsed && map.getSource("openmaptiles")) {
        saveCachedBaseStyle(map.getStyle());
      }
      const {
        map3dEnabled: is3d,
        mapStyleMode: currentStyleMode,
        perfTier: tier,
        terrainBlocked: blocked,
        locale: currentLocale,
      } = latestRef.current;
      applyBasemapTheme(map, currentStyleMode);
      apply3dBuildingsLayer(map, is3d, { includeOverture: false });
      applyFlatSkyAndLight(map, is3d, currentStyleMode);
      ensureCargoLayers(map, is3d, currentStyleMode);
      applyMapLanguage(map, currentLocale);
      updateCityEnvironmentLayers(map, useFleetStore.getState().cityId, currentLocale);
      updateUserLocationLayer(map, null);
      setMapInstance(map);
      setMapReady(true);

      window.clearTimeout(overtureTimer);
      overtureTimer = window.setTimeout(() => {
        if (unmounted) return;
        overtureMounted = true;
        apply3dBuildingsLayer(map, latestRef.current.map3dEnabled, { includeOverture: true });
      }, 320);

      window.clearTimeout(deferredTimer);
      deferredTimer = window.setTimeout(() => {
        if (unmounted) return;
        applyTerrainAndHillshade(
          map,
          latestRef.current.map3dEnabled && tier === "full" && !blocked,
        );
        scheduleSculptRefresh();
      }, 900);
    };

    // Cold boot: stream satellite imagery & 3D cars immediately via inline bootstrap style
    // while fetching the vector street/building style in the background.
    if (!cachedBaseStyle) {
      const fetchWithTimeout = async (url: string, ms: number): Promise<StyleSpecification | null> => {
        const timer = window.setTimeout(() => vectorAbort.abort(), ms);
        try {
          const res = await fetch(url, { mode: "cors", signal: vectorAbort.signal });
          if (!res.ok) return null;
          const json = (await res.json()) as StyleSpecification;
          return json?.version === 8 ? json : null;
        } catch {
          return null;
        } finally {
          window.clearTimeout(timer);
        }
      };

      void (async () => {
        const remoteStyle =
          (await fetchWithTimeout(OPENFREEMAP_POSITRON_STYLE, 2200)) ??
          (await fetchWithTimeout(CARTO_POSITRON_STYLE, 2600));
        if (unmounted || !remoteStyle) return;
        saveCachedBaseStyle(remoteStyle);

        const applyMergedBasemap = () => {
          if (unmounted) return;
          const ok = mergeVectorBasemapIntoMap(map, remoteStyle);
          if (!ok) return;
          const {
            map3dEnabled: is3dNow,
            mapStyleMode: styleNow,
            locale: localeNow,
          } = latestRef.current;
          applyBasemapTheme(map, styleNow);
          apply3dBuildingsLayer(map, is3dNow, { includeOverture: overtureMounted });
          applyMapLanguage(map, localeNow);
          scheduleSculptRefresh();
        };

        if (map.isStyleLoaded()) {
          applyMergedBasemap();
        } else {
          map.once("style.load", applyMergedBasemap);
        }
      })();
    }

    map.on("style.load", setupStyle);
    map.on("load", () => {
      loadedOnce = true;
      window.clearTimeout(fallbackTimer);
      setupStyle();
    });

    map.on("error", (event: ErrorEvent) => {
      const errSource = (event as ErrorEvent & { sourceId?: string }).sourceId;
      const msg = event.error?.message ?? "";
      if (errSource === TERRAIN_SOURCE_ID || msg.includes("elevation-tiles-prod")) {
        applyTerrainAndHillshade(map, false);
        setTerrainBlocked(true);
        return;
      }
      if (errSource === OVERTURE_BUILDINGS_SOURCE_ID || msg.includes("overturemaps")) {
        return;
      }
      if (
        !loadedOnce &&
        !fallbackUsed &&
        !msg.includes("elevation-tiles-prod") &&
        !msg.includes("overturemaps") &&
        !msg.includes("Worker")
      ) {
        fallbackUsed = true;
        window.clearTimeout(fallbackTimer);
        map.setStyle(CARTO_POSITRON_STYLE);
      }
    });

    map.on("movestart", () => {
      setIsDragging(true);
    });

    map.on("move", () => {
      const c = map.getCenter();
      setCenterCoords([c.lng, c.lat]);
      setBearing(map.getBearing());
    });

    map.on("moveend", () => {
      setIsDragging(false);
      const c = map.getCenter();
      const coords: LngLat = [Number(c.lng.toFixed(6)), Number(c.lat.toFixed(6))];
      setCenterCoords(coords);
      setBearing(map.getBearing());
      if (latestRef.current.showCrosshair) {
        latestRef.current.onCrosshairSettled?.(coords);
      }
      scheduleSculptRefresh();
    });

    map.on("sourcedata", (event) => {
      if (event.dataType !== "source" || !event.isSourceLoaded) return;
      if (!isBuildingTileSource(map, event.sourceId)) return;
      scheduleSculptRefresh();
    });

    map.on("click", (event: MapMouseEvent) => {
      const fleetLayers = [FLEET_HIT_LAYER_ID, FLEET_SPRITES_LAYER_ID].filter((id) =>
        Boolean(map.getLayer(id)),
      );
      if (fleetLayers.length > 0) {
        const hit = map.queryRenderedFeatures(event.point, { layers: fleetLayers })[0];
        const vehicleId = hit?.properties?.id as string | undefined;
        if (vehicleId) {
          latestRef.current.onVehicleClick?.(vehicleId);
          return;
        }
      }

      if (latestRef.current.onMapClick) {
        const landmarkLayers = [ENV_LANDMARKS_LAYER_ID, ENV_LANDMARKS_LABEL_LAYER_ID].filter((id) =>
          Boolean(map.getLayer(id)),
        );
        if (landmarkLayers.length > 0) {
          const landmarkHit = map.queryRenderedFeatures(event.point, {
            layers: landmarkLayers,
          })[0];
          if (landmarkHit?.geometry.type === "Point") {
            const [lng, lat] = landmarkHit.geometry.coordinates;
            if (typeof lng === "number" && typeof lat === "number") {
              latestRef.current.onMapClick([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
              return;
            }
          }
        }
      }

      latestRef.current.onMapClick?.([
        Number(event.lngLat.lng.toFixed(6)),
        Number(event.lngLat.lat.toFixed(6)),
      ]);
    });

    let lastHoverCheckTs = 0;
    map.on("mousemove", (event: MapMouseEvent) => {
      const nowTs = performance.now();
      if (nowTs - lastHoverCheckTs < 90) return;
      lastHoverCheckTs = nowTs;

      const interactiveLayers = [
        FLEET_HIT_LAYER_ID,
        FLEET_SPRITES_LAYER_ID,
        ...(latestRef.current.onMapClick ? [ENV_LANDMARKS_LAYER_ID] : []),
      ].filter((id) => Boolean(map.getLayer(id)));
      if (interactiveLayers.length === 0) {
        map.getCanvas().style.cursor = latestRef.current.onMapClick ? "crosshair" : "";
        return;
      }
      const hits = map.queryRenderedFeatures(event.point, { layers: interactiveLayers });
      map.getCanvas().style.cursor =
        hits.length > 0 ? "pointer" : latestRef.current.onMapClick ? "crosshair" : "";
    });

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);

    return () => {
      unmounted = true;
      vectorAbort.abort();
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(sculptTimer);
      window.clearTimeout(overtureTimer);
      window.clearTimeout(deferredTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [variant]);

  // Keep smooth interpolated vehicle layer running while mounted
  useAnimatedFleetLayer({
    map: mapInstance,
    mapReady,
    perfTier,
    onLowFps: downgradeToLite,
  });

  // Follow vehicle camera when tracking a ride or inspected dispatch unit
  const { resetManualOverride } = useFollowCamera({
    map: mapInstance,
    mapReady,
    followVehicleId,
    is3d: map3dEnabled,
    perfTier,
  });

  // Sync 2D/3D mode & perfTier updates dynamically without hijacking city flyTo animations
  const prev3dModeRef = useRef(map3dEnabled);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const city = CITIES[cityId];
    const preset =
      variant === "dispatch"
        ? CAMERA_PRESETS["dispatch-overview"]
        : CAMERA_PRESETS["rider-pickup"];

    setBuildingsVisibility(map, map3dEnabled);
    refreshSculptedRealBuildings(map, map3dEnabled);
    applyBasemapTheme(map, mapStyleMode);
    applyFlatSkyAndLight(map, map3dEnabled, mapStyleMode);
    syncLandmarkLabelTheme(map, mapStyleMode);
    applyTerrainAndHillshade(map, map3dEnabled && perfTier === "full" && !terrainBlocked);
    syncFleetLayerMode(map, map3dEnabled);

    if (prev3dModeRef.current !== map3dEnabled) {
      prev3dModeRef.current = map3dEnabled;
      applyCameraMode(map, map3dEnabled, preset.pitch, city.bearing);
    }
  }, [mapReady, map3dEnabled, mapStyleMode, perfTier, terrainBlocked, cityId, variant]);

  // Sync basemap labels to active English / Amharic locale
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    applyMapLanguage(map, locale);
  }, [mapReady, locale]);

  // Sync procedural 3D trees, parks & landmark dots when city or locale changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    updateCityEnvironmentLayers(map, cityId, locale);
  }, [mapReady, cityId, locale]);

  // Fly smoothly between Real GPS and Simulated pickup when toggling location source
  const lastGpsCenteredSourceRef = useRef(locationSource);
  const centeredFirstGpsRef = useRef(false);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const switchedToReal =
      locationSource === "real" && lastGpsCenteredSourceRef.current !== "real";
    const switchedToSim =
      locationSource === "simulated" && lastGpsCenteredSourceRef.current === "real";
    lastGpsCenteredSourceRef.current = locationSource;

    if (variant === "mobile" && locationSource === "real" && userGeo) {
      if (switchedToReal || !centeredFirstGpsRef.current) {
        centeredFirstGpsRef.current = true;
        map.flyTo({
          center: userGeo.coords,
          zoom: 16.4,
          pitch: map3dEnabled ? CAMERA_PRESETS["rider-pickup"].pitch : 0,
          bearing: map3dEnabled ? CITIES[cityId].bearing : 0,
          duration: 900,
          essential: true,
        });
      }
      return;
    }

    if (variant === "mobile" && switchedToSim) {
      const c = map.getCenter();
      if (haversineMeters([c.lng, c.lat], pickup.coords) > 600) {
        map.flyTo({
          center: pickup.coords,
          zoom: cityTargetZoom(CITIES[cityId].zoom, variant),
          pitch: map3dEnabled ? CITIES[cityId].pitch : 0,
          bearing: map3dEnabled ? CITIES[cityId].bearing : 0,
          duration: 750,
          essential: true,
        });
      }
    }
  }, [mapReady, userGeo, locationSource, variant, map3dEnabled, cityId, pickup.coords]);

  // Sync city switches cleanly via instant cross-city jump
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || lastCityRef.current === cityId) return;
    lastCityRef.current = cityId;
    const city = CITIES[cityId];

    const useGpsCenter =
      variant === "mobile" &&
      locationSource === "real" &&
      userGeo?.isWithinCity &&
      userGeo.nearestCityId === cityId;

    map.stop();
    map.jumpTo({
      center: useGpsCenter ? userGeo.coords : city.center,
      zoom: useGpsCenter ? 16.4 : cityTargetZoom(city.zoom, variant),
      pitch: map3dEnabled ? city.pitch : 0,
      bearing: map3dEnabled ? city.bearing : 0,
    });
  }, [cityId, mapReady, map3dEnabled, variant, locationSource, userGeo]);

  // Sync MapLibre padding without cancelling city switches
  const initialPaddingAppliedRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setPadding({
      top: padding?.top ?? 0,
      right: padding?.right ?? 0,
      bottom: padding?.bottom ?? 0,
      left: padding?.left ?? 0,
    });
    if (!initialPaddingAppliedRef.current) {
      initialPaddingAppliedRef.current = true;
      map.jumpTo({ center: CITIES[useFleetStore.getState().cityId].center });
    }
  }, [mapReady, padding?.top, padding?.right, padding?.bottom, padding?.left]);

  const lastFitKeyRef = useRef<string | undefined>(undefined);
  const fitDataRef = useRef({ fitBoundsCoords, padding, map3dEnabled });
  useEffect(() => {
    fitDataRef.current = { fitBoundsCoords, padding, map3dEnabled };
  });

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !fitBoundsKey || lastFitKeyRef.current === fitBoundsKey) return;
    const coords = fitDataRef.current.fitBoundsCoords;
    if (!coords || coords.length < 2) return;
    lastFitKeyRef.current = fitBoundsKey;

    const bounds = new LngLatBounds(coords[0]!, coords[0]!);
    for (const pt of coords) {
      bounds.extend(pt);
    }

    const pad = fitDataRef.current.padding;
    const width = containerRef.current?.clientWidth ?? 400;
    const height = containerRef.current?.clientHeight ?? 700;
    const rawLeft = (pad?.left ?? 0) + 32;
    const rawRight = (pad?.right ?? 0) + 32;
    const rawTop = (pad?.top ?? 0) + 32;
    const rawBottom = (pad?.bottom ?? 0) + 32;

    const maxHoriz = Math.max(40, width - 90);
    const maxVert = Math.max(40, height - 90);
    const horizScale = rawLeft + rawRight > maxHoriz ? maxHoriz / (rawLeft + rawRight) : 1;
    const vertScale = rawTop + rawBottom > maxVert ? maxVert / (rawTop + rawBottom) : 1;

    map.fitBounds(bounds, {
      padding: {
        top: Math.round(rawTop * vertScale),
        bottom: Math.round(rawBottom * vertScale),
        left: Math.round(rawLeft * horizScale),
        right: Math.round(rawRight * horizScale),
      },
      maxZoom: 15.8,
      pitch: fitDataRef.current.map3dEnabled ? 45 : 0,
      duration: 650,
    });
  }, [mapReady, fitBoundsKey]);

  // Sync route ribbons & 3D pickup/dropoff pins
  const visibleTrips = useMemo(() => {
    if (showAllTrips) {
      return trips.filter((t) => isActiveTripPhase(t.phase));
    }
    const targetTripId = mode === "driver" ? activeDriverTripId : activeRiderTripId;
    if (!targetTripId) return [];
    const found = trips.find((t) => t.id === targetTripId);
    return found && isActiveTripPhase(found.phase) ? [found] : [];
  }, [showAllTrips, trips, mode, activeDriverTripId, activeRiderTripId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const activeFocusTrip = visibleTrips[0];
    const showRiderSelectionPins = !showAllTrips && mode === "rider";

    const pickupPin = activeFocusTrip
      ? activeFocusTrip.pickup.coords
      : showRiderSelectionPins
        ? pickup.coords
        : null;
    const dropoffPin = activeFocusTrip
      ? activeFocusTrip.dropoff.coords
      : showRiderSelectionPins && destination
        ? destination.coords
        : null;

    const personPin = resolvePersonPinState({
      locationSource,
      userGeo,
      pickupPin,
      activeTripPhase: activeFocusTrip?.phase ?? null,
    });

    updateRoutesAndPins(map, {
      trips: visibleTrips,
      previewRoute: visibleTrips.length === 0 ? previewRoute : undefined,
      pickupPin,
      dropoffPin,
      pickupIsLiveGps: personPin.pickupIsLiveGps,
    });

    updateUserLocationLayer(map, userGeo, {
      showAccuracyRing: personPin.showAccuracyRing,
      showStandalonePin: personPin.showStandaloneUserPin,
    });
  }, [
    mapReady,
    visibleTrips,
    previewRoute,
    showAllTrips,
    mode,
    riderStep,
    pickup.coords,
    destination,
    locationSource,
    userGeo,
  ]);

  const handleToggle3d = useCallback(() => {
    setMap3dEnabled(!map3dEnabled);
  }, [map3dEnabled, setMap3dEnabled]);

  const handleResetNorth = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ bearing: 0, duration: 350 });
  }, []);

  const handleRecenter = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    resetManualOverride();
    const city = CITIES[cityId];
    const preset =
      variant === "dispatch"
        ? CAMERA_PRESETS["dispatch-overview"]
        : CAMERA_PRESETS["rider-pickup"];

    if (followVehicleId) {
      const target = useFleetStore.getState().vehicles.find((v) => v.id === followVehicleId);
      if (target) {
        map.flyTo({
          center: target.position,
          zoom: 16.4,
          pitch: map3dEnabled ? 58 : 0,
          bearing: map3dEnabled ? target.bearing : 0,
          duration: 750,
        });
        return;
      }
    }

    if (variant === "mobile" && locationSource === "real" && userGeo) {
      map.flyTo({
        center: userGeo.coords,
        zoom: 16.4,
        pitch: map3dEnabled ? preset.pitch : 0,
        bearing: map3dEnabled ? city.bearing : 0,
        duration: 750,
      });
      return;
    }

    if (variant === "mobile" && mode === "rider") {
      map.flyTo({
        center: pickup.coords,
        zoom: Math.max(15.6, cityTargetZoom(city.zoom, variant)),
        pitch: map3dEnabled ? preset.pitch : 0,
        bearing: map3dEnabled ? city.bearing : 0,
        duration: 750,
      });
      return;
    }

    map.flyTo({
      center: city.center,
      zoom: cityTargetZoom(city.zoom, variant),
      pitch: map3dEnabled ? city.pitch : 0,
      bearing: map3dEnabled ? city.bearing : 0,
      duration: 750,
    });
  }, [
    cityId,
    followVehicleId,
    locationSource,
    map3dEnabled,
    mode,
    pickup.coords,
    resetManualOverride,
    userGeo,
    variant,
  ]);

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn({ duration: 220 });
  }, []);

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut({ duration: 220 });
  }, []);

  const s = getStrings(locale);

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-surface", className)}>
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label={`${localizeCityName(cityId, locale)} 3D`}
      />

      {!mapReady && (
        <div
          aria-hidden
          className="pointer-events-none absolute left-3 top-16 z-10"
        >
          <span className="inline-flex items-center rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-muted">
            {localizeCityName(cityId, locale)} · {s.loadingMap}
          </span>
        </div>
      )}

      {showCrosshair && (
        <PickupCrosshair
          centerCoords={centerCoords}
          isDragging={isDragging}
          padding={padding}
        />
      )}

      <div className={cn("pointer-events-none absolute right-3 top-16 z-20", controlsClassName)}>
        <MapControls
          is3d={map3dEnabled}
          styleMode={mapStyleMode}
          bearing={bearing}
          perfTier={perfTier}
          trafficEnabled={trafficEnabled}
          showTrafficToggle={canSimulateTraffic(authUser)}
          mapLabel={s.mapModeVector}
          satLabel={s.mapModeSat}
          trafficLabel={s.trafficShort}
          onToggleStyleMode={() =>
            setMapStyleMode(mapStyleMode === "vector" ? "satellite" : "vector")
          }
          onToggleTraffic={() => setTrafficEnabled(!trafficEnabled)}
          onToggle3d={handleToggle3d}
          onRecenter={handleRecenter}
          onResetNorth={handleResetNorth}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
        />
      </div>
    </div>
  );
}
