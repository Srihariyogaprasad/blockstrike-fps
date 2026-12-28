import type { AABB, JumpPad, LadderZone, Vec3 } from "../types";
import { block, ladderAt, perimeter, stairsX } from "./builder";

// HARBOR PULSE (104x104): coastal twilight shipping dock — stacked cargo
// containers, central overhead gantry with duels underneath and on top.
export const HARBOR_SIZE = 104;

export const HARBOR_BLOCKS: AABB[] = [
  ...perimeter(HARBOR_SIZE),
  // Corner container stacks: two levels (tops at y = 2.6 and y = 5.2)
  block(-28, 0, -24, 24, 2.6, 5, "crate"),
  block(-28, 2.6, -24, 24, 2.6, 5, "crate"),
  block(28, 0, -24, 24, 2.6, 5, "crate"),
  block(28, 2.6, -24, 24, 2.6, 5, "crate"),
  block(-28, 0, 24, 24, 2.6, 5, "crate"),
  block(-28, 2.6, 24, 24, 2.6, 5, "crate"),
  block(28, 0, 24, 24, 2.6, 5, "crate"),
  block(28, 2.6, 24, 24, 2.6, 5, "crate"),
  // Mid containers (vertical CQB lanes) and north/south containers
  block(-28, 0, 0, 5, 2.6, 18, "wall"),
  block(28, 0, 0, 5, 2.6, 18, "wall"),
  block(0, 0, -28, 18, 2.6, 5, "crate"),
  block(0, 0, 28, 18, 2.6, 5, "crate"),
  // Central gantry deck (top y = 5.7) with corner supports + end stairs
  block(0, 5.2, 0, 10, 0.5, 44, "platform"),
  block(-4.4, 0, -20, 1.2, 5.2, 1.2, "cover"),
  block(4.4, 0, -20, 1.2, 5.2, 1.2, "cover"),
  block(-4.4, 0, 20, 1.2, 5.2, 1.2, "cover"),
  block(4.4, 0, 20, 1.2, 5.2, 1.2, "cover"),
  block(-4.6, 5.7, -14, 0.7, 1.0, 8, "cover"),
  block(4.6, 5.7, 14, 0.7, 1.0, 8, "cover"),
  block(0, 5.7, 0, 3.2, 1.0, 3.2, "crate"),
  ...stairsX(0, -21, -5.4, 0, 5.7, 5, 12, "platform"),
  ...stairsX(0, 21, 5.4, 0, 5.7, 5, 12, "platform"),
  // Cargo pallet stacks in the outer corners (colliders match renderer pallets).
  block(-38, 0, -38, 2.6, 1.05, 2.6, "crate"),
  block(38, 0, -38, 2.6, 1.05, 2.6, "crate"),
  block(-38, 0, 38, 2.6, 1.05, 2.6, "crate"),
  block(38, 0, 38, 2.6, 1.05, 2.6, "crate"),
  // Lane cover crates
  block(-14, 0, -12, 3, 1.2, 3, "crate"),
  block(14, 0, -12, 3, 1.2, 3, "crate"),
  block(-14, 0, 12, 3, 1.2, 3, "crate"),
  block(14, 0, 12, 3, 1.2, 3, "crate"),
  block(-44, 0, -10, 1.3, 2.2, 5, "cover"),
  block(-44, 0, 10, 1.3, 2.2, 5, "cover"),
  block(44, 0, -10, 1.3, 2.2, 5, "cover"),
  block(44, 0, 10, 1.3, 2.2, 5, "cover"),
  block(-10, 0, -44, 5, 2.2, 1.3, "cover"),
  block(10, 0, -44, 5, 2.2, 1.3, "cover"),
  block(-10, 0, 44, 5, 2.2, 1.3, "cover"),
  block(10, 0, 44, 5, 2.2, 1.3, "cover"),
];

export const HARBOR_LADDERS: LadderZone[] = [
  ladderAt("ny-gantry-w", -6.4, -10, 0, 6.0, { x: -1, y: 0, z: 0 }),
  ladderAt("ny-gantry-e", 6.4, 10, 0, 6.0, { x: 1, y: 0, z: 0 }),
  ladderAt("ny-nw-box", -28, -20.4, 0, 2.9, { x: 0, y: 0, z: 1 }),
  ladderAt("ny-se-box", 28, 20.4, 0, 2.9, { x: 0, y: 0, z: -1 }),
];

export const HARBOR_JUMP_PADS: JumpPad[] = [
  { id: "ny-pad-nw", x: -28, y: 0, z: -17, radius: 1.9, launchVy: 13.5, boostX: 0, boostZ: -4 },
  { id: "ny-pad-se", x: 28, y: 0, z: 17, radius: 1.9, launchVy: 13.5, boostX: 0, boostZ: 4 },
  { id: "ny-pad-gantry", x: -13, y: 0, z: 12, radius: 1.9, launchVy: 16.5, boostX: 4, boostZ: -2 },
  { id: "ny-pad-mid-s", x: 0, y: 0, z: 16, radius: 1.9, launchVy: 13.5, boostX: 0, boostZ: 4 },
];

export const HARBOR_SPAWNS: Vec3[] = [
  { x: -46, y: 0, z: -46 },
  { x: 46, y: 0, z: -46 },
  { x: -46, y: 0, z: 46 },
  { x: 46, y: 0, z: 46 },
  { x: 0, y: 0, z: -46 },
  { x: 0, y: 0, z: 46 },
  { x: -46, y: 0, z: 0 },
  { x: 46, y: 0, z: 0 },
  { x: -16, y: 0, z: -44 },
  { x: 16, y: 0, z: -44 },
  { x: -16, y: 0, z: 44 },
  { x: 16, y: 0, z: 44 },
  { x: -44, y: 0, z: -20 },
  { x: 44, y: 0, z: 20 },
];

export const HARBOR_WAYPOINTS: Vec3[] = [
  { x: -44, y: 0, z: -44 },
  { x: 0, y: 0, z: -44 },
  { x: 44, y: 0, z: -44 },
  { x: 44, y: 0, z: 0 },
  { x: 44, y: 0, z: 44 },
  { x: 0, y: 0, z: 44 },
  { x: -44, y: 0, z: 44 },
  { x: -44, y: 0, z: 0 },
  { x: -12, y: 0, z: -12 },
  { x: 12, y: 0, z: 12 },
  { x: 0, y: 5.7, z: -14 },
  { x: 0, y: 5.7, z: 14 },
  { x: -28, y: 5.2, z: -24 },
  { x: 28, y: 5.2, z: 24 },
];
