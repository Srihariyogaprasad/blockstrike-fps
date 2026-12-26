import type { AABB, Vec3 } from "./types";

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

export const ARENA_BLOCKS: AABB[] = [
  block(0, -1, 0, 64, 1, 64, "floor"),
  block(-32, 0, 0, 2, 12, 64, "wall"),
  block(32, 0, 0, 2, 12, 64, "wall"),
  block(0, 0, -32, 64, 12, 2, "wall"),
  block(0, 0, 32, 64, 12, 2, "wall"),
  block(0, 0, 0, 14, 2, 14, "platform"),
  block(0, 0, -15, 5, 0.4, 2, "platform"),
  block(0, 0, -13, 5, 0.8, 2, "platform"),
  block(0, 0, -11, 5, 1.2, 2, "platform"),
  block(0, 0, -9, 5, 1.6, 2, "platform"),
  block(0, 0, -7, 5, 2, 2, "platform"),
  block(0, 0, 15, 5, 0.4, 2, "platform"),
  block(0, 0, 13, 5, 0.8, 2, "platform"),
  block(0, 0, 11, 5, 1.2, 2, "platform"),
  block(0, 0, 9, 5, 1.6, 2, "platform"),
  block(0, 0, 7, 5, 2, 2, "platform"),
  block(-15, 0, -15, 7, 3.5, 1.2, "cover"),
  block(-15, 0, -15, 1.2, 3.5, 7, "cover"),
  block(15, 0, -15, 7, 3.5, 1.2, "cover"),
  block(15, 0, -15, 1.2, 3.5, 7, "cover"),
  block(-15, 0, 15, 7, 3.5, 1.2, "cover"),
  block(-15, 0, 15, 1.2, 3.5, 7, "cover"),
  block(15, 0, 15, 7, 3.5, 1.2, "cover"),
  block(15, 0, 15, 1.2, 3.5, 7, "cover"),
  block(-7, 0, -21, 3, 1, 3, "crate"),
  block(7, 0, -21, 3, 1, 3, "crate"),
  block(-7, 0, 21, 3, 1, 3, "crate"),
  block(7, 0, 21, 3, 1, 3, "crate"),
];

export const SPAWN_POINTS: Vec3[] = [
  { x: -26, y: 0, z: -26 }, { x: 0, y: 0, z: -27 }, { x: 26, y: 0, z: -26 },
  { x: -27, y: 0, z: 0 }, { x: 27, y: 0, z: 0 }, { x: -26, y: 0, z: 26 },
  { x: 0, y: 0, z: 27 }, { x: 26, y: 0, z: 26 }, { x: -24, y: 0, z: 12 },
  { x: 24, y: 0, z: -12 },
];

export const BOT_WAYPOINTS: Vec3[] = [
  { x: -25, y: 0, z: -25 }, { x: 0, y: 0, z: -26 }, { x: 25, y: 0, z: -25 },
  { x: 26, y: 0, z: 0 }, { x: 25, y: 0, z: 25 }, { x: 0, y: 0, z: 26 },
  { x: -25, y: 0, z: 25 }, { x: -26, y: 0, z: 0 },
];

export const KILL_PLANE_Y = -8;
export const WORLD_BOUNDS = { min: -31, max: 31 };
