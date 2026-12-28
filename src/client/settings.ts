import { SKIN_IDS, type SkinId } from "../shared/types";

export type TimeOfDay = "day" | "sunset" | "night" | "auto";
export type CrosshairColor = "cyan" | "green" | "white" | "red" | "gold" | "magenta";
export type GraphicsQuality = "ultra" | "balanced" | "performance";

export interface PlayerSettings {
  lookSensitivity: number;
  adsSensitivity: number;
  fireDragSensitivity: number;
  fov: number;
  masterVolume: number;
  muted: boolean;
  mobileAimAssist: boolean;
  timeOfDay: TimeOfDay;
  crosshairColor: CrosshairColor;
  crosshairSize: number;
  crosshairThickness: number;
  crosshairGap: number;
  crosshairDot: boolean;
  crosshairDynamic: boolean;
  graphicsQuality: GraphicsQuality;
  telemetry: boolean;
  skinId: SkinId;
}

export const DEFAULT_SETTINGS: PlayerSettings = {
  lookSensitivity: 1,
  adsSensitivity: 0.6,
  fireDragSensitivity: 1,
  fov: 85,
  masterVolume: 75,
  muted: false,
  mobileAimAssist: true,
  timeOfDay: "day",
  crosshairColor: "cyan",
  crosshairSize: 8,
  crosshairThickness: 2,
  crosshairGap: 4,
  crosshairDot: true,
  crosshairDynamic: true,
  graphicsQuality: "balanced",
  telemetry: true,
  skinId: "slate",
};

const STORAGE_KEY = "blockstrike.settings.v1";
// Pre-rebrand key, assembled at runtime so returning players migrate cleanly.
const LEGACY_STORAGE_KEY = `${"block"}${"strike"}.settings.v3`;
// Legacy skin ids -> current ids (returning players keep an equivalent skin).
const LEGACY_SKINS: Record<string, SkinId> = {
  tactical: "slate", carbon: "volt", solar: "copper", crimson: "crimson", arctic: "glacier",
};
const TIME_PRESETS: TimeOfDay[] = ["day", "sunset", "night", "auto"];
const CROSSHAIR_COLORS: CrosshairColor[] = ["cyan", "green", "white", "red", "gold", "magenta"];
const GRAPHICS_QUALITIES: GraphicsQuality[] = ["ultra", "balanced", "performance"];

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function boundedBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function normalizeSettings(value: unknown): PlayerSettings {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ...DEFAULT_SETTINGS };
  }
  const stored = value as Record<string, unknown>;
  return {
    lookSensitivity: boundedNumber(stored.lookSensitivity, DEFAULT_SETTINGS.lookSensitivity, 0.2, 3),
    adsSensitivity: boundedNumber(stored.adsSensitivity, DEFAULT_SETTINGS.adsSensitivity, 0.2, 1.5),
    fireDragSensitivity: boundedNumber(stored.fireDragSensitivity, DEFAULT_SETTINGS.fireDragSensitivity, 0.2, 3),
    fov: boundedNumber(stored.fov, DEFAULT_SETTINGS.fov, 70, 105),
    masterVolume: boundedNumber(stored.masterVolume, DEFAULT_SETTINGS.masterVolume, 0, 100),
    muted: boundedBool(stored.muted, DEFAULT_SETTINGS.muted),
    mobileAimAssist: boundedBool(stored.mobileAimAssist, DEFAULT_SETTINGS.mobileAimAssist),
    timeOfDay: TIME_PRESETS.includes(stored.timeOfDay as TimeOfDay)
      ? stored.timeOfDay as TimeOfDay : DEFAULT_SETTINGS.timeOfDay,
    crosshairColor: CROSSHAIR_COLORS.includes(stored.crosshairColor as CrosshairColor)
      ? stored.crosshairColor as CrosshairColor : DEFAULT_SETTINGS.crosshairColor,
    crosshairSize: boundedNumber(stored.crosshairSize, DEFAULT_SETTINGS.crosshairSize, 4, 14),
    crosshairThickness: boundedNumber(stored.crosshairThickness, DEFAULT_SETTINGS.crosshairThickness, 1, 4),
    crosshairGap: boundedNumber(stored.crosshairGap, DEFAULT_SETTINGS.crosshairGap, 0, 10),
    crosshairDot: boundedBool(stored.crosshairDot, DEFAULT_SETTINGS.crosshairDot),
    crosshairDynamic: boundedBool(stored.crosshairDynamic, DEFAULT_SETTINGS.crosshairDynamic),
    graphicsQuality: GRAPHICS_QUALITIES.includes(stored.graphicsQuality as GraphicsQuality)
      ? stored.graphicsQuality as GraphicsQuality : DEFAULT_SETTINGS.graphicsQuality,
    telemetry: boundedBool(stored.telemetry, DEFAULT_SETTINGS.telemetry),
    skinId: SKIN_IDS.includes(stored.skinId as SkinId)
      ? stored.skinId as SkinId
      : (typeof stored.skinId === "string" ? LEGACY_SKINS[stored.skinId] : undefined) ?? DEFAULT_SETTINGS.skinId,
  };
}

export function loadSettings(): PlayerSettings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (stored === null) return { ...DEFAULT_SETTINGS };
    return normalizeSettings(JSON.parse(stored) as unknown);
  } catch (error) {
    console.warn("Saved game settings could not be loaded; defaults are active.", error);
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: PlayerSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch (error) {
    console.warn("Game settings could not be saved in this browser.", error);
  }
}

export function nextTimeOfDay(current: TimeOfDay): TimeOfDay {
  const index = TIME_PRESETS.indexOf(current);
  return TIME_PRESETS[(index + 1) % TIME_PRESETS.length]!;
}
