import {
  addProtocol,
  type GeoJSONSource,
  type LayerSpecification,
  type Map as MapLibreMap,
  type StyleSpecification,
} from "maplibre-gl";
import { Protocol } from "pmtiles";
import {
  buildFacadePatternExpr,
  registerBuildingFacadeTextures,
} from "@/components/map/buildingTextures";
import {
  type BoundsBox,
  DEFAULT_UNMEASURED_WALL_H,
  isGeometryNearBounds,
  type RawBuildingInput,
  sculptBuildingBatch,
} from "@/components/map/buildingSculptor";
import type { Locale, MapStyleMode } from "@/types/fleet";

export const OPENFREEMAP_POSITRON_STYLE = "https://tiles.openfreemap.org/styles/positron";
export const CARTO_POSITRON_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
export const ESRI_WORLD_IMAGERY_TILES =
  "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const OVERTURE_BUILDINGS_PMTILES =
  "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-11-18.0/buildings.pmtiles";
export const AWS_TERRARIUM_TILES =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

export const SATELLITE_MAX_ZOOM = 17;
export const MAP_MIN_ZOOM = 11.5;
export const MAP_MAX_ZOOM = 17.2;

export const SATELLITE_SOURCE_ID = "cargo-satellite-imagery";
export const SATELLITE_LAYER_ID = "cargo-satellite-layer";
export const OVERTURE_BUILDINGS_SOURCE_ID = "cargo-overture-buildings";
export const SCULPTED_ROOFS_SOURCE_ID = "cargo-sculpted-real-roofs";
export const TERRAIN_SOURCE_ID = "cargo-terrain-dem";
export const HILLSHADE_LAYER_ID = "cargo-hillshade";

export const BUILDINGS_AO_LAYER_ID = "cargo-buildings-ao";
export const OVERTURE_BUILDINGS_SHADOW_LAYER_ID = "cargo-overture-buildings-shadow";
export const BUILDINGS_PLINTH_LAYER_ID = "cargo-buildings-plinth";
export const OSM_BUILDINGS_3D_LAYER_ID = "cargo-osm-buildings-3d";
export const OSM_BUILDINGS_ROOF_CAP_LAYER_ID = "cargo-osm-buildings-roof-cap";
export const BUILDINGS_3D_LAYER_ID = "cargo-buildings-3d";
export const TOWER_FACADES_LAYER_ID = "cargo-overture-tower-facades-3d";
export const OVERTURE_BUILDINGS_PARTS_LAYER_ID = "cargo-overture-building-parts-3d";
export const BUILDINGS_ROOF_CAP_LAYER_ID = "cargo-buildings-roof-cap";
export const SCULPTED_ROOFS_LAYER_ID = "cargo-sculpted-real-roofs-3d";

const ALL_3D_BUILDING_LAYERS = [
  BUILDINGS_AO_LAYER_ID,
  OVERTURE_BUILDINGS_SHADOW_LAYER_ID,
  BUILDINGS_PLINTH_LAYER_ID,
  OSM_BUILDINGS_3D_LAYER_ID,
  OSM_BUILDINGS_ROOF_CAP_LAYER_ID,
  BUILDINGS_3D_LAYER_ID,
  TOWER_FACADES_LAYER_ID,
  OVERTURE_BUILDINGS_PARTS_LAYER_ID,
  BUILDINGS_ROOF_CAP_LAYER_ID,
  SCULPTED_ROOFS_LAYER_ID,
] as const;

let pmtilesRegistered = false;

/** Registers MapLibre's global `pmtiles://` protocol handler once per client runtime. */
export function ensurePmtilesProtocol(): void {
  if (pmtilesRegistered) return;
  pmtilesRegistered = true;
  const protocol = new Protocol();
  addProtocol("pmtiles", (params, abortController) => protocol.tile(params, abortController));
}

export type CameraPreset =
  | "rider-pickup"
  | "rider-route"
  | "trip-follow"
  | "dispatch-overview"
  | "dispatch-selected"
  | "flat-2d";

export interface CameraPresetConfig {
  pitch: number;
  bearing: number;
  zoom: number;
}

export const CAMERA_PRESETS: Record<CameraPreset, CameraPresetConfig> = {
  "rider-pickup": { pitch: 56, bearing: -12, zoom: 16 },
  "rider-route": { pitch: 48, bearing: -12, zoom: 14.5 },
  "trip-follow": { pitch: 60, bearing: 0, zoom: 16.5 },
  "dispatch-overview": { pitch: 50, bearing: -17, zoom: 13.8 },
  "dispatch-selected": { pitch: 58, bearing: 0, zoom: 16.5 },
  "flat-2d": { pitch: 0, bearing: 0, zoom: 14.5 },
};

/**
 * Locates the first label symbol layer in the active MapLibre style so 3D
 * building extrusions insert cleanly beneath street & landmark labels.
 */
export function findFirstSymbolLayerId(map: MapLibreMap): string | undefined {
  const layers = map.getStyle()?.layers;
  if (!layers) return undefined;

  const textSymbol = layers.find(
    (layer) =>
      layer.type === "symbol" &&
      Boolean((layer.layout as Record<string, unknown> | undefined)?.["text-field"]),
  );
  if (textSymbol) return textSymbol.id;

  return layers.find((layer) => layer.type === "symbol")?.id;
}

interface BuildingSourceRef {
  source: string;
  sourceLayer: string;
}

function detectBuildingSource(layers: ReadonlyArray<LayerSpecification>): BuildingSourceRef | null {
  for (const layer of layers) {
    if (layer.type !== "fill") continue;
    const candidate = layer as LayerSpecification & {
      source?: string;
      "source-layer"?: string;
    };
    const sourceLayer = candidate["source-layer"];
    if (
      candidate.source &&
      candidate.source !== OVERTURE_BUILDINGS_SOURCE_ID &&
      (sourceLayer === "building" || sourceLayer === "buildings")
    ) {
      return { source: candidate.source, sourceLayer };
    }
  }
  return null;
}

/**
 * Lightweight inline MapLibre v8 style used for instant 0ms cold boot before the
 * full OpenFreeMap/Carto vector style JSON arrives over the network.
 */
export function buildInstantBootstrapStyle(
  styleMode: MapStyleMode = "satellite",
): StyleSpecification {
  const isSat = styleMode === "satellite";
  return {
    version: 8,
    name: "CarGo Instant 3D",
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      [SATELLITE_SOURCE_ID]: {
        type: "raster",
        tiles: [ESRI_WORLD_IMAGERY_TILES],
        tileSize: 256,
        maxzoom: SATELLITE_MAX_ZOOM,
        attribution: "Esri, Maxar, Earthstar Geographics",
      },
    },
    layers: [
      {
        id: "cargo-bootstrap-bg",
        type: "background",
        paint: {
          "background-color": isSat ? "#0F172A" : "#F3F0EA",
        },
      },
      {
        id: SATELLITE_LAYER_ID,
        type: "raster",
        source: SATELLITE_SOURCE_ID,
        layout: {
          visibility: isSat ? "visible" : "none",
        },
        paint: {
          "raster-opacity": 1,
          "raster-fade-duration": 80,
        },
      },
    ],
  };
}

/**
 * Injects Esri Satellite imagery directly into a cached base style before
 * constructing `MapLibreMap` so satellite tile fetches start immediately.
 */
export function injectSatelliteIntoStyle(
  style: StyleSpecification,
  styleMode: MapStyleMode = "satellite",
): StyleSpecification {
  const isSat = styleMode === "satellite";
  const nextSources = {
    ...(style.sources ?? {}),
    [SATELLITE_SOURCE_ID]: {
      type: "raster" as const,
      tiles: [ESRI_WORLD_IMAGERY_TILES],
      tileSize: 256,
      maxzoom: SATELLITE_MAX_ZOOM,
      attribution: "Esri, Maxar, Earthstar Geographics",
    },
  };
  const existingLayers = (style.layers ?? []).filter((l) => l.id !== SATELLITE_LAYER_ID);
  const satLayer: LayerSpecification = {
    id: SATELLITE_LAYER_ID,
    type: "raster",
    source: SATELLITE_SOURCE_ID,
    layout: {
      visibility: isSat ? "visible" : "none",
    },
    paint: {
      "raster-opacity": 1,
      "raster-fade-duration": 80,
    },
  };
  const firstNonBgIdx = existingLayers.findIndex((l) => l.type !== "background");
  const nextLayers =
    firstNonBgIdx === -1
      ? [...existingLayers, satLayer]
      : [
          ...existingLayers.slice(0, firstNonBgIdx),
          satLayer,
          ...existingLayers.slice(firstNonBgIdx),
        ];

  return {
    ...style,
    sources: nextSources,
    layers: nextLayers,
  };
}

/**
 * Merges downloaded vector basemap sources & layers into an already-rendered
 * instant-boot map without calling `setStyle`, keeping satellite tiles & 3D
 * fleet layers flicker-free.
 */
export function mergeVectorBasemapIntoMap(
  map: MapLibreMap,
  vectorStyle: StyleSpecification,
): boolean {
  try {
    const sources = vectorStyle.sources ?? {};
    for (const [sourceId, sourceDef] of Object.entries(sources)) {
      if (sourceId.startsWith("cargo-") || map.getSource(sourceId)) continue;
      map.addSource(sourceId, sourceDef);
    }

    const baseBeforeId = [
      BUILDINGS_AO_LAYER_ID,
      OSM_BUILDINGS_3D_LAYER_ID,
      OVERTURE_BUILDINGS_SHADOW_LAYER_ID,
      BUILDINGS_3D_LAYER_ID,
      "cargo-route-casing",
      "cargo-fleet-3d",
    ].find((id) => Boolean(map.getLayer(id)));

    const symbolBeforeId = ["cargo-env-landmarks", "cargo-env-landmarks-labels"].find((id) =>
      Boolean(map.getLayer(id)),
    );

    for (const layer of vectorStyle.layers ?? []) {
      if (
        layer.id.startsWith("cargo-") ||
        layer.type === "background" ||
        layer.type === "fill-extrusion" ||
        map.getLayer(layer.id)
      ) {
        continue;
      }

      if (layer.type === "symbol") {
        const layout = (layer.layout ?? {}) as Record<string, unknown>;
        // Skip sprite icon shields when operating without external sprite sheet
        if (!layout["text-field"] || layout["icon-image"]) continue;
        try {
          map.addLayer(layer, symbolBeforeId);
        } catch {
          // Ignore incompatible symbol layer definitions
        }
        continue;
      }

      try {
        map.addLayer(layer, baseBeforeId);
      } catch {
        // Ignore incompatible basemap layer definitions
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Mounts real OSM 3D extrusions (from z12+) AND Overture Maps z14 `building` /
 * `building_part` extrusions with ground ambient-occlusion shadow and solid sunlit
 * architectural facades. (Note: never wrap `["get", ...]` in `["to-number", ...]`
 * inside `coalesce`, because MapLibre converts `null` to `0` and flattens heights!)
 */
export function apply3dBuildingsLayer(
  map: MapLibreMap,
  visible = true,
  options?: { includeOverture?: boolean },
): void {
  const includeOverture = options?.includeOverture ?? true;
  try {
    ensurePmtilesProtocol();
    registerBuildingFacadeTextures(map);

    const beforeId = findFirstSymbolLayerId(map);
    const styleLayers = map.getStyle()?.layers;

    const osmHeightScalar = [
      "coalesce",
      ["get", "render_height"],
      ["get", "height"],
      ["case", ["has", "num_floors"], ["*", ["get", "num_floors"], 3.6], DEFAULT_UNMEASURED_WALL_H],
    ] as unknown as number;

    const overtureHeightScalar = [
      "coalesce",
      ["get", "height"],
      ["case", ["has", "num_floors"], ["*", ["get", "num_floors"], 3.6], DEFAULT_UNMEASURED_WALL_H],
    ] as unknown as number;

    const overtureFacadePatternExpr = buildFacadePatternExpr(overtureHeightScalar);

    const makeArchitecturalColorExpr = (heightExpr: unknown) => {
      const categoryExpr = [
        "coalesce",
        ["get", "class"],
        ["get", "subtype"],
        ["get", "building"],
        "",
      ];

      return [
        "coalesce",
        ["get", "facade_color"],
        [
          "case",
          [
            "in",
            categoryExpr,
            [
              "literal",
              ["university", "college", "school", "hospital", "clinic", "civic", "public", "government", "embassy"],
            ],
          ],
          "#EFE7D6",
          [
            "in",
            categoryExpr,
            ["literal", ["office", "hotel", "commercial_tower", "skyscraper", "bank"]],
          ],
          "#6082A3",
          [
            "in",
            categoryExpr,
            ["literal", ["commercial", "retail", "mall", "supermarket"]],
          ],
          "#DFC29E",
          [
            "in",
            categoryExpr,
            ["literal", ["apartments", "apartment", "condominium", "dormitory"]],
          ],
          "#E6CEAC",
          [
            "in",
            categoryExpr,
            ["literal", ["warehouse", "industrial"]],
          ],
          "#B7C0CB",
          [
            "interpolate",
            ["linear"],
            heightExpr,
            0,
            "#F3E7D3",
            9,
            "#E7CDAE",
            16,
            "#C9D6E3",
            26,
            "#6A8CAF",
            48,
            "#47688A",
          ],
        ],
      ] as unknown as string;
    };

    const makeRoofCapColorExpr = (heightExpr: unknown) => {
      const categoryExpr = [
        "coalesce",
        ["get", "class"],
        ["get", "subtype"],
        ["get", "building"],
        "",
      ];

      return [
        "coalesce",
        ["get", "roof_color"],
        ["get", "roof:colour"],
        [
          "case",
          [">=", heightExpr, 22],
          "#CBD5E1",
          [">=", heightExpr, 11],
          "#EAE2D3",
          [
            "in",
            categoryExpr,
            ["literal", ["commercial", "retail", "mall", "warehouse", "industrial"]],
          ],
          "#5B748F",
          [
            "in",
            categoryExpr,
            ["literal", ["apartments", "dormitory", "school", "clinic"]],
          ],
          "#4A725E",
          "#A95240",
        ],
      ] as unknown as string;
    };

    // 1. Wide-radius colored OSM 3D buildings (minzoom 11.2 covers full city horizon)
    if (styleLayers) {
      const osmRef = detectBuildingSource(styleLayers);
      if (osmRef) {
        if (!map.getLayer(BUILDINGS_AO_LAYER_ID)) {
          map.addLayer(
            {
              id: BUILDINGS_AO_LAYER_ID,
              type: "fill",
              source: osmRef.source,
              "source-layer": osmRef.sourceLayer,
              minzoom: 11.4,
              layout: { visibility: visible ? "visible" : "none" },
              paint: {
                "fill-color": "#020617",
                "fill-opacity": 0.34,
                "fill-translate": [5.5, -4],
                "fill-translate-anchor": "viewport",
              },
            },
            beforeId,
          );
        }

        if (!map.getLayer(OSM_BUILDINGS_3D_LAYER_ID)) {
          map.addLayer(
            {
              id: OSM_BUILDINGS_3D_LAYER_ID,
              type: "fill-extrusion",
              source: osmRef.source,
              "source-layer": osmRef.sourceLayer,
              minzoom: 11.2,
              layout: {
                visibility: visible ? "visible" : "none",
                "fill-extrusion-rounded-corner-distance": 0.35,
              },
              paint: {
                "fill-extrusion-color": makeArchitecturalColorExpr(osmHeightScalar),
                "fill-extrusion-height": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11.2,
                  0,
                  12.4,
                  ["max", 2.2, ["-", osmHeightScalar, 0.35]],
                ],
                "fill-extrusion-base": [
                  "coalesce",
                  ["get", "render_min_height"],
                  ["get", "min_height"],
                  0,
                ],
                "fill-extrusion-opacity": 0.96,
                "fill-extrusion-vertical-gradient": true,
              },
            },
            beforeId,
          );
        }

        if (!map.getLayer(OSM_BUILDINGS_ROOF_CAP_LAYER_ID)) {
          map.addLayer(
            {
              id: OSM_BUILDINGS_ROOF_CAP_LAYER_ID,
              type: "fill-extrusion",
              source: osmRef.source,
              "source-layer": osmRef.sourceLayer,
              minzoom: 15.2,
              layout: {
                visibility: visible ? "visible" : "none",
                "fill-extrusion-rounded-corner-distance": 0.35,
              },
              paint: {
                "fill-extrusion-color": makeRoofCapColorExpr(osmHeightScalar),
                "fill-extrusion-base": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  15.2,
                  0,
                  15.5,
                  ["max", 0, ["-", osmHeightScalar, 0.35]],
                ],
                "fill-extrusion-height": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  15.2,
                  0,
                  15.5,
                  osmHeightScalar,
                ],
                "fill-extrusion-opacity": 0.98,
                "fill-extrusion-vertical-gradient": false,
              },
            },
            beforeId,
          );
        }
      }
    }

    // 2. Overture z14 building & building_part footprints (staggered on cold boot for instant first paint)
    if (includeOverture) {
      const overtureBeforeId = map.getLayer(SCULPTED_ROOFS_LAYER_ID)
        ? SCULPTED_ROOFS_LAYER_ID
        : beforeId;

      if (!map.getSource(OVERTURE_BUILDINGS_SOURCE_ID)) {
        map.addSource(OVERTURE_BUILDINGS_SOURCE_ID, {
          type: "vector",
          url: `pmtiles://${OVERTURE_BUILDINGS_PMTILES}`,
          minzoom: 14,
          maxzoom: 14,
          attribution: "Overture Maps Foundation",
        });
      }

    const overtureWallHeightExpr = [
      "interpolate",
      ["linear"],
      ["zoom"],
      13.6,
      0,
      14.2,
      ["max", 1.8, ["-", overtureHeightScalar, 0.35]],
    ] as unknown as number;

    const overtureHeightExpr = [
      "interpolate",
      ["linear"],
      ["zoom"],
      13.6,
      0,
      14.2,
      overtureHeightScalar,
    ] as unknown as number;

    const overtureBaseExpr = ["coalesce", ["get", "min_height"], 0] as unknown as number;

    if (!map.getLayer(OVERTURE_BUILDINGS_SHADOW_LAYER_ID)) {
      map.addLayer(
        {
          id: OVERTURE_BUILDINGS_SHADOW_LAYER_ID,
          type: "fill",
          source: OVERTURE_BUILDINGS_SOURCE_ID,
          "source-layer": "building",
          minzoom: 13.6,
          layout: { visibility: visible ? "visible" : "none" },
          paint: {
            "fill-color": "#020617",
            "fill-opacity": 0.36,
            "fill-translate": [6, -4.5],
            "fill-translate-anchor": "viewport",
          },
        },
        overtureBeforeId ?? beforeId,
      );
    }

    if (!map.getLayer(BUILDINGS_PLINTH_LAYER_ID)) {
      map.addLayer(
        {
          id: BUILDINGS_PLINTH_LAYER_ID,
          type: "fill-extrusion",
          source: OVERTURE_BUILDINGS_SOURCE_ID,
          "source-layer": "building",
          minzoom: 15.0,
          filter: [
            "all",
            ["!=", ["get", "has_parts"], true],
            ["==", ["coalesce", ["get", "min_height"], 0], 0],
          ],
          layout: {
            visibility: visible ? "visible" : "none",
            "fill-extrusion-rounded-corner-distance": 0.35,
          },
          paint: {
            "fill-extrusion-color": "#C7BCAF",
            "fill-extrusion-base": 0,
            "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 15.0, 0, 15.4, 1.45],
            "fill-extrusion-opacity": 0.98,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        overtureBeforeId ?? beforeId,
      );
    }

    if (!map.getLayer(BUILDINGS_3D_LAYER_ID)) {
      map.addLayer(
        {
          id: BUILDINGS_3D_LAYER_ID,
          type: "fill-extrusion",
          source: OVERTURE_BUILDINGS_SOURCE_ID,
          "source-layer": "building",
          minzoom: 13.6,
          filter: ["!=", ["get", "has_parts"], true],
          layout: {
            visibility: visible ? "visible" : "none",
            "fill-extrusion-rounded-corner-distance": 0.35,
          },
          paint: {
            "fill-extrusion-color": makeArchitecturalColorExpr(overtureHeightScalar),
            "fill-extrusion-height": overtureWallHeightExpr,
            "fill-extrusion-base": overtureBaseExpr,
            "fill-extrusion-opacity": 0.96,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        overtureBeforeId ?? beforeId,
      );
    }

    if (!map.getLayer(TOWER_FACADES_LAYER_ID)) {
      map.addLayer(
        {
          id: TOWER_FACADES_LAYER_ID,
          type: "fill-extrusion",
          source: OVERTURE_BUILDINGS_SOURCE_ID,
          "source-layer": "building",
          minzoom: 14.5,
          filter: [
            "all",
            ["!=", ["get", "has_parts"], true],
            [">=", overtureHeightScalar, 14],
          ],
          layout: {
            visibility: visible ? "visible" : "none",
            "fill-extrusion-rounded-corner-distance": 0.35,
          },
          paint: {
            "fill-extrusion-color": makeArchitecturalColorExpr(overtureHeightScalar),
            "fill-extrusion-pattern": overtureFacadePatternExpr as unknown as string,
            "fill-extrusion-height": overtureWallHeightExpr,
            "fill-extrusion-base": overtureBaseExpr,
            "fill-extrusion-opacity": 0.98,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        overtureBeforeId ?? beforeId,
      );
    }

    if (!map.getLayer(OVERTURE_BUILDINGS_PARTS_LAYER_ID)) {
      map.addLayer(
        {
          id: OVERTURE_BUILDINGS_PARTS_LAYER_ID,
          type: "fill-extrusion",
          source: OVERTURE_BUILDINGS_SOURCE_ID,
          "source-layer": "building_part",
          minzoom: 14.0,
          layout: {
            visibility: visible ? "visible" : "none",
            "fill-extrusion-rounded-corner-distance": 0.35,
          },
          paint: {
            "fill-extrusion-color": makeArchitecturalColorExpr(overtureHeightScalar),
            "fill-extrusion-pattern": overtureFacadePatternExpr as unknown as string,
            "fill-extrusion-height": overtureHeightExpr,
            "fill-extrusion-base": overtureBaseExpr,
            "fill-extrusion-opacity": 0.98,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        overtureBeforeId ?? beforeId,
      );
    }

    if (!map.getLayer(BUILDINGS_ROOF_CAP_LAYER_ID)) {
      map.addLayer(
        {
          id: BUILDINGS_ROOF_CAP_LAYER_ID,
          type: "fill-extrusion",
          source: OVERTURE_BUILDINGS_SOURCE_ID,
          "source-layer": "building",
          minzoom: 14.5,
          filter: [
            "all",
            ["!=", ["get", "has_parts"], true],
            [">=", overtureHeightScalar, 14],
          ],
          layout: {
            visibility: visible ? "visible" : "none",
            "fill-extrusion-rounded-corner-distance": 0.35,
          },
          paint: {
            "fill-extrusion-color": makeRoofCapColorExpr(overtureHeightScalar),
            "fill-extrusion-base": [
              "interpolate",
              ["linear"],
              ["zoom"],
              14.5,
              0,
              14.8,
              ["max", 0, ["-", overtureHeightScalar, 0.35]],
            ],
            "fill-extrusion-height": [
              "interpolate",
              ["linear"],
              ["zoom"],
              14.5,
              0,
              14.8,
              overtureHeightScalar,
            ],
            "fill-extrusion-opacity": 0.98,
            "fill-extrusion-vertical-gradient": false,
          },
        },
        overtureBeforeId ?? beforeId,
      );
    }
    }

    // 3. Sculpted real-building eaves, hipped roofs, cornices, hollow parapets & penthouses
    if (!map.getSource(SCULPTED_ROOFS_SOURCE_ID)) {
      map.addSource(SCULPTED_ROOFS_SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
    }

    if (!map.getLayer(SCULPTED_ROOFS_LAYER_ID)) {
      map.addLayer(
        {
          id: SCULPTED_ROOFS_LAYER_ID,
          type: "fill-extrusion",
          source: SCULPTED_ROOFS_SOURCE_ID,
          minzoom: 13.5,
          layout: { visibility: visible ? "visible" : "none" },
          paint: {
            "fill-extrusion-color": ["get", "color"],
            "fill-extrusion-base": ["get", "base"],
            "fill-extrusion-height": ["get", "height"],
            "fill-extrusion-opacity": 0.99,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        beforeId,
      );
    }

    setBuildingsVisibility(map, visible);
  } catch {
    // Graceful fallback if style/PMTiles source rejects initialization
  }
}

const lastSculptSignature = new WeakMap<MapLibreMap, string>();

/**
 * Returns true only for real building vector tile sources (Overture or OSM basemap
 * building source), ignoring fleet GeoJSON updates so sculpting never loops.
 */
export function isBuildingTileSource(map: MapLibreMap, sourceId?: string): boolean {
  if (!sourceId) return false;
  if (sourceId === OVERTURE_BUILDINGS_SOURCE_ID) return true;
  const styleLayers = map.getStyle()?.layers;
  const osmRef = styleLayers ? detectBuildingSource(styleLayers) : null;
  return Boolean(osmRef && osmRef.source === sourceId);
}

/**
 * Queries real loaded Overture & OSM building polygons inside the visible viewport
 * and updates the sculpted 3D architectural roof, cornice, parapet & penthouse layer.
 */
export function refreshSculptedRealBuildings(map: MapLibreMap, enabled = true): void {
  try {
    const source = map.getSource(SCULPTED_ROOFS_SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;

    const zoom = map.getZoom();
    if (!enabled || zoom < 13.6) {
      if (!enabled && lastSculptSignature.get(map) !== "off") {
        lastSculptSignature.set(map, "off");
        source.setData({ type: "FeatureCollection", features: [] });
      }
      return;
    }

    const mapBounds = map.getBounds();
    const bounds: BoundsBox = {
      west: mapBounds.getWest(),
      south: mapBounds.getSouth(),
      east: mapBounds.getEast(),
      north: mapBounds.getNorth(),
    };

    const rawInputs: RawBuildingInput[] = [];
    let overtureCount = 0;

    if (map.getSource(OVERTURE_BUILDINGS_SOURCE_ID)) {
      const overtureFeatures = map.querySourceFeatures(OVERTURE_BUILDINGS_SOURCE_ID, {
        sourceLayer: "building",
        filter: ["!=", ["get", "has_parts"], true],
      });
      for (const f of overtureFeatures) {
        if (!f.geometry || !isGeometryNearBounds(f.geometry, bounds)) continue;
        overtureCount++;
        rawInputs.push({
          id: f.id,
          geometry: f.geometry,
          properties: (f.properties ?? {}) as Record<string, unknown>,
          sourceHint: "overture",
        });
      }
    }

    if (overtureCount < 24) {
      const styleLayers = map.getStyle()?.layers;
      const osmRef = styleLayers ? detectBuildingSource(styleLayers) : null;
      if (osmRef && map.getSource(osmRef.source)) {
        const osmFeatures = map.querySourceFeatures(osmRef.source, {
          sourceLayer: osmRef.sourceLayer,
        });
        for (const f of osmFeatures) {
          if (!f.geometry || !isGeometryNearBounds(f.geometry, bounds)) continue;
          rawInputs.push({
            id: f.id,
            geometry: f.geometry,
            properties: (f.properties ?? {}) as Record<string, unknown>,
            sourceHint: "osm",
          });
        }
      }
    }

    const center = map.getCenter();
    const sig = `${Math.round(center.lng * 2500)}:${Math.round(center.lat * 2500)}:${Math.round(zoom * 4)}:${rawInputs.length}:1`;
    if (lastSculptSignature.get(map) === sig) return;
    lastSculptSignature.set(map, sig);

    const sculpted = sculptBuildingBatch(rawInputs, [center.lng, center.lat], bounds);
    source.setData(sculpted);
  } catch {
    // Source queries can fail transiently during style swaps
  }
}

export function setBuildingsVisibility(map: MapLibreMap, visible: boolean): void {
  const vis = visible ? "visible" : "none";
  for (const id of ALL_3D_BUILDING_LAYERS) {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, "visibility", vis);
    }
  }
}

/**
 * Enables or disables real elevation relief using AWS Terrarium DEM tiles +
 * subtle directional hillshade. Fails silently when offline or in Lite mode.
 */
export function applyTerrainAndHillshade(map: MapLibreMap, enabled: boolean): void {
  try {
    if (!enabled) {
      map.setTerrain(null);
      if (map.getLayer(HILLSHADE_LAYER_ID)) {
        map.setLayoutProperty(HILLSHADE_LAYER_ID, "visibility", "none");
      }
      return;
    }

    if (!map.getSource(TERRAIN_SOURCE_ID)) {
      map.addSource(TERRAIN_SOURCE_ID, {
        type: "raster-dem",
        tiles: [AWS_TERRARIUM_TILES],
        encoding: "terrarium",
        tileSize: 256,
        maxzoom: 15,
      });
    }

    if (!map.getLayer(HILLSHADE_LAYER_ID)) {
      const beforeId = map.getLayer(BUILDINGS_AO_LAYER_ID)
        ? BUILDINGS_AO_LAYER_ID
        : map.getLayer(BUILDINGS_3D_LAYER_ID)
          ? BUILDINGS_3D_LAYER_ID
          : findFirstSymbolLayerId(map);

      map.addLayer(
        {
          id: HILLSHADE_LAYER_ID,
          type: "hillshade",
          source: TERRAIN_SOURCE_ID,
          layout: { visibility: "visible" },
          paint: {
            "hillshade-shadow-color": "#1E293B",
            "hillshade-highlight-color": "#FFFBEB",
            "hillshade-accent-color": "#64748B",
            "hillshade-exaggeration": 0.26,
          },
        },
        beforeId,
      );
    } else {
      map.setLayoutProperty(HILLSHADE_LAYER_ID, "visibility", "visible");
    }

    map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: 1.35 });
  } catch {
    // Silent fallback when DEM source is unavailable or WebGL context rejects terrain
  }
}

/**
 * Viewport-anchored warm golden-hour sunlight + bright atmospheric highland horizon
 * so every 3D building face and distant skyline renders with crisp realistic depth.
 */
export function applyFlatSkyAndLight(
  map: MapLibreMap,
  is3d: boolean,
  styleMode: MapStyleMode = "satellite",
): void {
  try {
    if (styleMode === "vector") {
      map.setSky({
        "sky-color": "#93C5FD",
        "horizon-color": "#F5F2EC",
        "fog-color": "#EFECE5",
        "sky-horizon-blend": 0.42,
        "horizon-fog-blend": 0.38,
        "atmosphere-blend": 0.5,
      });
    } else {
      map.setSky({
        "sky-color": "#5DA9E9",
        "horizon-color": "#D7E8F7",
        "fog-color": "#D8E4EE",
        "sky-horizon-blend": 0.45,
        "horizon-fog-blend": 0.4,
        "atmosphere-blend": 0.55,
      });
    }

    map.setLight({
      anchor: "viewport",
      intensity: is3d ? 0.72 : 0.22,
      color: "#FFF6E5",
      position: [1.55, 205, 42],
    });
  } catch {
    // Ignore on styles or contexts that do not support sky/light mutations
  }
}

/**
 * Styles the existing MapLibre basemap into either:
 * - `"satellite"` (DEFAULT): High-resolution Esri World Imagery hybrid 3D view.
 * - `"vector"`: Clean sculpted 3D architectural basemap.
 */
export function applyBasemapTheme(map: MapLibreMap, styleMode: MapStyleMode = "satellite"): void {
  const layers = map.getStyle()?.layers;
  if (!layers) return;

  if (!map.getSource(SATELLITE_SOURCE_ID)) {
    map.addSource(SATELLITE_SOURCE_ID, {
      type: "raster",
      tiles: [ESRI_WORLD_IMAGERY_TILES],
      tileSize: 256,
      maxzoom: SATELLITE_MAX_ZOOM,
      attribution: "Esri, Maxar, Earthstar Geographics",
    });
  }

  const isSat = styleMode === "satellite";

  if (!map.getLayer(SATELLITE_LAYER_ID)) {
    const firstNonBgLayer = layers.find((layer) => layer.type !== "background")?.id;
    map.addLayer(
      {
        id: SATELLITE_LAYER_ID,
        type: "raster",
        source: SATELLITE_SOURCE_ID,
        layout: {
          visibility: isSat ? "visible" : "none",
        },
        paint: {
          "raster-opacity": 1,
          "raster-fade-duration": 150,
        },
      },
      firstNonBgLayer,
    );
  } else {
    map.setLayoutProperty(SATELLITE_LAYER_ID, "visibility", isSat ? "visible" : "none");
  }

  for (const layer of layers) {
    if (layer.id.startsWith("cargo-")) continue;

    try {
      if (layer.type === "background") {
        map.setPaintProperty(layer.id, "background-color", isSat ? "#0F172A" : "#F3F0EA");
        continue;
      }

      if (layer.type === "fill-extrusion") {
        map.setLayoutProperty(layer.id, "visibility", "none");
        continue;
      }

      if (layer.type === "fill") {
        if (isSat) {
          map.setLayoutProperty(layer.id, "visibility", "none");
          continue;
        }

        map.setLayoutProperty(layer.id, "visibility", "visible");
        const srcLayer = String((layer as { "source-layer"?: string })["source-layer"] ?? "");
        const ident = `${layer.id} ${srcLayer}`;

        if (/water|ocean|lake|reservoir|riverbank/i.test(ident)) {
          map.setPaintProperty(layer.id, "fill-color", "#A6D4F2");
          map.setPaintProperty(layer.id, "fill-opacity", 1);
        } else if (/park|grass|wood|forest|green|meadow|cemetery|pitch|stadium|garden/i.test(ident)) {
          map.setPaintProperty(layer.id, "fill-color", "#DCEBD5");
          map.setPaintProperty(layer.id, "fill-opacity", 0.9);
        } else if (/hospital|university|college|school/i.test(ident)) {
          map.setPaintProperty(layer.id, "fill-color", "#ECE6DA");
          map.setPaintProperty(layer.id, "fill-opacity", 0.85);
        } else if (/building/i.test(ident)) {
          map.setPaintProperty(layer.id, "fill-color", "#E5DFD4");
          map.setPaintProperty(layer.id, "fill-opacity", 0.65);
        } else {
          map.setPaintProperty(layer.id, "fill-color", "#EBE7DF");
          map.setPaintProperty(layer.id, "fill-opacity", 0.6);
        }
        continue;
      }

      if (layer.type === "line") {
        if (/boundary|admin|ferry|aeroway/i.test(layer.id)) {
          map.setLayoutProperty(layer.id, "visibility", "none");
          continue;
        }
        if (/rail|footway|path|track|service|building/i.test(layer.id)) {
          map.setLayoutProperty(layer.id, "visibility", isSat ? "none" : "visible");
          if (!isSat) {
            map.setPaintProperty(layer.id, "line-color", "#DFDAD0");
            map.setPaintProperty(layer.id, "line-opacity", 0.5);
          }
          continue;
        }

        map.setLayoutProperty(layer.id, "visibility", "visible");

        if (/waterway|river|stream|canal/i.test(layer.id)) {
          map.setPaintProperty(layer.id, "line-color", isSat ? "#38BDF8" : "#6CBCEB");
          map.setPaintProperty(layer.id, "line-opacity", isSat ? 0.62 : 0.9);
          continue;
        }

        if (/highway|motorway|trunk|primary/i.test(layer.id)) {
          if (/casing/i.test(layer.id)) {
            map.setPaintProperty(layer.id, "line-color", isSat ? "#09090B" : "#D97706");
            map.setPaintProperty(layer.id, "line-opacity", isSat ? 0.42 : 0.45);
          } else {
            map.setPaintProperty(layer.id, "line-color", isSat ? "#FACC15" : "#FDE68A");
            map.setPaintProperty(layer.id, "line-opacity", isSat ? 0.56 : 0.96);
          }
          continue;
        }

        if (/casing/i.test(layer.id)) {
          map.setPaintProperty(layer.id, "line-color", isSat ? "#09090B" : "#CCC6BA");
          map.setPaintProperty(layer.id, "line-opacity", isSat ? 0.22 : 0.65);
        } else {
          map.setPaintProperty(layer.id, "line-color", "#FFFFFF");
          map.setPaintProperty(layer.id, "line-opacity", isSat ? 0.3 : 0.9);
        }
        continue;
      }

      if (layer.type === "symbol") {
        const layout = layer.layout as Record<string, unknown> | undefined;
        if (layout && "text-field" in layout) {
          map.setPaintProperty(layer.id, "text-color", isSat ? "#FFFFFF" : "#1F2937");
          map.setPaintProperty(layer.id, "text-halo-color", isSat ? "#09090B" : "#FFFFFF");
          map.setPaintProperty(layer.id, "text-halo-width", isSat ? 1.8 : 2.0);
          map.setPaintProperty(layer.id, "text-halo-blur", 0.45);
        }
      }
    } catch {
      // Ignore individual layers whose style spec disallows a given property
    }
  }
}

/** Backwards-compatible alias for satellite hybrid styling. */
export function applySatelliteHybridTheme(map: MapLibreMap): void {
  applyBasemapTheme(map, "satellite");
}

export function applyCameraMode(
  map: MapLibreMap,
  is3d: boolean,
  targetPitch: number,
  targetBearing: number,
): void {
  map.easeTo({
    pitch: is3d ? targetPitch : 0,
    bearing: is3d ? targetBearing : 0,
    duration: 450,
  });
}

const CARTO_GLYPH_RE =
  /^(https:\/\/tiles\.basemaps\.cartocdn\.com\/.+\/fonts\/)([^/]+)\/(\d+-\d+\.pbf)(.*)$/i;

export function rewriteCartoGlyphUrl(url: string): string {
  const match = CARTO_GLYPH_RE.exec(url);
  if (!match) return url;
  const [, prefix, fontSegment, rangeFile, suffix] = match;
  if (!prefix || !rangeFile) return url;
  if (rangeFile === "0-255.pbf" || fontSegment === "Noto%20Sans%20Regular") {
    return url;
  }
  return `${prefix}Noto%20Sans%20Regular/${rangeFile}${suffix ?? ""}`;
}

export function applyMapLanguage(map: MapLibreMap, locale: Locale): void {
  const layers = map.getStyle()?.layers;
  if (!layers) return;

  const textExpr: [
    "coalesce",
    ["get", string],
    ["get", string],
    ["get", string],
    ["get", string],
  ] =
    locale === "am"
      ? [
          "coalesce",
          ["get", "name:am"],
          ["get", "name:nonlatin"],
          ["get", "name"],
          ["get", "name:en"],
        ]
      : [
          "coalesce",
          ["get", "name:en"],
          ["get", "name_en"],
          ["get", "name:latin"],
          ["get", "name"],
        ];

  for (const layer of layers) {
    if (layer.type !== "symbol") continue;
    if (
      layer.id.startsWith("cargo-") ||
      layer.id.includes("housenumber") ||
      layer.id.includes("shield") ||
      layer.id.includes("ref")
    ) {
      continue;
    }
    const layout = layer.layout as Record<string, unknown> | undefined;
    if (!layout || !("text-field" in layout)) continue;

    try {
      map.setLayoutProperty(layer.id, "text-field", textExpr);
    } catch {
      // Ignore layers whose vector schema rejects custom text-field expressions
    }
  }
}
