import {
  CARTO_POSITRON_STYLE,
  ESRI_WORLD_IMAGERY_TILES,
  OPENFREEMAP_POSITRON_STYLE,
} from "@/components/map/map3d";
import type { LngLat } from "@/types/fleet";

export const TILE_CACHE_NAME = "cargo-map-tiles-v1";

const warmedGridKeys = new Set<string>();
let swRegistered = false;

/**
 * Converts geographic `[lng, lat]` WGS84 coordinates into Slippy Map tile `{x, y}`
 * indices at the given integer `zoom`.
 */
export function lngLatToTileXY(coords: LngLat, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, coords[1]));
  const latRad = (clampedLat * Math.PI) / 180;
  const rawX = Math.floor(((coords[0] + 180) / 360) * n);
  const rawY = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return {
    x: ((rawX % n) + n) % n,
    y: Math.max(0, Math.min(n - 1, rawY)),
  };
}

/**
 * Generates the 3x3 Esri World Imagery satellite tile URLs at zoom 13, 14 and 15 (27 tiles)
 * surrounding `coords` plus the vector style JSON endpoints for offline PWA pre-warming.
 */
export function buildNearbyAreaTileUrls(
  coords: LngLat,
  zooms: ReadonlyArray<number> = [13, 14, 15],
): string[] {
  const urls: string[] = [OPENFREEMAP_POSITRON_STYLE, CARTO_POSITRON_STYLE];

  for (const z of zooms) {
    const center = lngLatToTileXY(coords, z);
    const n = Math.pow(2, z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const x = ((center.x + dx) % n + n) % n;
        const y = Math.max(0, Math.min(n - 1, center.y + dy));
        urls.push(
          ESRI_WORLD_IMAGERY_TILES.replace("{z}", String(z))
            .replace("{y}", String(y))
            .replace("{x}", String(x)),
        );
      }
    }
  }

  return urls;
}

/** Registers the CarGo Service Worker (`/sw.js`) once on client startup. */
export function registerCargoServiceWorker(): void {
  if (typeof window === "undefined" || swRegistered) return;
  if (!("serviceWorker" in navigator)) return;
  swRegistered = true;

  void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
    swRegistered = false;
  });
}

const preloadedViewportKeys = new Set<string>();

/**
 * Immediately warms the center 2x2 Esri satellite imagery tiles around `coords`
 * without blocking or waiting for a background timer, accelerating cold first paint.
 */
export function preloadViewportSatelliteTiles(coords: LngLat, zoom = 15): void {
  if (typeof window === "undefined") return;
  const center = lngLatToTileXY(coords, zoom);
  const key = `${zoom}:${center.x}:${center.y}`;
  if (preloadedViewportKeys.has(key)) return;
  preloadedViewportKeys.add(key);

  const n = Math.pow(2, zoom);
  for (let dx = 0; dx <= 1; dx++) {
    for (let dy = 0; dy <= 1; dy++) {
      const x = ((center.x + dx) % n + n) % n;
      const y = Math.max(0, Math.min(n - 1, center.y + dy));
      const url = ESRI_WORLD_IMAGERY_TILES.replace("{z}", String(zoom))
        .replace("{y}", String(y))
        .replace("{x}", String(x));
      void fetch(url, { mode: "cors" }).catch(() => undefined);
    }
  }
}

/**
 * Pre-warms nearby satellite imagery and map styles into the PWA CacheStorage
 * and notifies the active Service Worker in background idle time.
 */
export function warmNearbyMapArea(coords: LngLat): void {
  if (typeof window === "undefined") return;

  const gridKey = `${Math.round(coords[0] * 220)}:${Math.round(coords[1] * 220)}`;
  if (warmedGridKeys.has(gridKey)) return;
  warmedGridKeys.add(gridKey);

  const urls = buildNearbyAreaTileUrls(coords);

  // Stagger background tile pre-warming so active viewport map tiles load first
  window.setTimeout(() => {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "WARM_URLS", urls });
    }

    if ("caches" in window) {
      void window.caches
        .open(TILE_CACHE_NAME)
        .then(async (cache) => {
          for (const url of urls) {
            try {
              const hit = await cache.match(url);
              if (hit) continue;
              const res = await fetch(url, { mode: "cors" });
              if (res.status === 200 || res.type === "opaque") {
                await cache.put(url, res);
              }
            } catch {
              // Ignore offline/network errors during background pre-warming
            }
          }
        })
        .catch(() => undefined);
    }
  }, 1500);
}
