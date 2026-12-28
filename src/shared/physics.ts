import { ARENA_BLOCKS, JUMP_PADS, LADDER_ZONES } from "./map";
import {
  clamp, CROUCH_HEIGHT, FIXED_DT, HEAD_HEIGHT, HEAD_WIDTH, LADDER_CLIMB_SPEED, MAX_HORIZONTAL_SPEED, PLAYER_DEPTH, PLAYER_WIDTH,
  STAND_HEIGHT, STEP_HEIGHT, HUMAN_BODY_EXTRA_XZ, HUMAN_BODY_EXTRA_Y, HUMAN_HEAD_EXTRA_XZ, HUMAN_HEAD_EXTRA_Y,
  type AABB, type InputPacket, type JumpPad, type LadderZone, type PhysicsState, type Vec3, type WeaponSlot,
  wrapYaw,
} from "./types";

export interface PhysicsWorld {
  blocks: AABB[];
  ladders: LadderZone[];
  jumpPads: JumpPad[];
}

export const DEFAULT_WORLD: PhysicsWorld = {
  blocks: ARENA_BLOCKS,
  ladders: LADDER_ZONES,
  jumpPads: JUMP_PADS,
};
import { WEAPONS } from "./weapons";

const HALF_W = PLAYER_WIDTH / 2;
const HALF_D = PLAYER_DEPTH / 2;

function overlaps(aMin: Vec3, aMax: Vec3, box: AABB): boolean {
  return aMin.x < box.max.x && aMax.x > box.min.x
    && aMin.y < box.max.y && aMax.y > box.min.y
    && aMin.z < box.max.z && aMax.z > box.min.z;
}

function playerIntersects(position: Vec3, height: number, blocks: AABB[]): boolean {
  if (![position.x, position.y, position.z, height].every(Number.isFinite)) return true;
  const min = { x: position.x - HALF_W, y: position.y, z: position.z - HALF_D };
  const max = { x: position.x + HALF_W, y: position.y + height, z: position.z + HALF_D };
  return blocks.some((box) => overlaps(min, max, box));
}

export function canUncrouch(position: Vec3, blocks: AABB[] = ARENA_BLOCKS): boolean {
  if (![position.x, position.y, position.z].every(Number.isFinite)) return false;
  return !playerIntersects(position, STAND_HEIGHT, blocks);
}

function tryStep(position: Vec3, axis: "x" | "z", amount: number, height: number, blocks: AABB[]): boolean {
  const candidate = { ...position, [axis]: position[axis] + amount };
  if (!playerIntersects(candidate, height, blocks)) {
    position[axis] = candidate[axis];
    return true;
  }

  const min = { x: candidate.x - HALF_W, y: candidate.y, z: candidate.z - HALF_D };
  const max = { x: candidate.x + HALF_W, y: candidate.y + height, z: candidate.z + HALF_D };
  const stepTop = blocks
    .filter((box) =>
      overlaps(min, max, box) && box.max.y > position.y + 0.001
      && box.max.y - position.y <= STEP_HEIGHT + 0.001,
    )
    .reduce((top, box) => Math.min(top, box.max.y), Number.POSITIVE_INFINITY);
  if (!Number.isFinite(stepTop)) return false;

  const stepped = { ...candidate, y: stepTop };
  if (playerIntersects(stepped, height, blocks)) return false;
  position.x = stepped.x;
  position.y = stepped.y;
  position.z = stepped.z;
  return true;
}

function verticalMove(state: PhysicsState, amount: number, height: number, blocks: AABB[]): void {
  const oldY = state.position.y;
  const targetY = oldY + amount;
  if (amount <= 0) {
    const landing = blocks
      .filter((box) =>
        state.position.x + HALF_W > box.min.x && state.position.x - HALF_W < box.max.x
        && state.position.z + HALF_D > box.min.z && state.position.z - HALF_D < box.max.z
        && box.max.y <= oldY + 0.001 && box.max.y >= targetY - 0.001,
      )
      .reduce((top, box) => Math.max(top, box.max.y), Number.NEGATIVE_INFINITY);
    if (Number.isFinite(landing)) {
      state.position.y = landing;
      state.velocity.y = 0;
      state.onGround = true;
      return;
    }
  } else {
    const ceiling = blocks
      .filter((box) =>
        state.position.x + HALF_W > box.min.x && state.position.x - HALF_W < box.max.x
        && state.position.z + HALF_D > box.min.z && state.position.z - HALF_D < box.max.z
        && box.min.y >= oldY + height - 0.001 && box.min.y <= targetY + height,
      )
      .reduce((bottom, box) => Math.min(bottom, box.min.y), Number.POSITIVE_INFINITY);
    if (Number.isFinite(ceiling)) {
      state.position.y = ceiling - height;
      state.velocity.y = 0;
      return;
    }
  }
  state.position.y = targetY;
  state.onGround = false;
}

export function stepPlayerPhysics(
  state: PhysicsState,
  input: Pick<InputPacket, "moveF" | "moveR" | "jump" | "crouch" | "ads" | "yaw">,
  classId: keyof typeof WEAPONS,
  dt = FIXED_DT,
  weaponSlot: WeaponSlot = "primary",
  world: PhysicsWorld = DEFAULT_WORLD,
): { jumpedPadId: string | null } {
  const blocks = world.blocks;
  if (!state.position || !state.velocity) {
    state.position = { x: 0, y: 0, z: 0 };
    state.velocity = { x: 0, y: 0, z: 0 };
  }
  for (const axis of ["x", "y", "z"] as const) {
    state.position[axis] = Number.isFinite(state.position[axis]) ? state.position[axis] : 0;
    state.velocity[axis] = Number.isFinite(state.velocity[axis])
      ? clamp(state.velocity[axis], -40, 40) : 0;
  }
  state.onGround = typeof state.onGround === "boolean" ? state.onGround : false;
  state.crouching = typeof state.crouching === "boolean" ? state.crouching : false;
  state.isSliding = typeof state.isSliding === "boolean" ? state.isSliding : false;
  state.coyoteTime = clamp(Number.isFinite(state.coyoteTime) ? state.coyoteTime : 0, 0, 0.08);
  state.jumpBuffer = clamp(Number.isFinite(state.jumpBuffer) ? state.jumpBuffer : 0, 0, 0.1);
  state.slideTime = clamp(Number.isFinite(state.slideTime) ? state.slideTime : 0, 0, 0.55);
  const frame = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  const weapon = WEAPONS[classId] ?? WEAPONS.triggerman;
  const yaw = wrapYaw(input.yaw);
  const moveF = Number.isFinite(input.moveF) ? input.moveF : 0;
  const moveR = Number.isFinite(input.moveR) ? input.moveR : 0;
  if (frame === 0) return { jumpedPadId: null };
  const previousGrounded = state.onGround;
  const wasSliding = state.isSliding;
  state.jumpBuffer = input.jump === true ? 0.1 : Math.max(0, state.jumpBuffer - frame);
  state.coyoteTime = state.onGround ? 0.08 : Math.max(0, state.coyoteTime - frame);
  const speed = weapon.speed * (weaponSlot === "knife" ? 1.2 : 1)
    * (input.ads && weaponSlot === "primary" ? 0.78 : 1);

  if (input.crouch === true && state.onGround && Math.hypot(state.velocity.x, state.velocity.z) > 5) {
    state.isSliding = true;
    state.slideTime = 0.55;
  }
  if (input.crouch !== true) state.isSliding = false;
  if (state.isSliding) {
    state.slideTime = Math.max(0, state.slideTime - frame);
    if (input.crouch !== true || state.slideTime === 0) state.isSliding = false;
  }
  let wantsCrouch = input.crouch === true || state.isSliding;
  if (!wantsCrouch && state.crouching && !canUncrouch(state.position, blocks)) wantsCrouch = true;
  state.crouching = wantsCrouch;
  const height = state.crouching ? CROUCH_HEIGHT : STAND_HEIGHT;

  let forward = clamp(moveF, -1, 1);
  let right = clamp(moveR, -1, 1);
  const inputLength = Math.hypot(forward, right);
  if (inputLength > 1) {
    forward /= inputLength;
    right /= inputLength;
  }
  const desiredX = (-Math.sin(yaw) * forward + Math.cos(yaw) * right) * 8.2 * speed;
  const desiredZ = (-Math.cos(yaw) * forward - Math.sin(yaw) * right) * 8.2 * speed;
  const acceleration = state.onGround ? 48 : 19;
  const friction = state.isSliding ? 1.2 : state.onGround ? (inputLength > 0 ? 8 : 13) : 0.35;
  if (inputLength > 0) {
    state.velocity.x += clamp(desiredX - state.velocity.x, -acceleration * frame, acceleration * frame);
    state.velocity.z += clamp(desiredZ - state.velocity.z, -acceleration * frame, acceleration * frame);
  } else {
    state.velocity.x *= Math.max(0, 1 - friction * frame);
    state.velocity.z *= Math.max(0, 1 - friction * frame);
  }

  // --- Ladder climbing check (smooth, zero snagging) ---
  const ladder = world.ladders.find((zone) =>
    state.position.x + HALF_W > zone.min.x && state.position.x - HALF_W < zone.max.x
    && state.position.z + HALF_D > zone.min.z && state.position.z - HALF_D < zone.max.z
    && state.position.y < zone.max.y && state.position.y + height > zone.min.y,
  );
  const climbing = Boolean(ladder && (forward > 0.1 || input.jump === true));
  if (climbing && ladder) {
    state.velocity.y = LADDER_CLIMB_SPEED;
    state.onGround = false;
    state.isSliding = false;
    // Near the top of the ladder, gently push climber onto the deck ledge
    if (state.position.y >= ladder.max.y - 0.55) {
      state.velocity.x -= ladder.normal.x * 3.8;
      state.velocity.z -= ladder.normal.z * 3.8;
    }
  } else if (input.jump === true && (state.onGround || state.coyoteTime > 0)) {
    state.velocity.y = wasSliding ? 8.2 : 7.2;
    if (wasSliding) {
      const speedNow = Math.hypot(state.velocity.x, state.velocity.z);
      if (speedNow > 0) {
        state.velocity.x *= 1.12;
        state.velocity.z *= 1.12;
      }
    }
    state.onGround = false;
    state.coyoteTime = 0;
    state.jumpBuffer = 0;
    state.isSliding = false;
  } else if (state.jumpBuffer > 0 && state.onGround) {
    state.velocity.y = 7.2;
    state.onGround = false;
    state.jumpBuffer = 0;
  }

  const horizontalSpeed = Math.hypot(state.velocity.x, state.velocity.z);
  const maxHorizontalSpeed = MAX_HORIZONTAL_SPEED * (weaponSlot === "knife" ? 1.2 : 1);
  if (horizontalSpeed > maxHorizontalSpeed) {
    const scale = maxHorizontalSpeed / horizontalSpeed;
    state.velocity.x *= scale;
    state.velocity.z *= scale;
  }

  tryStep(state.position, "x", state.velocity.x * frame, height, blocks);
  tryStep(state.position, "z", state.velocity.z * frame, height, blocks);
  if (!climbing) {
    state.velocity.y -= 20 * frame;
  }
  verticalMove(state, state.velocity.y * frame, height, blocks);

  // --- Glowing Jump Pads (authoritative launch) ---
  let jumpedPadId: string | null = null;
  if (state.velocity.y <= 4.0) {
    for (const pad of world.jumpPads) {
      const dy = state.position.y - pad.y;
      if (dy >= -0.2 && dy <= 0.65 && Math.hypot(state.position.x - pad.x, state.position.z - pad.z) <= pad.radius) {
        state.velocity.y = pad.launchVy;
        state.velocity.x += pad.boostX;
        state.velocity.z += pad.boostZ;
        state.onGround = false;
        state.isSliding = false;
        state.coyoteTime = 0;
        jumpedPadId = pad.id;
        break;
      }
    }
  }

  if (!previousGrounded && state.onGround) {
    state.coyoteTime = 0.08;
    if (input.crouch && Math.hypot(state.velocity.x, state.velocity.z) > 5) {
      state.isSliding = true;
      state.crouching = true;
      state.slideTime = 0.55;
    }
  }
  return { jumpedPadId };
}

export function rayAabb(origin: Vec3, direction: Vec3, box: AABB, maxDistance = 200): number | null {
  if (![origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, maxDistance,
    box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].every(Number.isFinite)
    || maxDistance < 0 || Math.hypot(direction.x, direction.y, direction.z) < 1e-8
    || box.min.x > box.max.x || box.min.y > box.max.y || box.min.z > box.max.z) return null;
  let near = 0;
  let far = maxDistance;
  for (const axis of ["x", "y", "z"] as const) {
    const component = direction[axis];
    const start = origin[axis];
    if (Math.abs(component) < 1e-8) {
      if (start < box.min[axis] || start > box.max[axis]) return null;
      continue;
    }
    let first = (box.min[axis] - start) / component;
    let second = (box.max[axis] - start) / component;
    if (first > second) [first, second] = [second, first];
    near = Math.max(near, first);
    far = Math.min(far, second);
    if (near > far) return null;
  }
  return far < 0 || near > maxDistance ? null : Math.max(0, near);
}

export function getAimDirection(yaw: number, pitch: number): Vec3 {
  const normalizedYaw = wrapYaw(yaw);
  const clampedPitch = clamp(pitch, -1.55, 1.55);
  const horizontal = Math.cos(clampedPitch);
  return {
    x: -Math.sin(normalizedYaw) * horizontal,
    y: Math.sin(clampedPitch),
    z: -Math.cos(normalizedYaw) * horizontal,
  };
}

export function playerBodyBoxes(position: Vec3, crouching: boolean): { body: AABB; head: AABB } {
  const safePosition = {
    x: Number.isFinite(position.x) ? position.x : 0,
    y: Number.isFinite(position.y) ? position.y : 0,
    z: Number.isFinite(position.z) ? position.z : 0,
  };
  const height = crouching ? CROUCH_HEIGHT : STAND_HEIGHT;
  const headHeight = Math.min(HEAD_HEIGHT, height * 0.4);
  const head = {
    min: { x: safePosition.x - HEAD_WIDTH / 2, y: safePosition.y + height - headHeight, z: safePosition.z - HEAD_WIDTH / 2 },
    max: { x: safePosition.x + HEAD_WIDTH / 2, y: safePosition.y + height, z: safePosition.z + HEAD_WIDTH / 2 },
    material: "cover" as const,
  };
  const body = {
    min: { x: safePosition.x - HALF_W, y: safePosition.y, z: safePosition.z - HALF_D },
    max: { x: safePosition.x + HALF_W, y: safePosition.y + height - headHeight, z: safePosition.z + HALF_D },
    material: "cover" as const,
  };
  return { body, head };
}

export function playerShotBoxes(
  position: Vec3,
  crouching: boolean,
  options?: {
    bodyHorizontal?: number;
    bodyVertical?: number;
    headHorizontal?: number;
    headVertical?: number;
  },
): { body: AABB; head: AABB } {
  const boxes = playerBodyBoxes(position, crouching);
  const expand = (box: AABB, horizontal: number, vertical: number): AABB => ({
    ...box,
    min: {
      x: box.min.x - horizontal,
      y: box.min.y - vertical,
      z: box.min.z - horizontal,
    },
    max: {
      x: box.max.x + horizontal,
      y: box.max.y + vertical,
      z: box.max.z + horizontal,
    },
  });
  // Human-vs-human competitive padding: identical for BOTH humans (+0.08 X/Z body,
  // +0.06 head) so every player has 100% symmetrical, fair hitboxes.
  const positive = (value: number | undefined, fallback: number): number =>
    value !== undefined && Number.isFinite(value) ? Math.max(0, value) : fallback;
  const bodyHorizontal = positive(options?.bodyHorizontal, HUMAN_BODY_EXTRA_XZ);
  const bodyVertical = positive(options?.bodyVertical, HUMAN_BODY_EXTRA_Y);
  const headHorizontal = positive(options?.headHorizontal, HUMAN_HEAD_EXTRA_XZ);
  const headVertical = positive(options?.headVertical, HUMAN_HEAD_EXTRA_Y);
  return {
    body: expand(boxes.body, bodyHorizontal, bodyVertical),
    head: expand(boxes.head, headHorizontal, headVertical),
  };
}
