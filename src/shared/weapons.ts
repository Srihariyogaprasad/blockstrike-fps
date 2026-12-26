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
  hipSpread: number;
  adsSpread: number;
  adsFov: number;
  recoil: number;
}

export const WEAPONS: Record<ClassId, WeaponDefinition> = {
  triggerman: {
    id: "triggerman", className: "TRIGGERMAN", weaponName: "RAVEN AR",
    maxHealth: 100, speed: 1, magazine: 30, reloadMs: 1500,
    fireIntervalMs: 110, automatic: true, bodyDamage: 18, headDamage: 27,
    hipSpread: 0.015, adsSpread: 0.002, adsFov: 58, recoil: 0.018,
  },
  hunter: {
    id: "hunter", className: "HUNTER", weaponName: "LONGSHOT",
    maxHealth: 60, speed: 1.05, magazine: 3, reloadMs: 1800,
    fireIntervalMs: 850, automatic: false, bodyDamage: 75, headDamage: 120,
    hipSpread: 0.045, adsSpread: 0, adsFov: 32, recoil: 0.09,
  },
  runner: {
    id: "runner", className: "RUN N GUN", weaponName: "VOLT SMG",
    maxHealth: 90, speed: 1.12, magazine: 35, reloadMs: 1200,
    fireIntervalMs: 72, automatic: true, bodyDamage: 13, headDamage: 20,
    hipSpread: 0.022, adsSpread: 0.008, adsFov: 64, recoil: 0.012,
  },
};

export const CLASS_ORDER: ClassId[] = ["triggerman", "hunter", "runner"];
