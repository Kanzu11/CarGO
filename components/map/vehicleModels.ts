import type { Feature, FeatureCollection, Point, Polygon } from "geojson";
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

/**
 * Smoothly scales 3D vehicle geometry across city-wide views and close street-level views
 * so vehicles always remain tactile and legible in WebGL 3D.
 */
export function resolveVehicleZoomScale(zoom: number): number {
  if (zoom <= 13.8) return 1.9;
  if (zoom >= 16.8) return 1.28;
  const t = (zoom - 13.8) / (16.8 - 13.8);
  return 1.9 - t * (1.9 - 1.28);
}

/**
 * Builds a chamfered/tapered 8-vertex polygonal 3D vehicle part (`noseTaper` narrows
 * the front bumper/cowling and `rearTaper` rounds the tail) so 3D vehicles read as
 * realistic sculpted automotive silhouettes rather than plain boxes.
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
  scale = 1.65,
): Feature<Polygon> {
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
      base: Number((base * scale).toFixed(2)),
      height: Number((height * scale).toFixed(2)),
      color,
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

function tierBodyColor(tier: Tier, status: VehicleStatus, isPlayerDriver = false): {
  lower: string;
  mid: string;
  upper: string;
  glass: string;
  secondary?: string;
} {
  if (isPlayerDriver && status === "idle") {
    return {
      lower: "#18181B",
      mid: "#27272A",
      upper: "#3F3F46",
      glass: "#09090B",
      secondary: "#D4D4D8",
    };
  }
  switch (tier) {
    case "bajaj":
      return {
        lower: "#0369A1",
        mid: "#0284C7",
        upper: "#E0F2FE",
        glass: "#0F172A",
        secondary: "#38BDF8",
      };
    case "economy":
      return {
        lower: "#E2E8F0",
        mid: "#F8FAFC",
        upper: "#FFFFFF",
        glass: "#0F172A",
      };
    case "minivan":
      return {
        lower: "#0284C7",
        mid: "#F8FAFC",
        upper: "#EFF6FF",
        glass: "#0F172A",
        secondary: "#D97706",
      };
    case "cargo":
      return {
        lower: "#F8FAFC",
        mid: "#EA580C",
        upper: "#E2E8F0",
        glass: "#0F172A",
      };
  }
}

function appendWheel(
  features: Feature<Polygon>[],
  origin: LngLat,
  forwardM: number,
  rightM: number,
  bearingDeg: number,
  id: string,
  scale: number,
  radiusLengthM = 0.72,
  tireWidthM = 0.34,
): void {
  features.push(
    buildSculptedHull3dPolygon(
      origin,
      forwardM,
      rightM,
      radiusLengthM,
      tireWidthM,
      bearingDeg,
      0.04,
      0.58,
      "#111827",
      id,
      0.88,
      0.88,
      scale,
    ),
  );
}

function appendHeadAndTailLights(
  features: Feature<Polygon>[],
  origin: LngLat,
  frontY: number,
  rearY: number,
  lampOffsetX: number,
  bearingDeg: number,
  id: string,
  scale: number,
  singleFrontHeadlamp = false,
): void {
  if (singleFrontHeadlamp) {
    features.push(
      buildSculptedHull3dPolygon(
        origin,
        frontY,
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
        frontY,
        -lampOffsetX,
        0.16,
        0.32,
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
        frontY,
        lampOffsetX,
        0.16,
        0.32,
        bearingDeg,
        0.52,
        0.78,
        "#FEF08A",
        id,
        0.85,
        0.85,
        scale,
      ),
    );
  }

  features.push(
    buildSculptedHull3dPolygon(
      origin,
      rearY,
      -lampOffsetX * 0.92,
      0.14,
      0.3,
      bearingDeg,
      0.52,
      0.8,
      "#EF4444",
      id,
      0.85,
      0.85,
      scale,
    ),
    buildSculptedHull3dPolygon(
      origin,
      rearY,
      lampOffsetX * 0.92,
      0.14,
      0.3,
      bearingDeg,
      0.52,
      0.8,
      "#EF4444",
      id,
      0.85,
      0.85,
      scale,
    ),
  );
}

/**
 * Generates realistic multi-part 3D extruded automotive forms (wheels, bumpers,
 * headlights/taillights, sculpted hoods, glass greenhouses, canopy roofs & beacons)
 * tailored per Ethiopian fleet tier.
 */
export function buildFleet3dFeatureCollection(
  vehicles: ReadonlyArray<InterpolatedVehicle>,
  zoom = 15,
): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = [];
  const scale = resolveVehicleZoomScale(zoom);

  for (const v of vehicles) {
    const statusAccent = vehicleStatusColor(v.status, v.isPlayerDriver);
    const palette = tierBodyColor(v.tier, v.status, v.isPlayerDriver);
    const shadowOrigin = localMetersToLngLat(v.position, 0.45, 0.55, v.bearing);

    // 1. Directional ground cast shadow (always index 0 for first vehicle: 9-coord closed hull)
    features.push(
      buildSculptedHull3dPolygon(
        shadowOrigin,
        0,
        0,
        v.tier === "cargo" ? 6.4 : v.tier === "minivan" ? 5.2 : v.tier === "economy" ? 4.6 : 3.2,
        v.tier === "cargo" ? 2.4 : 2.05,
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
          v.tier === "cargo" ? 7.2 : 5.6,
          3.4,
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

    switch (v.tier) {
      case "bajaj": {
        // Authentic 3-wheeler wheel layout: 1 front tire + 2 rear tires
        appendWheel(features, v.position, 1.05, 0, v.bearing, v.id, scale, 0.56, 0.28);
        appendWheel(features, v.position, -0.82, -0.78, v.bearing, v.id, scale, 0.56, 0.28);
        appendWheel(features, v.position, -0.82, 0.78, v.bearing, v.id, scale, 0.56, 0.28);
        // Dark bumper / chassis pan + front headlamp + rear taillights
        features.push(
          buildSculptedHull3dPolygon(v.position, -0.1, 0, 2.75, 1.62, v.bearing, 0.08, 0.34, "#1E293B", v.id, 0.45, 0.9, scale),
        );
        appendHeadAndTailLights(features, v.position, 1.38, -1.44, 0.54, v.bearing, v.id, scale, true);
        // Front tapered scooter cowling & mudguard + rear passenger tub
        features.push(
          buildSculptedHull3dPolygon(v.position, 0.95, 0, 1.15, 1.05, v.bearing, 0.3, 1.02, palette.mid, v.id, 0.36, 0.88, scale),
          buildSculptedHull3dPolygon(v.position, -0.45, 0, 2.15, 1.68, v.bearing, 0.3, 1.08, palette.lower, v.id, 0.76, 0.86, scale),
          // Windshield & canopy supports
          buildSculptedHull3dPolygon(v.position, 0.38, 0, 0.72, 1.44, v.bearing, 1.02, 1.72, palette.glass, v.id, 0.72, 0.92, scale),
          // Open canopy trim + bright roof awning + status beacon
          buildSculptedHull3dPolygon(v.position, -0.32, 0, 2.25, 1.62, v.bearing, 1.68, 1.88, palette.secondary ?? palette.mid, v.id, 0.8, 0.88, scale),
          buildSculptedHull3dPolygon(v.position, -0.32, 0, 2.02, 1.44, v.bearing, 1.88, 2.04, palette.upper, v.id, 0.82, 0.88, scale),
          buildSculptedHull3dPolygon(v.position, -0.12, 0, 0.55, 0.7, v.bearing, 2.04, 2.26, statusAccent, v.id, 0.75, 0.75, scale),
        );
        break;
      }

      case "economy": {
        // 4 rubber wheels
        appendWheel(features, v.position, 1.35, -0.94, v.bearing, v.id, scale);
        appendWheel(features, v.position, 1.35, 0.94, v.bearing, v.id, scale);
        appendWheel(features, v.position, -1.35, -0.94, v.bearing, v.id, scale);
        appendWheel(features, v.position, -1.35, 0.94, v.bearing, v.id, scale);
        // Dark bumper / rocker skirt + dual headlights & taillights
        features.push(
          buildSculptedHull3dPolygon(v.position, 0, 0, 4.5, 1.88, v.bearing, 0.14, 0.42, "#1E293B", v.id, 0.68, 0.78, scale),
        );
        appendHeadAndTailLights(features, v.position, 2.22, -2.22, 0.64, v.bearing, v.id, scale, false);
        // Sculpted main sedan body (hood + beltline + trunk), dark glass greenhouse, roof panel, taxi beacon
        features.push(
          buildSculptedHull3dPolygon(v.position, 0, 0, 4.42, 1.86, v.bearing, 0.42, 0.96, palette.mid, v.id, 0.66, 0.78, scale),
          buildSculptedHull3dPolygon(v.position, 1.42, 0, 1.25, 1.66, v.bearing, 0.96, 1.04, palette.lower, v.id, 0.68, 0.92, scale),
          buildSculptedHull3dPolygon(v.position, -0.22, 0, 2.45, 1.62, v.bearing, 0.96, 1.54, palette.glass, v.id, 0.72, 0.78, scale),
          buildSculptedHull3dPolygon(v.position, -0.28, 0, 1.75, 1.42, v.bearing, 1.54, 1.74, palette.upper, v.id, 0.84, 0.84, scale),
          buildSculptedHull3dPolygon(v.position, 0.04, 0, 0.48, 0.78, v.bearing, 1.74, 1.98, statusAccent, v.id, 0.8, 0.8, scale),
        );
        break;
      }

      case "minivan": {
        // 4 rubber wheels
        appendWheel(features, v.position, 1.55, -1.04, v.bearing, v.id, scale, 0.78, 0.36);
        appendWheel(features, v.position, 1.55, 1.04, v.bearing, v.id, scale, 0.78, 0.36);
        appendWheel(features, v.position, -1.55, -1.04, v.bearing, v.id, scale, 0.78, 0.36);
        appendWheel(features, v.position, -1.55, 1.04, v.bearing, v.id, scale, 0.78, 0.36);
        // Dark bumper / chassis skirt + front & rear lamps
        features.push(
          buildSculptedHull3dPolygon(v.position, 0, 0, 5.1, 2.08, v.bearing, 0.16, 0.48, "#1E293B", v.id, 0.76, 0.88, scale),
        );
        appendHeadAndTailLights(features, v.position, 2.52, -2.52, 0.72, v.bearing, v.id, scale, false);
        // Classic Ethiopian blue-and-white two-tone taxi minivan silhouette + panoramic window band
        features.push(
          buildSculptedHull3dPolygon(v.position, 0, 0, 5.02, 2.04, v.bearing, 0.48, 1.05, palette.lower, v.id, 0.74, 0.88, scale),
          buildSculptedHull3dPolygon(v.position, -0.05, 0, 4.78, 1.98, v.bearing, 1.05, 1.25, palette.mid, v.id, 0.78, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.08, 0, 4.18, 1.86, v.bearing, 1.25, 1.82, palette.glass, v.id, 0.8, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, -0.14, 0, 3.68, 1.78, v.bearing, 1.82, 2.06, palette.upper, v.id, 0.86, 0.9, scale),
          buildSculptedHull3dPolygon(v.position, 0.28, 0, 0.65, 0.95, v.bearing, 2.06, 2.34, statusAccent, v.id, 0.8, 0.8, scale),
        );
        break;
      }

      case "cargo": {
        // 4 heavy-duty truck tires
        appendWheel(features, v.position, 2.0, -1.12, v.bearing, v.id, scale, 0.92, 0.42);
        appendWheel(features, v.position, 2.0, 1.12, v.bearing, v.id, scale, 0.92, 0.42);
        appendWheel(features, v.position, -1.75, -1.16, v.bearing, v.id, scale, 0.92, 0.44);
        appendWheel(features, v.position, -1.75, 1.16, v.bearing, v.id, scale, 0.92, 0.44);
        // Heavy dark steel frame chassis + lights
        features.push(
          buildSculptedHull3dPolygon(v.position, 0, 0, 6.2, 2.24, v.bearing, 0.18, 0.78, "#334155", v.id, 0.84, 0.92, scale),
        );
        appendHeadAndTailLights(features, v.position, 3.06, -3.06, 0.82, v.bearing, v.id, scale, false);
        // Tilt-forward front cab + dark cab windshield + rear cargo box with separation gap + roof cap
        features.push(
          buildSculptedHull3dPolygon(v.position, 2.05, 0, 1.92, 2.1, v.bearing, 0.78, 1.62, palette.lower, v.id, 0.76, 0.94, scale),
          buildSculptedHull3dPolygon(v.position, 2.0, 0, 1.74, 1.96, v.bearing, 1.62, 2.2, palette.glass, v.id, 0.8, 0.95, scale),
          buildSculptedHull3dPolygon(v.position, 1.95, 0, 1.56, 1.9, v.bearing, 2.2, 2.42, palette.upper, v.id, 0.84, 0.95, scale),
          buildSculptedHull3dPolygon(v.position, -1.08, 0, 3.88, 2.28, v.bearing, 0.78, 2.75, palette.mid, v.id, 0.96, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, -1.08, 0, 3.74, 2.16, v.bearing, 2.75, 2.95, palette.upper, v.id, 0.96, 0.96, scale),
          buildSculptedHull3dPolygon(v.position, 1.9, 0, 0.65, 0.95, v.bearing, 2.42, 2.72, statusAccent, v.id, 0.82, 0.82, scale),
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
