import { describe, expect, it } from "vitest";
import {
  buildHollowWallPolygon,
  DEFAULT_UNMEASURED_WALL_H,
  isGeometryNearBounds,
  pointInRing,
  polygonSignedAreaAndCentroid,
  sculptBuildingBatch,
  sculptRealBuildingFeature,
  SCULPTOR_BOUNDS_PAD_DEG,
  type RawBuildingInput,
} from "@/components/map/buildingSculptor";
import {
  buildFacadePatternExpr,
  FACADE_APARTMENTS_ID,
  FACADE_CIVIC_ID,
  FACADE_COMMERCIAL_ID,
  FACADE_GLASS_ID,
  FACADE_RESIDENTIAL_ID,
} from "@/components/map/buildingTextures";
import { buildCity3dSceneGeoJson } from "@/components/map/mapTrees";

// Rectangular real building ~22m x 16m centered near Addis Ababa
const RECT_RING: [number, number][] = [
  [38.7500, 9.0300],
  [38.7502, 9.0300],
  [38.7502, 9.03015],
  [38.7500, 9.03015],
  [38.7500, 9.0300],
];

// Large rectangular commercial footprint ~50m x 40m (~2000 m^2)
const LARGE_RECT_RING: [number, number][] = [
  [38.7600, 9.0400],
  [38.76045, 9.0400],
  [38.76045, 9.04036],
  [38.7600, 9.04036],
  [38.7600, 9.0400],
];

// Concave C/U courtyard polygon whose centroid sits outside the solid arms
const CONCAVE_U_RING: [number, number][] = [
  [38.7520, 9.0320],
  [38.7524, 9.0320],
  [38.7524, 9.0324],
  [38.75232, 9.0324],
  [38.75232, 9.03208],
  [38.75208, 9.03208],
  [38.75208, 9.0324],
  [38.7520, 9.0324],
  [38.7520, 9.0320],
];

describe("real-footprint 3D architectural sculptor & facade textures", () => {
  it("sculpts an overhanging eave and 3-tier hipped roof onto low-rise real buildings", () => {
    const raw: RawBuildingInput = {
      geometry: { type: "Polygon", coordinates: [RECT_RING] },
      properties: { height: 7.5, roof_color: "#9E4B3B" },
      sourceHint: "overture",
    };

    const parts = sculptRealBuildingFeature(raw);
    expect(parts.length).toBe(4);
    expect(parts[0]?.properties.kind).toBe("low-eave");
    expect(parts[1]?.properties.kind).toBe("hipped-tier-1");
    expect(parts[2]?.properties.kind).toBe("hipped-tier-2");
    expect(parts[3]?.properties.kind).toBe("hipped-tier-3");
    expect(parts[3]?.properties.color).toBe("#9E4B3B");
    expect(parts[3]?.properties.height).toBeGreaterThan(7.5);
  });

  it("sculpts floor cornices, hollow perimeter parapet, and penthouse on mid-rise buildings", () => {
    const raw: RawBuildingInput = {
      geometry: { type: "Polygon", coordinates: [RECT_RING] },
      properties: { height: 15.5, class: "commercial" },
      sourceHint: "overture",
    };

    const parts = sculptRealBuildingFeature(raw);
    const kinds = parts.map((f) => f.properties.kind);
    expect(kinds).toContain("floor-cornice");
    expect(kinds).toContain("roof-terrace-deck");
    expect(kinds).toContain("mid-parapet");
    expect(kinds).toContain("mid-penthouse");

    const parapet = parts.find((f) => f.properties.kind === "mid-parapet");
    const outer = parapet?.geometry.coordinates[0];
    const inner = parapet?.geometry.coordinates[1];
    expect(outer).toBeDefined();
    expect(inner).toBeDefined();
    const outerMetrics = polygonSignedAreaAndCentroid(outer!);
    const innerMetrics = polygonSignedAreaAndCentroid(inner!);
    expect(outerMetrics.isCCW).toBe(true);
    expect(innerMetrics.isCCW).toBe(false);
    expect(parapet?.properties.base).toBeCloseTo(15.5, 1);
    expect(parapet?.properties.height).toBeGreaterThan(16.2);
  });

  it("sculpts podium ledges, stepped glass crown, hollow crown parapet, and core on high-rises", () => {
    const raw: RawBuildingInput = {
      geometry: { type: "Polygon", coordinates: [RECT_RING] },
      properties: { height: 32, class: "office" },
      sourceHint: "overture",
    };

    const parts = sculptRealBuildingFeature(raw);
    const kinds = parts.map((f) => f.properties.kind);
    expect(kinds).toContain("tower-ledge");
    expect(kinds).toContain("tower-glass-crown");
    expect(kinds).toContain("tower-crown-parapet");
    expect(kinds).toContain("tower-mechanical-core");

    const crownParapet = parts.find((f) => f.properties.kind === "tower-crown-parapet");
    expect(crownParapet?.geometry.coordinates).toHaveLength(2);
  });

  it("guards concave U-shaped footprints from self-intersecting insets or hollow rings", () => {
    const metrics = polygonSignedAreaAndCentroid(CONCAVE_U_RING);
    expect(pointInRing(metrics.centroid, CONCAVE_U_RING)).toBe(false);
    expect(buildHollowWallPolygon(CONCAVE_U_RING, 0.14)).toBeNull();

    const parts = sculptRealBuildingFeature({
      geometry: { type: "Polygon", coordinates: [CONCAVE_U_RING] },
      properties: { height: 14 },
    });
    expect(parts).toHaveLength(1);
    expect(parts[0]?.properties.kind).toBe("concave-mid-cap");
  });

  it("elevates large unmeasured commercial footprints above DEFAULT_UNMEASURED_WALL_H", () => {
    const parts = sculptRealBuildingFeature({
      geometry: { type: "Polygon", coordinates: [LARGE_RECT_RING] },
      properties: { class: "commercial" },
      sourceHint: "osm",
    });

    const massing = parts.find((f) => f.properties.kind === "upper-massing");
    expect(massing).toBeDefined();
    expect(massing?.properties.base).toBeLessThan(DEFAULT_UNMEASURED_WALL_H);
    expect(massing?.properties.height).toBeGreaterThan(DEFAULT_UNMEASURED_WALL_H + 3);
  });

  it("deduplicates overlapping OSM and Overture real footprints on a ~4.4m centroid grid", () => {
    const osmUnmeasured: RawBuildingInput = {
      geometry: { type: "Polygon", coordinates: [RECT_RING] },
      properties: {},
      sourceHint: "osm",
    };
    const overtureMeasured: RawBuildingInput = {
      geometry: { type: "Polygon", coordinates: [RECT_RING] },
      properties: { height: 14 },
      sourceHint: "overture",
    };

    const batch = sculptBuildingBatch([osmUnmeasured, overtureMeasured], [38.7501, 9.03007]);
    const kinds = new Set(batch.features.map((f) => f.properties.kind));
    expect(kinds.has("mid-parapet")).toBe(true);
    expect(kinds.has("hipped-tier-1")).toBe(false);

    // Wider ~500m perimeter pad includes buildings outside raw viewport edges
    expect(SCULPTOR_BOUNDS_PAD_DEG).toBeGreaterThanOrEqual(0.004);
    expect(
      isGeometryNearBounds(
        { type: "Polygon", coordinates: [RECT_RING] },
        { west: 38.753, south: 9.03, east: 38.76, north: 9.04 },
      ),
    ).toBe(true);
  });

  it("builds a complete MapLibre facade pattern expression and emits zero fake trees or buildings", () => {
    const expr = JSON.stringify(buildFacadePatternExpr(["get", "height"]));
    expect(expr).toContain(FACADE_GLASS_ID);
    expect(expr).toContain(FACADE_CIVIC_ID);
    expect(expr).toContain(FACADE_COMMERCIAL_ID);
    expect(expr).toContain(FACADE_APARTMENTS_ID);
    expect(expr).toContain(FACADE_RESIDENTIAL_ID);

    const scene = buildCity3dSceneGeoJson("addis", "en");
    expect(scene.buildings.features).toHaveLength(0);
    expect(scene.trees.features).toHaveLength(0);
  });
});
