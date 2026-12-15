import type { Tier } from "@/types/fleet";
import { cn } from "@/lib/cn";

export interface IsoPoint3D {
  x: number;
  y: number;
  z: number;
}

export interface IsoScreenPoint {
  x: number;
  y: number;
}

export interface IsoProjectionOptions {
  cx?: number;
  cy?: number;
  scale?: number;
}

interface IsoBoxSpec {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  topX0?: number;
  topX1?: number;
  topY0?: number;
  topY1?: number;
  topFill: string;
  sideFill: string;
  frontFill: string;
  stroke?: string;
  opacity?: number;
}

/**
 * Projects a 3D meter-space coordinate onto the isometric preview plane.
 * +x points forward-right, +y points left-down toward the viewer, +z points up.
 */
export function projectIsoPoint(
  point: IsoPoint3D,
  options: IsoProjectionOptions = {},
): IsoScreenPoint {
  const cx = options.cx ?? 60;
  const cy = options.cy ?? 50;
  const scale = options.scale ?? 1;

  return {
    x: Number((cx + (point.x * 11.4 - point.y * 10.6) * scale).toFixed(2)),
    y: Number((cy + (point.x * 4.8 + point.y * 5.6 - point.z * 11.8) * scale).toFixed(2)),
  };
}

function toPointsString(pts: IsoPoint3D[], proj: IsoProjectionOptions): string {
  return pts
    .map((p) => {
      const s = projectIsoPoint(p, proj);
      return `${s.x},${s.y}`;
    })
    .join(" ");
}

function IsoPrism({
  box,
  proj,
}: {
  box: IsoBoxSpec;
  proj: IsoProjectionOptions;
}) {
  const tx0 = box.topX0 ?? box.x0;
  const tx1 = box.topX1 ?? box.x1;
  const ty0 = box.topY0 ?? box.y0;
  const ty1 = box.topY1 ?? box.y1;

  // Painter's order for camera at (+x, +y, +z): side (+y), front (+x), then top (+z).
  const sideFace = toPointsString(
    [
      { x: box.x0, y: box.y1, z: box.z0 },
      { x: box.x1, y: box.y1, z: box.z0 },
      { x: tx1, y: ty1, z: box.z1 },
      { x: tx0, y: ty1, z: box.z1 },
    ],
    proj,
  );

  const frontFace = toPointsString(
    [
      { x: box.x1, y: box.y0, z: box.z0 },
      { x: box.x1, y: box.y1, z: box.z0 },
      { x: tx1, y: ty1, z: box.z1 },
      { x: tx1, y: ty0, z: box.z1 },
    ],
    proj,
  );

  const topFace = toPointsString(
    [
      { x: tx0, y: ty0, z: box.z1 },
      { x: tx1, y: ty0, z: box.z1 },
      { x: tx1, y: ty1, z: box.z1 },
      { x: tx0, y: ty1, z: box.z1 },
    ],
    proj,
  );

  const stroke = box.stroke ?? "rgba(15, 23, 42, 0.24)";

  return (
    <g opacity={box.opacity ?? 1}>
      <polygon points={sideFace} fill={box.sideFill} stroke={stroke} strokeWidth={0.45} strokeLinejoin="round" />
      <polygon points={frontFace} fill={box.frontFill} stroke={stroke} strokeWidth={0.45} strokeLinejoin="round" />
      <polygon points={topFace} fill={box.topFill} stroke={stroke} strokeWidth={0.45} strokeLinejoin="round" />
    </g>
  );
}

function IsoWheel({
  cx,
  y,
  cz,
  radius,
  depth = 0.16,
  proj,
}: {
  cx: number;
  y: number;
  cz: number;
  radius: number;
  depth?: number;
  proj: IsoProjectionOptions;
}) {
  const segments = 14;
  const outerPts: IsoPoint3D[] = [];
  const treadPts: IsoPoint3D[] = [];
  const rimPts: IsoPoint3D[] = [];
  const hubPts: IsoPoint3D[] = [];

  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    outerPts.push({ x: cx + radius * cos, y, z: cz + radius * sin });
    treadPts.push({ x: cx + radius * cos, y: y - depth, z: cz + radius * sin });
    rimPts.push({ x: cx + radius * 0.58 * cos, y: y + 0.01, z: cz + radius * 0.58 * sin });
    hubPts.push({ x: cx + radius * 0.22 * cos, y: y + 0.02, z: cz + radius * 0.22 * sin });
  }

  return (
    <g>
      <polygon points={toPointsString(treadPts, proj)} fill="#020617" />
      <polygon
        points={toPointsString(outerPts, proj)}
        fill="#1E293B"
        stroke="#020617"
        strokeWidth={0.6}
      />
      <polygon points={toPointsString(rimPts, proj)} fill="#CBD5E1" />
      <polygon points={toPointsString(hubPts, proj)} fill="#64748B" />
    </g>
  );
}

function IsoShadow({
  x0,
  x1,
  y0,
  y1,
  proj,
}: {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  proj: IsoProjectionOptions;
}) {
  const pts = toPointsString(
    [
      { x: x0 - 0.16, y: y0 - 0.14, z: 0 },
      { x: x1 + 0.22, y: y0 - 0.1, z: 0 },
      { x: x1 + 0.24, y: y1 + 0.22, z: 0 },
      { x: x0 - 0.14, y: y1 + 0.18, z: 0 },
    ],
    proj,
  );
  return <polygon points={pts} fill="rgba(2, 6, 23, 0.34)" />;
}

function renderBajaj(proj: IsoProjectionOptions) {
  return (
    <g>
      <IsoShadow x0={-1.3} x1={1.38} y0={-0.78} y1={0.78} proj={proj} />
      {/* Far rear & front tires */}
      <IsoWheel cx={-0.84} y={-0.66} cz={0.28} radius={0.28} proj={proj} />
      <IsoWheel cx={1.06} y={0.08} cz={0.28} radius={0.28} depth={0.2} proj={proj} />

      {/* Black chassis floor pan */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.24,
          x1: 0.94,
          y0: -0.72,
          y1: 0.72,
          z0: 0.18,
          z1: 0.36,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />

      {/* Front single mudguard + sky-blue & yellow Ethiopian Bajaj apron */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.84,
          x1: 1.28,
          y0: -0.22,
          y1: 0.22,
          z0: 0.34,
          z1: 0.66,
          topX1: 1.18,
          topFill: "#0F172A",
          sideFill: "#1E293B",
          frontFill: "#020617",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.42,
          x1: 1.06,
          y0: -0.52,
          y1: 0.52,
          z0: 0.34,
          z1: 1.04,
          topX0: 0.28,
          topX1: 0.82,
          topFill: "#38BDF8",
          sideFill: "#0284C7",
          frontFill: "#0369A1",
        }}
      />
      {/* Iconic yellow front stripe & bright round Bajaj headlamp */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.94,
          x1: 1.08,
          y0: -0.46,
          y1: 0.46,
          z0: 0.58,
          z1: 0.76,
          topFill: "#FDE047",
          sideFill: "#FACC15",
          frontFill: "#EAB308",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 1.02,
          x1: 1.12,
          y0: -0.14,
          y1: 0.14,
          z0: 0.78,
          z1: 0.96,
          topFill: "#FEF9C3",
          sideFill: "#FEF08A",
          frontFill: "#FDE047",
        }}
      />

      {/* Rear open-sided passenger tub + dark passenger bench seat */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.24,
          x1: -0.08,
          y0: -0.74,
          y1: 0.74,
          z0: 0.34,
          z1: 0.98,
          topFill: "#38BDF8",
          sideFill: "#0284C7",
          frontFill: "#0369A1",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -0.92,
          x1: -0.34,
          y0: -0.58,
          y1: 0.58,
          z0: 0.94,
          z1: 1.18,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />

      {/* Raked Bajaj flat windshield */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.22,
          x1: 0.78,
          y0: -0.62,
          y1: 0.62,
          z0: 1.02,
          z1: 1.66,
          topX0: 0.02,
          topX1: 0.46,
          topY0: -0.56,
          topY1: 0.56,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />

      {/* Canopy rear pillar & curved cream-white Ethiopian Bajaj soft-top roof */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.16,
          x1: -0.96,
          y0: -0.64,
          y1: 0.64,
          z0: 0.98,
          z1: 1.68,
          topFill: "#0284C7",
          sideFill: "#0369A1",
          frontFill: "#075985",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.22,
          x1: 0.52,
          y0: -0.7,
          y1: 0.7,
          z0: 1.66,
          z1: 1.88,
          topX0: -1.12,
          topX1: 0.36,
          topY0: -0.56,
          topY1: 0.56,
          topFill: "#FFFFFF",
          sideFill: "#F1F5F9",
          frontFill: "#E2E8F0",
        }}
      />
      {/* Sky-blue canvas rib, rear spare wheel & near-side rear tire */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -0.48,
          x1: -0.34,
          y0: -0.62,
          y1: 0.62,
          z0: 1.86,
          z1: 1.94,
          topFill: "#38BDF8",
          sideFill: "#0284C7",
          frontFill: "#0369A1",
        }}
      />
      <IsoWheel cx={-1.32} y={0.05} cz={0.58} radius={0.22} depth={0.14} proj={proj} />
      <IsoWheel cx={-0.84} y={0.75} cz={0.28} radius={0.28} proj={proj} />
    </g>
  );
}

function renderCorollaTaxi(proj: IsoProjectionOptions) {
  return (
    <g>
      <IsoShadow x0={-1.92} x1={1.92} y0={-0.86} y1={0.86} proj={proj} />
      <IsoWheel cx={1.18} y={-0.76} cz={0.32} radius={0.32} proj={proj} />
      <IsoWheel cx={-1.16} y={-0.76} cz={0.32} radius={0.32} proj={proj} />

      {/* Dark lower splitter / rocker skirt */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.86,
          x1: 1.86,
          y0: -0.82,
          y1: 0.82,
          z0: 0.18,
          z1: 0.36,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />

      {/* Ethiopian Code-1/3 Toyota Corolla / Vitz sky-blue lower body */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.84,
          x1: 1.84,
          y0: -0.84,
          y1: 0.84,
          z0: 0.34,
          z1: 0.78,
          topX0: -1.78,
          topX1: 1.76,
          topFill: "#38BDF8",
          sideFill: "#0EA5E9",
          frontFill: "#0284C7",
        }}
      />

      {/* Radiator grille, chrome bar & dual crystal headlamps */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 1.8,
          x1: 1.87,
          y0: -0.42,
          y1: 0.42,
          z0: 0.42,
          z1: 0.66,
          topFill: "#1E293B",
          sideFill: "#0F172A",
          frontFill: "#09090B",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 1.82,
          x1: 1.88,
          y0: -0.76,
          y1: -0.48,
          z0: 0.56,
          z1: 0.72,
          topFill: "#FEF9C3",
          sideFill: "#FEF08A",
          frontFill: "#FDE047",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 1.82,
          x1: 1.88,
          y0: 0.48,
          y1: 0.76,
          z0: 0.56,
          z1: 0.72,
          topFill: "#FEF9C3",
          sideFill: "#FEF08A",
          frontFill: "#FDE047",
        }}
      />

      {/* Crisp white upper beltline shoulder & tapered hood/trunk */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.78,
          x1: 1.76,
          y0: -0.82,
          y1: 0.82,
          z0: 0.78,
          z1: 0.96,
          topX0: -1.7,
          topX1: 1.66,
          topY0: -0.76,
          topY1: 0.76,
          topFill: "#FFFFFF",
          sideFill: "#F1F5F9",
          frontFill: "#E2E8F0",
        }}
      />

      {/* Raked dark glass greenhouse + specular windshield gleam */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.32,
          x1: 0.92,
          y0: -0.74,
          y1: 0.74,
          z0: 0.96,
          z1: 1.44,
          topX0: -0.96,
          topX1: 0.44,
          topY0: -0.64,
          topY1: 0.64,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />
      <polygon
        points={toPointsString(
          [
            { x: 0.74, y: -0.36, z: 1.04 },
            { x: 0.78, y: 0.14, z: 1.04 },
            { x: 0.44, y: 0.08, z: 1.42 },
            { x: 0.4, y: -0.34, z: 1.42 },
          ],
          proj,
        )}
        fill="rgba(186, 230, 253, 0.4)"
      />
      <line
        x1={projectIsoPoint({ x: -0.2, y: 0.84, z: 0.42 }, proj).x}
        y1={projectIsoPoint({ x: -0.2, y: 0.84, z: 0.42 }, proj).y}
        x2={projectIsoPoint({ x: -0.18, y: 0.82, z: 0.94 }, proj).x}
        y2={projectIsoPoint({ x: -0.18, y: 0.82, z: 0.94 }, proj).y}
        stroke="rgba(15, 23, 42, 0.32)"
        strokeWidth={0.7}
      />

      {/* Glossy white Corolla roof & signature yellow Ethiopian TAXI crown */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -0.96,
          x1: 0.44,
          y0: -0.64,
          y1: 0.64,
          z0: 1.44,
          z1: 1.56,
          topX0: -0.88,
          topX1: 0.36,
          topY0: -0.6,
          topY1: 0.6,
          topFill: "#FFFFFF",
          sideFill: "#F1F5F9",
          frontFill: "#E2E8F0",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -0.14,
          x1: 0.14,
          y0: -0.34,
          y1: 0.34,
          z0: 1.56,
          z1: 1.74,
          topFill: "#FDE047",
          sideFill: "#FACC15",
          frontFill: "#EAB308",
        }}
      />

      {/* Near-side white side mirror & alloy wheels */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.48,
          x1: 0.68,
          y0: 0.76,
          y1: 0.96,
          z0: 0.96,
          z1: 1.1,
          topFill: "#FFFFFF",
          sideFill: "#E2E8F0",
          frontFill: "#CBD5E1",
        }}
      />
      <IsoWheel cx={1.18} y={0.85} cz={0.32} radius={0.32} proj={proj} />
      <IsoWheel cx={-1.16} y={0.85} cz={0.32} radius={0.32} proj={proj} />
    </g>
  );
}

function renderHiAceMinibus(proj: IsoProjectionOptions) {
  return (
    <g>
      <IsoShadow x0={-2.05} x1={2.02} y0={-0.92} y1={0.92} proj={proj} />
      <IsoWheel cx={1.36} y={-0.84} cz={0.34} radius={0.34} proj={proj} />
      <IsoWheel cx={-1.36} y={-0.84} cz={0.34} radius={0.34} proj={proj} />

      {/* Steel bumper pan & cab-over bull bar */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.98,
          x1: 1.98,
          y0: -0.9,
          y1: 0.9,
          z0: 0.2,
          z1: 0.42,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 1.96,
          x1: 2.08,
          y0: -0.62,
          y1: 0.62,
          z0: 0.3,
          z1: 0.62,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#020617",
        }}
      />

      {/* Ethiopian Toyota HiAce sky-blue lower panels */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.96,
          x1: 1.96,
          y0: -0.9,
          y1: 0.9,
          z0: 0.42,
          z1: 0.94,
          topFill: "#38BDF8",
          sideFill: "#0284C7",
          frontFill: "#0369A1",
        }}
      />
      {/* Headlamps & chrome grille */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 1.94,
          x1: 2.0,
          y0: -0.82,
          y1: -0.52,
          z0: 0.64,
          z1: 0.84,
          topFill: "#FEF9C3",
          sideFill: "#FEF08A",
          frontFill: "#FDE047",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 1.94,
          x1: 2.0,
          y0: 0.52,
          y1: 0.82,
          z0: 0.64,
          z1: 0.84,
          topFill: "#FEF9C3",
          sideFill: "#FEF08A",
          frontFill: "#FDE047",
        }}
      />

      {/* White upper waist beltline + panoramic dark glass window band */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.96,
          x1: 1.94,
          y0: -0.9,
          y1: 0.9,
          z0: 0.94,
          z1: 1.14,
          topFill: "#FFFFFF",
          sideFill: "#F8FAFC",
          frontFill: "#E2E8F0",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.92,
          x1: 1.88,
          y0: -0.86,
          y1: 0.86,
          z0: 1.14,
          z1: 1.66,
          topX0: -1.86,
          topX1: 1.64,
          topY0: -0.8,
          topY1: 0.8,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />

      {/* Crisp white HiAce high roof + steel luggage rack & illuminated front route sign */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.86,
          x1: 1.64,
          y0: -0.8,
          y1: 0.8,
          z0: 1.66,
          z1: 1.84,
          topFill: "#FFFFFF",
          sideFill: "#F1F5F9",
          frontFill: "#E2E8F0",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.56,
          x1: 0.72,
          y0: -0.66,
          y1: -0.54,
          z0: 1.84,
          z1: 1.96,
          topFill: "#CBD5E1",
          sideFill: "#94A3B8",
          frontFill: "#64748B",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -1.56,
          x1: 0.72,
          y0: 0.54,
          y1: 0.66,
          z0: 1.84,
          z1: 1.96,
          topFill: "#CBD5E1",
          sideFill: "#94A3B8",
          frontFill: "#64748B",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -0.62,
          x1: -0.5,
          y0: -0.56,
          y1: 0.56,
          z0: 1.86,
          z1: 1.95,
          topFill: "#E2E8F0",
          sideFill: "#94A3B8",
          frontFill: "#64748B",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -0.16,
          x1: -0.02,
          y0: 0.82,
          y1: 0.87,
          z0: 1.14,
          z1: 1.66,
          topFill: "#FFFFFF",
          sideFill: "#F8FAFC",
          frontFill: "#E2E8F0",
        }}
      />
      <polygon
        points={toPointsString(
          [
            { x: 1.84, y: -0.4, z: 1.2 },
            { x: 1.84, y: 0.22, z: 1.2 },
            { x: 1.64, y: 0.16, z: 1.64 },
            { x: 1.64, y: -0.36, z: 1.64 },
          ],
          proj,
        )}
        fill="rgba(186, 230, 253, 0.36)"
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.86,
          x1: 1.12,
          y0: -0.44,
          y1: 0.44,
          z0: 1.84,
          z1: 1.98,
          topFill: "#FDE047",
          sideFill: "#FACC15",
          frontFill: "#EAB308",
        }}
      />

      <IsoWheel cx={1.36} y={0.92} cz={0.34} radius={0.34} proj={proj} />
      <IsoWheel cx={-1.36} y={0.92} cz={0.34} radius={0.34} proj={proj} />
    </g>
  );
}

function renderIsuzuTruck(proj: IsoProjectionOptions) {
  return (
    <g>
      <IsoShadow x0={-2.25} x1={2.15} y0={-0.98} y1={0.98} proj={proj} />
      <IsoWheel cx={1.34} y={-0.88} cz={0.38} radius={0.38} proj={proj} />
      <IsoWheel cx={-1.32} y={-0.88} cz={0.38} radius={0.38} proj={proj} />

      {/* Heavy charcoal steel ladder chassis */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -2.14,
          x1: 2.08,
          y0: -0.88,
          y1: 0.88,
          z0: 0.24,
          z1: 0.62,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />

      {/* High-cube rear freight box: orange Ethiopian beltline + white box + silver ribbed roof */}
      <IsoPrism
        proj={proj}
        box={{
          x0: -2.18,
          x1: 0.56,
          y0: -0.94,
          y1: 0.94,
          z0: 0.62,
          z1: 1.16,
          topFill: "#FB923C",
          sideFill: "#EA580C",
          frontFill: "#C2410C",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -2.18,
          x1: 0.56,
          y0: -0.94,
          y1: 0.94,
          z0: 1.16,
          z1: 2.16,
          topFill: "#FFFFFF",
          sideFill: "#F8FAFC",
          frontFill: "#E2E8F0",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: -2.12,
          x1: 0.5,
          y0: -0.88,
          y1: 0.88,
          z0: 2.16,
          z1: 2.3,
          topFill: "#E2E8F0",
          sideFill: "#CBD5E1",
          frontFill: "#94A3B8",
        }}
      />
      {[-1.55, -0.82, -0.1].map((rx) => (
        <line
          key={rx}
          x1={projectIsoPoint({ x: rx, y: 0.945, z: 1.22 }, proj).x}
          y1={projectIsoPoint({ x: rx, y: 0.945, z: 1.22 }, proj).y}
          x2={projectIsoPoint({ x: rx, y: 0.945, z: 2.1 }, proj).x}
          y2={projectIsoPoint({ x: rx, y: 0.945, z: 2.1 }, proj).y}
          stroke="rgba(148, 163, 184, 0.55)"
          strokeWidth={0.8}
        />
      ))}
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.36,
          x1: 0.54,
          y0: 0.74,
          y1: 0.92,
          z0: 2.02,
          z1: 2.14,
          topFill: "#F59E0B",
          sideFill: "#D97706",
          frontFill: "#B45309",
        }}
      />

      {/* Isuzu NPR flat-front white tilt cab (with physical cab-to-box gap) */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.78,
          x1: 2.06,
          y0: -0.88,
          y1: 0.88,
          z0: 0.62,
          z1: 1.24,
          topFill: "#FFFFFF",
          sideFill: "#F1F5F9",
          frontFill: "#E2E8F0",
        }}
      />
      {/* Isuzu wide front fascia grille, silver badge strip & stacked corner lamps */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 2.04,
          x1: 2.11,
          y0: -0.56,
          y1: 0.56,
          z0: 0.72,
          z1: 1.04,
          topFill: "#1E293B",
          sideFill: "#0F172A",
          frontFill: "#020617",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 2.04,
          x1: 2.1,
          y0: 0.58,
          y1: 0.84,
          z0: 0.72,
          z1: 0.96,
          topFill: "#FEF9C3",
          sideFill: "#FEF08A",
          frontFill: "#FDE047",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 2.04,
          x1: 2.1,
          y0: -0.84,
          y1: -0.58,
          z0: 0.72,
          z1: 0.96,
          topFill: "#FEF9C3",
          sideFill: "#FEF08A",
          frontFill: "#FDE047",
        }}
      />

      {/* Tilt-cab dark panoramic glass & white cab roof + aerodynamic wind deflector */}
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.78,
          x1: 2.02,
          y0: -0.86,
          y1: 0.86,
          z0: 1.24,
          z1: 1.74,
          topX0: 0.78,
          topX1: 1.84,
          topY0: -0.8,
          topY1: 0.8,
          topFill: "#334155",
          sideFill: "#1E293B",
          frontFill: "#0F172A",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.78,
          x1: 1.84,
          y0: -0.8,
          y1: 0.8,
          z0: 1.74,
          z1: 1.9,
          topFill: "#FFFFFF",
          sideFill: "#F8FAFC",
          frontFill: "#E2E8F0",
        }}
      />
      <IsoPrism
        proj={proj}
        box={{
          x0: 0.76,
          x1: 1.44,
          y0: -0.72,
          y1: 0.72,
          z0: 1.9,
          z1: 2.18,
          topX0: 0.76,
          topX1: 1.04,
          topFill: "#FFFFFF",
          sideFill: "#F1F5F9",
          frontFill: "#E2E8F0",
        }}
      />

      <IsoWheel cx={1.34} y={0.92} cz={0.38} radius={0.38} proj={proj} />
      <IsoWheel cx={-1.32} y={0.92} cz={0.38} radius={0.38} proj={proj} />
    </g>
  );
}

const PROJECTION_BY_TIER: Record<Tier, IsoProjectionOptions> = {
  bajaj: { cx: 59, cy: 52, scale: 1.15 },
  economy: { cx: 60, cy: 50, scale: 1.0 },
  minivan: { cx: 60, cy: 51, scale: 0.94 },
  cargo: { cx: 60, cy: 52, scale: 0.88 },
};

export interface Vehicle3dPreviewProps {
  tier: Tier;
  selected?: boolean;
  className?: string;
}

/**
 * Isometric 3D vector vehicle preview rendered directly with projected 3D prisms
 * so mobile tier rows stay silky smooth without extra WebGL contexts.
 */
export function Vehicle3dPreview({
  tier,
  selected = false,
  className,
}: Vehicle3dPreviewProps) {
  const proj = PROJECTION_BY_TIER[tier];

  return (
    <svg
      viewBox="0 0 120 76"
      role="img"
      aria-hidden="true"
      className={cn(
        "h-full w-full transition-transform duration-200",
        selected ? "scale-105" : "scale-100",
        className,
      )}
    >
      {tier === "bajaj" && renderBajaj(proj)}
      {tier === "economy" && renderCorollaTaxi(proj)}
      {tier === "minivan" && renderHiAceMinibus(proj)}
      {tier === "cargo" && renderIsuzuTruck(proj)}
    </svg>
  );
}

