import type { ClassId } from "./types";

export interface WeaponDefinition {
  id: ClassId;
  className: string;
  weaponName: string;
  maxHealth: number;
  speed: number;
  magazine: number;
  reloadMs: number;
  fireIntervalMs: number;
  automatic: boolean;
  bodyDamage: number;
  headDamage: number;
  firstShotSpread: number;
  maxHipSpread: number;
  maxAdsSpread: number;
  bloomPerShot: number;
  adsFov: number;
  recoil: number;
}

export const WEAPONS: Record<ClassId, WeaponDefinition> = {
  triggerman: {
    id: "triggerman", className: "TRIGGERMAN", weaponName: "RAVEN AR",
    maxHealth: 100, speed: 1, magazine: 30, reloadMs: 1500,
    fireIntervalMs: 110, automatic: true, bodyDamage: 26, headDamage: 45,
    firstShotSpread: 0, maxHipSpread: 0.008, maxAdsSpread: 0.001,
    bloomPerShot: 0.002, adsFov: 58, recoil: 0.018,
  },
  hunter: {
    id: "hunter", className: "HUNTER", weaponName: "LONGSHOT",
    maxHealth: 75, speed: 1.05, magazine: 4, reloadMs: 1800,
    fireIntervalMs: 880, automatic: false, bodyDamage: 72, headDamage: 120,
    firstShotSpread: 0, maxHipSpread: 0.012, maxAdsSpread: 0,
    bloomPerShot: 0, adsFov: 32, recoil: 0.09,
  },
  runner: {
    id: "runner", className: "RUN N GUN", weaponName: "VOLT SMG",
    maxHealth: 95, speed: 1.12, magazine: 35, reloadMs: 1200,
    fireIntervalMs: 75, automatic: true, bodyDamage: 20, headDamage: 33,
    firstShotSpread: 0.004, maxHipSpread: 0.012, maxAdsSpread: 0.002,
    bloomPerShot: 0.002, adsFov: 64, recoil: 0.012,
  },
};

// Knife stats — reach 3.0 units, +20% speed boost applied in physics (speed 1.2 in stepPlayerPhysics).
export const KNIFE_REACH = 3.0;

export const CLASS_ORDER: ClassId[] = ["triggerman", "hunter", "runner"];
