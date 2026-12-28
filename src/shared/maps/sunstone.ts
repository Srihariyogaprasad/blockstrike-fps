import type { AABB, JumpPad, LadderZone, Vec3 } from "../types";
import { block, ladderAt, perimeter, stairs } from "./builder";

// SUNSTONE BAZAAR (104x104): warm sunlit terracotta courtyard — central raised plaza,
// four corner rooftop buildings, east/west market balconies.
export const SUNSTONE_SIZE = 104;

function cornerBuilding(sx: number, sz: number): AABB[] {
  const bx = sx * 34;
  const bz = sz * 34;
  return [
    // Outer walls
    block(bx + sx * 8, 0, bz, 1, 3.4, 16, "wall"),
    block(bx, 0, bz + sz * 8, 16, 3.4, 1, "wall"),
    // Inner walls with doorway gaps
    block(bx - sx * 8, 0, bz - sz * 4.8, 1, 3.4, 6.4, "wall"),
    block(bx - sx * 8, 0, bz + sz * 5.4, 1, 3.4, 5.2, "wall"),
    block(bx - sx * 4.8, 0, bz - sz * 8, 6.4, 3.4, 1, "wall"),
    block(bx + sx * 5.4, 0, bz - sz * 8, 5.2, 3.4, 1, "wall"),
    // Interior cover + rooftop slab (top y = 4.0) with parapets
    block(bx, 0, bz, 2.4, 1.25, 2.4, "crate"),
    block(bx, 3.4, bz, 17.5, 0.6, 17.5, "platform"),
    block(bx - sx * 8.2, 4.0, bz, 0.7, 1.0, 10, "cover"),
    block(bx, 4.0, bz - sz * 8.2, 10, 1.0, 0.7, "cover"),
    // Exterior stairs up the inner lane
    ...stairs(bx, bz - sz * 17, bz - sz * 9, 0, 4.0, 3.6, 10, "platform"),
  ];
}

function balcony(sx: number): AABB[] {
  const x = sx * 30;
  return [
    block(x, 3.4, 0, 8, 0.6, 14, "platform"),
    block(x - sx * 3.4, 0, -6, 1.4, 3.4, 1.4, "cover"),
    block(x - sx * 3.4, 0, 6, 1.4, 3.4, 1.4, "cover"),
    block(x + sx * 3.4, 0, -6, 1.4, 3.4, 1.4, "cover"),
    block(x + sx * 3.4, 0, 6, 1.4, 3.4, 1.4, "cover"),
    block(x + sx * 3.7, 4.0, 0, 0.7, 1.05, 9, "cover"),
    block(x, 4.0, -6.7, 6, 1.05, 0.7, "cover"),
    ...stairs(x, -15, -7.2, 0, 4.0, 3.4, 10, "platform"),
  ];
}

export const SUNSTONE_BLOCKS: AABB[] = [
  ...perimeter(SUNSTONE_SIZE),
  // Central raised plaza (top y = 1.8) with N/S stairs
  block(0, 0, 0, 18, 1.8, 18, "platform"),
  block(-5, 1.8, -4, 3.4, 1.1, 1.4, "cover"),
  block(5, 1.8, 4, 3.4, 1.1, 1.4, "cover"),
  block(0, 1.8, 0, 2.6, 1.2, 2.6, "crate"),
  ...stairs(0, -21, -9.2, 0, 1.8, 6, 9, "platform"),
  ...stairs(0, 21, 9.2, 0, 1.8, 6, 9, "platform"),
  ...cornerBuilding(-1, -1),
  ...cornerBuilding(1, -1),
  ...cornerBuilding(-1, 1),
  ...cornerBuilding(1, 1),
  ...balcony(-1),
  ...balcony(1),
  // Plaza corner planters (colliders match the renderer palm planters).
  block(-7.2, 1.8, -7.2, 1.7, 0.85, 1.7, "crate"),
  block(7.2, 1.8, -7.2, 1.7, 0.85, 1.7, "crate"),
  block(-7.2, 1.8, 7.2, 1.7, 0.85, 1.7, "crate"),
  block(7.2, 1.8, 7.2, 1.7, 0.85, 1.7, "crate"),
  // Market-lane cover crates
  block(-16, 0, -18, 3, 1.2, 3, "crate"),
  block(16, 0, -18, 3, 1.2, 3, "crate"),
  block(-16, 0, 18, 3, 1.2, 3, "crate"),
  block(16, 0, 18, 3, 1.2, 3, "crate"),
  block(-44, 0, -14, 4.5, 2.2, 1.3, "cover"),
  block(-44, 0, 14, 4.5, 2.2, 1.3, "cover"),
  block(44, 0, -14, 4.5, 2.2, 1.3, "cover"),
  block(44, 0, 14, 4.5, 2.2, 1.3, "cover"),
  block(-14, 0, -44, 1.3, 2.2, 4.5, "cover"),
  block(14, 0, -44, 1.3, 2.2, 4.5, "cover"),
  block(-14, 0, 44, 1.3, 2.2, 4.5, "cover"),
  block(14, 0, 44, 1.3, 2.2, 4.5, "cover"),
];

export const SUNSTONE_LADDERS: LadderZone[] = [
  ladderAt("ss-nw-roof", -25.2, -30, 0, 4.3, { x: -1, y: 0, z: 0 }),
  ladderAt("ss-ne-roof", 25.2, -30, 0, 4.3, { x: 1, y: 0, z: 0 }),
  ladderAt("ss-sw-roof", -25.2, 30, 0, 4.3, { x: -1, y: 0, z: 0 }),
  ladderAt("ss-se-roof", 25.2, 30, 0, 4.3, { x: 1, y: 0, z: 0 }),
];

export const SUNSTONE_JUMP_PADS: JumpPad[] = [
  { id: "ss-pad-west", x: -30, y: 0, z: 11.5, radius: 1.9, launchVy: 15.6, boostX: 0, boostZ: -5.8 },
  { id: "ss-pad-east", x: 30, y: 0, z: -11.5, radius: 1.9, launchVy: 15.6, boostX: 0, boostZ: 5.8 },
];

export const SUNSTONE_SPAWNS: Vec3[] = [
  { x: -46, y: 0, z: -46 },
  { x: 46, y: 0, z: -46 },
  { x: -46, y: 0, z: 46 },
  { x: 46, y: 0, z: 46 },
  { x: 0, y: 0, z: -46 },
  { x: 0, y: 0, z: 46 },
  { x: -46, y: 0, z: 0 },
  { x: 46, y: 0, z: 0 },
  { x: -20, y: 0, z: -46 },
  { x: 20, y: 0, z: -46 },
  { x: -20, y: 0, z: 46 },
  { x: 20, y: 0, z: 46 },
  { x: -16, y: 0, z: -30 },
  { x: 16, y: 0, z: 30 },
];

export const SUNSTONE_WAYPOINTS: Vec3[] = [
  { x: -44, y: 0, z: -44 },
  { x: 0, y: 0, z: -44 },
  { x: 44, y: 0, z: -44 },
  { x: 44, y: 0, z: 0 },
  { x: 44, y: 0, z: 44 },
  { x: 0, y: 0, z: 44 },
  { x: -44, y: 0, z: 44 },
  { x: -44, y: 0, z: 0 },
  { x: -16, y: 0, z: -16 },
  { x: 16, y: 0, z: 16 },
  { x: 0, y: 1.8, z: -5 },
  { x: 0, y: 1.8, z: 5 },
  { x: -30, y: 4.0, z: 0 },
  { x: 30, y: 4.0, z: 0 },
  { x: -34, y: 4.0, z: -34 },
  { x: 34, y: 4.0, z: 34 },
];
