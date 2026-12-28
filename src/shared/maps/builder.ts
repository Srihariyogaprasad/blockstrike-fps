import type { AABB, LadderZone, Vec3 } from "../types";

export function block(
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  material: AABB["material"],
): AABB {
  return {
    min: { x: x - width / 2, y, z: z - depth / 2 },
    max: { x: x + width / 2, y: y + height, z: z + depth / 2 },
    material,
  };
}

export function stairs(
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

export function stairsX(
  z: number,
  startX: number,
  endX: number,
  startY: number,
  endY: number,
  width: number,
  steps: number,
  material: AABB["material"] = "platform",
): AABB[] {
  const result: AABB[] = [];
  const stepDepth = Math.abs(endX - startX) / steps;
  const dirX = endX >= startX ? 1 : -1;
  const stepRise = (endY - startY) / steps;
  for (let i = 0; i < steps; i++) {
    const x = startX + dirX * stepDepth * (i + 0.5);
    const height = stepRise * (i + 1);
    result.push(block(x, startY, z, stepDepth + 0.02, height, width, material));
  }
  return result;
}

export function ladderAt(
  id: string,
  x: number,
  z: number,
  y0: number,
  y1: number,
  normal: Vec3,
  width = 1.8,
  depth = 1.5,
): LadderZone {
  return {
    id,
    min: { x: x - width / 2, y: y0, z: z - depth / 2 },
    max: { x: x + width / 2, y: y1, z: z + depth / 2 },
    normal,
  };
}

export function perimeter(size: number, height = 16, material: AABB["material"] = "wall"): AABB[] {
  const half = size / 2;
  return [
    block(0, -1, 0, size, 1, size, "floor"),
    block(-half, 0, 0, 2, height, size, material),
    block(half, 0, 0, 2, height, size, material),
    block(0, 0, -half, size, height, 2, material),
    block(0, 0, half, size, height, 2, material),
  ];
}
