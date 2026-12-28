import type { AABB, JumpPad, LadderZone, MapId, Vec3 } from "../types";
import type { PhysicsWorld } from "../physics";
import { IRONWORKS_BLOCKS, IRONWORKS_JUMP_PADS, IRONWORKS_LADDERS, IRONWORKS_SIZE, IRONWORKS_SPAWNS, IRONWORKS_WAYPOINTS } from "./ironworks";
import { SUNSTONE_BLOCKS, SUNSTONE_JUMP_PADS, SUNSTONE_LADDERS, SUNSTONE_SIZE, SUNSTONE_SPAWNS, SUNSTONE_WAYPOINTS } from "./sunstone";
import { HARBOR_BLOCKS, HARBOR_JUMP_PADS, HARBOR_LADDERS, HARBOR_SIZE, HARBOR_SPAWNS, HARBOR_WAYPOINTS } from "./harbor";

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
  ironworks: define(
    "ironworks", "IRONWORKS", IRONWORKS_SIZE,
    IRONWORKS_BLOCKS, IRONWORKS_LADDERS, IRONWORKS_JUMP_PADS, IRONWORKS_SPAWNS, IRONWORKS_WAYPOINTS,
    {
      floor: "#59616b", wall: "#76828f", cover: "#454f5a", crate: "#8a5a30", platform: "#67707d",
      fog: 0xa8b2ba, skyTop: "#51748f", skyBottom: "#d9c9a8",
    },
  ),
  sunstone: define(
    "sunstone", "SUNSTONE BAZAAR", SUNSTONE_SIZE,
    SUNSTONE_BLOCKS, SUNSTONE_LADDERS, SUNSTONE_JUMP_PADS, SUNSTONE_SPAWNS, SUNSTONE_WAYPOINTS,
    {
      floor: "#bd9260", wall: "#d3a468", cover: "#a97c48", crate: "#7a4a2b", platform: "#c9a06a",
      fog: 0xe6c48d, skyTop: "#5f9fd8", skyBottom: "#f7dd9f",
    },
  ),
  harbor: define(
    "harbor", "HARBOR PULSE", HARBOR_SIZE,
    HARBOR_BLOCKS, HARBOR_LADDERS, HARBOR_JUMP_PADS, HARBOR_SPAWNS, HARBOR_WAYPOINTS,
    {
      floor: "#2e4356", wall: "#3d5f7f", cover: "#4a7296", crate: "#27597d", platform: "#35536e",
      fog: 0x51779e, skyTop: "#1d3352", skyBottom: "#7a6a9c",
    },
  ),
};

export function getMap(id: MapId): MapDefinition {
  return MAPS[id];
}
