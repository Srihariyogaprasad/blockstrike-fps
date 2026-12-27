import type { AABB, JumpPad, LadderZone, Vec3 } from "./types";

const block = (
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  material: AABB["material"],
): AABB => ({
  min: { x: x - width / 2, y, z: z - depth / 2 },
  max: { x: x + width / 2, y: y + height, z: z + depth / 2 },
  material,
});

function buildStairs(
  x: number,
  startZ: number,
  endZ: number,
  startY: number,
  endY: number,
  width: number,
  steps: number,
  material: AABB["material"] = "platform",
): AABB[] {
  const result: AABB[] = [];
  const stepDepth = Math.abs(endZ - startZ) / steps;
  const dirZ = endZ >= startZ ? 1 : -1;
  const stepRise = (endY - startY) / steps;
  for (let i = 0; i < steps; i++) {
    const z = startZ + dirZ * stepDepth * (i + 0.5);
    const height = stepRise * (i + 1);
    result.push(block(x, startY, z, width, height, stepDepth + 0.02, material));
  }
  return result;
}

export const ARENA_HALF_SIZE = 48;

export const ARENA_BLOCKS: AABB[] = [
  // Main 96x96 arena floor
  block(0, -1, 0, 96, 1, 96, "floor"),

  // Tall perimeter enclosure walls (height 16)
  block(-48, 0, 0, 2, 16, 96, "wall"),
  block(48, 0, 0, 2, 16, 96, "wall"),
  block(0, 0, -48, 96, 16, 2, "wall"),
  block(0, 0, 48, 96, 16, 2, "wall"),

  // --- CENTRAL ELEVATED MID STRUCTURE (duel underneath AND overhead!) ---
  block(0, 3.4, 0, 16, 0.6, 16, "platform"),
  block(-7, 0, -7, 2, 3.4, 2, "cover"),
  block(7, 0, -7, 2, 3.4, 2, "cover"),
  block(-7, 0, 7, 2, 3.4, 2, "cover"),
  block(7, 0, 7, 2, 3.4, 2, "cover"),
  // Cover underneath mid
  block(0, 0, 0, 2.8, 1.25, 2.8, "crate"),
  // Waist-high peek cover on top of mid deck (y = 4.0)
  block(-4.5, 4.0, -7.5, 5, 1.1, 0.8, "cover"),
  block(4.5, 4.0, 7.5, 5, 1.1, 0.8, "cover"),
  block(0, 4.0, 0, 3.2, 1.0, 1.0, "cover"),

  // Stepped stairs to Mid Deck (north & south)
  ...buildStairs(0, -25, -8, 0, 4.0, 5.2, 10, "platform"),
  ...buildStairs(0, 25, 8, 0, 4.0, 5.2, 10, "platform"),

  // Upper Bridge Walkways connecting Mid Deck to Side Balconies (y = 4.0)
  block(-15, 3.4, 0, 14, 0.6, 4.2, "platform"),
  block(15, 3.4, 0, 14, 0.6, 4.2, "platform"),
  block(-15, 4.0, -1.9, 6, 0.85, 0.4, "cover"),
  block(-15, 4.0, 1.9, 6, 0.85, 0.4, "cover"),
  block(15, 4.0, -1.9, 6, 0.85, 0.4, "cover"),
  block(15, 4.0, 1.9, 6, 0.85, 0.4, "cover"),

  // Side Balconies (West & East at y = 4.0)
  block(-26, 3.4, 0, 8, 0.6, 12, "platform"),
  block(-29, 0, -5, 1.6, 3.4, 1.6, "cover"),
  block(-29, 0, 5, 1.6, 3.4, 1.6, "cover"),
  block(-23, 0, -5, 1.6, 3.4, 1.6, "cover"),
  block(-23, 0, 5, 1.6, 3.4, 1.6, "cover"),
  block(-29.6, 4.0, 0, 0.8, 1.1, 6, "cover"),

  block(26, 3.4, 0, 8, 0.6, 12, "platform"),
  block(29, 0, -5, 1.6, 3.4, 1.6, "cover"),
  block(29, 0, 5, 1.6, 3.4, 1.6, "cover"),
  block(23, 0, -5, 1.6, 3.4, 1.6, "cover"),
  block(23, 0, 5, 1.6, 3.4, 1.6, "cover"),
  block(29.6, 4.0, 0, 0.8, 1.1, 6, "cover"),

  // --- MULTI-STORY CORNER TOWER 1: NW (-31, 0, -31) ---
  // Ground-floor walls with East & South doorways
  block(-37.5, 0, -31, 1.0, 3.4, 14, "wall"),
  block(-31, 0, -37.5, 14, 3.4, 1.0, "wall"),
  block(-35, 0, -24.5, 6, 3.4, 1.0, "wall"),
  block(-26, 0, -24.5, 4, 3.4, 1.0, "wall"),
  block(-24.5, 0, -35, 1.0, 3.4, 6, "wall"),
  block(-24.5, 0, -26, 1.0, 3.4, 4, "wall"),
  // Interior ground cover
  block(-31, 0, -31, 2.2, 1.3, 2.2, "crate"),
  // First rooftop deck (y = 4.0)
  block(-31, 3.4, -31, 14, 0.6, 14, "platform"),
  // Rooftop waist-high cover on y = 4.0 deck
  block(-24.4, 4.0, -33.5, 0.8, 1.15, 7, "cover"),
  block(-33.5, 4.0, -24.4, 7, 1.15, 0.8, "cover"),
  // Exterior stairs to NW rooftop deck (y = 4.0)
  ...buildStairs(-22.2, -12, -26, 0, 4.0, 3.6, 10, "platform"),
  // Upper Sniper Tower Deck (y = 6.4)
  block(-34.5, 5.8, -34.5, 7, 0.6, 7, "platform"),
  block(-37.5, 4.0, -34.5, 1.0, 1.8, 7, "wall"),
  block(-34.5, 4.0, -37.5, 7, 1.8, 1.0, "wall"),
  block(-31.5, 4.0, -31.5, 1.0, 1.8, 1.0, "cover"),
  // Waist-high sniper cover on y = 6.4
  block(-31.4, 6.4, -35.5, 0.8, 1.1, 4.2, "cover"),
  block(-35.5, 6.4, -31.4, 4.2, 1.1, 0.8, "cover"),

  // --- MULTI-STORY CORNER TOWER 2: SE (+31, 0, +31) ---
  block(37.5, 0, 31, 1.0, 3.4, 14, "wall"),
  block(31, 0, 37.5, 14, 3.4, 1.0, "wall"),
  block(35, 0, 24.5, 6, 3.4, 1.0, "wall"),
  block(26, 0, 24.5, 4, 3.4, 1.0, "wall"),
  block(24.5, 0, 35, 1.0, 3.4, 6, "wall"),
  block(24.5, 0, 26, 1.0, 3.4, 4, "wall"),
  block(31, 0, 31, 2.2, 1.3, 2.2, "crate"),
  block(31, 3.4, 31, 14, 0.6, 14, "platform"),
  block(24.4, 4.0, 33.5, 0.8, 1.15, 7, "cover"),
  block(33.5, 4.0, 24.4, 7, 1.15, 0.8, "cover"),
  ...buildStairs(22.2, 12, 26, 0, 4.0, 3.6, 10, "platform"),
  block(34.5, 5.8, 34.5, 7, 0.6, 7, "platform"),
  block(37.5, 4.0, 34.5, 1.0, 1.8, 7, "wall"),
  block(34.5, 4.0, 37.5, 7, 1.8, 1.0, "wall"),
  block(31.5, 4.0, 31.5, 1.0, 1.8, 1.0, "cover"),
  block(31.4, 6.4, 35.5, 0.8, 1.1, 4.2, "cover"),
  block(35.5, 6.4, 31.4, 4.2, 1.1, 0.8, "cover"),

  // --- OPPOSITE CORNER BUNKERS (NE & SW) ---
  block(28, 0, -28, 9, 3.5, 1.2, "cover"),
  block(28, 0, -28, 1.2, 3.5, 9, "cover"),
  block(32, 0, -34, 3.0, 1.3, 3.0, "crate"),
  block(21, 0, -22, 2.6, 1.15, 2.6, "crate"),

  block(-28, 0, 28, 9, 3.5, 1.2, "cover"),
  block(-28, 0, 28, 1.2, 3.5, 9, "cover"),
  block(-32, 0, 34, 3.0, 1.3, 3.0, "crate"),
  block(-21, 0, 22, 2.6, 1.15, 2.6, "crate"),

  // --- FLANK LANE COVER & PEEK CRATES ---
  block(-13, 0, -14, 3.2, 1.2, 3.2, "crate"),
  block(13, 0, -14, 3.2, 1.2, 3.2, "crate"),
  block(-13, 0, 14, 3.2, 1.2, 3.2, "crate"),
  block(13, 0, 14, 3.2, 1.2, 3.2, "crate"),

  block(-38, 0, -8, 6, 2.6, 1.4, "cover"),
  block(-38, 0, 8, 6, 2.6, 1.4, "cover"),
  block(38, 0, -8, 6, 2.6, 1.4, "cover"),
  block(38, 0, 8, 6, 2.6, 1.4, "cover"),

  block(-12, 0, -36, 5, 2.2, 1.4, "cover"),
  block(12, 0, -36, 5, 2.2, 1.4, "cover"),
  block(-12, 0, 36, 5, 2.2, 1.4, "cover"),
  block(12, 0, 36, 5, 2.2, 1.4, "cover"),

  block(-41, 0, 0, 2.4, 1.2, 4.0, "crate"),
  block(41, 0, 0, 2.4, 1.2, 4.0, "crate"),
  block(0, 0, -40, 4.2, 1.2, 2.4, "crate"),
  block(0, 0, 40, 4.2, 1.2, 2.4, "crate"),
];

export const LADDER_ZONES: LadderZone[] = [
  // NW Tower exterior south ladder (ground -> y = 4.0 deck)
  {
    id: "nw-south",
    min: { x: -26.9, y: 0, z: -24.1 },
    max: { x: -25.1, y: 4.3, z: -22.6 },
    normal: { x: 0, y: 0, z: 1 },
  },
  // SE Tower exterior north ladder (ground -> y = 4.0 deck)
  {
    id: "se-north",
    min: { x: 25.1, y: 0, z: 22.6 },
    max: { x: 26.9, y: 4.3, z: 24.1 },
    normal: { x: 0, y: 0, z: -1 },
  },
  // NW Tower upper sniper ladder (y = 4.0 -> y = 6.4 deck)
  {
    id: "nw-upper",
    min: { x: -31.1, y: 4.0, z: -35.8 },
    max: { x: -29.7, y: 6.7, z: -34.0 },
    normal: { x: 1, y: 0, z: 0 },
  },
  // SE Tower upper sniper ladder (y = 4.0 -> y = 6.4 deck)
  {
    id: "se-upper",
    min: { x: 29.7, y: 4.0, z: 34.0 },
    max: { x: 31.1, y: 6.7, z: 35.8 },
    normal: { x: -1, y: 0, z: 0 },
  },
];

export const JUMP_PADS: JumpPad[] = [
  // Launches smoothly onto West Balcony (y = 4.0, z = 0)
  { id: "pad-west", x: -26, y: 0, z: 11.5, radius: 1.9, launchVy: 15.6, boostX: 0, boostZ: -5.8 },
  // Launches smoothly onto East Balcony (y = 4.0, z = 0)
  { id: "pad-east", x: 26, y: 0, z: -11.5, radius: 1.9, launchVy: 15.6, boostX: 0, boostZ: 5.8 },
];

// 14 vetted spawn points (mix of ground lanes & safe upper decks, clear of walls/ladders/jump pads)
export const SPAWN_POINTS: Vec3[] = [
  // Ground corners & outer lanes
  { x: -42, y: 0, z: -20 },
  { x: 42, y: 0, z: 20 },
  { x: -42, y: 0, z: 20 },
  { x: 42, y: 0, z: -20 },
  { x: -20, y: 0, z: -42 },
  { x: 20, y: 0, z: -42 },
  { x: -20, y: 0, z: 42 },
  { x: 20, y: 0, z: 42 },
  { x: 0, y: 0, z: -34 },
  { x: 0, y: 0, z: 34 },
  // Mid flank ground lanes
  { x: -34, y: 0, z: 0 },
  { x: 34, y: 0, z: 0 },
  // Safe upper deck high-ground spawns
  { x: -28, y: 4.0, z: -28 },
  { x: 28, y: 4.0, z: 28 },
];

// Bot patrol waypoints covering ground lanes, upper bridges, mid deck, balconies & towers
export const BOT_WAYPOINTS: Vec3[] = [
  { x: -34, y: 0, z: -16 },
  { x: -20, y: 0, z: -34 },
  { x: 0, y: 0, z: -31 },
  { x: 22, y: 0, z: -34 },
  { x: 36, y: 0, z: -16 },
  { x: 34, y: 0, z: 0 },
  { x: 36, y: 0, z: 16 },
  { x: 20, y: 0, z: 34 },
  { x: 0, y: 0, z: 31 },
  { x: -22, y: 0, z: 34 },
  { x: -36, y: 0, z: 16 },
  { x: -34, y: 0, z: 0 },
  // Upper level routes
  { x: 0, y: 4.0, z: -4 },
  { x: 0, y: 4.0, z: 4 },
  { x: -26, y: 4.0, z: 0 },
  { x: 26, y: 4.0, z: 0 },
  { x: -28, y: 4.0, z: -28 },
  { x: 28, y: 4.0, z: 28 },
];

export const KILL_PLANE_Y = -10;
export const WORLD_BOUNDS = { min: -46.5, max: 46.5 };
