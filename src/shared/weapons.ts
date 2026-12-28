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
  pellets: number;
  pelletSpread: number;
  tracerColor: number;
  viewModelScale: number;
}

const base = {
  firstShotSpread: 0,
  pellets: 1,
  pelletSpread: 0,
  tracerColor: 0xffe9a8,
  viewModelScale: 1,
};

export const WEAPONS: Record<ClassId, WeaponDefinition> = {
  triggerman: {
    ...base,
    id: "triggerman", className: "TRIGGERMAN", weaponName: "RAVEN AR",
    maxHealth: 100, speed: 1, magazine: 30, reloadMs: 1500,
    fireIntervalMs: 110, automatic: true, bodyDamage: 26, headDamage: 45,
    maxHipSpread: 0.008, maxAdsSpread: 0.001,
    bloomPerShot: 0.002, adsFov: 58, recoil: 0.018,
  },
  hunter: {
    ...base,
    id: "hunter", className: "HUNTER", weaponName: "LONGSHOT SNIPER",
    maxHealth: 75, speed: 1.04, magazine: 4, reloadMs: 1800,
    fireIntervalMs: 880, automatic: false, bodyDamage: 72, headDamage: 120,
    maxHipSpread: 0.012, maxAdsSpread: 0,
    bloomPerShot: 0, adsFov: 30, recoil: 0.09,
    tracerColor: 0xbdf3ff, viewModelScale: 1.28,
  },
  runner: {
    ...base,
    id: "runner", className: "RUN N GUN", weaponName: "VOLT SMG",
    maxHealth: 95, speed: 1.12, magazine: 35, reloadMs: 1200,
    fireIntervalMs: 75, automatic: true, bodyDamage: 20, headDamage: 33,
    firstShotSpread: 0.004, maxHipSpread: 0.012, maxAdsSpread: 0.002,
    bloomPerShot: 0.002, adsFov: 64, recoil: 0.012,
    tracerColor: 0x9dffb0, viewModelScale: 0.88,
  },
  vince: {
    ...base,
    id: "vince", className: "VINCE", weaponName: "BREACHER SG",
    maxHealth: 100, speed: 1.05, magazine: 6, reloadMs: 1900,
    fireIntervalMs: 680, automatic: false, bodyDamage: 15, headDamage: 24,
    maxHipSpread: 0.02, maxAdsSpread: 0.014,
    bloomPerShot: 0, adsFov: 62, recoil: 0.075,
    pellets: 6, pelletSpread: 0.045, tracerColor: 0xffc46b, viewModelScale: 1.12,
  },
  detective: {
    ...base,
    id: "detective", className: "DETECTIVE", weaponName: "SUNDOWN .44",
    maxHealth: 95, speed: 1.08, magazine: 6, reloadMs: 1600,
    fireIntervalMs: 360, automatic: false, bodyDamage: 42, headDamage: 78,
    maxHipSpread: 0.006, maxAdsSpread: 0.0005,
    bloomPerShot: 0.0012, adsFov: 55, recoil: 0.05,
    tracerColor: 0xffd98a, viewModelScale: 0.95,
  },
  commando: {
    ...base,
    id: "commando", className: "COMMANDO", weaponName: "BASTION LMG",
    maxHealth: 115, speed: 0.92, magazine: 50, reloadMs: 2400,
    fireIntervalMs: 125, automatic: true, bodyDamage: 22, headDamage: 36,
    maxHipSpread: 0.011, maxAdsSpread: 0.004,
    bloomPerShot: 0.0016, adsFov: 60, recoil: 0.016,
    tracerColor: 0xffe2a8, viewModelScale: 1.22,
  },
  marksman: {
    ...base,
    id: "marksman", className: "MARKSMAN", weaponName: "PIERCE DMR",
    maxHealth: 90, speed: 1.02, magazine: 10, reloadMs: 1600,
    fireIntervalMs: 240, automatic: false, bodyDamage: 44, headDamage: 75,
    firstShotSpread: 0.001, maxHipSpread: 0.01, maxAdsSpread: 0.001,
    bloomPerShot: 0.0008, adsFov: 42, recoil: 0.045,
    tracerColor: 0xbdf3ff, viewModelScale: 1.15,
  },
};

// Knife stats — reach 3.0 units, +20% speed boost applied in physics (speed 1.2 in stepPlayerPhysics).
export const KNIFE_REACH = 3.0;

export const CLASS_ORDER: ClassId[] = [
  "triggerman", "hunter", "runner", "vince", "detective", "commando", "marksman",
];
