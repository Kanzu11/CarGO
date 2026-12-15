import type { Feature, FeatureCollection, Geometry, Polygon, Position } from "geojson";
import type { LngLat } from "@/types/fleet";

export const DEFAULT_UNMEASURED_WALL_H = 6.8;
const MAX_SCULPTED_BUILDINGS = 300;
const DEDUPE_GRID_DEG = 0.00004; // ~4.4m at Ethiopian latitudes
const EARTH_M_PER_DEG_LAT = 111_320;
export const SCULPTOR_BOUNDS_PAD_DEG = 0.0045; // ~500m wider colored building perimeter
const MAX_FEATURE_CACHE_ENTRIES = 2500;

export interface BoundsBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface RawBuildingInput {
  id?: string | number;
  geometry: Geometry;
  properties: Record<string, unknown>;
  sourceHint?: "overture" | "osm";
}

export interface RingMetrics {
  signedAreaDeg2: number;
  approxAreaM2: number;
  centroid: LngLat;
  isCCW: boolean;
  spanM: number;
}

export type SculptedFeature = Feature<
  Polygon,
  {
    color: string;
    height: number;
    base: number;
    kind: string;
  }
>;

const ETHIOPIAN_ROOF_PALETTE = [
  "#7B8794", // galvanized zinc sheet
  "#A94E3D", // terracotta iron sheet
  "#3F668A", // slate-blue roofing
  "#856A4C", // weathered bronze sheet
  "#386A54", // highland forest-green sheet
  "#B58654", // warm sandstone tile
] as const;

const SCULPTED_FEATURE_CACHE = new Map<string, SculptedFeature[]>();

const COMMERCIAL_CATEGORIES = new Set([
  "commercial",
  "retail",
  "office",
  "hotel",
  "supermarket",
  "mall",
  "bank",
  "university",
  "college",
  "hospital",
  "civic",
  "public",
  "government",
  "embassy",
  "museum",
  "apartments",
  "apartment",
  "condominium",
  "dormitory",
  "warehouse",
  "industrial",
]);

function closeRing(ring: ReadonlyArray<Position>): LngLat[] {
  const pts: LngLat[] = [];
  for (const pt of ring) {
    const lng = pt[0];
    const lat = pt[1];
    if (typeof lng === "number" && Number.isFinite(lng) && typeof lat === "number" && Number.isFinite(lat)) {
      pts.push([lng, lat]);
    }
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return pts;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    pts.push([first[0], first[1]]);
  }
  return pts;
}

/**
 * Computes Shoelace signed area, approximate area in m^2, centroid,
 * winding orientation (CCW in lng/lat XY plane), and bounding span in meters.
 */
export function polygonSignedAreaAndCentroid(ring: ReadonlyArray<Position>): RingMetrics {
  const closed = closeRing(ring);
  const first = closed[0];
  if (closed.length < 4 || !first) {
    return {
      signedAreaDeg2: 0,
      approxAreaM2: 0,
      centroid: first ?? [0, 0],
      isCCW: true,
      spanM: 0,
    };
  }

  let crossSum = 0;
  let cxSum = 0;
  let cySum = 0;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (let i = 0; i < closed.length - 1; i++) {
    const p0 = closed[i];
    const p1 = closed[i + 1];
    if (!p0 || !p1) continue;
    const x0 = p0[0];
    const y0 = p0[1];
    const x1 = p1[0];
    const y1 = p1[1];

    if (x0 < minLng) minLng = x0;
    if (x0 > maxLng) maxLng = x0;
    if (y0 < minLat) minLat = y0;
    if (y0 > maxLat) maxLat = y0;

    const cross = x0 * y1 - x1 * y0;
    crossSum += cross;
    cxSum += (x0 + x1) * cross;
    cySum += (y0 + y1) * cross;
  }

  const signedAreaDeg2 = crossSum * 0.5;
  const avgLat = (minLat + maxLat) * 0.5;
  const cosLat = Math.max(0.2, Math.cos((avgLat * Math.PI) / 180));
  const mPerDegLng = EARTH_M_PER_DEG_LAT * cosLat;

  const centroid: LngLat =
    Math.abs(crossSum) > 1e-18
      ? [cxSum / (3 * crossSum), cySum / (3 * crossSum)]
      : [(minLng + maxLng) * 0.5, (minLat + maxLat) * 0.5];

  const approxAreaM2 = Math.abs(signedAreaDeg2) * EARTH_M_PER_DEG_LAT * mPerDegLng;
  const dxM = (maxLng - minLng) * mPerDegLng;
  const dyM = (maxLat - minLat) * EARTH_M_PER_DEG_LAT;
  const spanM = Math.hypot(dxM, dyM);

  return {
    signedAreaDeg2,
    approxAreaM2,
    centroid,
    isCCW: signedAreaDeg2 >= 0,
    spanM,
  };
}

/**
 * Ray-casting check ensuring a pivot lies strictly inside the real building footprint
 * so concave U-shaped or courtyard wings never invert or self-intersect when inset.
 */
export function pointInRing(pt: LngLat, ring: ReadonlyArray<Position>): boolean {
  const closed = closeRing(ring);
  if (closed.length < 4) return false;

  const px = pt[0];
  const py = pt[1];
  let inside = false;

  for (let i = 0; i < closed.length - 1; i++) {
    const pi = closed[i];
    const pj = closed[i + 1];
    if (!pi || !pj) continue;
    const xi = pi[0];
    const yi = pi[1];
    const xj = pj[0];
    const yj = pj[1];

    const intersects =
      (yi > py) !== (yj > py) &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-16) + xi;
    if (intersects) inside = !inside;
  }

  return inside;
}

/**
 * Normalizes a linear ring winding order (CCW for outer shell, CW for interior holes).
 */
export function orientRing(ring: ReadonlyArray<Position>, ccw: boolean): LngLat[] {
  const closed = closeRing(ring);
  if (closed.length < 4) return closed;
  const { isCCW } = polygonSignedAreaAndCentroid(closed);
  if (isCCW === ccw) return closed;
  return closeRing([...closed].reverse());
}

/**
 * Uniformly scales every vertex of a real building polygon around a pivot point,
 * preserving the real structure's exact angle and proportions.
 */
export function scaleRingAroundPoint(
  ring: ReadonlyArray<Position>,
  pivot: LngLat,
  scale: number,
): LngLat[] {
  const closed = closeRing(ring);
  const scaled: LngLat[] = closed.map((pt) => [
    pivot[0] + (pt[0] - pivot[0]) * scale,
    pivot[1] + (pt[1] - pivot[1]) * scale,
  ]);
  return closeRing(scaled);
}

function translateRing(ring: ReadonlyArray<LngLat>, dLng: number, dLat: number): LngLat[] {
  return ring.map((pt) => [pt[0] + dLng, pt[1] + dLat]);
}

/**
 * Builds a GeoJSON Polygon with a hollow center `[outerCCW, innerCW]` for
 * recessed rooftop parapet walls. Returns `null` for concave shapes where scaling
 * toward the centroid could cross an edge.
 */
export function buildHollowWallPolygon(
  outerRing: ReadonlyArray<Position>,
  wallThicknessFactor = 0.14,
  pivot?: LngLat,
): Polygon | null {
  const metrics = polygonSignedAreaAndCentroid(outerRing);
  if (metrics.approxAreaM2 < 24) return null;

  const center = pivot ?? metrics.centroid;
  if (!pointInRing(center, outerRing)) return null;

  const clampedThickness = Math.min(0.42, Math.max(0.05, wallThicknessFactor));
  const outerCCW = orientRing(outerRing, true);
  const innerScaled = scaleRingAroundPoint(outerCCW, center, 1 - clampedThickness);
  const innerCW = orientRing(innerScaled, false);

  return {
    type: "Polygon",
    coordinates: [outerCCW, innerCW],
  };
}

function positiveFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw === "string") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function extractCategory(props: Record<string, unknown>): string {
  const raw = props.class ?? props.subtype ?? props.building ?? "";
  return typeof raw === "string" ? raw.toLowerCase().trim() : "";
}

function deterministicHash(centroid: LngLat): number {
  const x = Math.round(centroid[0] * 100_000);
  const y = Math.round(centroid[1] * 100_000);
  const h = (x * 73856093) ^ (y * 19349663);
  return Math.abs(h);
}

function resolveBuildingHeight(
  props: Record<string, unknown>,
  metrics: RingMetrics,
  category: string,
): { height: number; measured: boolean; baseWallHeight: number } {
  const direct =
    positiveFiniteNumber(props.render_height) ?? positiveFiniteNumber(props.height);
  if (direct !== null) {
    return {
      height: Math.max(3, Math.min(180, direct)),
      measured: true,
      baseWallHeight: Math.max(3, Math.min(180, direct)),
    };
  }

  const floors =
    positiveFiniteNumber(props.num_floors) ??
    positiveFiniteNumber(props["building:levels"]);
  if (floors !== null) {
    const h = Math.max(3.5, Math.min(180, floors * 3.6));
    return { height: h, measured: true, baseWallHeight: h };
  }

  // Unmeasured footprint: keep residential small buildings at DEFAULT_UNMEASURED_WALL_H,
  // while sculpting realistic multi-story massing onto large unmeasured commercial/civic footprints.
  const hash = deterministicHash(metrics.centroid);
  const isLargeUrbanMass =
    metrics.approxAreaM2 >= 420 &&
    (COMMERCIAL_CATEGORIES.has(category) || metrics.approxAreaM2 >= 900);

  if (isLargeUrbanMass) {
    const extraMeters =
      metrics.approxAreaM2 >= 1800
        ? 10 + (hash % 7)
        : 5 + (hash % 6);
    const targetH = Math.min(28, DEFAULT_UNMEASURED_WALL_H + extraMeters);
    return {
      height: targetH,
      measured: false,
      baseWallHeight: DEFAULT_UNMEASURED_WALL_H,
    };
  }

  return {
    height: DEFAULT_UNMEASURED_WALL_H,
    measured: false,
    baseWallHeight: DEFAULT_UNMEASURED_WALL_H,
  };
}

function resolveRoofColor(
  props: Record<string, unknown>,
  centroid: LngLat,
): string {
  const rawRoof = props.roof_color ?? props["roof:colour"];
  if (typeof rawRoof === "string" && /^#[0-9a-fA-F]{6}$/.test(rawRoof.trim())) {
    return rawRoof.trim();
  }
  const hash = deterministicHash(centroid);
  return ETHIOPIAN_ROOF_PALETTE[hash % ETHIOPIAN_ROOF_PALETTE.length] ?? "#7B8794";
}

function makeSculptedFeature(
  polygon: Polygon,
  base: number,
  height: number,
  color: string,
  kind: string,
): SculptedFeature {
  return {
    type: "Feature",
    properties: {
      base: Number(base.toFixed(2)),
      height: Number(height.toFixed(2)),
      color,
      kind,
    },
    geometry: polygon,
  };
}

function extractPrimaryRing(geom: Geometry): Position[] | null {
  if (geom.type === "Polygon") {
    return geom.coordinates[0] ?? null;
  }
  if (geom.type === "MultiPolygon") {
    let bestRing: Position[] | null = null;
    let bestArea = 0;
    for (const polyCoords of geom.coordinates) {
      const candidate = polyCoords[0];
      if (!candidate) continue;
      const m = polygonSignedAreaAndCentroid(candidate);
      if (m.approxAreaM2 > bestArea) {
        bestArea = m.approxAreaM2;
        bestRing = candidate;
      }
    }
    return bestRing;
  }
  return null;
}

/**
 * Sculpts overhanging eaves, 3-tier hipped roofs, floor belt cornices,
 * hollow perimeter rooftop parapets, and penthouses onto one real building polygon.
 */
export function sculptRealBuildingFeature(raw: RawBuildingInput): SculptedFeature[] {
  const outerRing = extractPrimaryRing(raw.geometry);
  if (!outerRing || outerRing.length < 4) return [];

  const metrics = polygonSignedAreaAndCentroid(outerRing);
  if (metrics.approxAreaM2 < 14 || metrics.spanM < 3.5) return [];

  const props = raw.properties ?? {};
  const category = extractCategory(props);
  const { height: targetH, measured, baseWallHeight } = resolveBuildingHeight(
    props,
    metrics,
    category,
  );
  const rawMinH =
    positiveFiniteNumber(props.min_height) ??
    positiveFiniteNumber(props.render_min_height) ??
    0;
  if (rawMinH >= targetH) return [];

  const outerCCW = orientRing(outerRing, true);
  const centroid = metrics.centroid;
  const centroidInside = pointInRing(centroid, outerCCW);
  const features: SculptedFeature[] = [];

  // For large unmeasured commercial/civic buildings whose vector wall ends at DEFAULT_UNMEASURED_WALL_H,
  // raise an authentic architectural upper facade massing strictly on the real footprint.
  if (!measured && targetH > baseWallHeight + 0.5) {
    features.push(
      makeSculptedFeature(
        { type: "Polygon", coordinates: [outerCCW] },
        baseWallHeight - 0.15,
        targetH - 0.3,
        category === "hospital" || category === "university" ? "#E8E2D6" : "#DBD3C5",
        "upper-massing",
      ),
    );
  }

  // Tier 1: Low-Rise Houses, Villas & Neighborhood Shops (< 11m)
  if (targetH < 11) {
    const roofColor = resolveRoofColor(props, centroid);
    const eaveColor = "#3B4048";

    if (centroidInside) {
      const eaveRing = scaleRingAroundPoint(outerCCW, centroid, 1.032);
      features.push(
        makeSculptedFeature(
          { type: "Polygon", coordinates: [eaveRing] },
          Math.max(0.5, targetH - 0.25),
          targetH + 0.08,
          eaveColor,
          "low-eave",
        ),
      );

      // 3-tier sloped hipped roof rising proportionately to footprint span
      const roofRise = Math.min(2.6, Math.max(1.25, metrics.spanM * 0.14));
      const tierScales = [0.84, 0.56, 0.28] as const;
      const tierStarts = [0.05, 0.38, 0.7] as const;
      const tierEnds = [0.44, 0.76, 1.0] as const;

      for (let i = 0; i < 3; i++) {
        const scale = tierScales[i] ?? 0.5;
        const startRatio = tierStarts[i] ?? 0;
        const endRatio = tierEnds[i] ?? 1;
        const tierRing = scaleRingAroundPoint(outerCCW, centroid, scale);
        features.push(
          makeSculptedFeature(
            { type: "Polygon", coordinates: [tierRing] },
            targetH + roofRise * startRatio,
            targetH + roofRise * endRatio,
            roofColor,
            `hipped-tier-${i + 1}`,
          ),
        );
      }
    } else {
      // Concave L/U courtyard building safety fallback: clean raised fascia roof rim
      features.push(
        makeSculptedFeature(
          { type: "Polygon", coordinates: [outerCCW] },
          targetH - 0.15,
          targetH + 0.35,
          roofColor,
          "concave-fascia-cap",
        ),
      );
    }

    return features;
  }

  // Tier 2: Mid-Rise Commercial, Apartment & Civic Buildings (11m .. 22m)
  if (targetH < 22) {
    if (centroidInside) {
      // Projecting concrete floor-slab belt cornices
      const bandInterval = 4.2;
      for (let hBand = 6.8; hBand <= targetH - 1.4; hBand += bandInterval) {
        const corniceRing = scaleRingAroundPoint(outerCCW, centroid, 1.02);
        features.push(
          makeSculptedFeature(
            { type: "Polygon", coordinates: [corniceRing] },
            hBand,
            hBand + 0.26,
            "#EAE4D7",
            "floor-cornice",
          ),
        );
      }

      // Recessed rooftop terrace deck inside the perimeter parapet
      features.push(
        makeSculptedFeature(
          { type: "Polygon", coordinates: [outerCCW] },
          Math.max(1, targetH - 0.25),
          targetH + 0.05,
          "#9E9689",
          "roof-terrace-deck",
        ),
      );

      // Hollow perimeter rooftop parapet wall `[outerCCW, innerCW]`
      const parapetPoly = buildHollowWallPolygon(outerCCW, 0.14, centroid);
      if (parapetPoly) {
        features.push(
          makeSculptedFeature(
            parapetPoly,
            targetH,
            targetH + 0.92,
            "#E5DEC9",
            "mid-parapet",
          ),
        );
      }

      // Offset rooftop stairwell / HVAC penthouse on buildings >= 110 m^2
      const anchorPt = outerCCW[0];
      if (metrics.approxAreaM2 >= 110 && anchorPt) {
        const offsetVecLng = (anchorPt[0] - centroid[0]) * 0.24;
        const offsetVecLat = (anchorPt[1] - centroid[1]) * 0.24;
        const penthouseBase = scaleRingAroundPoint(outerCCW, centroid, 0.24);
        const penthouseShifted = translateRing(
          penthouseBase,
          offsetVecLng,
          offsetVecLat,
        );
        features.push(
          makeSculptedFeature(
            { type: "Polygon", coordinates: [penthouseShifted] },
            targetH,
            targetH + 2.2,
            "#D3CBC0",
            "mid-penthouse",
          ),
        );
        const penthouseCap = scaleRingAroundPoint(
          penthouseShifted,
          [centroid[0] + offsetVecLng, centroid[1] + offsetVecLat],
          0.86,
        );
        features.push(
          makeSculptedFeature(
            { type: "Polygon", coordinates: [penthouseCap] },
            targetH + 2.15,
            targetH + 2.45,
            "#475569",
            "mid-penthouse-cap",
          ),
        );
      }
    } else {
      // Concave mid-rise safety: slim top parapet cap flush on outline
      features.push(
        makeSculptedFeature(
          { type: "Polygon", coordinates: [outerCCW] },
          targetH - 0.1,
          targetH + 0.45,
          "#E5DEC9",
          "concave-mid-cap",
        ),
      );
    }

    return features;
  }

  // Tier 3: High-Rise Real Towers (>= 22m)
  if (centroidInside) {
    // Podium + upper structural cornice ledges
    for (const hLedge of [7.6, 15.2, targetH - 1.1]) {
      if (hLedge > targetH - 0.6) continue;
      const ledgeRing = scaleRingAroundPoint(outerCCW, centroid, 1.024);
      features.push(
        makeSculptedFeature(
          { type: "Polygon", coordinates: [ledgeRing] },
          hLedge,
          hLedge + 0.34,
          "#CBD5E1",
          "tower-ledge",
        ),
      );
    }

    // Stepped glass crown tier
    const crownRing = scaleRingAroundPoint(outerCCW, centroid, 0.82);
    const crownTop = targetH + 3.6;
    features.push(
      makeSculptedFeature(
        { type: "Polygon", coordinates: [crownRing] },
        targetH - 0.2,
        crownTop,
        "#3E566E",
        "tower-glass-crown",
      ),
    );

    // Hollow crown parapet rim
    const crownParapet = buildHollowWallPolygon(crownRing, 0.16, centroid);
    if (crownParapet) {
      features.push(
        makeSculptedFeature(
          crownParapet,
          crownTop - 0.05,
          crownTop + 0.95,
          "#DCE3EC",
          "tower-crown-parapet",
        ),
      );
    }

    // Rooftop mechanical bulkhead
    const coreRing = scaleRingAroundPoint(outerCCW, centroid, 0.32);
    features.push(
      makeSculptedFeature(
        { type: "Polygon", coordinates: [coreRing] },
        crownTop - 0.05,
        crownTop + 2.3,
        "#64748B",
        "tower-mechanical-core",
      ),
    );
  } else {
    features.push(
      makeSculptedFeature(
        { type: "Polygon", coordinates: [outerCCW] },
        targetH - 0.15,
        targetH + 0.65,
        "#CBD5E1",
        "concave-tower-cap",
      ),
    );
  }

  return features;
}

/**
 * Fast bounding-box pre-filter (~110m padded) so offscreen tile geometries
 * are skipped before computing centroids or extruded geometry.
 */
export function isGeometryNearBounds(geom: Geometry, bounds: BoundsBox): boolean {
  let ring: Position[] | undefined;
  if (geom.type === "Polygon") {
    ring = geom.coordinates[0];
  } else if (geom.type === "MultiPolygon") {
    ring = geom.coordinates[0]?.[0];
  }
  if (!ring || ring.length === 0) return false;

  const w = bounds.west - SCULPTOR_BOUNDS_PAD_DEG;
  const e = bounds.east + SCULPTOR_BOUNDS_PAD_DEG;
  const s = bounds.south - SCULPTOR_BOUNDS_PAD_DEG;
  const n = bounds.north + SCULPTOR_BOUNDS_PAD_DEG;

  const first = ring[0];
  if (first && typeof first[0] === "number" && typeof first[1] === "number") {
    if (first[0] >= w && first[0] <= e && first[1] >= s && first[1] <= n) {
      return true;
    }
  }

  for (let i = 1; i < ring.length; i++) {
    const pt = ring[i];
    if (pt && typeof pt[0] === "number" && typeof pt[1] === "number") {
      if (pt[0] >= w && pt[0] <= e && pt[1] >= s && pt[1] <= n) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deduplicates overlapping Overture + OSM real footprints on a ~4.4m centroid grid,
 * sorts nearest-first to the viewport center, caps at 180 real buildings, and sculpts them.
 */
export function sculptBuildingBatch(
  inputs: RawBuildingInput[],
  viewportCenter: LngLat,
  bounds?: BoundsBox,
): FeatureCollection<Polygon, SculptedFeature["properties"]> {
  interface Candidate {
    raw: RawBuildingInput;
    dist2: number;
    priority: number;
  }

  const deduped = new Map<string, Candidate>();

  for (const raw of inputs) {
    if (bounds && !isGeometryNearBounds(raw.geometry, bounds)) continue;
    const ring = extractPrimaryRing(raw.geometry);
    if (!ring || ring.length < 4) continue;

    const metrics = polygonSignedAreaAndCentroid(ring);
    if (metrics.approxAreaM2 < 14) continue;

    const gx = Math.round(metrics.centroid[0] / DEDUPE_GRID_DEG);
    const gy = Math.round(metrics.centroid[1] / DEDUPE_GRID_DEG);
    const key = `${gx}:${gy}`;

    const props = raw.properties ?? {};
    const hasMeasured =
      positiveFiniteNumber(props.height) !== null ||
      positiveFiniteNumber(props.render_height) !== null ||
      positiveFiniteNumber(props.num_floors) !== null;

    // Prefer measured over unmeasured, and Overture over OSM on equal footing
    const priority =
      (hasMeasured ? 2 : 0) + (raw.sourceHint === "overture" ? 1 : 0);

    const dx = metrics.centroid[0] - viewportCenter[0];
    const dy = metrics.centroid[1] - viewportCenter[1];
    const dist2 = dx * dx + dy * dy;

    const existing = deduped.get(key);
    if (!existing || priority > existing.priority) {
      deduped.set(key, { raw, dist2, priority });
    }
  }

  const nearest = Array.from(deduped.values())
    .sort((a, b) => a.dist2 - b.dist2)
    .slice(0, MAX_SCULPTED_BUILDINGS);

  const features: SculptedFeature[] = [];
  for (const item of nearest) {
    const props = item.raw.properties ?? {};
    const ring = extractPrimaryRing(item.raw.geometry);
    const firstPt = ring?.[0];
    const cacheKey =
      firstPt && typeof firstPt[0] === "number" && typeof firstPt[1] === "number"
        ? `${firstPt[0].toFixed(6)}:${firstPt[1].toFixed(6)}:${String(props.render_height ?? props.height ?? props.num_floors ?? "")}:${String(props.class ?? props.building ?? "")}:${String(props.roof_color ?? props["roof:colour"] ?? "")}:${ring?.length ?? 0}`
        : null;

    let sculpted: SculptedFeature[] | undefined;
    if (cacheKey) {
      sculpted = SCULPTED_FEATURE_CACHE.get(cacheKey);
    }
    if (!sculpted) {
      sculpted = sculptRealBuildingFeature(item.raw);
      if (cacheKey) {
        if (SCULPTED_FEATURE_CACHE.size >= MAX_FEATURE_CACHE_ENTRIES) {
          const oldest = SCULPTED_FEATURE_CACHE.keys().next().value;
          if (oldest) SCULPTED_FEATURE_CACHE.delete(oldest);
        }
        SCULPTED_FEATURE_CACHE.set(cacheKey, sculpted);
      }
    }

    for (const f of sculpted) {
      features.push(f);
    }
  }

  return {
    type: "FeatureCollection",
    features,
  };
}
