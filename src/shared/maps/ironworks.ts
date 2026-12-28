import type { AABB, JumpPad, LadderZone, Vec3 } from "../types";
import { ARENA_BLOCKS, BOT_WAYPOINTS, JUMP_PADS, LADDER_ZONES, SPAWN_POINTS } from "../map";
import { block, ladderAt } from "./builder";

// IRONWORKS 120: the flagship 96x96 layout scaled to 120x120 (x/z only;
// heights, jump arcs and ladder geometry stay exactly as vetted).
const S = 1.25;

function scaleBlock(b: AABB): AABB {
  return {
    min: { x: b.min.x * S, y: b.min.y, z: b.min.z * S },
    max: { x: b.max.x * S, y: b.max.y, z: b.max.z * S },
    material: b.material,
  };
}

const scaleXZ = (p: Vec3): Vec3 => ({ x: p.x * S, y: p.y, z: p.z * S });

export const IRONWORKS_SIZE = 120;

export const IRONWORKS_BLOCKS: AABB[] = [
  ...ARENA_BLOCKS.map(scaleBlock),
  // Alloy crate stacks in the outer lanes (colliders match renderer barrels/crates).
  block(-52, 0, -26, 2.4, 1.3, 2.4, "crate"),
  block(52, 0, 26, 2.4, 1.3, 2.4, "crate"),
  block(-26, 0, 52, 2.4, 1.3, 2.4, "crate"),
  block(26, 0, -52, 2.4, 1.3, 2.4, "crate"),
];

export const IRONWORKS_LADDERS: LadderZone[] = [
  ...LADDER_ZONES.map((zone) => ({
    id: zone.id,
    min: scaleXZ(zone.min),
    max: scaleXZ(zone.max),
    normal: { ...zone.normal },
  })),
  // Two extra balcony ladders (west/east mid decks) -> 6 total.
  ladderAt("west-balcony", -32.5, 8.6, 0, 4.3, { x: 0, y: 0, z: -1 }),
  ladderAt("east-balcony", 32.5, -8.6, 0, 4.3, { x: 0, y: 0, z: 1 }),
];

export const IRONWORKS_JUMP_PADS: JumpPad[] = [
  ...JUMP_PADS.map((pad) => ({
    ...pad,
    x: pad.x * S,
    z: pad.z * S,
    boostX: pad.boostX * S,
    boostZ: pad.boostZ * S,
  })),
  { id: "pad-north-mid", x: -12, y: 0, z: -30, radius: 1.9, launchVy: 15.2, boostX: 0, boostZ: 5 },
  { id: "pad-south-mid", x: 12, y: 0, z: 30, radius: 1.9, launchVy: 15.2, boostX: 0, boostZ: -5 },
];

export const IRONWORKS_SPAWNS: Vec3[] = [
  ...SPAWN_POINTS.map(scaleXZ),
  { x: -52, y: 0, z: -52 },
  { x: 52, y: 0, z: 52 },
  { x: 0, y: 0, z: -52 },
  { x: 0, y: 0, z: 52 },
];

export const IRONWORKS_WAYPOINTS: Vec3[] = BOT_WAYPOINTS.map(scaleXZ);
