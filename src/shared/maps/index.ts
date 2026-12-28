import type { AABB, JumpPad, LadderZone, MapId, Vec3 } from "../types";
import type { PhysicsWorld } from "../physics";
import { OUTPOST_BLOCKS, OUTPOST_JUMP_PADS, OUTPOST_LADDERS, OUTPOST_SIZE, OUTPOST_SPAWNS, OUTPOST_WAYPOINTS } from "./outpost";
import { SANDSTORM_BLOCKS, SANDSTORM_JUMP_PADS, SANDSTORM_LADDERS, SANDSTORM_SIZE, SANDSTORM_SPAWNS, SANDSTORM_WAYPOINTS } from "./sandstorm";
import { NEONYARD_BLOCKS, NEONYARD_JUMP_PADS, NEONYARD_LADDERS, NEONYARD_SIZE, NEONYARD_SPAWNS, NEONYARD_WAYPOINTS } from "./neonyard";

export interface MapTheme {
  floor: string;
  wall: string;
  cover: string;
  crate: string;
  platform: string;
  fog: number;
  skyTop: string;
  skyBottom: string;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  size: number;
  blocks: AABB[];
  ladders: LadderZone[];
  jumpPads: JumpPad[];
  spawns: Vec3[];
  waypoints: Vec3[];
  world: PhysicsWorld;
  theme: MapTheme;
}

function define(
  id: MapId,
  name: string,
  size: number,
  blocks: AABB[],
  ladders: LadderZone[],
  jumpPads: JumpPad[],
  spawns: Vec3[],
  waypoints: Vec3[],
  theme: MapTheme,
): MapDefinition {
  return { id, name, size, blocks, ladders, jumpPads, spawns, waypoints, world: { blocks, ladders, jumpPads }, theme };
}

export const MAPS: Record<MapId, MapDefinition> = {
  outpost: define(
    "outpost", "OUTPOST 120", OUTPOST_SIZE,
    OUTPOST_BLOCKS, OUTPOST_LADDERS, OUTPOST_JUMP_PADS, OUTPOST_SPAWNS, OUTPOST_WAYPOINTS,
    {
      floor: "#5b6470", wall: "#767f8c", cover: "#49525e", crate: "#8a6f3f", platform: "#6b7482",
      fog: 0x9fb4c4, skyTop: "#4f7fb8", skyBottom: "#cfe3f2",
    },
  ),
  sandstorm: define(
    "sandstorm", "SANDSTORM", SANDSTORM_SIZE,
    SANDSTORM_BLOCKS, SANDSTORM_LADDERS, SANDSTORM_JUMP_PADS, SANDSTORM_SPAWNS, SANDSTORM_WAYPOINTS,
    {
      floor: "#c2a06b", wall: "#d8ba84", cover: "#b28d55", crate: "#7a5a34", platform: "#cbb27e",
      fog: 0xe8cf9f, skyTop: "#5f9fd8", skyBottom: "#f7e3b0",
    },
  ),
  neonyard: define(
    "neonyard", "NEON YARD", NEONYARD_SIZE,
    NEONYARD_BLOCKS, NEONYARD_LADDERS, NEONYARD_JUMP_PADS, NEONYARD_SPAWNS, NEONYARD_WAYPOINTS,
    {
      floor: "#39424f", wall: "#4d5a6b", cover: "#5c6c80", crate: "#7a4a3a", platform: "#546272",
      fog: 0x5a6f96, skyTop: "#1d2c52", skyBottom: "#7a5a8c",
    },
  ),
};

export function getMap(id: MapId): MapDefinition {
  return MAPS[id];
}
