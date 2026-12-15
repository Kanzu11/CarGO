import { describe, expect, it } from "vitest";
import { isGeometryNearBounds, type BoundsBox } from "@/components/map/buildingSculptor";
import { CARTO_POSITRON_STYLE, OPENFREEMAP_POSITRON_STYLE } from "@/components/map/map3d";
import { FLEET_HIT_LAYER_ID } from "@/components/map/mapLayers";
import {
  buildFleet3dFeatureCollection,
  resolveVehicleZoomScale,
} from "@/components/map/vehicleModels";
import { projectIsoPoint } from "@/components/rider/Vehicle3dPreview";
import { CITIES } from "@/lib/cities";
import { buildNearbyAreaTileUrls, lngLatToTileXY } from "@/lib/pwaCache";

describe("PWA nearby tile pre-warming, fast bounds culling & realistic 3D cars", () => {
  it("computes valid Slippy Map XYZ tiles and 3x3 nearby satellite URLs for Ethiopian cities", () => {
    const addis = CITIES.addis.center;
    const xy14 = lngLatToTileXY(addis, 14);
    expect(xy14.x).toBeGreaterThan(9500);
    expect(xy14.x).toBeLessThan(10500);
    expect(xy14.y).toBeGreaterThan(7500);
    expect(xy14.y).toBeLessThan(8500);

    const urls = buildNearbyAreaTileUrls(addis);
    // 2 style URLs + 3x3 across z13, z14, z15 (27) = 29 URLs
    expect(urls).toHaveLength(29);
    expect(urls[0]).toBe(OPENFREEMAP_POSITRON_STYLE);
    expect(urls[1]).toBe(CARTO_POSITRON_STYLE);
    expect(urls.filter((u) => u.includes("World_Imagery/MapServer/tile/13/"))).toHaveLength(9);
    expect(urls.filter((u) => u.includes("World_Imagery/MapServer/tile/14/"))).toHaveLength(9);
    expect(urls.filter((u) => u.includes("World_Imagery/MapServer/tile/15/"))).toHaveLength(9);
  });

  it("filters offscreen geometries with fast viewport BoundsBox culling", () => {
    const viewport: BoundsBox = {
      west: 38.74,
      south: 9.02,
      east: 38.76,
      north: 9.04,
    };

    const insidePoly = {
      type: "Polygon" as const,
      coordinates: [
        [
          [38.75, 9.03],
          [38.751, 9.03],
          [38.751, 9.031],
          [38.75, 9.031],
          [38.75, 9.03],
        ],
      ],
    };

    const farAdamaPoly = {
      type: "Polygon" as const,
      coordinates: [
        [
          [39.27, 8.54],
          [39.271, 8.54],
          [39.271, 8.541],
          [39.27, 8.541],
          [39.27, 8.54],
        ],
      ],
    };

    expect(isGeometryNearBounds(insidePoly, viewport)).toBe(true);
    expect(isGeometryNearBounds(farAdamaPoly, viewport)).toBe(false);
  });

  it("renders detailed 12-vertex contoured 3D cars (3-wheel Bajaj, 4-wheel Sedan/Minivan/Cargo, alloy rims, lights)", () => {
    expect(FLEET_HIT_LAYER_ID).toBe("cargo-fleet-hit-layer");
    expect(resolveVehicleZoomScale(13.0)).toBe(16);
    expect(resolveVehicleZoomScale(14.8)).toBeGreaterThanOrEqual(9);
    expect(resolveVehicleZoomScale(17.2)).toBe(4.2);

    const bajaj3d = buildFleet3dFeatureCollection([
      {
        id: "B1",
        tier: "bajaj",
        status: "idle",
        position: [38.75, 9.03],
        bearing: 90,
        plate: "AA 3-10001",
        selected: false,
      },
    ]);
    // Preserves 8-vertex shadow hull at index 0 (9 closed coords) + 12-vertex curved slices (13 closed coords)
    expect(bajaj3d.features[0]?.geometry.coordinates[0]).toHaveLength(9);
    expect(bajaj3d.features.some((f) => f.geometry.coordinates[0]?.length === 13)).toBe(true);
    expect(bajaj3d.features.some((f) => f.properties?.color === "#CBD5E1")).toBe(true);
    expect(bajaj3d.features.some((f) => f.properties?.color === "#FEF08A")).toBe(true);
    expect(bajaj3d.features.some((f) => f.properties?.color === "#EF4444")).toBe(true);

    const fullFleet = buildFleet3dFeatureCollection(
      [
        { id: "B1", tier: "bajaj", status: "on_trip", position: [38.75, 9.03], bearing: 0, plate: "P1", selected: true },
        { id: "E1", tier: "economy", status: "idle", position: [38.75, 9.03], bearing: 45, plate: "P2", selected: false },
        { id: "M1", tier: "minivan", status: "enroute_pickup", position: [38.75, 9.03], bearing: 180, plate: "P3", selected: false },
        { id: "C1", tier: "cargo", status: "alert", position: [38.75, 9.03], bearing: 270, plate: "P4", selected: false },
      ],
      15.5,
    );

    expect(fullFleet.features.length).toBeGreaterThanOrEqual(80);
    // 3 tires on Bajaj + 4 each on Economy, Minivan & Cargo = 15 rubber tires + 5 grilles = 20 #09090B parts + 15 alloy rims
    expect(fullFleet.features.filter((f) => f.properties?.color === "#CBD5E1").length).toBeGreaterThanOrEqual(15);

    // Viewport culling skips offscreen unselected vehicles while keeping selected ones, and compact LOD uses fewer parts
    const culled = buildFleet3dFeatureCollection(
      [
        { id: "B1", tier: "bajaj", status: "on_trip", position: [38.75, 9.03], bearing: 0, plate: "P1", selected: false },
        { id: "OFF-SEL", tier: "economy", status: "idle", position: [39.27, 8.54], bearing: 45, plate: "P2", selected: true },
        { id: "OFF-UNSEL", tier: "minivan", status: "idle", position: [39.27, 8.54], bearing: 180, plate: "P3", selected: false },
      ],
      15.5,
      { bounds: { west: 38.74, south: 9.02, east: 38.76, north: 9.04 }, detail: "compact" },
    );
    const ids = new Set(culled.features.map((f) => f.properties?.id));
    expect(ids.has("B1")).toBe(true);
    expect(ids.has("OFF-SEL")).toBe(true);
    expect(ids.has("OFF-UNSEL")).toBe(false);
    // Compact unselected B1 emits 5 parts vs full LOD
    expect(culled.features.filter((f) => f.properties?.id === "B1")).toHaveLength(5);
  });

  it("models authentic Ethiopian street livery and isometric 3D projection for tier cards", () => {
    const economy3d = buildFleet3dFeatureCollection(
      [
        {
          id: "ECO-ETH",
          tier: "economy",
          status: "idle",
          position: [38.75, 9.03],
          bearing: 0,
          plate: "3-A 41209",
          selected: true,
        },
      ],
      16,
    );
    const economyColors = new Set(economy3d.features.map((f) => f.properties?.color));
    expect(economyColors.has("#0EA5E9")).toBe(true); // Sky-blue lower taxi body
    expect(economyColors.has("#FFFFFF")).toBe(true); // White upper beltline/roof
    expect(economyColors.has("#FACC15")).toBe(true); // Yellow TAXI crown

    const base = projectIsoPoint({ x: 0, y: 0, z: 0 });
    const elevated = projectIsoPoint({ x: 0, y: 0, z: 2 });
    const forward = projectIsoPoint({ x: 2, y: 0, z: 0 });
    const leftSide = projectIsoPoint({ x: 0, y: 2, z: 0 });

    expect(elevated.y).toBeLessThan(base.y);
    expect(forward.x).toBeGreaterThan(base.x);
    expect(leftSide.x).toBeLessThan(base.x);
  });
});
