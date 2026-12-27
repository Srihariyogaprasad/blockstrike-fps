import { ARENA_BLOCKS } from "./map";
import {
  clamp, CROUCH_HEIGHT, FIXED_DT, HEAD_HEIGHT, HEAD_WIDTH, MAX_HORIZONTAL_SPEED, PLAYER_DEPTH, PLAYER_WIDTH,
  STAND_HEIGHT, STEP_HEIGHT, type AABB, type InputPacket, type PhysicsState, type Vec3, type WeaponSlot,
  wrapYaw,
} from "./types";
import { WEAPONS } from "./weapons";

const HALF_W = PLAYER_WIDTH / 2;
const HALF_D = PLAYER_DEPTH / 2;

function overlaps(aMin: Vec3, aMax: Vec3, box: AABB): boolean {
  return aMin.x < box.max.x && aMax.x > box.min.x
    && aMin.y < box.max.y && aMax.y > box.min.y
    && aMin.z < box.max.z && aMax.z > box.min.z;
}

function playerIntersects(position: Vec3, height: number): boolean {
  const min = { x: position.x - HALF_W, y: position.y, z: position.z - HALF_D };
  const max = { x: position.x + HALF_W, y: position.y + height, z: position.z + HALF_D };
  return ARENA_BLOCKS.some((box) => overlaps(min, max, box));
}

export function canUncrouch(position: Vec3): boolean {
  return !playerIntersects(position, STAND_HEIGHT);
}

function tryStep(position: Vec3, axis: "x" | "z", amount: number, height: number): boolean {
  const candidate = { ...position, [axis]: position[axis] + amount };
  if (!playerIntersects(candidate, height)) {
    position[axis] = candidate[axis];
    return true;
  }

  const min = { x: candidate.x - HALF_W, y: candidate.y, z: candidate.z - HALF_D };
  const max = { x: candidate.x + HALF_W, y: candidate.y + height, z: candidate.z + HALF_D };
  const stepTop = ARENA_BLOCKS
    .filter((box) =>
      overlaps(min, max, box) && box.max.y > position.y + 0.001
      && box.max.y - position.y <= STEP_HEIGHT + 0.001,
    )
    .reduce((top, box) => Math.min(top, box.max.y), Number.POSITIVE_INFINITY);
  if (!Number.isFinite(stepTop)) return false;

  const stepped = { ...candidate, y: stepTop };
  if (playerIntersects(stepped, height)) return false;
  position.x = stepped.x;
  position.y = stepped.y;
  position.z = stepped.z;
  return true;
}

function verticalMove(state: PhysicsState, amount: number, height: number): void {
  const oldY = state.position.y;
  const targetY = oldY + amount;
  if (amount <= 0) {
    const landing = ARENA_BLOCKS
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
    const ceiling = ARENA_BLOCKS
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
): void {
  const frame = Math.min(dt, 0.05);
  const previousGrounded = state.onGround;
  const wasSliding = state.isSliding;
  state.jumpBuffer = input.jump ? 0.1 : Math.max(0, state.jumpBuffer - frame);
  state.coyoteTime = state.onGround ? 0.08 : Math.max(0, state.coyoteTime - frame);
  const speed = WEAPONS[classId].speed * (weaponSlot === "knife" ? 1.2 : 1)
    * (input.ads && weaponSlot === "primary" ? 0.78 : 1);

  if (input.crouch && state.onGround && Math.hypot(state.velocity.x, state.velocity.z) > 5) {
    state.isSliding = true;
    state.slideTime = 0.55;
  }
  if (!input.crouch) state.isSliding = false;
  if (state.isSliding) {
    state.slideTime = Math.max(0, state.slideTime - frame);
    if (!input.crouch || state.slideTime === 0) state.isSliding = false;
  }
  let wantsCrouch = input.crouch || state.isSliding;
  if (!wantsCrouch && state.crouching && !canUncrouch(state.position)) wantsCrouch = true;
  state.crouching = wantsCrouch;
  const height = state.crouching ? CROUCH_HEIGHT : STAND_HEIGHT;

  let forward = clamp(input.moveF, -1, 1);
  let right = clamp(input.moveR, -1, 1);
  const inputLength = Math.hypot(forward, right);
  if (inputLength > 1) {
    forward /= inputLength;
    right /= inputLength;
  }
  const desiredX = (-Math.sin(input.yaw) * forward + Math.cos(input.yaw) * right) * 8.2 * speed;
  const desiredZ = (-Math.cos(input.yaw) * forward - Math.sin(input.yaw) * right) * 8.2 * speed;
  const acceleration = state.onGround ? 48 : 19;
  const friction = state.isSliding ? 1.2 : state.onGround ? (inputLength > 0 ? 8 : 13) : 0.35;
  if (inputLength > 0) {
    state.velocity.x += clamp(desiredX - state.velocity.x, -acceleration * frame, acceleration * frame);
    state.velocity.z += clamp(desiredZ - state.velocity.z, -acceleration * frame, acceleration * frame);
  } else {
    state.velocity.x *= Math.max(0, 1 - friction * frame);
    state.velocity.z *= Math.max(0, 1 - friction * frame);
  }

  if (input.jump && (state.onGround || state.coyoteTime > 0)) {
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

  tryStep(state.position, "x", state.velocity.x * frame, height);
  tryStep(state.position, "z", state.velocity.z * frame, height);
  state.velocity.y -= 20 * frame;
  verticalMove(state, state.velocity.y * frame, height);

  if (!previousGrounded && state.onGround) {
    state.coyoteTime = 0.08;
    if (input.crouch && Math.hypot(state.velocity.x, state.velocity.z) > 5) {
      state.isSliding = true;
      state.crouching = true;
      state.slideTime = 0.55;
    }
  }
}

export function rayAabb(origin: Vec3, direction: Vec3, box: AABB, maxDistance = 200): number | null {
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
  const height = crouching ? CROUCH_HEIGHT : STAND_HEIGHT;
  const headHeight = Math.min(HEAD_HEIGHT, height * 0.4);
  const head = {
    min: { x: position.x - HEAD_WIDTH / 2, y: position.y + height - headHeight, z: position.z - HEAD_WIDTH / 2 },
    max: { x: position.x + HEAD_WIDTH / 2, y: position.y + height, z: position.z + HEAD_WIDTH / 2 },
    material: "cover" as const,
  };
  const body = {
    min: { x: position.x - HALF_W, y: position.y, z: position.z - HALF_D },
    max: { x: position.x + HALF_W, y: position.y + height - headHeight, z: position.z + HALF_D },
    material: "cover" as const,
  };
  return { body, head };
}

export function playerShotBoxes(position: Vec3, crouching: boolean): { body: AABB; head: AABB } {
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
  return {
    body: expand(boxes.body, 0.07, 0.05),
    head: expand(boxes.head, 0.06, 0.04),
  };
}
