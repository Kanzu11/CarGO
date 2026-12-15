import type { Feature, FeatureCollection, Point, Polygon } from "geojson";
import type { BoundsBox } from "@/components/map/buildingSculptor";
import type { LngLat, Tier, VehicleStatus } from "@/types/fleet";

const METERS_PER_DEG_LAT = 111_320;
const DEG_TO_RAD = Math.PI / 180;

export interface InterpolatedVehicle {
  id: string;
  tier: Tier;
  status: VehicleStatus;
  position: LngLat;
  bearing: number;
  plate: string;
  selected: boolean;
  isPlayerDriver?: boolean;
}

/** Strict CarGo status palette for vehicle markers and map indicators. */
export function vehicleStatusColor(status: VehicleStatus, isPlayerDriver = false): string {
  switch (status) {
    case "on_trip":
      return "#047857";
    case "enroute_pickup":
      return "#D97706";
    case "alert":
      return "#DC2626";
    case "offline":
      return "#9CA3AF";
    case "idle":
      return isPlayerDriver ? "#09090B" : "#374151";
  }
}

/**
 * Converts local coordinates (`forwardM` along heading, `rightM` starboard)
 * into WGS84 `[lng, lat]` around `origin`.
 */
export function localMetersToLngLat(
  origin: LngLat,
  forwardM: number,
  rightM: number,
  bearingDeg: number,
): LngLat {
  const rad = bearingDeg * DEG_TO_RAD;
  const northM = forwardM * Math.cos(rad) - rightM * Math.sin(rad);
  const eastM = forwardM * Math.sin(rad) + rightM * Math.cos(rad);
  const dLat = northM / METERS_PER_DEG_LAT;
  const cosLat = Math.max(0.2, Math.cos(origin[1] * DEG_TO_RAD));
  const dLng = eastM / (METERS_PER_DEG_LAT * cosLat);
  return [origin[0] + dLng, origin[1] + dLat];
}

export function vehicleSpriteKey(
  tier: Tier,
  status: VehicleStatus,
  selected: boolean,
  isPlayerDriver = false,
): string {
  const role = isPlayerDriver && status === "idle" ? "player" : status;
  return `cargo-veh-${tier}-${role}-${selected ? "sel" : "std"}`;
}

export function buildFleetPointFeatureCollection(
  vehicles: ReadonlyArray<InterpolatedVehicle>,
): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: vehicles.map((v) => ({
      type: "Feature",
      properties: {
        id: v.id,
        tier: v.tier,
        status: v.status,
        bearing: v.bearing,
        plate: v.plate,
        selected: v.selected,
        spriteKey: vehicleSpriteKey(v.tier, v.status, v.selected, v.isPlayerDriver),
      },
      geometry: {
        type: "Point",
        coordinates: v.position,
      },
    })),
  };
}

/**
 * Generates an 8-sided extruded vertical pin stem so pickup & destination markers
 * stand cleanly off the terrain in tilted 3D camera views.
 */
export function buildPin3dPolygon(
  center: LngLat,
  radiusM: number,
  heightM: number,
  color: string,
  kind: "pickup" | "dropoff",
  baseM = 0,
): Feature<Polygon> {
  const sides = 8;
  const ring: LngLat[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * 360;
    ring.push(localMetersToLngLat(center, radiusM, 0, angle));
  }
  ring.push(ring[0]!);

  return {
    type: "Feature",
    properties: {
      kind,
      color,
      base: baseM,
      height: heightM,
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

/**
 * Generates a 3-tier extruded 3D marker pin (ground pad, slim shaft, and 3D head cap)
 * so Pickup and Destination markers read clearly at any camera tilt.
 */
export function buildPin3dFeatures(
  center: LngLat,
  color: string,
  accentColor: string,
  kind: "pickup" | "dropoff",
): Feature<Polygon>[] {
  return [
    buildPin3dPolygon(center, 4.2, 0.9, accentColor, kind, 0),
    buildPin3dPolygon(center, 1.3, 18, color, kind, 0.9),
    buildPin3dPolygon(center, 3.6, 25, color, kind, 18),
  ];
}

const ZOOM_SCALE_STOPS: ReadonlyArray<readonly [number, number]> = [
  [13.0, 16.0],
  [14.0, 12.5],
  [14.8, 9.8],
  [15.5, 7.8],
  [16.3, 5.8],
  [17.2, 4.2],
];

/**
 * Zoom-compensated scale factor so 3D vehicles stay ~22–42 CSS px long across
 * city-overview and street-level zooms while preserving automotive proportions.
 */
export function resolveVehicleZoomScale(zoom: number): number {
  const first = ZOOM_SCALE_STOPS[0]!;
  const last = ZOOM_SCALE_STOPS[ZOOM_SCALE_STOPS.length - 1]!;
  if (zoom <= first[0]) return first[1];
  if (zoom >= last[0]) return last[1];

  for (let i = 0; i < ZOOM_SCALE_STOPS.length - 1; i++) {
    const [z0, s0] = ZOOM_SCALE_STOPS[i]!;
    const [z1, s1] = ZOOM_SCALE_STOPS[i + 1]!;
    if (zoom >= z0 && zoom <= z1) {
      const t = (zoom - z0) / (z1 - z0);
      return Number((s0 + t * (s1 - s0)).toFixed(3));
    }
  }
  return 9.2;
}

/**
 * Builds a chamfered 8-vertex polygonal 3D hull (9 closed coordinates),
 * used for crisp ground cast shadows and selection rings.
 */
function buildSculptedHull3dPolygon(
  origin: LngLat,
  forwardOffsetM: number,
  rightOffsetM: number,
  lengthM: number,
  widthM: number,
  bearingDeg: number,
  base: number,
  height: number,
  color: string,
  id: string,
  noseTaper = 0.72,
  rearTaper = 0.84,
  scale = 9.2,
): Feature<Polygon> {
  const zScale = scale * 0.94;
  const fwd = forwardOffsetM * scale;
  const rgt = rightOffsetM * scale;
  const hl = (lengthM * scale) / 2;
  const hw = (widthM * scale) / 2;
  const noseShoulder = hl * 0.64;
  const tailShoulder = -hl * 0.68;

  const pts: [number, number][] = [
    [fwd + hl, rgt + hw * noseTaper],
    [fwd + hl, rgt - hw * noseTaper],
    [fwd + noseShoulder, rgt - hw],
    [fwd + tailShoulder, rgt - hw],
    [fwd - hl, rgt - hw * rearTaper],
    [fwd - hl, rgt + hw * rearTaper],
    [fwd + tailShoulder, rgt + hw],
    [fwd + noseShoulder, rgt + hw],
  ];

  const ring = pts.map(([f, r]) => localMetersToLngLat(origin, f, r, bearingDeg));
  ring.push(ring[0]!);

  return {
    type: "Feature",
    properties: {
      id,
      base: Number((base * zScale).toFixed(2)),
      height: Number((height * zScale).toFixed(2)),
      color,
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

/**
 * Builds a 12-vertex contoured automotive planform slice (curved front nose,
 * flared wheel-arch shoulders, subtly pinched door waist, and rounded rear bumper).
 */
function buildCurvedCarSlice3d(
  origin: LngLat,
  forwardOffsetM: number,
  rightOffsetM: number,
  lengthM: number,
  widthM: number,
  bearingDeg: number,
  base: number,
  height: number,
  color: string,
  id: string,
  noseTaper = 0.66,
  rearTaper = 0.78,
  waistFactor = 0.96,
  scale = 9.2,
): Feature<Polygon> {
  const zScale = scale * 0.94;
  const fwd = forwardOffsetM * scale;
  const rgt = rightOffsetM * scale;
  const hl = (lengthM * scale) / 2;
  const hw = (widthM * scale) / 2;

  const pts: [number, number][] = [
    [fwd + hl * 0.93, rgt + hw * noseTaper],
    [fwd + hl, rgt],
    [fwd + hl * 0.93, rgt - hw * noseTaper],
    [fwd + hl * 0.58, rgt - hw * 1.02],
    [fwd + hl * 0.12, rgt - hw * waistFactor],
    [fwd - hl * 0.56, rgt - hw * 1.02],
    [fwd - hl * 0.94, rgt - hw * rearTaper],
    [fwd - hl, rgt],
    [fwd - hl * 0.94, rgt + hw * rearTaper],
    [fwd - hl * 0.56, rgt + hw * 1.02],
    [fwd + hl * 0.12, rgt + hw * waistFactor],
    [fwd + hl * 0.58, rgt + hw * 1.02],
  ];

  const ring = pts.map(([f, r]) => localMetersToLngLat(origin, f, r, bearingDeg));
  ring.push(ring[0]!);

  return {
    type: "Feature",
    properties: {
      id,
      base: Number((base * zScale).toFixed(2)),
      height: Number((height * zScale).toFixed(2)),
      color,
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

function tierBodyColor(tier: Tier): {
  lower: string;
  mid: string;
  shoulder: string;
  upper: string;
  glassBase: string;
  glassMid: string;
  glassTop: string;
} {
  switch (tier) {
    case "bajaj":
      return {
        lower: "#0369A1",
        mid: "#0284C7",
        shoulder: "#38BDF8",
        upper: "#F8FAFC",
        glassBase: "#0F172A",
        glassMid: "#1E293B",
        glassTop: "#334155",
      };
    case "economy":
      // Authentic Ethiopian Blue & White Toyota Corolla / Vitz taxi livery
      return {
        lower: "#0284C7",
        mid: "#0EA5E9",
        shoulder: "#FFFFFF",
        upper: "#FFFFFF",
        glassBase: "#0F172A",
        glassMid: "#1E293B",
        glassTop: "#334155",
      };
    case "minivan":
      return {
        lower: "#0284C7",
        mid: "#0284C7",
        shoulder: "#F8FAFC",
        upper: "#FFFFFF",
        glassBase: "#0F172A",
        glassMid: "#1E293B",
        glassTop: "#334155",
      };
    case "cargo":
      return {
        lower: "#FFFFFF",
        mid: "#EA580C",
        shoulder: "#F8FAFC",
        upper: "#CBD5E1",
        glassBase: "#0F172A",
        glassMid: "#1E293B",
        glassTop: "#334155",
      };
  }
}

function appendDetailedWheel(
  features: Feature<Polygon>[],
  origin: LngLat,
  forwardM: number,
  rightM: number,
  bearingDeg: number,
  id: string,
  scale: number,
  lengthM = 0.78,
  tireWidthM = 0.36,
): void {
  features.push(
    buildSculptedHull3dPolygon(
      origin,
      forwardM,
      rightM,
      lengthM,
      tireWidthM,
      bearingDeg,
      0.02,
      0.56,
      "#09090B",
      id,
      0.86,
      0.86,
      scale,
    ),
  );

  // Silver metallic alloy wheel hubcap on outer face
  const sideSign = rightM === 0 ? 1 : Math.sign(rightM);
  features.push(
    buildSculptedHull3dPolygon(
      origin,
      forwardM,
      rightM + sideSign * (tireWidthM * 0.24),
      lengthM * 0.56,
      tireWidthM * 0.58,
      bearingDeg,
      0.15,
      0.43,
      "#CBD5E1",
      id,
      0.85,
      0.85,
      scale,
    ),
  );
}

function appendSideMirrors(
  features: Feature<Polygon>[],
  origin: LngLat,
  forwardM: number,
  halfSpanX: number,
  bearingDeg: number,
  color: string,
  id: string,
  scale: number,
): void {
  features.push(
    buildSculptedHull3dPolygon(
      origin,
      forwardM,
      -halfSpanX,
      0.22,
      0.28,
      bearingDeg,
      0.88,
      1.04,
      color,
      id,
      0.8,
      0.8,
      scale,
    ),
    buildSculptedHull3dPolygon(
      origin,
      forwardM,
      halfSpanX,
      0.22,
      0.28,
      bearingDeg,
      0.88,
      1.04,
      color,
      id,
      0.8,
      0.8,
      scale,
    ),
  );
}

function appendFrontAndRearFascia(
  features: Feature<Polygon>[],
  origin: LngLat,
  frontY: number,
  rearY: number,
  widthM: number,
  bearingDeg: number,
  id: string,
  scale: number,
  singleFrontHeadlamp = false,
): void {
  const lampOffsetX = widthM * 0.35;

  // Front radiator grille + metallic splitter lip
  features.push(
    buildSculptedHull3dPolygon(
      origin,
      frontY + 0.02,
      0,
      0.14,
      widthM * 0.48,
      bearingDeg,
      0.34,
      0.66,
      "#09090B",
      id,
      0.88,
      0.88,
      scale,
    ),
    buildSculptedHull3dPolygon(
      origin,
      frontY + 0.04,
      0,
      0.18,
      widthM * 0.78,
      bearingDeg,
      0.16,
      0.28,
      "#CBD5E1",
      id,
      0.76,
      0.85,
      scale,
    ),
  );

  // LED headlights
  if (singleFrontHeadlamp) {
    features.push(
      buildSculptedHull3dPolygon(
        origin,
        frontY + 0.03,
        0,
        0.18,
        0.34,
        bearingDeg,
        0.58,
        0.88,
        "#FEF08A",
        id,
        0.85,
        0.85,
        scale,
      ),
    );
  } else {
    features.push(
      buildSculptedHull3dPolygon(
        origin,
        frontY + 0.02,
        -lampOffsetX,
        0.16,
        0.36,
        bearingDeg,
        0.52,
        0.78,
        "#FEF08A",
        id,
        0.85,
        0.85,
        scale,
      ),
      buildSculptedHull3dPolygon(
        origin,
        frontY + 0.02,
        lampOffsetX,
        0.16,
        0.36,
        bearingDeg,
        0.52,
        0.78,
        "#FEF08A",
        id,
        0.85,
        0.85,
        scale,
      ),
      // Corner amber turn-signal repeaters
      buildSculptedHull3dPolygon(
        origin,
        frontY - 0.04,
        -(lampOffsetX + 0.2),
        0.12,
        0.16,
        bearingDeg,
        0.54,
        0.72,
        "#F59E0B",
        id,
        0.85,
        0.85,
        scale,
      ),
      buildSculptedHull3dPolygon(
        origin,
        frontY - 0.04,
        lampOffsetX + 0.2,
        0.12,
        0.16,
        bearingDeg,
        0.54,
        0.72,
        "#F59E0B",
        id,
        0.85,
        0.85,
        scale,
      ),
    );
  }

  // Rear license plate trim, lower rear diffuser & wraparound ruby-red taillights
  features.push(
    buildSculptedHull3dPolygon(
      origin,
      rearY - 0.04,
      0,
      0.14,
      widthM * 0.72,
      bearingDeg,
      0.16,
      0.32,
      "#1E293B",
      id,
      0.85,
      0.85,
      scale,
    ),
    buildSculptedHull3dPolygon(
      origin,
      rearY - 0.02,
      0,
      0.1,
      widthM * 0.28,
      bearingDeg,
      0.46,
      0.72,
      "#E2E8F0",
      id,
      0.9,
      0.9,
      scale,
    ),
    buildSculptedHull3dPolygon(
      origin,
      rearY - 0.02,
      -lampOffsetX * 0.94,
      0.16,
      0.4,
      bearingDeg,
      0.52,
      0.84,
      "#EF4444",
      id,
      0.85,
      0.85,
      scale,
    ),
    buildSculptedHull3dPolygon(
      origin,
      rearY - 0.02,
      lampOffsetX * 0.94,
      0.16,
      0.4,
      bearingDeg,
      0.52,
      0.84,
      "#EF4444",
      id,
      0.85,
      0.85,
      scale,
    ),
  );
}

export interface Fleet3dBuildOptions {
  bounds?: BoundsBox;
  detail?: "full" | "compact";
}

function isNearViewport(pos: LngLat, bounds: BoundsBox): boolean {
  const pad = 0.0025;
  return (
    pos[0] >= bounds.west - pad &&
    pos[0] <= bounds.east + pad &&
    pos[1] >= bounds.south - pad &&
    pos[1] <= bounds.north + pad
  );
}

/**
 * Generates contoured 12-vertex multi-slice 3D extruded automotive forms
 * (tires + alloy rims, grilles, splitters, headlights, taillights, mirrors,
 * 3-step raked glass greenhouses & status beacons) with viewport culling and LOD.
 */
export function buildFleet3dFeatureCollection(
  vehicles: ReadonlyArray<InterpolatedVehicle>,
  zoom = 15,
  options?: Fleet3dBuildOptions,
): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];
  const scale = resolveVehicleZoomScale(zoom);
  const bounds = options?.bounds;
  const compactDefault = options?.detail === "compact" || zoom < 14.3;

  for (const v of vehicles) {
    if (bounds && !v.selected && !isNearViewport(v.position, bounds)) {
      continue;
    }

    const statusAccent = vehicleStatusColor(v.status, v.isPlayerDriver);
    const palette = tierBodyColor(v.tier);
    const shadowOrigin = localMetersToLngLat(v.position, 0.45, 0.55, v.bearing);

    // 1. Directional ground cast shadow (index 0: 8-sided 9-coord closed hull)
    features.push(
      buildSculptedHull3dPolygon(
        shadowOrigin,
        0,
        0,
        v.tier === "cargo" ? 6.6 : v.tier === "minivan" ? 5.3 : v.tier === "economy" ? 4.7 : 3.3,
        v.tier === "cargo" ? 2.45 : 2.1,
        v.bearing,
        0,
        0.05,
        "#09090B",
        v.id,
        0.74,
        0.84,
        scale,
      ),
    );

    if (v.selected) {
      features.push(
        buildSculptedHull3dPolygon(
          v.position,
          0,
          0,
          v.tier === "cargo" ? 7.4 : 5.8,
          3.5,
          v.bearing,
          0,
          0.14,
          statusAccent,
          v.id,
          0.8,
          0.8,
          scale,
        ),
      );
    }

    // Compact 4-to-5 part LOD for lite hardware or distant zooms (< 14.3), preserving 3D form with 68% fewer triangles
    if (compactDefault && !v.selected) {
      const lengthM = v.tier === "cargo" ? 6.2 : v.tier === "minivan" ? 5.1 : v.tier === "economy" ? 4.5 : 2.9;
      const widthM = v.tier === "cargo" ? 2.28 : v.tier === "minivan" ? 2.06 : v.tier === "economy" ? 1.88 : 1.66;
      features.push(
        buildCurvedCarSlice3d(v.position, 0, 0, lengthM, widthM, v.bearing, 0.14, 0.98, palette.lower, v.id, 0.7, 0.84, 0.96, scale),
        buildCurvedCarSlice3d(v.position, -0.1, 0, lengthM * 0.72, widthM * 0.88, v.bearing, 0.98, 1.68, palette.glassBase, v.id, 0.75, 0.85, 0.98, scale),
        buildCurvedCarSlice3d(v.position, v.tier === "cargo" ? -1.0 : -0.15, 0, v.tier === "cargo" ? 3.8 : lengthM * 0.52, widthM * 0.82, v.bearing, 1.68, v.tier === "cargo" ? 2.85 : 2.04, palette.upper, v.id, 0.84, 0.88, 0.98, scale),
        buildSculptedHull3dPolygon(v.position, 0.15, 0, 0.56, 0.82, v.bearing, v.tier === "cargo" ? 2.5 : 2.04, v.tier === "cargo" ? 2.85 : 2.34, statusAccent, v.id, 0.8, 0.8, scale),
      );
      continue;
    }

    // Signed-in driver ground ring while preserving authentic Ethiopian car livery above
    if (v.isPlayerDriver && !v.selected) {
      features.push(
        buildSculptedHull3dPolygon(
          v.position,
          0,
          0,
          v.tier === "cargo" ? 7.0 : 5.4,
          3.1,
          v.bearing,
          0,
          0.09,
          v.status === "idle" ? "#10B981" : statusAccent,
          v.id,
          0.8,
          0.8,
          scale,
        ),
      );
    }

    switch (v.tier) {
      case "bajaj": {
        // 3 detailed tires + alloy hubs
        appendDetailedWheel(features, v.position, 1.15, 0, v.bearing, v.id, scale, 0.62, 0.3);
        appendDetailedWheel(features, v.position, -0.84, -0.82, v.bearing, v.id, scale, 0.62, 0.3);
        appendDetailedWheel(features, v.position, -0.84, 0.82, v.bearing, v.id, scale, 0.62, 0.3);

        // Dark chassis pan & front/rear lighting
        features.push(
          buildCurvedCarSlice3d(v.position, -0.05, 0, 2.85, 1.66, v.bearing, 0.08, 0.34, "#1E293B", v.id, 0.46, 0.9, 0.95, scale),
        );
        appendFrontAndRearFascia(features, v.position, 1.42, -1.44, 1.54, v.bearing, v.id, scale, true);

        // Curved black mudguard + sky-blue front shield with yellow Ethiopian trim band & chrome badge
        features.push(
          buildCurvedCarSlice3d(v.position, 1.14, 0, 0.74, 0.46, v.bearing, 0.34, 0.76, "#0F172A", v.id, 0.5, 0.86, 0.96, scale),
          buildCurvedCarSlice3d(v.position, 0.86, 0, 0.98, 1.18, v.bearing, 0.34, 1.02, palette.mid, v.id, 0.38, 0.88, 0.94, scale),
          buildCurvedCarSlice3d(v.position, 1.02, 0, 0.24, 1.08, v.bearing, 0.66, 0.82, "#FACC15", v.id, 0.5, 0.85, 0.98, scale),
          buildSculptedHull3dPolygon(v.position, 1.32, 0, 0.08, 0.26, v.bearing, 0.88, 0.98, "#E2E8F0", v.id, 0.9, 0.9, scale),
          // Handlebar cowl + open passenger compartment + bench seat + rear engine tub & spare wheel
          buildSculptedHull3dPolygon(v.position, 0.66, 0, 0.28, 0.86, v.bearing, 1.02, 1.18, "#0F172A", v.id, 0.85, 0.85, scale),
          buildCurvedCarSlice3d(v.position, -0.45, 0, 2.08, 1.72, v.bearing, 0.34, 1.06, palette.lower, v.id, 0.78, 0.86, 0.98, scale),
          buildSculptedHull3dPolygon(v.position, -0.35, 0, 0.88, 1.36, v.bearing, 1.06, 1.34, "#1E293B", v.id, 0.85, 0.85, scale),
          buildSculptedHull3dPolygon(v.position, -1.48, 0, 0.22, 0.62, v.bearing, 0.44, 1.02, "#09090B", v.id, 0.85, 0.85, scale),
          buildSculptedHull3dPolygon(v.position, -1.52, 0, 0.14, 0.34, v.bearing, 0.58, 0.88, "#CBD5E1", v.id, 0.85, 0.85, scale),
          // 2-step raked windshield + sky reflection visor
          buildCurvedCarSlice3d(v.position, 0.44, 0, 0.62, 1.44, v.bearing, 1.02, 1.42, palette.glassBase, v.id, 0.74, 0.92, 0.98, scale),
          buildCurvedCarSlice3d(v.position, 0.32, 0, 0.48, 1.34, v.bearing, 1.42, 1.72, palette.glassMid, v.id, 0.76, 0.92, 0.98, scale),
          buildSculptedHull3dPolygon(v.position, 0.42, 0, 0.14, 1.18, v.bearing, 1.56, 1.7, "#7DD3FC", v.id, 0.9, 0.9, scale),
          // Arched canopy ribs + bright off-white soft-top canvas + roof beacon
          buildCurvedCarSlice3d(v.position, -0.32, 0, 2.28, 1.66, v.bearing, 1.7, 1.9, palette.shoulder, v.id, 0.78, 0.88, 0.98, scale),
          buildCurvedCarSlice3d(v.position, -0.34, 0, 1.96, 1.4, v.bearing, 1.9, 2.08, palette.upper, v.id, 0.82, 0.88, 0.98, scale),
          buildSculptedHull3dPolygon(v.position, 0.02, 0, 0.14, 1.44, v.bearing, 2.04, 2.12, "#38BDF8", v.id, 0.92, 0.92, scale),
          buildSculptedHull3dPolygon(v.position, -0.82, 0, 0.14, 1.42, v.bearing, 2.02, 2.1, "#38BDF8", v.id, 0.92, 0.92, scale),
          buildSculptedHull3dPolygon(v.position, -0.1, 0, 0.56, 0.74, v.bearing, 2.08, 2.32, statusAccent, v.id, 0.76, 0.76, scale),
        );
        break;
      }

      case "economy": {
        // 4 detailed tires with silver alloy hubs
        appendDetailedWheel(features, v.position, 1.38, -0.96, v.bearing, v.id, scale);
        appendDetailedWheel(features, v.position, 1.38, 0.96, v.bearing, v.id, scale);
        appendDetailedWheel(features, v.position, -1.38, -0.96, v.bearing, v.id, scale);
        appendDetailedWheel(features, v.position, -1.38, 0.96, v.bearing, v.id, scale);

        // Dark rocker skirt, fascia & chrome Toyota grille bar + body-colored mirrors
        features.push(
          buildCurvedCarSlice3d(v.position, 0, 0, 4.58, 1.92, v.bearing, 0.14, 0.4, "#1E293B", v.id, 0.68, 0.78, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, 2.29, 0, 0.08, 0.86, v.bearing, 0.5, 0.6, "#E2E8F0", v.id, 0.9, 0.9, scale),
        );
        appendFrontAndRearFascia(features, v.position, 2.26, -2.26, 1.84, v.bearing, v.id, scale, false);
        appendSideMirrors(features, v.position, 0.64, 1.08, v.bearing, palette.shoulder, v.id, scale);

        // Authentic Ethiopian Blue-and-White Corolla / Vitz Taxi body + hood dome, sky visor & TAXI crown
        features.push(
          buildCurvedCarSlice3d(v.position, 0, 0, 4.5, 1.9, v.bearing, 0.4, 0.86, palette.mid, v.id, 0.66, 0.78, 0.96, scale),
          buildCurvedCarSlice3d(v.position, 0, 0, 4.38, 1.84, v.bearing, 0.86, 1.02, palette.shoulder, v.id, 0.66, 0.8, 0.97, scale),
          buildCurvedCarSlice3d(v.position, 1.42, 0, 1.24, 1.66, v.bearing, 1.02, 1.1, palette.shoulder, v.id, 0.68, 0.92, 0.98, scale),
          buildCurvedCarSlice3d(v.position, 1.46, 0, 0.98, 1.04, v.bearing, 1.1, 1.15, "#F8FAFC", v.id, 0.74, 0.92, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, -2.14, 0, 0.22, 1.48, v.bearing, 1.02, 1.14, "#CBD5E1", v.id, 0.9, 0.85, scale),
          // 3-step raked glass greenhouse + upper windshield reflection tint
          buildCurvedCarSlice3d(v.position, -0.2, 0, 2.58, 1.66, v.bearing, 1.02, 1.24, palette.glassBase, v.id, 0.72, 0.78, 0.97, scale),
          buildCurvedCarSlice3d(v.position, -0.24, 0, 2.26, 1.54, v.bearing, 1.24, 1.44, palette.glassMid, v.id, 0.74, 0.8, 0.97, scale),
          buildCurvedCarSlice3d(v.position, -0.28, 0, 1.98, 1.42, v.bearing, 1.44, 1.6, palette.glassTop, v.id, 0.78, 0.82, 0.98, scale),
          buildSculptedHull3dPolygon(v.position, 0.56, 0, 0.18, 1.26, v.bearing, 1.48, 1.6, "#93C5FD", v.id, 0.9, 0.9, scale),
          // Crisp white sedan roof + dark panoramic strip + roof side-rails + yellow Ethiopian TAXI sign
          buildCurvedCarSlice3d(v.position, -0.3, 0, 1.72, 1.38, v.bearing, 1.6, 1.76, palette.upper, v.id, 0.84, 0.84, 0.98, scale),
          buildSculptedHull3dPolygon(v.position, -0.3, -0.62, 1.58, 0.08, v.bearing, 1.76, 1.8, "#E2E8F0", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.3, 0.62, 1.58, 0.08, v.bearing, 1.76, 1.8, "#E2E8F0", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.25, 0, 0.88, 0.94, v.bearing, 1.76, 1.79, "#0F172A", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 0.16, 0, 0.3, 0.74, v.bearing, 1.78, 1.9, "#FACC15", v.id, 0.85, 0.85, scale),
          buildSculptedHull3dPolygon(v.position, 0.16, 0, 0.44, 0.62, v.bearing, 1.9, 2.08, statusAccent, v.id, 0.8, 0.8, scale),
        );
        break;
      }

      case "minivan": {
        // 4 detailed wheels with silver rims
        appendDetailedWheel(features, v.position, 1.58, -1.06, v.bearing, v.id, scale, 0.82, 0.38);
        appendDetailedWheel(features, v.position, 1.58, 1.06, v.bearing, v.id, scale, 0.82, 0.38);
        appendDetailedWheel(features, v.position, -1.58, -1.06, v.bearing, v.id, scale, 0.82, 0.38);
        appendDetailedWheel(features, v.position, -1.58, 1.06, v.bearing, v.id, scale, 0.82, 0.38);

        // Dark bumper pan + steel front bull bar + Toyota silver grille + fascia + side mirrors
        features.push(
          buildCurvedCarSlice3d(v.position, 0, 0, 5.18, 2.1, v.bearing, 0.16, 0.46, "#1E293B", v.id, 0.76, 0.88, 0.98, scale),
          buildSculptedHull3dPolygon(v.position, 2.6, 0, 0.12, 1.38, v.bearing, 0.36, 0.7, "#0F172A", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 2.57, 0, 0.08, 0.96, v.bearing, 0.74, 0.86, "#E2E8F0", v.id, 0.9, 0.9, scale),
        );
        appendFrontAndRearFascia(features, v.position, 2.56, -2.56, 2.02, v.bearing, v.id, scale, false);
        appendSideMirrors(features, v.position, 1.55, 1.18, v.bearing, palette.shoulder, v.id, scale);

        // Ethiopian Toyota HiAce two-tone blue lower + white upper + raked glass + sky visor + steel luggage rack
        features.push(
          buildCurvedCarSlice3d(v.position, 0, 0, 5.1, 2.08, v.bearing, 0.46, 1.04, palette.lower, v.id, 0.74, 0.88, 0.98, scale),
          buildCurvedCarSlice3d(v.position, -0.04, 0, 4.88, 2.02, v.bearing, 1.04, 1.24, palette.shoulder, v.id, 0.78, 0.9, 0.99, scale),
          buildCurvedCarSlice3d(v.position, -0.06, 0, 4.42, 1.9, v.bearing, 1.24, 1.46, palette.glassBase, v.id, 0.8, 0.9, 0.99, scale),
          buildCurvedCarSlice3d(v.position, -0.1, 0, 4.18, 1.82, v.bearing, 1.46, 1.68, palette.glassMid, v.id, 0.82, 0.9, 0.99, scale),
          buildCurvedCarSlice3d(v.position, -0.14, 0, 3.96, 1.74, v.bearing, 1.68, 1.86, palette.glassTop, v.id, 0.84, 0.9, 0.99, scale),
          buildSculptedHull3dPolygon(v.position, 1.76, 0, 0.16, 1.52, v.bearing, 1.64, 1.84, "#93C5FD", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.15, 0, 0.12, 1.82, v.bearing, 1.24, 1.84, "#F8FAFC", v.id, 0.9, 0.9, scale),
          buildCurvedCarSlice3d(v.position, -0.16, 0, 3.74, 1.72, v.bearing, 1.86, 2.08, palette.upper, v.id, 0.86, 0.9, 0.99, scale),
          // Left & right rooftop luggage rails + 3 crossbars + rear high-mount brake lamp + route visor
          buildSculptedHull3dPolygon(v.position, -0.38, -0.64, 2.55, 0.14, v.bearing, 2.08, 2.2, "#94A3B8", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.38, 0.64, 2.55, 0.14, v.bearing, 2.08, 2.2, "#94A3B8", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 0.4, 0, 0.1, 1.28, v.bearing, 2.12, 2.2, "#CBD5E1", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.28, 0, 0.1, 1.28, v.bearing, 2.12, 2.2, "#CBD5E1", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.95, 0, 0.1, 1.28, v.bearing, 2.12, 2.2, "#CBD5E1", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -2.04, 0, 0.08, 0.68, v.bearing, 1.84, 1.94, "#EF4444", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 0.98, 0, 0.28, 0.86, v.bearing, 2.08, 2.24, "#FACC15", v.id, 0.85, 0.85, scale),
          buildSculptedHull3dPolygon(v.position, 0.34, 0, 0.64, 0.96, v.bearing, 2.08, 2.38, statusAccent, v.id, 0.8, 0.8, scale),
        );
        break;
      }

      case "cargo": {
        // 4 heavy-duty truck tires with silver alloy hubs
        appendDetailedWheel(features, v.position, 2.02, -1.14, v.bearing, v.id, scale, 0.94, 0.44);
        appendDetailedWheel(features, v.position, 2.02, 1.14, v.bearing, v.id, scale, 0.94, 0.44);
        appendDetailedWheel(features, v.position, -1.78, -1.18, v.bearing, v.id, scale, 0.94, 0.46);
        appendDetailedWheel(features, v.position, -1.78, 1.18, v.bearing, v.id, scale, 0.94, 0.46);

        // Exposed heavy charcoal chassis frame + step boards + chrome Isuzu badge bar + truck fascia
        features.push(
          buildSculptedHull3dPolygon(v.position, 0, 0, 6.28, 2.26, v.bearing, 0.18, 0.78, "#1E293B", v.id, 0.84, 0.92, scale),
          buildSculptedHull3dPolygon(v.position, 2.04, -1.16, 0.72, 0.18, v.bearing, 0.56, 0.74, "#334155", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 2.04, 1.16, 0.72, 0.18, v.bearing, 0.56, 0.74, "#334155", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 3.09, 0, 0.08, 1.12, v.bearing, 1.05, 1.2, "#E2E8F0", v.id, 0.9, 0.9, scale),
        );
        appendFrontAndRearFascia(features, v.position, 3.08, -3.08, 2.16, v.bearing, v.id, scale, false);
        appendSideMirrors(features, v.position, 2.35, 1.24, v.bearing, "#1E293B", v.id, scale);

        // Ethiopian Isuzu NPR flat-front white tilt cab + raked windshield, sky visor & amber clearance lamps
        features.push(
          buildCurvedCarSlice3d(v.position, 2.06, 0, 1.94, 2.12, v.bearing, 0.78, 1.56, palette.lower, v.id, 0.76, 0.94, 0.98, scale),
          buildCurvedCarSlice3d(v.position, 2.02, 0, 1.78, 1.98, v.bearing, 1.56, 1.9, palette.glassBase, v.id, 0.8, 0.95, 0.98, scale),
          buildCurvedCarSlice3d(v.position, 1.96, 0, 1.62, 1.88, v.bearing, 1.9, 2.18, palette.glassMid, v.id, 0.82, 0.95, 0.99, scale),
          buildSculptedHull3dPolygon(v.position, 2.74, 0, 0.16, 1.68, v.bearing, 1.96, 2.16, "#93C5FD", v.id, 0.9, 0.9, scale),
          buildCurvedCarSlice3d(v.position, 1.9, 0, 1.48, 1.84, v.bearing, 2.18, 2.4, palette.lower, v.id, 0.84, 0.95, 0.99, scale),
          buildSculptedHull3dPolygon(v.position, 2.58, -0.7, 0.14, 0.16, v.bearing, 2.4, 2.5, "#F59E0B", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 2.58, 0.7, 0.14, 0.16, v.bearing, 2.4, 2.5, "#F59E0B", v.id, 0.9, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 1.58, 0, 0.92, 1.7, v.bearing, 2.4, 2.74, palette.shoulder, v.id, 0.74, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, 2.05, 0, 0.64, 0.96, v.bearing, 2.4, 2.74, statusAccent, v.id, 0.82, 0.82, scale),
          // High-cube cargo box (physical gap behind cab) with orange stripe, white walls, 3 aluminum ribs & safety bar
          buildSculptedHull3dPolygon(v.position, -1.12, 0, 3.92, 2.32, v.bearing, 0.78, 1.48, palette.mid, v.id, 0.96, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, -1.12, 0, 3.92, 2.32, v.bearing, 1.48, 2.78, palette.shoulder, v.id, 0.96, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, -1.12, 0, 3.76, 2.18, v.bearing, 2.78, 2.98, palette.upper, v.id, 0.96, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, -0.25, 0, 0.14, 2.08, v.bearing, 2.98, 3.04, "#94A3B8", v.id, 0.95, 0.95, scale),
          buildSculptedHull3dPolygon(v.position, -1.12, 0, 0.14, 2.08, v.bearing, 2.98, 3.04, "#94A3B8", v.id, 0.95, 0.95, scale),
          buildSculptedHull3dPolygon(v.position, -1.95, 0, 0.14, 2.08, v.bearing, 2.98, 3.04, "#94A3B8", v.id, 0.95, 0.95, scale),
          buildSculptedHull3dPolygon(v.position, -3.1, 0, 0.14, 2.14, v.bearing, 2.74, 2.86, "#EF4444", v.id, 0.95, 0.95, scale),
        );
        break;
      }
    }
  }

  return {
    type: "FeatureCollection",
    features,
  };
}
