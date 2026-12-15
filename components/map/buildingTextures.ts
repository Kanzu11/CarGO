import type { Map as MapLibreMap } from "maplibre-gl";

export const FACADE_GLASS_ID = "cargo-facade-glass";
export const FACADE_COMMERCIAL_ID = "cargo-facade-commercial";
export const FACADE_CIVIC_ID = "cargo-facade-civic";
export const FACADE_APARTMENTS_ID = "cargo-facade-apartments";
export const FACADE_RESIDENTIAL_ID = "cargo-facade-residential";

const TEXTURE_SIZE = 32;
const BASE_DRAW_SIZE = 64;

interface FacadeSpec {
  id: string;
  draw: (ctx: CanvasRenderingContext2D, size: number) => void;
}

function drawGlassCurtainWall(ctx: CanvasRenderingContext2D, size: number): void {
  // Brushed aluminum curtain frame base
  ctx.fillStyle = "#64748B";
  ctx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 4;
  const colW = size / cols;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Dark horizontal floor spandrel beam
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(0, y, size, 4);

    // Light aluminum transom cap
    ctx.fillStyle = "#CBD5E1";
    ctx.fillRect(0, y + 4, size, 1.5);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Vertical silver mullion
      ctx.fillStyle = "#94A3B8";
      ctx.fillRect(x, y + 4, 2, rowH - 4);

      // Tinted architectural glass pane with subtle diagonal reflection band
      ctx.fillStyle = (r + c) % 2 === 0 ? "#2D4663" : "#355375";
      ctx.fillRect(x + 2, y + 5.5, colW - 2, rowH - 5.5);

      // Subtle sky reflection highlight strip inside glass pane
      ctx.fillStyle = "rgba(186, 230, 253, 0.24)";
      ctx.fillRect(x + 3.5, y + 7, (colW - 5) * 0.45, rowH - 9);
    }
  }
}

function drawCommercialLimestone(ctx: CanvasRenderingContext2D, size: number): void {
  // Warm limestone / sandstone cladding
  ctx.fillStyle = "#DFD6C5";
  ctx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 4;
  const colW = size / cols;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Stone slab course joint
    ctx.fillStyle = "#C7BCA7";
    ctx.fillRect(0, y, size, 1.5);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Dark bronze window frame
      ctx.fillStyle = "#26313E";
      ctx.fillRect(x + 3, y + 4, colW - 6, rowH - 6.5);

      // Steel-blue office glass
      ctx.fillStyle = "#3E5872";
      ctx.fillRect(x + 4, y + 5, colW - 8, rowH - 8.5);

      // Subtle upper reflection + center mullion
      ctx.fillStyle = "rgba(224, 242, 254, 0.25)";
      ctx.fillRect(x + 4, y + 5, colW - 8, 3);
      ctx.fillStyle = "#475569";
      ctx.fillRect(x + colW * 0.5 - 0.5, y + 5, 1, rowH - 8.5);

      // Limestone sill highlight
      ctx.fillStyle = "#F4EFE6";
      ctx.fillRect(x + 2.5, y + rowH - 2.5, colW - 5, 1.5);
    }
  }
}

function drawCivicAlabaster(ctx: CanvasRenderingContext2D, size: number): void {
  // Crisp alabaster civic limestone
  ctx.fillStyle = "#EBE6DC";
  ctx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 2;
  const colW = size / cols;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Travertine stringcourse band
    ctx.fillStyle = "#D2C9B8";
    ctx.fillRect(0, y, size, 2.5);
    ctx.fillStyle = "#F8F5EE";
    ctx.fillRect(0, y + 2.5, size, 1.5);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Tall recessed civic window bay
      ctx.fillStyle = "#2E3A48";
      ctx.fillRect(x + 4, y + 6, colW - 8, rowH - 9);

      // Tinted glazing + transom divider
      ctx.fillStyle = "#435C73";
      ctx.fillRect(x + 5, y + 7, colW - 10, rowH - 11);
      ctx.fillStyle = "#CBD5E1";
      ctx.fillRect(x + 5, y + 14, colW - 10, 1);

      // Stone pilaster highlight
      ctx.fillStyle = "#F5F1E8";
      ctx.fillRect(x + 1, y + 4, 1.5, rowH - 5);
    }
  }
}

function drawApartmentsBalcony(ctx: CanvasRenderingContext2D, size: number): void {
  // Warm Ethiopian ochre-travertine plaster
  ctx.fillStyle = "#E4D4BA";
  ctx.fillRect(0, 0, size, size);

  const cols = 2;
  const rows = 4;
  const colW = size / cols;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Floor slab edge
    ctx.fillStyle = "#C7B598";
    ctx.fillRect(0, y, size, 2);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Apartment window on left half of bay
      ctx.fillStyle = "#2A3744";
      ctx.fillRect(x + 3, y + 4, 10, rowH - 6.5);
      ctx.fillStyle = "#4B6780";
      ctx.fillRect(x + 4, y + 5, 8, rowH - 8.5);

      // Recessed balcony alcove on right half of bay
      ctx.fillStyle = "#9C8D77";
      ctx.fillRect(x + 16, y + 3.5, 13, rowH - 4.5);
      // Interior balcony shadow
      ctx.fillStyle = "#4E463B";
      ctx.fillRect(x + 17, y + 4, 11, rowH - 9);
      // Balcony concrete & rail balustrade
      ctx.fillStyle = "#F1ECE1";
      ctx.fillRect(x + 16, y + rowH - 5, 13, 3.5);
      ctx.fillStyle = "#334155";
      ctx.fillRect(x + 16, y + rowH - 5.5, 13, 1);
    }
  }
}

function drawResidentialPlaster(ctx: CanvasRenderingContext2D, size: number): void {
  // Sunlit cream/sandstone masonry plaster
  ctx.fillStyle = "#EFE8D9";
  ctx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 4;
  const colW = size / cols;
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Subtle plaster course line
    ctx.fillStyle = "#DCD2BE";
    ctx.fillRect(0, y, size, 1);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      // Casement window frame
      ctx.fillStyle = "#3B2F2F";
      ctx.fillRect(x + 4, y + 4.5, colW - 8, rowH - 7.5);

      // Warm-tinted interior glass
      ctx.fillStyle = "#4B6378";
      ctx.fillRect(x + 5, y + 5.5, colW - 10, rowH - 9.5);

      // White painted casement cross-mullion
      ctx.fillStyle = "#E2E8F0";
      ctx.fillRect(x + colW * 0.5 - 0.5, y + 5.5, 1, rowH - 9.5);

      // Masonry window sill
      ctx.fillStyle = "#D4C6B0";
      ctx.fillRect(x + 3.5, y + rowH - 3, colW - 7, 1.5);
    }
  }
}

const FACADE_SPECS: readonly FacadeSpec[] = [
  { id: FACADE_GLASS_ID, draw: drawGlassCurtainWall },
  { id: FACADE_COMMERCIAL_ID, draw: drawCommercialLimestone },
  { id: FACADE_CIVIC_ID, draw: drawCivicAlabaster },
  { id: FACADE_APARTMENTS_ID, draw: drawApartmentsBalcony },
  { id: FACADE_RESIDENTIAL_ID, draw: drawResidentialPlaster },
];

/**
 * Registers 5 compact 32x32 architectural facade textures onto a MapLibre instance
 * for crisp windowed extrusions without external network requests (4x lighter atlas memory).
 */
export function registerBuildingFacadeTextures(map: MapLibreMap): void {
  if (typeof document === "undefined") return;

  for (const spec of FACADE_SPECS) {
    if (map.hasImage(spec.id)) continue;

    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_SIZE;
    canvas.height = TEXTURE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    ctx.save();
    ctx.scale(TEXTURE_SIZE / BASE_DRAW_SIZE, TEXTURE_SIZE / BASE_DRAW_SIZE);
    spec.draw(ctx, BASE_DRAW_SIZE);
    ctx.restore();

    const imageData = ctx.getImageData(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    map.addImage(spec.id, imageData, { pixelRatio: 1 });
  }
}

/**
 * Returns a data-driven MapLibre expression selecting one of the 5 registered
 * facade window textures based on real building class/subtype/height.
 */
export function buildFacadePatternExpr(heightScalarExpr: unknown): unknown {
  const categoryExpr = [
    "coalesce",
    ["get", "class"],
    ["get", "subtype"],
    ["get", "building"],
    "",
  ];

  return [
    "case",
    // Glass curtain-wall towers or explicitly tagged office/hotel high-rises >= 16m
    [
      "any",
      [">=", heightScalarExpr, 22],
      [
        "all",
        [">=", heightScalarExpr, 15],
        ["in", categoryExpr, ["literal", ["office", "hotel", "commercial_tower", "skyscraper"]]],
      ],
    ],
    FACADE_GLASS_ID,
    // Civic, university, hospital & public institutional architecture
    [
      "in",
      categoryExpr,
      [
        "literal",
        [
          "university",
          "college",
          "school",
          "hospital",
          "clinic",
          "civic",
          "public",
          "government",
          "embassy",
          "museum",
          "library",
          "cathedral",
          "church",
          "mosque",
        ],
      ],
    ],
    FACADE_CIVIC_ID,
    // Commercial, retail & mid-rise mixed-use buildings
    [
      "any",
      [
        "in",
        categoryExpr,
        ["literal", ["commercial", "retail", "supermarket", "mall", "office", "hotel", "bank", "warehouse", "industrial"]],
      ],
      [">=", heightScalarExpr, 14],
    ],
    FACADE_COMMERCIAL_ID,
    // Multi-story apartment & dormitory housing
    [
      "any",
      [
        "in",
        categoryExpr,
        ["literal", ["apartments", "apartment", "dormitory", "condominium"]],
      ],
      [">=", heightScalarExpr, 10],
    ],
    FACADE_APARTMENTS_ID,
    // Low-rise residential & neighborhood structures
    FACADE_RESIDENTIAL_ID,
  ];
}
