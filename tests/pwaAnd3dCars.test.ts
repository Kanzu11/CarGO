import { describe, expect, it } from "vitest";
import { isGeometryNearBounds, type BoundsBox } from "@/components/map/buildingSculptor";
import { CARTO_POSITRON_STYLE, OPENFREEMAP_POSITRON_STYLE } from "@/components/map/map3d";
import { FLEET_HIT_LAYER_ID } from "@/components/map/mapLayers";
import {
  buildFleet3dFeatureCollection,
  resolveVehicleZoomScale,
} from "@/components/map/vehicleModels";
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
    // 2 style URLs + 3x3 at z14 (9) + 3x3 at z15 (9) = 20 URLs
    expect(urls).toHaveLength(20);
    expect(urls[0]).toBe(OPENFREEMAP_POSITRON_STYLE);
    expect(urls[1]).toBe(CARTO_POSITRON_STYLE);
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

  it("renders detailed multi-part 3D cars (3-wheel Bajaj, 4-wheel Sedan/Minivan/Cargo, headlights & taillights)", () => {
    expect(FLEET_HIT_LAYER_ID).toBe("cargo-fleet-hit-layer");
    expect(resolveVehicleZoomScale(13.5)).toBe(1.9);
    expect(resolveVehicleZoomScale(17)).toBe(1.28);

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
    // 1 shadow + 3 wheels + 1 pan + 3 lights + 6 body/windshield/canopy/beacon = 14 3D parts
    expect(bajaj3d.features).toHaveLength(14);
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

    // Selected bajaj (15) + economy (15) + minivan (15) + cargo (16) = 61 sculpted 3D parts
    expect(fullFleet.features.length).toBeGreaterThanOrEqual(55);
    expect(fullFleet.features.filter((f) => f.properties?.color === "#111827")).toHaveLength(15);
  });
});
