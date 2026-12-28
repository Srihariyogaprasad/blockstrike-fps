import * as THREE from "three";
import { getMap, type MapDefinition } from "../shared/maps";
import { CROUCH_EYE_Y, HEAD_HEIGHT, HEAD_WIDTH, STAND_EYE_Y, STAND_HEIGHT, type ClassId, type MapId, type PublicGrenade, type PublicPlayer, type SkinId, type TeamId, type Vec3 } from "../shared/types";
import { rayAabb } from "../shared/physics";
import { WEAPONS } from "../shared/weapons";
import type { WeaponSlot } from "../shared/types";
import type { GraphicsQuality, TimeOfDay } from "./settings";

interface Avatar {
  group: THREE.Group;
  target: THREE.Vector3;
  history: RemoteRenderFrame[];
  torso: THREE.Mesh;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponGroup: THREE.Group;
  knifeGroup: THREE.Group;
  weaponSlot: WeaponSlot;
  weaponChangedAt: number;
  nameplate: THREE.Sprite;
  healthBar: THREE.Sprite;
  healthTexture: THREE.CanvasTexture;
  speakingHalo: THREE.Mesh;
  speakingHaloMaterial: THREE.MeshBasicMaterial;
  hpLedMaterial: THREE.MeshBasicMaterial;
  shadow: THREE.Mesh;
  shield: THREE.LineSegments;
  shieldMaterial: THREE.LineBasicMaterial;
  muzzle: THREE.Mesh;
  muzzleMaterial: THREE.MeshBasicMaterial;
  materials: THREE.Material[];
  standardMaterials: THREE.MeshStandardMaterial[];
  skinMetal: THREE.MeshStandardMaterial;
  skinAccent: THREE.MeshStandardMaterial;
  skinId: SkinId;
  team: TeamId | null;
  health: number;
  drawnHealth: number;
  flashUntil: number;
  muzzleUntil: number;
  knifeSlashUntil: number;
  crouchBlend: number;
  deathStartedAt: number;
  wasAlive: boolean;
  shieldFlashUntil: number;
}

interface RemoteRenderFrame {
  time: number;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  pitch: number;
  crouching: boolean;
  isSliding: boolean;
  onGround: boolean;
  alive: boolean;
}

interface Tracer {
  group: THREE.Group;
  materials: THREE.MeshBasicMaterial[];
  expiresAt: number;
  duration: number;
}

interface VoxelParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  expiresAt: number;
  bounces: number;
}

interface BulletDecal {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  expiresAt: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  expiresAt: number;
}

interface ExplosionEffect {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMaterial: THREE.MeshBasicMaterial;
  fireball: THREE.Mesh;
  fireballMaterial: THREE.MeshBasicMaterial;
  smoke: { mesh: THREE.Mesh; vel: THREE.Vector3; mat: THREE.MeshBasicMaterial }[];
  startedAt: number;
  duration: number;
  radius: number;
}

interface GrenadeVisual {
  group: THREE.Group;
  ledMaterial: THREE.MeshBasicMaterial;
  id: string;
}

interface LightingPreset {
  skyTop: string;
  skyHorizon: string;
  skyGround: string;
  fog: string;
  hemisphere: string;
  ground: string;
  sun: string;
  fill: string;
  ambientIntensity: number;
  sunIntensity: number;
  fillIntensity: number;
  lampIntensity: number;
  sunPosition: [number, number, number];
}

const LIGHTING: Record<"day" | "sunset" | "night" | "dawn", LightingPreset> = {
  day: {
    skyTop: "#6f9ebd", skyHorizon: "#b6c9c5", skyGround: "#d2c7ad", fog: "#aab8b5",
    hemisphere: "#c7e0e8", ground: "#756d60", sun: "#f6d39c", fill: "#abc7db",
    ambientIntensity: 1.25, sunIntensity: 1.65, fillIntensity: 0.5, lampIntensity: 0.04,
    sunPosition: [-22, 38, 17],
  },
  sunset: {
    skyTop: "#51456c", skyHorizon: "#d88771", skyGround: "#e5a477", fog: "#b58b83",
    hemisphere: "#d2a5ab", ground: "#50485e", sun: "#ffc17f", fill: "#8a88ba",
    ambientIntensity: 0.92, sunIntensity: 1.35, fillIntensity: 0.42, lampIntensity: 0.72,
    sunPosition: [-34, 13, -22],
  },
  night: {
    skyTop: "#111a39", skyHorizon: "#34405f", skyGround: "#55506a", fog: "#3a465f",
    hemisphere: "#829ac4", ground: "#34364c", sun: "#a9c5f3", fill: "#758cb9",
    ambientIntensity: 0.72, sunIntensity: 0.78, fillIntensity: 0.36, lampIntensity: 1.8,
    sunPosition: [-26, 29, 21],
  },
  dawn: {
    skyTop: "#384466", skyHorizon: "#df987e", skyGround: "#dfbd9c", fog: "#a996a2",
    hemisphere: "#c9abb2", ground: "#514b59", sun: "#ffd19d", fill: "#9fa9cf",
    ambientIntensity: 0.98, sunIntensity: 1.25, fillIntensity: 0.4, lampIntensity: 0.55,
    sunPosition: [28, 16, 24],
  },
};

const PALETTES: Record<ClassId, { cloth: string; accent: string; skin: string }> = {
  vanguard: { cloth: "#41634e", accent: "#e0a84d", skin: "#d1a17b" },
  phantom: { cloth: "#48576d", accent: "#df775a", skin: "#e2bd93" },
  strider: { cloth: "#744f3e", accent: "#67c6c0", skin: "#c99370" },
  breacher: { cloth: "#5d4a2f", accent: "#e0873a", skin: "#d8b08c" },
  marshal: { cloth: "#3d3648", accent: "#c9a94e", skin: "#e6c39c" },
  bastion: { cloth: "#44503c", accent: "#9db35c", skin: "#caa27a" },
  longshot: { cloth: "#37424a", accent: "#6fb7d8", skin: "#dcb28a" },
};

export const SKIN_PALETTES: Record<SkinId, { body: string; accent: string; metalness: number }> = {
  slate: { body: "#39424a", accent: "#7d8b99", metalness: 0.4 },
  volt: { body: "#10141a", accent: "#22d3ee", metalness: 0.65 },
  copper: { body: "#9a6224", accent: "#26221e", metalness: 0.85 },
  crimson: { body: "#26262b", accent: "#b91c2e", metalness: 0.45 },
  glacier: { body: "#e6edf2", accent: "#5f7d99", metalness: 0.3 },
};

let canvasFallbackWarningShown = false;

function warnCanvasFallback(): void {
  if (canvasFallbackWarningShown) return;
  canvasFallbackWarningShown = true;
  console.warn("Canvas 2D is unavailable; some arena textures and labels will use fallbacks.");
}

function pixelTexture(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) paint(context);
  else warnCanvasFallback();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 4;
  return texture;
}

function makeFloorTexture(): THREE.CanvasTexture {
  return pixelTexture(128, 128, (context) => {
    context.fillStyle = "#c7b58f";
    context.fillRect(0, 0, 128, 128);
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        const x = column * 16;
        const y = row * 16;
        const variation = (row * 13 + column * 7) % 5;
        context.fillStyle = ["#c9b792", "#c2ad85", "#d0bd99", "#c4b18e", "#bda983"][variation]!;
        context.fillRect(x + 1, y + 1, 14, 14);
        context.fillStyle = "rgba(93, 76, 52, .15)";
        context.fillRect(x + 2, y + 12, 12, 2);
      }
    }
    context.strokeStyle = "#93836a";
    context.lineWidth = 1;
    for (let position = 0; position <= 128; position += 16) {
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, 128);
      context.moveTo(0, position);
      context.lineTo(128, position);
      context.stroke();
    }
    context.fillStyle = "rgba(100, 86, 63, .28)";
    for (let i = 0; i < 32; i++) context.fillRect((i * 37) % 128, (i * 53) % 128, 2, 2);
  }, 8, 8);
}

function makeMasonryTexture(): THREE.CanvasTexture {
  return pixelTexture(128, 96, (context) => {
    context.fillStyle = "#a58e6d";
    context.fillRect(0, 0, 128, 96);
    for (let row = 0; row < 6; row++) {
      const offset = row % 2 ? -16 : 0;
      for (let column = -1; column < 9; column++) {
        const x = column * 32 + offset;
        const y = row * 16;
        context.fillStyle = ["#b49b75", "#a58c68", "#bca17a", "#aa916d"][(row * 3 + column + 16) % 4]!;
        context.fillRect(x + 1, y + 1, 30, 14);
        context.fillStyle = "rgba(240, 216, 177, .15)";
        context.fillRect(x + 2, y + 2, 28, 2);
      }
    }
    context.fillStyle = "#776c58";
    context.fillRect(0, 0, 128, 2);
  }, 4, 2);
}

function makeCrateTexture(): THREE.CanvasTexture {
  return pixelTexture(96, 96, (context) => {
    context.fillStyle = "#785135";
    context.fillRect(0, 0, 96, 96);
    for (let row = 0; row < 6; row++) {
      const y = row * 16;
      context.fillStyle = row % 2 ? "#a67345" : "#98683f";
      context.fillRect(3, y + 2, 90, 13);
      context.fillStyle = "rgba(52, 34, 23, .5)";
      context.fillRect(4, y + 13, 88, 2);
      context.fillStyle = "rgba(230, 181, 115, .3)";
      context.fillRect(5, y + 3, 86, 2);
    }
    context.strokeStyle = "#4a3426";
    context.lineWidth = 7;
    context.strokeRect(4, 4, 88, 88);
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(10, 10);
    context.lineTo(86, 86);
    context.moveTo(86, 10);
    context.lineTo(10, 86);
    context.stroke();
    context.fillStyle = "#d7a858";
    for (const [x, y] of [[8, 8], [84, 8], [8, 84], [84, 84]]) {
      context.fillRect(x!, y!, 5, 5);
    }
  }, 1, 1);
}

function makePlatformTexture(): THREE.CanvasTexture {
  return pixelTexture(128, 128, (context) => {
    context.fillStyle = "#b5a88c";
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = "rgba(85, 80, 67, .3)";
    context.lineWidth = 2;
    for (let position = 0; position <= 128; position += 32) {
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, 128);
      context.moveTo(0, position);
      context.lineTo(128, position);
      context.stroke();
    }
    context.fillStyle = "rgba(224, 207, 166, .34)";
    for (let i = 0; i < 22; i++) context.fillRect((i * 23) % 128, (i * 41) % 128, 6, 2);
  }, 3, 3);
}

function makeHazardTexture(): THREE.CanvasTexture {
  return pixelTexture(64, 16, (context) => {
    context.fillStyle = "#272a28";
    context.fillRect(0, 0, 64, 16);
    context.fillStyle = "#e9b84f";
    for (let x = -16; x < 80; x += 20) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x + 9, 0);
      context.lineTo(x + 25, 16);
      context.lineTo(x + 16, 16);
      context.closePath();
      context.fill();
    }
  }, 1, 1);
}

function makeSkyTexture(): THREE.CanvasTexture {
  const texture = pixelTexture(512, 256, (context) => {
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, "#6bb4e1");
    gradient.addColorStop(0.5, "#a9d5e8");
    gradient.addColorStop(0.82, "#e6e1c7");
    gradient.addColorStop(1, "#dbb982");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 256);
  });
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

function makeJacketTexture(classId: ClassId, bot: boolean): THREE.CanvasTexture {
  const palette = PALETTES[classId];
  const cloth = bot ? "#697166" : palette.cloth;
  return pixelTexture(64, 64, (context) => {
    context.fillStyle = cloth;
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = "rgba(12, 20, 18, .35)";
    context.fillRect(0, 5, 64, 5);
    context.fillRect(6, 18, 52, 3);
    context.fillRect(10, 38, 44, 3);
    context.fillStyle = palette.accent;
    context.fillRect(28, 6, 8, 18);
    context.fillRect(12, 25, 12, 10);
    context.fillRect(40, 25, 12, 10);
    context.fillStyle = "rgba(238, 224, 187, .36)";
    context.fillRect(13, 26, 10, 2);
    context.fillRect(41, 26, 10, 2);
    context.fillStyle = "rgba(10, 17, 16, .38)";
    context.fillRect(28, 38, 8, 20);
  });
}

function makeFaceTexture(classId: ClassId, bot: boolean): THREE.CanvasTexture {
  const skin = bot ? "#b59b7d" : PALETTES[classId].skin;
  return pixelTexture(64, 64, (context) => {
    context.fillStyle = skin;
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = "rgba(92, 49, 37, .32)";
    context.fillRect(4, 8, 56, 7);
    context.fillRect(8, 43, 48, 7);
    context.fillStyle = "#302b28";
    context.fillRect(13, 22, 12, 5);
    context.fillRect(39, 22, 12, 5);
    context.fillStyle = classId === "phantom" ? "#e8d99d" : "#d8e8dc";
    context.fillRect(16, 28, 7, 5);
    context.fillRect(41, 28, 7, 5);
    context.fillStyle = "#202b2d";
    context.fillRect(18, 29, 3, 4);
    context.fillRect(43, 29, 3, 4);
    context.fillStyle = "#8f4e42";
    context.fillRect(27, 34, 11, 3);
    context.fillRect(30, 37, 5, 2);
  });
}

function nameTexture(name: string, team: TeamId | null = null): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) warnCanvasFallback();
  if (context) {
    context.fillStyle = "rgba(19, 28, 25, .82)";
    context.fillRect(16, 19, 480, 88);
    context.fillStyle = team === "red" ? "#e0483c" : team === "blue" ? "#3c8de0" : "#d4b66f";
    context.fillRect(25, 28, 5, 70);
    context.font = "bold 42px Arial, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#f5f1df";
    context.fillText(name, 264, 65, 438);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  return texture;
}

function makeHealthTexture(): { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; context: CanvasRenderingContext2D | null } {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 24;
  const context = canvas.getContext("2d");
  if (!context) warnCanvasFallback();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  return { texture, canvas, context };
}

function updateHealthTexture(context: CanvasRenderingContext2D | null, canvas: HTMLCanvasElement, ratio: number): void {
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(10, 15, 16, .78)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = ratio > 0.55 ? "#e4564f" : "#d73f39";
  context.fillRect(3, 3, Math.floor((canvas.width - 6) * ratio), canvas.height - 6);
  context.fillStyle = "rgba(255, 255, 255, .2)";
  context.fillRect(3, 3, Math.floor((canvas.width - 6) * ratio), 3);
}

function disposeAvatar(avatar: Avatar): void {
  avatar.group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
      object.geometry.dispose();
    }
  });
  avatar.materials.forEach((material) => material.dispose());
  avatar.nameplate.material.map?.dispose();
  avatar.healthTexture.dispose();
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  private readonly scene = new THREE.Scene();
  private readonly avatars = new Map<string, Avatar>();
  private readonly worldRoots: THREE.Object3D[] = [];
  private readonly tracers: Tracer[] = [];
  private readonly tracerPool: Tracer[] = [];
  private readonly tracerGlowGeometry = new THREE.CylinderGeometry(0.035, 0.11, 1, 5, 1, true);
  private readonly tracerCoreGeometry = new THREE.CylinderGeometry(0.012, 0.035, 1, 5, 1, true);
  private readonly activeChips: VoxelParticle[] = [];
  private readonly chipPool: VoxelParticle[] = [];
  private readonly activeDecals: BulletDecal[] = [];
  private readonly decalPool: BulletDecal[] = [];
  private readonly shellCasings: ShellCasing[] = [];
  private readonly explosions: ExplosionEffect[] = [];
  private readonly grenadeVisuals = new Map<string, GrenadeVisual>();
  private readonly grenadePool: GrenadeVisual[] = [];
  private readonly jumpPadRings: { ring: THREE.Mesh; outer: THREE.Mesh; phase: number }[] = [];
  private readonly scratchVecA = new THREE.Vector3();
  private readonly scratchVecB = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private ambientParticles: THREE.Points | null = null;
  private jumpPadFovKick = 0;
  private speakingIds: Set<string> = new Set();
  private readonly floorBump = pixelTexture(64, 64, (context) => {
    context.fillStyle = "#808080";
    context.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 8) {
      context.fillStyle = "#626262";
      context.fillRect(i, 0, 1, 64);
      context.fillRect(0, i, 64, 1);
    }
    for (let i = 0; i < 120; i++) {
      const shade = 110 + ((i * 29) % 45);
      context.fillStyle = `rgb(${shade},${shade},${shade})`;
      context.fillRect((i * 19) % 64, (i * 31) % 64, 2, 2);
    }
  }, 10, 10);
  private readonly grenadeBodyGeometry = new THREE.CylinderGeometry(0.11, 0.11, 0.26, 8);
  private readonly grenadeLedGeometry = new THREE.SphereGeometry(0.055, 6, 5);
  private readonly grenadeBodyMaterial = new THREE.MeshStandardMaterial({
    color: "#3f4c36", metalness: 0.45, roughness: 0.42,
  });
  private readonly viewModel = new THREE.Group();
  private readonly viewModels = new Map<ClassId, THREE.Group>();
  private readonly knifeViewModel = new THREE.Group();
  private readonly viewModelMaterials: THREE.Material[] = [];
  private readonly loggedSetupErrors = new Set<string>();
  private readonly flash!: THREE.Mesh;
  private readonly flashLight!: THREE.PointLight;
  private readonly floorTexture = makeFloorTexture();
  private readonly wallTexture = makeMasonryTexture();
  private readonly crateTexture = makeCrateTexture();
  private readonly platformTexture = makePlatformTexture();
  private readonly hazardTexture = makeHazardTexture();
  private readonly skyTexture = makeSkyTexture();
  private readonly avatarTextures = new Map<string, THREE.CanvasTexture>();
  private readonly materials = new Map<string, THREE.Material>();
  private readonly clouds: THREE.Group[] = [];
  private readonly banners: { pivot: THREE.Group; phase: number }[] = [];
  private readonly turbines: { rotor: THREE.Group; phase: number; speed: number }[] = [];
  private readonly holoRings: THREE.Mesh[] = [];
  private readonly resizeObserver: ResizeObserver | null;
  private readonly resizeFallback = (): void => this.resize();
  private readonly contextLostHandler = (event: Event): void => {
    event.preventDefault();
    console.warn("BLOCKSTRIKE WebGL context was lost; waiting for browser recovery.");
  };
  private readonly contextRestoredHandler = (): void => {
    console.info("BLOCKSTRIKE WebGL context restored.");
    this.resize();
    this.lastSkyUpdateAt = -Infinity;
    this.lastLightingUpdateAt = -Infinity;
  };
  private readonly damageShakeDirection = new THREE.Vector3();
  private readonly hemisphereLight!: THREE.HemisphereLight;
  private readonly sunLight!: THREE.DirectionalLight;
  private readonly fillLight!: THREE.DirectionalLight;
  private readonly sunDisc!: THREE.Mesh;
  private readonly moonDisc!: THREE.Mesh;
  private readonly cornerLamps: THREE.PointLight[] = [];
  private readonly cornerLampMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly beaconLights: THREE.PointLight[] = [];
  private readonly beaconMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly windowMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly perimeterNeonMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly stars!: THREE.Points;
  private latestPlayers: PublicPlayer[] = [];
  private flashUntil = 0;
  private damageShakeUntil = 0;
  private recoil = 0;
  private knifeSlashUntil = 0;
  private viewWeaponSlot: WeaponSlot = "primary";
  private weaponDrawStartedAt = 0;
  private adsBlend = 0;
  private targetFov = 75;
  private baseFov = 85;
  private timeOfDay: TimeOfDay = "day";
  private timeCycleStartedAt = performance.now();
  private lastSkyUpdateAt = -Infinity;
  private lastLightingUpdateAt = -Infinity;
  private wasLocalGrounded = true;
  private landingDip = 0;
  private previousFallSpeed = 0;
  private disposed = false;
  private mapDef: MapDefinition = getMap("ironworks");
  private localSkinId: SkinId = "slate";
  private menuParallaxX = 0;
  private menuParallaxY = 0;
  private menuParallaxTargetX = 0;
  private menuParallaxTargetY = 0;
  private diveArmed = false;
  private diveUntil = 0;
  private readonly diveFromPos = new THREE.Vector3();
  private readonly diveFromQuat = new THREE.Quaternion();
  private readonly diveEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly diveQuat = new THREE.Quaternion();

  /** Mouse parallax targets while the menu camera orbits (-1..1 each axis). */
  setMenuParallax(nx: number, ny: number): void {
    this.menuParallaxTargetX = Math.max(-1, Math.min(1, nx));
    this.menuParallaxTargetY = Math.max(-1, Math.min(1, ny));
  }

  /** Arm the ~350ms cinematic dive from the menu orbit into first-person. */
  beginDiveIn(): void {
    this.diveArmed = true;
    this.diveUntil = 0;
  }
  private inspectUntil = 0;
  private particleScale = 1;

  get currentMapId(): MapId {
    return this.mapDef.id;
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    const dpr = window.devicePixelRatio || 1;
    if (quality === "performance") {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.particleScale = 0.4;
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 90;
        this.scene.fog.far = 200;
      }
    } else if (quality === "ultra") {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.particleScale = 1.6;
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 140;
        this.scene.fog.far = 320;
      }
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 1.75));
      this.particleScale = 1;
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 120;
        this.scene.fog.far = 290;
      }
    }
    this.resize();
  }

  setLocalSkin(skinId: SkinId): void {
    if (this.localSkinId === skinId) return;
    this.localSkinId = skinId;
    this.applySkinToGroup(this.viewModel, skinId);
  }

  private applySkinToGroup(root: THREE.Object3D, skinId: SkinId): void {
    const palette = SKIN_PALETTES[skinId];
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      const material = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (material && "color" in material && material.userData.skinPart) {
        material.color.set(material.userData.skinPart === "accent" ? palette.accent : palette.body);
        material.metalness = palette.metalness;
      }
    });
  }

  inspectWeapon(): void {
    this.inspectUntil = performance.now() + 1400;
  }

  private previewRenderTarget: THREE.WebGLRenderTarget | null = null;

  /**
   * Studio render of a first-person weapon model into a ~320x160 PNG data URL,
   * using the SAME WebGL context (render target readback — no second context).
   * Returns null on any failure; callers fall back to an SVG silhouette.
   */
  captureWeaponPreview(classId: ClassId, skinId: SkinId): string | null {
    const previousSkin = this.localSkinId;
    let restored = false;
    try {
      const source = this.viewModels.get(classId);
      if (!source) return null;
      if (!this.previewRenderTarget) {
        this.previewRenderTarget = new THREE.WebGLRenderTarget(320, 160);
      }
      const rt = this.previewRenderTarget;
      // Skin lives on shared viewmodel materials: apply, capture, restore.
      this.applySkinToGroup(this.viewModel, skinId);
      const restoreSkin = (): void => {
        if (restored) return;
        restored = true;
        this.applySkinToGroup(this.viewModel, previousSkin);
      };
      const clone = source.clone(true);
      const previewScene = new THREE.Scene();
      const keyLight = new THREE.DirectionalLight("#fff1d8", 2.6);
      keyLight.position.set(2.5, 3.5, -2);
      const rimLight = new THREE.DirectionalLight("#67e8ff", 1.8);
      rimLight.position.set(-3, 1.2, 2.5);
      const fill = new THREE.HemisphereLight("#dfeaff", "#3a3f45", 1.1);
      previewScene.add(keyLight, rimLight, fill, clone);
      const box = new THREE.Box3().setFromObject(clone);
      const center = box.getCenter(new THREE.Vector3());
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) {
        restoreSkin();
        return null;
      }
      clone.position.set(-center.x, -center.y, -center.z);
      const camera = new THREE.PerspectiveCamera(35, 2, 0.1, 50);
      const dist = sphere.radius * 3.1;
      const dir = new THREE.Vector3(0.78, 0.48, -1).normalize();
      camera.position.copy(dir.multiplyScalar(dist));
      camera.lookAt(0, 0, 0);
      const previousAlpha = this.renderer.getClearAlpha();
      this.renderer.setClearAlpha(0);
      this.renderer.setRenderTarget(rt);
      this.renderer.render(previewScene, camera);
      const pixels = new Uint8Array(320 * 160 * 4);
      this.renderer.readRenderTargetPixels(rt, 0, 0, 320, 160, pixels);
      this.renderer.setRenderTarget(null);
      this.renderer.setClearAlpha(previousAlpha);
      restoreSkin();
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 160;
      const context = canvas.getContext("2d");
      if (!context) return null;
      const image = context.createImageData(320, 160);
      for (let y = 0; y < 160; y++) {
        const srcRow = (159 - y) * 320 * 4;
        image.data.set(pixels.subarray(srcRow, srcRow + 320 * 4), y * 320 * 4);
      }
      context.putImageData(image, 0, 0);
      return canvas.toDataURL("image/png");
    } catch {
      try {
        this.renderer.setRenderTarget(null);
      } catch {
        // Context may be lost; caller uses the SVG fallback.
      }
      if (!restored) this.applySkinToGroup(this.viewModel, previousSkin);
      return null;
    }
  }

  /** Rebuild the arena for a new map, disposing every old mesh/geometry/material. */
  setMap(mapId: MapId): void {
    if (this.mapDef.id === mapId) return;
    this.mapDef = getMap(mapId);
    this.disposeWorldRoots();
    try { this.createMap(); } catch (error) { this.logSetupError(`map ${mapId}`, error); }
    try { this.createArenaDecorations(); } catch (error) { this.logSetupError("decorations", error); }
    try { this.createEnvironmentalAccents(); } catch (error) { this.logSetupError("environment accents", error); }
    try {
      this.createLaddersAndJumpPads();
      this.createAmbientParticles();
    } catch (error) { this.logSetupError("ladders/jump pads", error); }
    this.lastSkyUpdateAt = -Infinity;
    this.lastLightingUpdateAt = -Infinity;
  }

  private disposeWorldRoots(): void {
    const cached = new Set<THREE.Material>([
      ...this.materials.values(),
      ...this.viewModelMaterials,
    ]);
    const disposeObject = (root: THREE.Object3D): void => {
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const material of materials) {
          if (!cached.has(material)) material.dispose();
        }
        const light = object as THREE.PointLight;
        if (light.isLight) light.dispose();
      });
      root.removeFromParent();
    };
    for (const root of this.worldRoots) {
      if (root instanceof THREE.InstancedMesh) root.dispose();
      disposeObject(root);
    }
    this.worldRoots.length = 0;
    // Dispose this map's mural texture/material so switches leak nothing.
    for (const key of [...this.avatarTextures.keys()]) {
      if (!key.startsWith("mural-")) continue;
      this.avatarTextures.get(key)?.dispose();
      this.avatarTextures.delete(key);
      const muralMat = this.materials.get(key);
      muralMat?.dispose();
      this.materials.delete(key);
    }
    this.jumpPadRings.length = 0;
    this.beaconLights.length = 0;
    this.fountainWater = null;
    this.swayMeshes.length = 0;
    this.lighthousePivot = null;
    this.clouds.length = 0;
    this.banners.length = 0;
    this.turbines.length = 0;
    this.holoRings.length = 0;
    if (this.ambientParticles) {
      disposeObject(this.ambientParticles);
      this.ambientParticles = null;
    }
    // Clear pooled map-bound effects so stale decals never reference old meshes.
    for (const decal of [...this.activeDecals]) {
      decal.mesh.removeFromParent();
    }
    this.activeDecals.length = 0;
  }

  constructor(private readonly container: HTMLElement, mobileMode = false) {
    let webglRenderer: THREE.WebGLRenderer;
    try {
      webglRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch (error) {
      throw new Error(`[BLOCKSTRIKE renderer] WebGLRenderer could not be created: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.renderer = webglRenderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileMode ? 1.5 : 2));
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    // Safety net: an explicit clear color so the screen never sits flat gray
    // if the sky texture or fog fails to apply.
    this.renderer.setClearColor(0x11151b, 1);
    this.renderer.domElement.className = "game-canvas";
    this.renderer.domElement.setAttribute("aria-label", "BLOCKSTRIKE arena");
    this.renderer.domElement.addEventListener("webglcontextlost", this.contextLostHandler);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.contextRestoredHandler);
    container.append(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 240);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    try {
      this.scene.background = this.skyTexture;
      this.scene.fog = new THREE.Fog("#aab8b5", 120, 290);
    } catch (error) {
      this.logSetupError("sky dome and fog", error);
    }

    try {
      this.hemisphereLight = new THREE.HemisphereLight("#c7e0e8", "#756d60", 1.25);
      this.scene.add(this.hemisphereLight);
      this.sunLight = new THREE.DirectionalLight("#f6d39c", 1.65);
      this.sunLight.position.set(-22, 38, 17);
      this.scene.add(this.sunLight);
      this.fillLight = new THREE.DirectionalLight("#abc7db", 0.5);
      this.fillLight.position.set(24, 18, -28);
      this.scene.add(this.fillLight);
      const sunMaterial = new THREE.MeshBasicMaterial({
        color: "#f6d39c", transparent: true, opacity: 1, depthWrite: false,
      });
      this.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 10), sunMaterial);
      this.sunDisc.position.set(-22, 38, -58);
      this.scene.add(this.sunDisc);
      const moonMaterial = new THREE.MeshBasicMaterial({ color: "#e1ebff", transparent: true, opacity: 0 });
      this.moonDisc = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 10), moonMaterial);
      this.moonDisc.position.set(22, 35, -60);
      this.scene.add(this.moonDisc);
      const starPositions: number[] = [];
      for (let index = 0; index < 150; index++) {
        const angle = Math.random() * Math.PI * 2;
        const height = 0.18 + Math.random() * 0.8;
        starPositions.push(Math.cos(angle) * 155, height * 110, Math.sin(angle) * 155);
      }
      const starGeometry = new THREE.BufferGeometry();
      starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
      this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
        color: "#e6eaff", size: 0.28, transparent: true, opacity: 0, depthWrite: false,
      }));
      this.scene.add(this.stars);
    } catch (error) {
      this.logSetupError("scene lighting and sky", error);
    }

    try {
      this.createMap();
    } catch (error) {
      this.logSetupError("arena map", error);
    }
    try {
      this.createArenaDecorations();
    } catch (error) {
      this.logSetupError("arena decorations", error);
    }
    try {
      this.createEnvironmentalAccents();
    } catch (error) {
      this.logSetupError("environmental accents", error);
    }
    this.setTimeOfDay("day");
    try {
      this.createEffectPools();
    } catch (error) {
      this.logSetupError("effect pools", error);
    }
    try {
      this.createLaddersAndJumpPads();
      this.createAmbientParticles();
    } catch (error) {
      this.logSetupError("ladders, jump pads, and ambience", error);
    }
    try {
      this.createViewModel();
    } catch (error) {
      this.logSetupError("view model", error);
    }

    try {
      const flashMaterial = new THREE.MeshBasicMaterial({
        color: "#fff2ac", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      this.flash = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.32), flashMaterial);
      this.flash.position.set(0.37, -0.27, -1.32);
      this.camera.add(this.flash);
      this.flashLight = new THREE.PointLight("#ffc46a", 0, 7, 2);
      this.flashLight.position.set(0.35, -0.25, -1.1);
      this.camera.add(this.flashLight);
    } catch (error) {
      this.logSetupError("camera flash and overlay", error);
    }

    let resizeObserver: ResizeObserver | null = null;
    try {
      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => this.resize());
        resizeObserver.observe(container);
      } else {
        window.addEventListener("resize", this.resizeFallback);
      }
    } catch (error) {
      this.logSetupError("resize observer", error);
      window.addEventListener("resize", this.resizeFallback);
    }
    this.resizeObserver = resizeObserver;
    this.resize();

    // Render immediately on startup so the arena is visible behind the start
    // overlay before the first animation frame arrives.
    try {
      this.renderer.render(this.scene, this.camera);
    } catch (error) {
      this.logSetupError("initial arena render", error);
    }
  }

  private logSetupError(label: string, error: unknown): void {
    if (this.loggedSetupErrors.has(label)) return;
    this.loggedSetupErrors.add(label);
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[BLOCKSTRIKE renderer] Degraded visuals: ${label} setup failed (${message}). Continuing without it.`);
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setBaseFov(fov: number): void {
    this.baseFov = clampNumber(fov, 70, 105);
    this.targetFov = this.baseFov;
  }

  setTimeOfDay(timeOfDay: TimeOfDay): void {
    if (timeOfDay === "auto" && this.timeOfDay !== "auto") this.timeCycleStartedAt = performance.now();
    this.timeOfDay = timeOfDay;
    this.lastSkyUpdateAt = -Infinity;
    this.lastLightingUpdateAt = -Infinity;
  }

  setSpeakingIds(ids: Set<string>): void {
    this.speakingIds = ids;
  }

  noteJumpPad(): void {
    this.jumpPadFovKick = 12;
  }

  setGrenades(grenades: PublicGrenade[], now = Date.now()): void {
    const activeIds = new Set<string>();
    for (const g of grenades) {
      activeIds.add(g.id);
      let vis = this.grenadeVisuals.get(g.id);
      if (!vis) {
        vis = this.grenadePool.pop() ?? this.createGrenadeVisual();
        vis.id = g.id;
        vis.group.visible = true;
        this.grenadeVisuals.set(g.id, vis);
      }
      vis.group.position.set(g.position.x, g.position.y, g.position.z);
      const speed = Math.hypot(g.velocity.x, g.velocity.y, g.velocity.z);
      if (speed > 0.35) {
        const spin = (now - g.thrownAt) * 0.009;
        vis.group.rotation.set(spin, spin * 1.35, spin * 0.7);
      }
      const remaining = Math.max(0, g.fuseEndsAt - now);
      const blinkRate = remaining < 700 ? 0.032 : remaining < 1_400 ? 0.016 : 0.008;
      const blink = Math.sin(now * blinkRate) > 0;
      vis.ledMaterial.color.set(blink ? "#ff3b30" : "#601010");
    }
    for (const [id, vis] of this.grenadeVisuals) {
      if (activeIds.has(id)) continue;
      vis.group.visible = false;
      this.grenadeVisuals.delete(id);
      this.grenadePool.push(vis);
    }
  }

  spawnExplosion(position: Vec3, radius = 8.5): void {
    if (![position.x, position.y, position.z].every(Number.isFinite)) return;
    const now = performance.now();
    // Proximity camera shake
    const dist = Math.hypot(
      position.x - this.camera.position.x,
      position.y - this.camera.position.y,
      position.z - this.camera.position.z,
    );
    if (dist < 28) {
      this.damageShakeDirection.set((Math.random() - 0.5) * 2, 0, 0);
      this.damageShakeUntil = Math.max(this.damageShakeUntil, now + Math.round(380 * (1 - dist / 28)));
    }
    // Flying voxel debris burst
    this.scratchVecA.set(position.x, position.y + 0.3, position.z);
    this.spawnVoxelBurst(this.scratchVecA, "#ff9e4a", 16);
    this.spawnVoxelBurst(this.scratchVecA, "#4a4640", 12);

    const group = new THREE.Group();
    group.position.set(position.x, position.y + 0.15, position.z);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: "#ffc973", transparent: true, opacity: 0.9, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 1.0, 28), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const fireballMaterial = new THREE.MeshBasicMaterial({
      color: "#ff8c2e", transparent: true, opacity: 0.95, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fireball = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10), fireballMaterial);
    group.add(fireball);

    const smoke: { mesh: THREE.Mesh; vel: THREE.Vector3; mat: THREE.MeshBasicMaterial }[] = [];
    const smokeGeo = new THREE.SphereGeometry(0.95, 9, 7);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? "#3c3b38" : "#5a564f",
        transparent: true, opacity: 0.65, depthWrite: false,
      });
      const mesh = new THREE.Mesh(smokeGeo, mat);
      const angle = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      mesh.position.set(Math.cos(angle) * 0.6, 0.25 + Math.random() * 0.5, Math.sin(angle) * 0.6);
      const vel = new THREE.Vector3(Math.cos(angle) * (2.1 + Math.random() * 2.2), 2.4 + Math.random() * 2.6, Math.sin(angle) * (2.1 + Math.random() * 2.2));
      group.add(mesh);
      smoke.push({ mesh, vel, mat });
    }
    this.scene.add(group);
    this.explosions.push({ group, ring, ringMaterial, fireball, fireballMaterial, smoke, startedAt: now, duration: 920, radius });
    // Cap active explosions for locked FPS
    while (this.explosions.length > 6) {
      const old = this.explosions.shift();
      if (old) this.disposeExplosion(old);
    }
  }

  setPlayers(players: PublicPlayer[], localId: string | null, serverTime = Date.now()): void {
    this.latestPlayers = players;
    const now = performance.now();
    const seen = new Set<string>();
    for (const player of players) {
      if (player.id === localId) continue;
      seen.add(player.id);
      let avatar = this.avatars.get(player.id);
      if (!avatar) {
        avatar = this.createAvatar(player);
        this.avatars.set(player.id, avatar);
        this.scene.add(avatar.group);
      }
      avatar.target.set(player.position.x, player.position.y, player.position.z);
      avatar.group.rotation.y = player.yaw;
      const latestFrame = avatar.history[avatar.history.length - 1];
      if (latestFrame && serverTime < latestFrame.time) avatar.history.length = 0;
      const frame: RemoteRenderFrame = {
        time: serverTime,
        position: { ...player.position },
        velocity: { ...player.velocity },
        yaw: player.yaw,
        pitch: player.pitch,
        crouching: player.crouching,
        isSliding: player.isSliding,
        onGround: player.onGround,
        alive: player.alive,
      };
      const previousFrame = avatar.history[avatar.history.length - 1];
      if (previousFrame?.time === serverTime) avatar.history[avatar.history.length - 1] = frame;
      else avatar.history.push(frame);
      while (avatar.history.length > 2 && serverTime - avatar.history[0]!.time > 300) avatar.history.shift();
      if (avatar.weaponSlot !== player.weaponSlot) {
        avatar.weaponSlot = player.weaponSlot;
        avatar.weaponChangedAt = now;
      }
      avatar.weaponGroup.visible = player.weaponSlot === "primary";
      avatar.knifeGroup.visible = player.weaponSlot === "knife";
      if (player.health < avatar.health) avatar.flashUntil = now + 140;
      avatar.health = player.health;
      if (Math.ceil(player.health) !== avatar.drawnHealth) {
        const canvas = avatar.healthTexture.image as HTMLCanvasElement;
        const context = canvas.getContext("2d");
        if (context) updateHealthTexture(context, canvas, Math.max(0, player.health / player.maxHealth));
        avatar.healthTexture.needsUpdate = true;
        avatar.drawnHealth = Math.ceil(player.health);
      }
      const tint = player.spawnShield ? "#9df8f0"
        : now < avatar.flashUntil ? "#ffffff"
          : player.health < player.maxHealth * 0.35 ? "#df7770" : "#ffffff";
      avatar.standardMaterials.forEach((material) => material.color.set(tint));
      // Re-apply cosmetic skin + team colors wiped by the flash tint above.
      avatar.skinMetal.color.set(SKIN_PALETTES[player.skinId].body);
      avatar.skinAccent.color.set(player.team === "red" ? "#e0483c" : player.team === "blue" ? "#3c8de0" : PALETTES[player.classId].accent);
      avatar.skinId = player.skinId;
      avatar.team = player.team;
      avatar.healthBar.visible = player.health < player.maxHealth || now < avatar.flashUntil + 2_400;
      avatar.shield.visible = player.spawnShield;
      avatar.shieldMaterial.opacity = player.spawnShield ? 0.82 : 0;
      if (!player.alive && avatar.wasAlive) {
        avatar.deathStartedAt = now;
        this.spawnVoxelBurst(avatar.group.position, PALETTES[player.classId].accent, 12);
      }
      if (player.alive) {
        avatar.deathStartedAt = 0;
        avatar.group.rotation.z = 0;
        avatar.materials.forEach((material) => { material.opacity = 1; });
      }
      avatar.wasAlive = player.alive;
    }
    for (const [id, avatar] of this.avatars) {
      if (seen.has(id)) continue;
      this.scene.remove(avatar.group);
      disposeAvatar(avatar);
      this.avatars.delete(id);
    }
  }

  update(
    now: number,
    delta: number,
    localPlayer: PublicPlayer | undefined,
    predictedPosition: Vec3 | null,
    yaw: number,
    pitch: number,
    ads: boolean,
    locked: boolean,
    renderServerTime = Date.now() - 100,
  ): void {
    if (this.disposed) return;
    const frame = Math.min(delta, 0.05);
    if (locked && localPlayer?.alive) {
      const position = predictedPosition ?? localPlayer.position;
      this.camera.position.set(
        position.x,
        position.y + (localPlayer.crouching ? CROUCH_EYE_Y : STAND_EYE_Y) - this.landingDip,
        position.z,
      );
      if (localPlayer.onGround && !this.wasLocalGrounded) {
        this.landingDip = Math.min(0.13, this.previousFallSpeed * 0.018);
        this.previousFallSpeed = 0;
      }
      if (!localPlayer.onGround && localPlayer.velocity.y < 0) {
        this.previousFallSpeed = Math.max(this.previousFallSpeed, Math.abs(localPlayer.velocity.y));
      }
      this.landingDip *= Math.exp(-frame * 13);
      this.wasLocalGrounded = localPlayer.onGround;
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.y = yaw;
      this.camera.rotation.x = pitch;
      // Cinematic dive-in: blend from the menu orbit pose into FPS view.
      if (this.diveArmed && this.diveUntil === 0) {
        // diveFromPos/Quat hold the last menu-orbit pose (stored below).
        this.diveUntil = now + 350;
        this.diveArmed = false;
      }
      if (this.diveUntil > now) {
        const raw = Math.max(0, 1 - (this.diveUntil - now) / 350);
        const eased = 1 - (1 - raw) ** 3;
        this.diveEuler.set(pitch, yaw, 0);
        this.diveQuat.setFromEuler(this.diveEuler);
        this.camera.position.lerpVectors(
          this.diveFromPos,
          this.scratchVecA.set(
            position.x,
            position.y + (localPlayer.crouching ? CROUCH_EYE_Y : STAND_EYE_Y) - this.landingDip,
            position.z,
          ),
          eased,
        );
        this.camera.quaternion.slerpQuaternions(this.diveFromQuat, this.diveQuat, eased);
        if (raw >= 1) this.diveUntil = 0;
      }
      const speed = Math.hypot(localPlayer.velocity.x, localPlayer.velocity.z);
      this.jumpPadFovKick *= Math.exp(-frame * 4.5);
      this.targetFov = ads && localPlayer.weaponSlot === "primary"
        ? WEAPONS[localPlayer.classId].adsFov
        : this.baseFov + Math.min(speed * 0.28, 6) + this.jumpPadFovKick;
    } else {
      // Cinematic menu orbit: gentle curved dolly around the loaded arena
      // with damped mouse parallax (±~1.5° yaw, slight height shift).
      const damp = Math.min(1, frame * 5);
      this.menuParallaxX += (this.menuParallaxTargetX - this.menuParallaxX) * damp;
      this.menuParallaxY += (this.menuParallaxTargetY - this.menuParallaxY) * damp;
      const time = now * 0.00008 + this.menuParallaxX * 0.026;
      const radius = this.mapDef.size * 0.3 + Math.sin(now * 0.00011) * 3;
      const height = this.mapDef.size * 0.19 + Math.sin(time * 2) * 1.2 - this.menuParallaxY * 2.2;
      this.camera.position.set(Math.sin(time) * radius, height, Math.cos(time) * radius);
      this.camera.lookAt(this.menuParallaxX * 3, 2, this.menuParallaxY * 2);
      this.diveFromPos.copy(this.camera.position);
      this.diveFromQuat.copy(this.camera.quaternion);
      this.targetFov = this.baseFov;
    }
    this.updateLighting(now);
    if (now < this.damageShakeUntil) {
      const fade = (this.damageShakeUntil - now) / 240;
      this.camera.position.x += Math.sin(now * 0.095) * 0.045 * fade + this.damageShakeDirection.x * 0.035 * fade;
      this.camera.position.y += Math.cos(now * 0.12) * 0.032 * fade;
    }
    this.camera.fov += (this.targetFov - this.camera.fov) * Math.min(1, frame * 9);
    this.camera.updateProjectionMatrix();

    for (const [id, avatar] of this.avatars) {
      const player = this.findAvatarPlayer(id);
      if (!player) continue;
      this.updateAvatar(avatar, this.interpolatePlayer(player, avatar.history, renderServerTime), now, frame);
    }
    for (const cloud of this.clouds) {
      cloud.position.x += frame * 0.55;
      if (cloud.position.x > 62) cloud.position.x = -62;
      cloud.position.z += Math.sin(now * 0.00016 + cloud.position.y) * frame * 0.12;
    }
    for (const pad of this.jumpPadRings) {
      const cycle = ((now * 0.0018 + pad.phase) % 1);
      pad.ring.position.y = 0.08 + cycle * 1.45;
      const scale = 0.65 + (1 - cycle) * 0.45;
      pad.ring.scale.setScalar(scale);
      (pad.ring.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.85;
      pad.outer.rotation.z = now * 0.0015 + pad.phase;
    }
    if (this.ambientParticles) {
      this.ambientParticles.position.y = Math.sin(now * 0.00045) * 0.9;
      this.ambientParticles.rotation.y = now * 0.00002;
    }
    for (const banner of this.banners) {
      banner.pivot.rotation.z = Math.sin(now * 0.0011 + banner.phase) * 0.075;
    }
    for (const turbine of this.turbines) {
      turbine.rotor.rotation.z = now * turbine.speed + turbine.phase;
    }
    if (this.fountainWater) {
      const waterMat = this.fountainWater.material as THREE.MeshStandardMaterial;
      waterMat.opacity = 0.72 + Math.sin(now * 0.0022) * 0.12;
      this.fountainWater.position.y = 1.9 + Math.sin(now * 0.0016) * 0.015;
    }
    for (const sway of this.swayMeshes) {
      sway.mesh.rotation.z = 0.1 + Math.sin(now * 0.001 + sway.phase) * 0.045;
    }
    if (this.lighthousePivot) {
      this.lighthousePivot.rotation.y = now * 0.00035;
    }
    this.holoRings.forEach((ring, index) => {
      ring.rotation.y = now * (index === 0 ? 0.00028 : -0.00019);
      const material = ring.material as THREE.MeshBasicMaterial;
      material.opacity = 0.22 + Math.sin(now * 0.002 + index) * 0.06;
    });
    this.updateViewModel(now, frame, localPlayer, locked, ads, yaw);
    const flashStrength = this.flashUntil > now ? Math.min(1, (this.flashUntil - now) / 55) : 0;
    if (this.flash) (this.flash.material as THREE.MeshBasicMaterial).opacity = flashStrength * 0.95;
    if (this.flashLight) this.flashLight.intensity = flashStrength * 5;
    this.updateEffects(now, frame);
    try {
      this.renderer.render(this.scene, this.camera);
    } catch (error) {
      this.logSetupError("arena frame render", error);
    }
  }

  noteShot(classId: ClassId): void {
    this.recoil = Math.min(0.22, this.recoil + WEAPONS[classId].recoil);
    this.flashUntil = performance.now() + 55;
    this.ejectShell();
  }

  noteKnifeAttack(playerId: string | null): void {
    this.knifeSlashUntil = performance.now() + 250;
    const avatar = playerId ? this.avatars.get(playerId) : undefined;
    if (avatar) avatar.knifeSlashUntil = performance.now() + 250;
  }

  noteDamage(source: Vec3): void {
    const dx = source.x - this.camera.position.x;
    const dz = source.z - this.camera.position.z;
    this.damageShakeDirection.set(Math.sign(dx * Math.cos(this.camera.rotation.y) - dz * Math.sin(this.camera.rotation.y)), 0, 0);
    this.damageShakeUntil = performance.now() + 240;
  }

  addTracer(origin: Vec3, direction: Vec3, classId: ClassId): void {
    const from = new THREE.Vector3(origin.x, origin.y, origin.z);
    const wallDistance = this.mapDef.blocks.reduce((nearest, box) => {
      const distance = rayAabb(origin, direction, box);
      return distance === null ? nearest : Math.min(nearest, distance);
    }, Number.POSITIVE_INFINITY);
    const length = Math.min(32, wallDistance);
    const to = from.clone().add(new THREE.Vector3(direction.x, direction.y, direction.z).multiplyScalar(length));
    const colors: Record<ClassId, string> = {
      vanguard: "#f1b84f",
      phantom: "#d8fbff",
      strider: "#fff1a6",
      breacher: "#ffc46b",
      marshal: "#ffd98a",
      bastion: "#ffe2a8",
      longshot: "#bdf3ff",
    };
    const duration = classId === "phantom" ? 260 : classId === "strider" ? 48 : 90;
    this.addTracerSegment(from, to, colors[classId], duration);
    if (Number.isFinite(wallDistance) && wallDistance <= 32) {
      this.addImpactSpark(to, direction);
      this.addImpactDecal(to, direction);
    }
  }

  addShotEvent(
    shooterId: string,
    origin: Vec3,
    end: Vec3,
    hit: boolean,
    wallHit: boolean,
    classId: ClassId,
    weaponSlot: WeaponSlot,
  ): void {
    if (![origin.x, origin.y, origin.z, end.x, end.y, end.z].every(Number.isFinite)) return;
    if (weaponSlot === "knife") {
      this.noteKnifeAttack(shooterId);
      return;
    }
    const colors: Record<ClassId, string> = {
      vanguard: "#f1b84f",
      phantom: "#d8fbff",
      strider: "#fff1a6",
      breacher: "#ffc46b",
      marshal: "#ffd98a",
      bastion: "#ffe2a8",
      longshot: "#bdf3ff",
    };
    this.addTracerSegment(
      new THREE.Vector3(origin.x, origin.y, origin.z),
      new THREE.Vector3(end.x, end.y, end.z),
      colors[classId],
      classId === "phantom" ? 260 : classId === "strider" ? 48 : 90,
    );
    const avatar = this.avatars.get(shooterId);
    if (avatar) avatar.muzzleUntil = performance.now() + 70;
    if (!hit && wallHit) {
      const direction = new THREE.Vector3(end.x - origin.x, end.y - origin.y, end.z - origin.z).normalize();
      this.addImpactSpark(new THREE.Vector3(end.x, end.y, end.z), direction);
      this.addImpactDecal(new THREE.Vector3(end.x, end.y, end.z), direction);
    }
  }

  addHitFeedback(
    targetId: string | null,
    remainingHp: number | null,
    hitPoint: Vec3,
    blocked: "shield" | null,
  ): void {
    if (![hitPoint.x, hitPoint.y, hitPoint.z].every(Number.isFinite)) return;
    const avatar = targetId ? this.avatars.get(targetId) : undefined;
    if (avatar && remainingHp !== null && Number.isFinite(remainingHp)) {
      const player = this.findAvatarPlayer(targetId!);
      if (player) {
        avatar.health = Math.max(0, Math.min(player.maxHealth, remainingHp));
        avatar.drawnHealth = Math.ceil(avatar.health);
        const canvas = avatar.healthTexture.image as HTMLCanvasElement;
        const context = canvas.getContext("2d");
        if (context) updateHealthTexture(context, canvas, avatar.health / player.maxHealth);
        avatar.healthTexture.needsUpdate = true;
        avatar.healthBar.visible = true;
      }
      avatar.flashUntil = performance.now() + 180;
    }
    if (blocked === "shield") {
      const point = new THREE.Vector3(hitPoint.x, hitPoint.y, hitPoint.z);
      this.spawnVoxelBurst(point, "#8beeff", 5);
      if (avatar) {
        avatar.shield.visible = true;
        avatar.shieldMaterial.opacity = 1;
        avatar.shieldFlashUntil = performance.now() + 260;
      }
    }
  }

  projectPoint(position: Vec3): { x: number; y: number } | null {
    this.camera.updateMatrixWorld();
    const point = new THREE.Vector3(position.x, position.y, position.z).project(this.camera);
    if (point.z < -1 || point.z > 1 || !Number.isFinite(point.x + point.y)) return null;
    return {
      x: (point.x + 1) * 0.5 * this.container.clientWidth,
      y: (1 - point.y) * 0.5 * this.container.clientHeight,
    };
  }

  getRenderedPlayers(renderServerTime: number): PublicPlayer[] {
    return this.latestPlayers.map((player) => {
      const avatar = this.avatars.get(player.id);
      return avatar ? this.interpolatePlayer(player, avatar.history, renderServerTime) : player;
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.previewRenderTarget?.dispose();
    this.previewRenderTarget = null;
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.resizeFallback);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.contextLostHandler);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.contextRestoredHandler);
    for (const avatar of this.avatars.values()) {
      this.scene.remove(avatar.group);
      disposeAvatar(avatar);
    }
    this.avatars.clear();
    this.latestPlayers = [];
    const disposedWorldGeometries = new Set<THREE.BufferGeometry>();
    const trackedMaterials = new Set<THREE.Material>(this.materials.values());
    for (const root of this.worldRoots) {
      root.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
          if (!disposedWorldGeometries.has(object.geometry)) {
            object.geometry.dispose();
            disposedWorldGeometries.add(object.geometry);
          }
          const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of objectMaterials) {
            if (!trackedMaterials.has(material)) {
              material.dispose();
              trackedMaterials.add(material);
            }
          }
        }
      });
    }
    this.worldRoots.length = 0;
    this.viewModel.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
        object.geometry.dispose();
      }
    });
    this.viewModelMaterials.forEach((material) => material.dispose());
    this.flash?.geometry.dispose();
    (this.flash?.material as THREE.Material | undefined)?.dispose();
    this.flashLight?.dispose();
    this.sunDisc?.geometry.dispose();
    this.moonDisc?.geometry.dispose();
    this.stars?.geometry.dispose();
    (this.sunDisc?.material as THREE.Material | undefined)?.dispose();
    (this.moonDisc?.material as THREE.Material | undefined)?.dispose();
    (this.stars?.material as THREE.Material | undefined)?.dispose();
    this.hemisphereLight?.dispose();
    this.sunLight?.dispose();
    this.fillLight?.dispose();
    this.cornerLamps.forEach((light) => light.dispose());
    this.beaconLights.forEach((light) => light.dispose());
    this.materials.forEach((material) => material.dispose());
    this.floorTexture.dispose();
    this.floorBump.dispose();
    this.wallTexture.dispose();
    this.crateTexture.dispose();
    this.platformTexture.dispose();
    this.hazardTexture.dispose();
    this.skyTexture.dispose();
    this.grenadeBodyGeometry.dispose();
    this.grenadeLedGeometry.dispose();
    this.grenadeBodyMaterial.dispose();
    if (this.ambientParticles) {
      this.ambientParticles.geometry.dispose();
      (this.ambientParticles.material as THREE.Material).dispose();
    }
    for (const exp of this.explosions) this.disposeExplosion(exp);
    this.explosions.length = 0;
    this.avatarTextures.forEach((texture) => texture.dispose());
    for (const tracer of [...this.tracers, ...this.tracerPool]) {
      this.scene.remove(tracer.group);
      tracer.materials.forEach((material) => material.dispose());
    }
    this.tracerGlowGeometry.dispose();
    this.tracerCoreGeometry.dispose();
    [...this.chipPool, ...this.activeChips].forEach(({ mesh }) => (mesh.material as THREE.Material).dispose());
    this.chipPool[0]?.mesh.geometry.dispose();
    [...this.decalPool, ...this.activeDecals].forEach(({ material, mesh }) => {
      material.dispose();
      mesh.geometry.dispose();
    });
    if (this.shellCasings[0]) (this.shellCasings[0].mesh.material as THREE.Material).dispose();
    this.shellCasings[0]?.mesh.geometry.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private updateAvatar(avatar: Avatar, player: PublicPlayer, now: number, frame: number): void {
    avatar.group.position.set(player.position.x, player.position.y, player.position.z);
    avatar.group.rotation.y = player.yaw;
    const crouchTarget = player.crouching || player.isSliding ? 1 : 0;
    avatar.crouchBlend += (crouchTarget - avatar.crouchBlend) * Math.min(1, frame * 11);
    const crouch = avatar.crouchBlend;
    avatar.torso.position.y = 1.08 - 0.38 * crouch;
    avatar.torso.scale.y = 1 - 0.16 * crouch;
    avatar.torso.rotation.x = 0.08 * crouch;
    avatar.headGroup.position.y = STAND_HEIGHT - HEAD_HEIGHT / 2 - 0.64 * crouch;
    avatar.headGroup.rotation.x = player.pitch * 0.22;
    avatar.leftArm.position.y = 1.27 - 0.4 * crouch;
    avatar.rightArm.position.y = 1.27 - 0.4 * crouch;
    avatar.leftLeg.position.y = 0.7 - 0.14 * crouch;
    avatar.rightLeg.position.y = 0.7 - 0.14 * crouch;
    avatar.leftLeg.rotation.z = -0.045 * crouch;
    avatar.rightLeg.rotation.z = 0.045 * crouch;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const strafe = player.velocity.x * Math.cos(player.yaw) - player.velocity.z * Math.sin(player.yaw);
    avatar.weaponGroup.position.y = 1.06 - 0.38 * crouch;
    avatar.weaponGroup.rotation.x = player.pitch;
    avatar.weaponGroup.rotation.z = clampNumber(-strafe * 0.012, -0.12, 0.12);
    avatar.knifeGroup.position.y = 1.06 - 0.38 * crouch;
    avatar.knifeGroup.rotation.x = player.pitch;
    const drawBlend = clampNumber((now - avatar.weaponChangedAt) / 210, 0, 1);
    avatar.knifeGroup.position.z = -0.35 + (player.weaponSlot === "knife" ? 1 - drawBlend : 0) * 0.18;
    avatar.knifeGroup.rotation.y = player.weaponSlot === "knife" ? (1 - drawBlend) * 1.1 : 0;
    const slashProgress = avatar.knifeSlashUntil > now
      ? 1 - (avatar.knifeSlashUntil - now) / 250 : 0;
    avatar.knifeGroup.rotation.z = clampNumber(-strafe * 0.012, -0.12, 0.12)
      + Math.sin(slashProgress * Math.PI) * 1.1;
    if (now < avatar.flashUntil) avatar.torso.rotation.x = -0.16 + 0.08 * crouch;

    avatar.group.rotation.z = clampNumber(-strafe * 0.009, -0.13, 0.13);
    const gait = Math.sin(now * 0.009 * Math.min(1.4, speed / 4));
    const gaitBlend = Math.min(1, speed / 3.2) * (1 - crouch * 0.55);
    avatar.leftLeg.rotation.x = gait * 0.62 * gaitBlend + (player.onGround ? 0 : -0.42);
    avatar.rightLeg.rotation.x = -gait * 0.62 * gaitBlend + (player.onGround ? 0 : -0.42);
    avatar.leftArm.rotation.x = -0.14 + gait * 0.1 * gaitBlend + player.pitch * 0.55;
    avatar.rightArm.rotation.x = -0.16 - gait * 0.1 * gaitBlend + player.pitch * 0.55;
    avatar.nameplate.position.y = (player.crouching ? 1.58 : 2.04) + (player.isSliding ? -0.08 : 0);
    avatar.healthBar.position.y = avatar.nameplate.position.y - 0.25;
    const isSpeaking = player.speaking || this.speakingIds.has(player.id);
    avatar.speakingHalo.visible = isSpeaking;
    if (isSpeaking) {
      avatar.speakingHalo.position.y = avatar.nameplate.position.y + 0.26;
      const pulse = 1 + Math.sin(now * 0.012) * 0.14;
      avatar.speakingHalo.scale.setScalar(pulse);
    }
    const hpRatio = player.maxHealth > 0 ? player.health / player.maxHealth : 1;
    avatar.hpLedMaterial.color.set(hpRatio > 0.6 ? "#4ade80" : hpRatio > 0.3 ? "#facc15" : "#ef4444");
    avatar.shield.position.y = 0.94 - 0.3 * crouch;
    avatar.shield.scale.y = 1 - 0.34 * crouch;
    if (now >= avatar.shieldFlashUntil && !player.spawnShield) avatar.shield.visible = false;
    else if (now < avatar.shieldFlashUntil) {
      avatar.shield.visible = true;
      avatar.shieldMaterial.opacity = Math.max(0, (avatar.shieldFlashUntil - now) / 260);
    }
    avatar.shadow.position.y = this.groundHeightAt(avatar.group.position.x, avatar.group.position.z, avatar.group.position.y) - avatar.group.position.y + 0.014;
    avatar.shadow.material instanceof THREE.MeshBasicMaterial
      && (avatar.shadow.material.opacity = Math.max(0.1, 0.24 - avatar.group.position.y * 0.012));
    avatar.muzzle.visible = now < avatar.muzzleUntil;
    avatar.muzzleMaterial.opacity = Math.max(0, (avatar.muzzleUntil - now) / 70);

    if (!player.alive && avatar.deathStartedAt > 0) {
      const progress = Math.min(1, (now - avatar.deathStartedAt) / 480);
      avatar.group.rotation.z = progress * 1.05;
      avatar.group.position.y -= progress * 0.25;
      avatar.group.visible = progress < 1;
      avatar.materials.forEach((material) => {
        material.transparent = true;
        material.opacity = 1 - progress;
      });
    } else {
      avatar.group.visible = true;
    }
    const tint = player.spawnShield ? "#9df8f0"
      : now < avatar.flashUntil ? "#ffffff"
        : player.health < player.maxHealth * 0.35 ? "#df7770" : "#ffffff";
    avatar.standardMaterials.forEach((material) => material.color.set(tint));
  }

  private updateViewModel(
    now: number,
    frame: number,
    player: PublicPlayer | undefined,
    locked: boolean,
    ads: boolean,
    yaw: number,
  ): void {
    const primaryAds = ads && player?.weaponSlot === "primary";
    this.viewModel.visible = locked && Boolean(player?.alive)
      && !(primaryAds && player?.classId === "phantom");
    if (!player) return;
    if (this.viewWeaponSlot !== player.weaponSlot) {
      this.viewWeaponSlot = player.weaponSlot;
      this.weaponDrawStartedAt = now;
    }
    const adsTarget = primaryAds && player.classId !== "phantom" ? 1 : 0;
    this.adsBlend += (adsTarget - this.adsBlend) * Math.min(1, frame * 13);
    for (const [classId, model] of this.viewModels) {
      model.visible = player.weaponSlot === "primary" && classId === player.classId;
    }
    this.knifeViewModel.visible = player.weaponSlot === "knife";
    const knifeProgress = this.knifeSlashUntil > now
      ? 1 - (this.knifeSlashUntil - now) / 250 : 0;
    this.knifeViewModel.rotation.z = Math.sin(knifeProgress * Math.PI) * 1.25;
    const drawBlend = clampNumber((now - this.weaponDrawStartedAt) / 220, 0, 1);
    this.knifeViewModel.rotation.y = player.weaponSlot === "knife" ? (1 - drawBlend) * 1.1 : 0;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const strafe = player.velocity.x * Math.cos(yaw) - player.velocity.z * Math.sin(yaw);
    const reloadDip = player.reloading ? 1 : 0;
    this.viewModel.position.x = 0.18 + Math.sin(now * 0.009) * Math.min(speed / 60, 0.045) - this.adsBlend * 0.13;
    const slideTilt = player.isSliding ? 0.16 : 0;
    this.viewModel.position.y = -0.17 + Math.abs(Math.sin(now * 0.012)) * Math.min(speed / 120, 0.026)
      - reloadDip * 0.12 - slideTilt * 0.18 - this.adsBlend * 0.025;
    this.viewModel.position.z = -0.55 + this.recoil * 0.9 + reloadDip * 0.08 - this.adsBlend * 0.11;
    this.recoil += (0 - this.recoil) * Math.min(1, frame * 10);
    this.viewModel.rotation.x = -this.recoil + reloadDip * 0.2 + slideTilt - this.adsBlend * 0.02;
    this.viewModel.rotation.z = clampNumber(
      -strafe * 0.012 * (1 - this.adsBlend * 0.72) + reloadDip * 0.3 + slideTilt * Math.sign(strafe || 1),
      -0.38,
      0.38,
    );
    // Weapon inspect (I key): smooth spin/tilt showing model + skin.
    if (now < this.inspectUntil) {
      const progress = clampNumber(1 - (this.inspectUntil - now) / 1400, 0, 1);
      const envelope = Math.sin(progress * Math.PI);
      this.viewModel.rotation.y = envelope * progress * Math.PI * 2;
      this.viewModel.rotation.x += envelope * -0.35;
      this.viewModel.position.x += envelope * 0.06;
      this.viewModel.position.y += envelope * 0.05;
    } else {
      this.viewModel.rotation.y = 0;
    }
  }

  private updateEffects(now: number, frame: number): void {
    for (let index = this.tracers.length - 1; index >= 0; index--) {
      const tracer = this.tracers[index]!;
      const remaining = tracer.expiresAt - now;
      if (remaining <= 0) {
        tracer.group.visible = false;
        this.tracers.splice(index, 1);
        this.tracerPool.push(tracer);
        continue;
      }
      const opacity = Math.min(1, remaining / Math.min(75, tracer.duration));
      tracer.materials[0]!.opacity = 0.18 * opacity;
      tracer.materials[1]!.opacity = 0.9 * opacity;
    }
    for (let index = this.activeChips.length - 1; index >= 0; index--) {
      const chip = this.activeChips[index]!;
      if (now >= chip.expiresAt) {
        chip.mesh.visible = false;
        (chip.mesh.material as THREE.MeshBasicMaterial).opacity = 0;
        this.activeChips.splice(index, 1);
        this.chipPool.push(chip);
        continue;
      }
      chip.velocity.y -= 7.5 * frame;
      chip.mesh.position.addScaledVector(chip.velocity, frame);
      chip.mesh.rotation.x += frame * 9;
      chip.mesh.rotation.y += frame * 12;
      if (chip.mesh.position.y < 0.045 && chip.velocity.y < 0) {
        chip.mesh.position.y = 0.045;
        chip.velocity.y = -chip.velocity.y * (chip.bounces ? 0.25 : 0.38);
        chip.velocity.x *= 0.68;
        chip.velocity.z *= 0.68;
        chip.bounces++;
      }
      (chip.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, (chip.expiresAt - now) / 500);
    }
    for (let index = this.activeDecals.length - 1; index >= 0; index--) {
      const decal = this.activeDecals[index]!;
      const remaining = decal.expiresAt - now;
      if (remaining <= 0) {
        decal.mesh.visible = false;
        this.activeDecals.splice(index, 1);
        this.decalPool.push(decal);
        continue;
      }
      decal.material.opacity = Math.min(0.75, remaining / 1_200);
    }
    for (const shell of this.shellCasings) {
      if (!shell.mesh.visible) continue;
      if (now >= shell.expiresAt) {
        shell.mesh.visible = false;
        continue;
      }
      shell.velocity.y -= 3.8 * frame;
      shell.mesh.position.addScaledVector(shell.velocity, frame);
      shell.mesh.rotation.x += frame * 14;
      shell.mesh.rotation.y += frame * 17;
      if (shell.mesh.position.y < -1.2) {
        shell.mesh.position.y = -1.2;
        shell.velocity.y = Math.abs(shell.velocity.y) * 0.28;
        shell.velocity.x *= 0.7;
        shell.velocity.z *= 0.7;
      }
    }
    for (let index = this.explosions.length - 1; index >= 0; index--) {
      const exp = this.explosions[index]!;
      const elapsed = now - exp.startedAt;
      if (elapsed >= exp.duration) {
        this.explosions.splice(index, 1);
        this.disposeExplosion(exp);
        continue;
      }
      const t = elapsed / exp.duration;
      const ringScale = 0.6 + t * exp.radius * 1.15;
      exp.ring.scale.set(ringScale, ringScale, 1);
      exp.ringMaterial.opacity = Math.max(0, (1 - t) * 0.9);
      const fbT = Math.min(1, t * 2.6);
      exp.fireball.scale.setScalar(0.8 + fbT * 3.1);
      exp.fireballMaterial.opacity = Math.max(0, (1 - fbT) * 0.95);
      for (const puff of exp.smoke) {
        puff.mesh.position.addScaledVector(puff.vel, frame);
        puff.vel.multiplyScalar(0.94);
        puff.mesh.scale.setScalar(0.75 + t * 1.9);
        puff.mat.opacity = Math.max(0, (1 - t) * 0.62);
      }
    }
  }

  private updateLighting(now: number): void {
    if (this.timeOfDay !== "auto" && this.lastLightingUpdateAt > -Infinity) return;
    if (this.timeOfDay === "auto" && now - this.lastLightingUpdateAt < 50) return;
    // Guard against a degraded setup where lights were not created.
    if (!this.hemisphereLight || !this.sunLight || !this.fillLight || !this.scene.fog
      || !this.sunDisc || !this.moonDisc || !this.stars) return;
    let preset: LightingPreset;
    if (this.timeOfDay === "auto") {
      const cycle = ((now - this.timeCycleStartedAt) % 210_000) / 210_000;
      const position = cycle * 4;
      const index = Math.floor(position);
      const nextIndex = (index + 1) % 4;
      const keys = ["day", "sunset", "night", "dawn"] as const;
      const rawBlend = position - index;
      const blend = rawBlend * rawBlend * (3 - 2 * rawBlend);
      preset = this.mixLighting(LIGHTING[keys[index]!], LIGHTING[keys[nextIndex]!], blend);
    } else {
      preset = LIGHTING[this.timeOfDay];
    }
    const skyCanvas = this.skyTexture.image;
    if (now - this.lastSkyUpdateAt >= 100 && skyCanvas instanceof HTMLCanvasElement) {
      const context = skyCanvas.getContext("2d");
      if (context) {
        const gradient = context.createLinearGradient(0, 0, 0, skyCanvas.height);
        gradient.addColorStop(0, preset.skyTop);
        gradient.addColorStop(0.57, preset.skyHorizon);
        gradient.addColorStop(1, preset.skyGround);
        context.fillStyle = gradient;
        context.fillRect(0, 0, skyCanvas.width, skyCanvas.height);
        this.skyTexture.needsUpdate = true;
      }
      this.lastSkyUpdateAt = now;
    }
    this.scene.fog?.color.set(preset.fog);
    this.hemisphereLight.color.set(preset.hemisphere);
    this.hemisphereLight.groundColor.set(preset.ground);
    this.hemisphereLight.intensity = preset.ambientIntensity;
    this.sunLight.color.set(preset.sun);
    this.sunLight.intensity = preset.sunIntensity;
    this.sunLight.position.set(...preset.sunPosition);
    (this.sunDisc.material as THREE.MeshBasicMaterial).color.set(preset.sun);
    this.fillLight.color.set(preset.fill);
    this.fillLight.intensity = preset.fillIntensity;
    this.sunDisc.position.set(...preset.sunPosition);
    const nightBlend = clampNumber((preset.lampIntensity - 0.35) / 1.45, 0, 1);
    (this.sunDisc.material as THREE.MeshBasicMaterial).opacity = 1 - nightBlend;
    this.moonDisc.position.set(-preset.sunPosition[0], Math.max(18, 48 - preset.sunPosition[1]), -preset.sunPosition[2]);
    (this.moonDisc.material as THREE.MeshBasicMaterial).opacity = nightBlend * 0.92;
    (this.stars.material as THREE.PointsMaterial).opacity = nightBlend * 0.84;
    for (const light of this.cornerLamps) light.intensity = preset.lampIntensity;
    for (const light of this.beaconLights) light.intensity = nightBlend * 0.85;
    for (const material of this.beaconMaterials) material.opacity = 0.3 + nightBlend * 0.7;
    for (const material of this.windowMaterials) material.opacity = 0.06 + nightBlend * 0.62;
    for (const material of this.perimeterNeonMaterials) material.opacity = 0.12 + nightBlend * 0.72;
    for (const material of this.cornerLampMaterials) {
      material.color.set(preset.lampIntensity > 0.5 ? "#ffb965" : "#986b45");
    }
    const cloudMaterial = this.materials.get("cloud");
    if (cloudMaterial instanceof THREE.MeshStandardMaterial) {
      cloudMaterial.color.set(preset.lampIntensity > 0.8 ? "#d9b8c8" : "#dce5e2");
    }
    this.lastLightingUpdateAt = now;
  }

  private mixLighting(from: LightingPreset, to: LightingPreset, amount: number): LightingPreset {
    const mixColor = (start: string, end: string): string =>
      `#${new THREE.Color(start).lerp(new THREE.Color(end), amount).getHexString()}`;
    const mixNumber = (start: number, end: number): number => THREE.MathUtils.lerp(start, end, amount);
    return {
      skyTop: mixColor(from.skyTop, to.skyTop),
      skyHorizon: mixColor(from.skyHorizon, to.skyHorizon),
      skyGround: mixColor(from.skyGround, to.skyGround),
      fog: mixColor(from.fog, to.fog),
      hemisphere: mixColor(from.hemisphere, to.hemisphere),
      ground: mixColor(from.ground, to.ground),
      sun: mixColor(from.sun, to.sun),
      fill: mixColor(from.fill, to.fill),
      ambientIntensity: mixNumber(from.ambientIntensity, to.ambientIntensity),
      sunIntensity: mixNumber(from.sunIntensity, to.sunIntensity),
      fillIntensity: mixNumber(from.fillIntensity, to.fillIntensity),
      lampIntensity: mixNumber(from.lampIntensity, to.lampIntensity),
      sunPosition: [
        mixNumber(from.sunPosition[0], to.sunPosition[0]),
        mixNumber(from.sunPosition[1], to.sunPosition[1]),
        mixNumber(from.sunPosition[2], to.sunPosition[2]),
      ],
    };
  }

  private createMap(): void {
    const textureByType: Record<string, THREE.CanvasTexture> = {
      floor: this.floorTexture,
      wall: this.wallTexture,
      cover: this.wallTexture,
      crate: this.crateTexture,
      platform: this.platformTexture,
    };
    const theme = this.mapDef.theme;
    const colors: Record<string, string> = {
      floor: theme.floor, wall: theme.wall, cover: theme.cover, crate: theme.crate, platform: theme.platform,
    };
    for (const block of this.mapDef.blocks) {
      const materialKey = `map:${this.mapDef.id}:${block.material}`;
      let material = this.materials.get(materialKey);
      if (!material) {
        const wetDock = this.mapDef.id === "harbor" && block.material === "floor";
        material = new THREE.MeshStandardMaterial({
          map: textureByType[block.material]!,
          bumpMap: this.floorBump,
          bumpScale: block.material === "floor" ? 0.04 : block.material === "wall" ? 0.055 : 0.03,
          color: colors[block.material]!,
          roughness: wetDock ? 0.32 : block.material === "crate" ? 0.85 : 0.9,
          metalness: wetDock ? 0.18 : block.material === "platform" ? 0.08 : 0.02,
        });
        this.materials.set(materialKey, material);
      }
      const size = new THREE.Vector3(block.max.x - block.min.x, block.max.y - block.min.y, block.max.z - block.min.z);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material as THREE.MeshStandardMaterial);
      mesh.position.set(
        (block.min.x + block.max.x) / 2,
        (block.min.y + block.max.y) / 2,
        (block.min.z + block.max.z) / 2,
      );
      this.scene.add(mesh);
      this.worldRoots.push(mesh);
    }
    this.addWallTrim();
    this.addMapDecals();
    this.createWallMurals();
    this.createMapLandmarks();
  }

  private fountainWater: THREE.Mesh | null = null;
  private readonly swayMeshes: { mesh: THREE.Mesh; phase: number }[] = [];
  private lighthousePivot: THREE.Group | null = null;

  private makeMuralTexture(mapId: MapId): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      if (mapId === "ironworks") {
        ctx.fillStyle = "rgba(22,26,32,0.94)";
        ctx.fillRect(0, 0, 1024, 256);
        ctx.strokeStyle = "#ff3b1f";
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, 1004, 236);
        // Hazard corner brackets.
        ctx.fillStyle = "#f5c518";
        for (const [x, y] of [[18, 18], [958, 18], [18, 196], [958, 196]] as const) {
          for (let i = 0; i < 4; i++) {
            ctx.save();
            ctx.translate(x + i * 14, y + 8);
            ctx.rotate(-0.7);
            ctx.fillRect(-7, -4, 8, 26);
            ctx.restore();
          }
        }
        ctx.fillStyle = "#9aa3ad";
        for (const [x, y] of [[34, 34], [990, 34], [34, 222], [990, 222]] as const) {
          ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
        }
        ctx.textAlign = "center";
        ctx.fillStyle = "#f59e0b";
        ctx.font = "700 34px Arial, sans-serif";
        ctx.fillText("C R E A T E D   B Y", 512, 84);
        ctx.fillStyle = "#f2f1ec";
        ctx.font = "900 84px Arial, sans-serif";
        ctx.fillText("SRIHARI YOGAPRASAD", 512, 182);
      } else if (mapId === "sunstone") {
        ctx.fillStyle = "#f3e5c3";
        ctx.fillRect(0, 0, 1024, 256);
        ctx.strokeStyle = "#b3542e";
        ctx.lineWidth = 7;
        ctx.strokeRect(14, 14, 996, 228);
        ctx.lineWidth = 2.5;
        ctx.strokeRect(30, 30, 964, 196);
        ctx.fillStyle = "#b3542e";
        for (let x = 52; x < 990; x += 46) {
          for (const y of [44, 212]) {
            ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
            ctx.fillRect(-8, -8, 16, 16); ctx.restore();
          }
        }
        ctx.textAlign = "center";
        ctx.fillStyle = "#b3542e";
        ctx.font = "700 32px Georgia, serif";
        ctx.fillText("· CREATED BY ·", 512, 96);
        ctx.fillStyle = "#4a2c14";
        ctx.font = "900 80px Georgia, serif";
        ctx.fillText("SRIHARI YOGAPRASAD", 512, 186);
      } else {
        ctx.fillStyle = "rgba(7, 20, 34, 0.92)";
        ctx.fillRect(0, 0, 1024, 256);
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 5;
        ctx.strokeRect(12, 12, 1000, 232);
        ctx.textAlign = "center";
        ctx.shadowColor = "#22d3ee";
        ctx.shadowBlur = 22;
        ctx.fillStyle = "#f59e0b";
        ctx.font = "700 34px Arial, sans-serif";
        ctx.fillText("C R E A T E D   B Y", 512, 86);
        ctx.fillStyle = "#bdf3ff";
        ctx.font = "900 84px Arial, sans-serif";
        ctx.fillText("SRIHARI YOGAPRASAD", 512, 184);
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(212, 206, 600, 8);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  private createWallMurals(): void {
    const mapId = this.mapDef.id;
    // Offsets are +0.12 INWARD from each wall's true inner AABB face:
    // ironworks perimeter inner faces sit at ±58.75 (scaled 96->120 walls),
    // sunstone/harbor at ±51. Plane +z normals point into the arena.
    const placements: { pos: [number, number, number]; rotY: number; w: number; h: number }[] =
      mapId === "ironworks"
        ? [
          { pos: [0, 3.4, -58.63], rotY: 0, w: 22, h: 5.5 },
          { pos: [0, 3.4, 58.63], rotY: Math.PI, w: 22, h: 5.5 },
          { pos: [-58.63, 3.4, 0], rotY: Math.PI / 2, w: 22, h: 5.5 },
          { pos: [58.63, 3.4, 0], rotY: -Math.PI / 2, w: 22, h: 5.5 },
          { pos: [-43.75, 1.7, -29.88], rotY: 0, w: 7, h: 2.6 },
          { pos: [43.75, 1.7, 29.88], rotY: Math.PI, w: 7, h: 2.6 },
        ]
        : mapId === "sunstone"
          ? [
            { pos: [0, 3.4, -50.88], rotY: 0, w: 20, h: 5 },
            { pos: [0, 3.4, 50.88], rotY: Math.PI, w: 20, h: 5 },
            { pos: [-50.88, 3.4, 0], rotY: Math.PI / 2, w: 20, h: 5 },
            { pos: [50.88, 3.4, 0], rotY: -Math.PI / 2, w: 20, h: 5 },
            { pos: [0, 0.9, 9.12], rotY: 0, w: 14, h: 1.6 },
            { pos: [-25.88, 1.7, -29.2], rotY: Math.PI / 2, w: 6, h: 2.4 },
          ]
          : [
            { pos: [0, 3.4, -50.88], rotY: 0, w: 20, h: 5 },
            { pos: [0, 3.4, 50.88], rotY: Math.PI, w: 20, h: 5 },
            { pos: [-50.88, 3.4, 0], rotY: Math.PI / 2, w: 20, h: 5 },
            { pos: [50.88, 3.4, 0], rotY: -Math.PI / 2, w: 20, h: 5 },
            { pos: [-28, 1.3, -21.38], rotY: 0, w: 18, h: 2.4 },
          ];
    const texture = this.makeMuralTexture(mapId);
    this.avatarTextures.set(`mural-${mapId}`, texture);
    const material = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false,
    });
    this.materials.set(`mural-${mapId}`, material);
    for (const spot of placements) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(spot.w, spot.h), material);
      plane.position.set(spot.pos[0], spot.pos[1], spot.pos[2]);
      plane.rotation.y = spot.rotY;
      this.scene.add(plane);
      this.worldRoots.push(plane);
    }
  }

  private createMapLandmarks(): void {
    const mapId = this.mapDef.id;
    const box = (material: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.worldRoots.push(mesh);
      return mesh;
    };
    if (mapId === "ironworks") {
      const steel = this.getStandardMaterial("landmark-steel", "#5d6874", 0.45);
      const darkSteel = this.getStandardMaterial("landmark-darksteel", "#39414a", 0.5);
      const amberGlow = this.getBasicMaterial("furnace-glow", "#ff8c2e", 0.95);
      // Overhead gantry crane spanning the arena (visual silhouette only).
      box(darkSteel, 1.4, 26, 1.4, -52, 12, -38);
      box(darkSteel, 1.4, 26, 1.4, 52, 12, -38);
      box(steel, 108, 1.6, 1.6, 0, 25.4, -38);
      box(steel, 108, 0.7, 0.7, 0, 23.8, -38);
      for (let x = -48; x <= 48; x += 12) box(darkSteel, 0.5, 2.2, 0.5, x, 24.6, -38);
      box(amberGlow, 3.4, 1.4, 2.2, -8, 24.2, -38);
      box(darkSteel, 0.22, 9, 0.22, -8, 19.4, -38);
      box(amberGlow, 1.1, 1.1, 1.1, -8, 14.6, -38);
      // Turbine hall exhaust fans on the flank walls (reuse turbine spin list).
      const fanFrame = this.getStandardMaterial("fan-frame", "#4b555f", 0.5);
      const fanBlade = this.getStandardMaterial("fan-blade", "#9aa7b1", 0.4);
      for (const side of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.22, 8, 20), fanFrame);
        ring.position.set(side * 58.4, 6.5, 0);
        ring.rotation.y = Math.PI / 2;
        this.scene.add(ring);
        this.worldRoots.push(ring);
        const rotor = new THREE.Group();
        rotor.position.set(side * 58.4, 6.5, 0);
        rotor.rotation.y = Math.PI / 2;
        for (let blade = 0; blade < 3; blade++) {
          const vane = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 0.5), fanBlade);
          vane.position.y = 1.25;
          const holder = new THREE.Group();
          holder.rotation.z = blade * (Math.PI * 2 / 3);
          holder.add(vane);
          rotor.add(holder);
        }
        this.scene.add(rotor);
        this.worldRoots.push(rotor);
        this.turbines.push({ rotor, phase: side, speed: side * 0.004 });
      }
      // Glowing furnace vents + instanced oil barrels by the new crate stacks.
      for (const [x, z] of [[-52, -30], [52, 30], [-30, 52], [30, -52]] as const) {
        box(amberGlow, 1.8, 0.5, 0.4, x, 0.45, z);
      }
      const barrelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.92, 10);
      const barrelMat = this.getStandardMaterial("oil-barrel", "#7a4a26", 0.55);
      const barrels = new THREE.InstancedMesh(barrelGeo, barrelMat, 16);
      const m = new THREE.Matrix4();
      const spots: [number, number][] = [
        [-50.2, -27.6], [-49.4, -24.4], [50.2, 27.6], [49.4, 24.4],
        [-27.6, 50.2], [-24.4, 49.4], [27.6, -50.2], [24.4, -49.4],
      ];
      let bi = 0;
      for (const [x, z] of spots) {
        for (const [ox, oz] of [[0, 0], [0.78, 0.3]] as const) {
          m.makeTranslation(x + ox, 0.46, z + oz);
          barrels.setMatrixAt(bi++, m);
        }
      }
      barrels.count = bi;
      barrels.instanceMatrix.needsUpdate = true;
      this.scene.add(barrels);
      this.worldRoots.push(barrels);
    } else if (mapId === "sunstone") {
      // Fountain: shimmering basin on the plaza + pedestal above the center crate.
      const waterMat = new THREE.MeshStandardMaterial({
        color: "#1fb6b8", transparent: true, opacity: 0.78, roughness: 0.15, metalness: 0.1,
      });
      const water = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.14, 24), waterMat);
      water.position.set(0, 1.9, 0);
      this.scene.add(water);
      this.worldRoots.push(water);
      this.fountainWater = water;
      const stone = this.getStandardMaterial("fountain-stone", "#d9c8a3", 0.85);
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 1.5, 10), stone);
      pedestal.position.set(0, 3.6, 0);
      this.scene.add(pedestal);
      this.worldRoots.push(pedestal);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.7, 0.5, 12), stone);
      bowl.position.set(0, 4.45, 0);
      this.scene.add(bowl);
      this.worldRoots.push(bowl);
      // Palms in the plaza corner planters.
      const trunkMat = this.getStandardMaterial("palm-trunk", "#8a6844", 0.9);
      const leafMat = this.getBasicMaterial("palm-leaf", "#4d7c4a", 0.9);
      leafMat.side = THREE.DoubleSide;
      for (const [x, z] of [[-7.2, -7.2], [7.2, -7.2], [-7.2, 7.2], [7.2, 7.2]] as const) {
        const palm = new THREE.Group();
        palm.position.set(x, 2.65, z);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 3.1, 7), trunkMat);
        trunk.position.y = 1.55;
        trunk.rotation.z = 0.12;
        palm.add(trunk);
        for (let i = 0; i < 6; i++) {
          const leaf = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), leafMat);
          leaf.position.y = 3.15;
          leaf.rotation.set(-0.7, (i / 6) * Math.PI * 2, 0);
          leaf.translateX(0.9);
          palm.add(leaf);
        }
        this.scene.add(palm);
        this.worldRoots.push(palm);
        this.banners.push({ pivot: palm, phase: x + z });
      }
      // Woven market canopies swaying over lanes (visual only).
      const canopyColors = ["#c2571f", "#8c2f39", "#1f7a72", "#e8dcc0"];
      const canopySpots: [number, number, number, number][] = [
        [-38, 4.7, 0, 6], [38, 4.7, 0, 6], [-16, 4.4, -18, 5], [16, 4.4, 18, 5],
      ];
      canopySpots.forEach(([x, y, z, w], i) => {
        const pivot = new THREE.Mesh(
          new THREE.PlaneGeometry(w, w * 0.62),
          new THREE.MeshStandardMaterial({ color: canopyColors[i % canopyColors.length]!, side: THREE.DoubleSide, roughness: 0.9 }),
        );
        pivot.position.set(x, y, z);
        pivot.rotation.x = -Math.PI / 2 + 0.16;
        pivot.rotation.z = 0.1;
        this.scene.add(pivot);
        this.worldRoots.push(pivot);
        this.swayMeshes.push({ mesh: pivot, phase: i * 1.7 });
      });
      // Warm brass lanterns under the balconies (instanced, emissive look).
      const lanternGeo = new THREE.SphereGeometry(0.17, 8, 6);
      const lanternMat = this.getBasicMaterial("brass-lantern", "#ffb75e", 0.95);
      const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, 12);
      const lm = new THREE.Matrix4();
      let li = 0;
      for (const sx of [-30, 30]) {
        for (let j = -1; j <= 1; j++) {
          lm.makeTranslation(sx + (sx < 0 ? 3.6 : -3.6), 3.1, j * 4.5);
          lanterns.setMatrixAt(li++, lm);
        }
      }
      lanterns.count = li;
      lanterns.instanceMatrix.needsUpdate = true;
      this.scene.add(lanterns);
      this.worldRoots.push(lanterns);
      // Distant desert mesas.
      const mesaMat = this.getStandardMaterial("desert-mesa", "#b07a4e", 1);
      for (const [x, z, r] of [[-135, -70, 34], [125, -95, 42], [60, -150, 30]] as const) {
        const mesa = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, 26, 7), mesaMat);
        mesa.position.set(x, 10, z);
        this.scene.add(mesa);
        this.worldRoots.push(mesa);
      }
    } else {
      // Ocean surround + lighthouse with rotating beam.
      const ocean = new THREE.Mesh(
        new THREE.PlaneGeometry(760, 760),
        new THREE.MeshStandardMaterial({ color: "#0e4258", roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.96 }),
      );
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.y = -3.4;
      this.scene.add(ocean);
      this.worldRoots.push(ocean);
      const lhWhite = this.getStandardMaterial("lighthouse-white", "#e8e4da", 0.7);
      const lhRed = this.getStandardMaterial("lighthouse-red", "#c23a28", 0.7);
      const lighthouse = new THREE.Group();
      lighthouse.position.set(88, -3.4, -66);
      for (let seg = 0; seg < 4; seg++) {
        const piece = new THREE.Mesh(
          new THREE.CylinderGeometry(2.6 - seg * 0.3, 3 - seg * 0.3, 6.5, 12),
          seg % 2 === 0 ? lhWhite : lhRed,
        );
        piece.position.y = 3.25 + seg * 6.5;
        lighthouse.add(piece);
      }
      const lampMat = this.getBasicMaterial("lighthouse-lamp", "#ffe9a8", 1);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), lampMat);
      lamp.position.y = 27.5;
      lighthouse.add(lamp);
      const beamMat = new THREE.MeshBasicMaterial({
        color: "#bfeaff", transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const beamPivot = new THREE.Group();
      beamPivot.position.y = 27.5;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 2.6, 34, 10, 1, true), beamMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.x = 17;
      beamPivot.add(beam);
      lighthouse.add(beamPivot);
      this.lighthousePivot = beamPivot;
      this.scene.add(lighthouse);
      this.worldRoots.push(lighthouse);
      // Dockside gantry cranes outside the quay.
      const craneBlue = this.getStandardMaterial("crane-blue", "#2b6cb0", 0.5);
      const craneOrange = this.getStandardMaterial("crane-orange", "#dd6b20", 0.5);
      for (const [cx, cz, mat] of [[80, 34, craneBlue], [-84, -24, craneOrange]] as const) {
        box(mat, 1.6, 30, 1.6, cx - 9, 12, cz);
        box(mat, 1.6, 30, 1.6, cx + 9, 12, cz);
        box(mat, 26, 2, 2, cx, 27, cz);
        const boom = box(mat, 22, 1.2, 1.2, cx - 6, 31.5, cz);
        boom.rotation.z = 0.35;
        box(craneOrange, 0.3, 12, 0.3, cx - 16, 22, cz);
      }
      // Cyan/amber strip lights along the central gantry deck edges.
      const stripCyan = this.getBasicMaterial("dock-strip-cyan", "#22d3ee", 0.95);
      const stripAmber = this.getBasicMaterial("dock-strip-amber", "#f59e0b", 0.95);
      box(stripCyan, 0.24, 0.18, 43, -4.9, 5.85, 0);
      box(stripCyan, 0.24, 0.18, 43, 4.9, 5.85, 0);
      box(stripAmber, 9.6, 0.16, 0.24, 0, 5.85, -21.8);
      box(stripAmber, 9.6, 0.16, 0.24, 0, 5.85, 21.8);
      // Pallet tops on the new corner stacks.
      const palletMat = this.getStandardMaterial("cargo-pallet", "#9a7b4f", 0.9);
      for (const [x, z] of [[-38, -38], [38, -38], [-38, 38], [38, 38]] as const) {
        box(palletMat, 2.3, 0.22, 2.3, x, 1.16, z);
      }
    }
  }

  private addWallTrim(): void {
    const trimMaterial = this.getStandardMaterial("wall-trim", "#e5d09d", 0.76);
    const bandMaterial = this.getStandardMaterial("wall-band", "#887858", 0.82);
    const inner = this.mapDef.size / 2 - 1 - 0.015;
    const len = this.mapDef.size - 2.2;
    const walls = [
      { x: -inner, z: 0, sx: 0.035, sz: len },
      { x: inner, z: 0, sx: 0.035, sz: len },
      { x: 0, z: -inner, sx: len, sz: 0.035 },
      { x: 0, z: inner, sx: len, sz: 0.035 },
    ];
    for (const wall of walls) {
      for (const y of [0.27, 15.78]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(wall.sx, 0.28, wall.sz), trimMaterial);
        trim.position.set(wall.x, y, wall.z);
        this.scene.add(trim);
        this.worldRoots.push(trim);
      }
      const band = new THREE.Mesh(new THREE.BoxGeometry(wall.sx, 0.055, wall.sz), bandMaterial);
      band.position.set(wall.x, 0.1, wall.z);
      this.scene.add(band);
      this.worldRoots.push(band);
    }
  }

  private addMapDecals(): void {
    const floorPaint = this.getBasicMaterial("lane-paint", "#e4bf68", 0.42);
    const laneLen = this.mapDef.size * 0.72;
    for (const x of [-34, -14, 14, 34]) {
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.14, laneLen), floorPaint);
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(x, 0.008, 0);
      this.scene.add(lane);
      this.worldRoots.push(lane);
    }
    if (this.mapDef.id !== "ironworks") return;
    const hazardMaterial = this.getBasicMaterial("hazard-paint", "#ffffff", 1, this.hazardTexture);
    for (const z of [-7.87, 7.87]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(15.72, 0.22), hazardMaterial);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 4.01, z);
      this.scene.add(stripe);
      this.worldRoots.push(stripe);
    }
    for (const x of [-7.87, 7.87]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 15.72), hazardMaterial);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(x, 4.01, 0);
      this.scene.add(stripe);
      this.worldRoots.push(stripe);
    }
  }

  private createLaddersAndJumpPads(): void {
    const railMat = this.getStandardMaterial("ladder-rail", "#4b595e", 0.35);
    railMat.metalness = 0.72;
    const rungMat = this.getStandardMaterial("ladder-rung", "#cbd5d8", 0.28);
    rungMat.metalness = 0.8;

    for (const zone of this.mapDef.ladders) {
      const group = new THREE.Group();
      const cx = (zone.min.x + zone.max.x) / 2;
      const cz = (zone.min.z + zone.max.z) / 2;
      const height = zone.max.y - zone.min.y;
      const facingZ = Math.abs(zone.normal.z) > 0.5;
      const width = facingZ ? (zone.max.x - zone.min.x) * 0.62 : (zone.max.z - zone.min.z) * 0.62;
      const halfSpan = width / 2;
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, height, 0.08), railMat);
        if (facingZ) rail.position.set(cx + side * halfSpan, zone.min.y + height / 2, cz - zone.normal.z * 0.35);
        else rail.position.set(cx - zone.normal.x * 0.35, zone.min.y + height / 2, cz + side * halfSpan);
        group.add(rail);
      }
      const rungs = Math.max(4, Math.floor(height / 0.48));
      for (let i = 0; i < rungs; i++) {
        const ry = zone.min.y + 0.32 + i * ((height - 0.5) / Math.max(1, rungs - 1));
        const rung = new THREE.Mesh(
          new THREE.BoxGeometry(facingZ ? width : 0.06, 0.055, facingZ ? 0.06 : width),
          rungMat,
        );
        if (facingZ) rung.position.set(cx, ry, cz - zone.normal.z * 0.35);
        else rung.position.set(cx - zone.normal.x * 0.35, ry, cz);
        group.add(rung);
      }
      this.scene.add(group);
      this.worldRoots.push(group);
    }

    const baseMat = this.getStandardMaterial("jumppad-base", "#1c282d", 0.32);
    baseMat.metalness = 0.7;
    const outerRingMat = this.getBasicMaterial("jumppad-outer", "#39f5e6", 0.92);
    outerRingMat.side = THREE.DoubleSide;
    outerRingMat.blending = THREE.AdditiveBlending;
    outerRingMat.depthWrite = false;

    for (const [index, pad] of this.mapDef.jumpPads.entries()) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(pad.radius, pad.radius * 1.12, 0.14, 24), baseMat);
      base.position.set(pad.x, pad.y + 0.07, pad.z);
      const outer = new THREE.Mesh(new THREE.RingGeometry(pad.radius * 0.76, pad.radius * 0.96, 24), outerRingMat);
      outer.rotation.x = -Math.PI / 2;
      outer.position.set(pad.x, pad.y + 0.16, pad.z);
      const pulseMat = new THREE.MeshBasicMaterial({
        color: "#6ff9ef", transparent: true, opacity: 0.75, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(pad.radius * 0.42, pad.radius * 0.6, 24), pulseMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pad.x, pad.y + 0.2, pad.z);
      const glow = new THREE.PointLight("#4ef5e8", 1.8, 12, 1.8);
      glow.position.set(pad.x, pad.y + 1.0, pad.z);
      this.scene.add(base, outer, ring, glow);
      this.worldRoots.push(base, outer, ring);
      this.beaconLights.push(glow);
      this.jumpPadRings.push({ ring, outer, phase: index * 0.5 });
    }
  }

  private createAmbientParticles(): void {
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = 1 + Math.random() * 16;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: "#fff3cc", size: 0.16, transparent: true, opacity: 0.45, depthWrite: false,
    });
    this.ambientParticles = new THREE.Points(geo, mat);
    this.scene.add(this.ambientParticles);
  }

  private createGrenadeVisual(): GrenadeVisual {
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.grenadeBodyGeometry, this.grenadeBodyMaterial);
    const ledMaterial = new THREE.MeshBasicMaterial({ color: "#ff3b30" });
    const led = new THREE.Mesh(this.grenadeLedGeometry, ledMaterial);
    led.position.y = 0.16;
    group.add(body, led);
    group.visible = false;
    this.scene.add(group);
    return { group, ledMaterial, id: "" };
  }

  private disposeExplosion(exp: ExplosionEffect): void {
    this.scene.remove(exp.group);
    exp.ring.geometry.dispose();
    exp.ringMaterial.dispose();
    exp.fireball.geometry.dispose();
    exp.fireballMaterial.dispose();
    const sharedSmokeGeo = exp.smoke[0]?.mesh.geometry;
    for (const puff of exp.smoke) puff.mat.dispose();
    sharedSmokeGeo?.dispose();
  }

  private createArenaDecorations(): void {
    this.createClouds();
    this.createBanners();
    this.createAmbientProps();
    this.createDistantSkyline();
    this.createSiteMarkersAndWatchtowers();
  }

  private createEnvironmentalAccents(): void {
    const turbineFrame = this.getStandardMaterial("horizon-turbine-frame", "#535b5b", 0.8);
    const turbineBlade = this.getStandardMaterial("horizon-turbine-blade", "#a5aca5", 0.68);
    const turbineHub = this.getBasicMaterial("horizon-turbine-hub", "#d8b66e", 0.9);
    const rotorGeometry = new THREE.BoxGeometry(0.16, 3.15, 0.24);
    for (const [index, [x, z]] of [[-62, -62], [62, -62], [-62, 62], [62, 62]].entries()) {
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.42, 9, 0.42), turbineFrame);
      mast.position.set(x!, 4.5, z!);
      const rotor = new THREE.Group();
      rotor.position.set(x!, 9.1, z!);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), turbineHub);
      rotor.add(hub);
      for (let blade = 0; blade < 3; blade++) {
        const vane = new THREE.Mesh(rotorGeometry, turbineBlade);
        vane.position.y = 1.72;
        vane.rotation.z = blade * (Math.PI * 2 / 3);
        rotor.add(vane);
      }
      const shadowMaterial = this.getBasicMaterial("arena-soft-shadow", "#111617", 0.16);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), shadowMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(Math.sign(x!) * 27, 0.018, Math.sign(z!) * 27);
      this.scene.add(mast, rotor, shadow);
      this.worldRoots.push(mast, rotor, shadow);
      this.turbines.push({ rotor, phase: index * 0.7, speed: index % 2 ? -0.00016 : 0.00016 });
    }

    if (this.mapDef.id === "ironworks") {
    const holoMaterial = this.getBasicMaterial("mid-holo-ring", "#76e9e3", 0.22);
    holoMaterial.blending = THREE.AdditiveBlending;
    holoMaterial.depthWrite = false;
    for (const [index, [radius, tilt]] of [[1.9, 0.16], [2.2, -0.13]].entries()) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.025, 4, 48), holoMaterial);
      ring.position.set(0, 4.08 + index * 0.015, 0);
      ring.rotation.x = Math.PI / 2 + tilt!;
      this.scene.add(ring);
      this.worldRoots.push(ring);
      this.holoRings.push(ring);
    }

    const ivyStem = this.getBasicMaterial("wall-ivy-stem", "#385946", 0.9);
    const ivyLeaf = this.getBasicMaterial("wall-ivy-leaf", "#627d56", 0.84);
    ivyLeaf.side = THREE.DoubleSide;
    for (const side of [-1, 1]) {
      for (const offset of [-18, 0, 18]) {
        const points = Array.from({ length: 8 }, (_, index) => new THREE.Vector3(
          side * 46.82,
          1.4 + index * 1.15,
          offset + Math.sin(index * 0.9 + offset) * 0.24,
        ));
        const vine = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 20, 0.035, 4, false),
          ivyStem,
        );
        this.scene.add(vine);
        this.worldRoots.push(vine);
        for (let index = 1; index < points.length; index += 2) {
          const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), ivyLeaf);
          leaf.position.copy(points[index]!);
          leaf.position.x += side * 0.09;
          leaf.rotation.set(0.15, side < 0 ? 0 : Math.PI, (index % 2 ? 0.55 : -0.55) * side);
          this.scene.add(leaf);
          this.worldRoots.push(leaf);
        }
      }
    }
    }
  }

  private createSiteMarkersAndWatchtowers(): void {
    // Dispose previous rebuild's marker textures/materials (map-switch leak guard).
    for (const key of [...this.avatarTextures.keys()]) {
      if (!key.startsWith("site-marker") && !key.startsWith("mural-")) continue;
      this.avatarTextures.get(key)?.dispose();
      this.avatarTextures.delete(key);
    }
    for (const key of [...this.materials.keys()]) {
      if (!key.startsWith("site-marker") && !key.startsWith("mural-")) continue;
      this.materials.get(key)?.dispose();
      this.materials.delete(key);
    }
    const markerTexture = pixelTexture(96, 48, (context) => {
      context.fillStyle = "rgba(17, 25, 27, .7)";
      context.fillRect(0, 0, 96, 48);
      context.strokeStyle = "#d7bd7d";
      context.lineWidth = 3;
      context.strokeRect(3, 3, 90, 42);
      context.fillStyle = "#f0d59a";
      context.font = "bold 28px monospace";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("MID", 48, 25);
    });
    this.avatarTextures.set("site-marker", markerTexture);
    const markerMaterial = new THREE.MeshBasicMaterial({
      map: markerTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.materials.set("site-marker", markerMaterial);
    for (const [x, z, label] of [[-20, 0, "A"], [0, 18, "MID"], [20, 0, "B"]] as const) {
      const texture = label === "MID" ? markerTexture : pixelTexture(96, 48, (context) => {
        context.fillStyle = "rgba(17, 25, 27, .7)";
        context.fillRect(0, 0, 96, 48);
        context.strokeStyle = "#d7bd7d";
        context.lineWidth = 3;
        context.strokeRect(3, 3, 90, 42);
        context.fillStyle = "#f0d59a";
        context.font = "bold 30px monospace";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(label, 48, 25);
      });
      if (label !== "MID") this.avatarTextures.set(`site-marker-${label}`, texture);
      const material = label === "MID" ? markerMaterial : new THREE.MeshBasicMaterial({
        map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      if (label !== "MID") this.materials.set(`site-marker-${label}`, material);
      const marker = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.25), material);
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(x, 0.012, z);
      this.scene.add(marker);
      this.worldRoots.push(marker);
    }

    const towerMaterial = this.getStandardMaterial("watchtower-frame", "#555d5b", 0.55);
    towerMaterial.metalness = 0.24;
    const trimMaterial = this.getStandardMaterial("watchtower-trim", "#b49a6f", 0.68);
    for (const [x, z] of [[-46.6, -46.6], [46.6, -46.6], [-46.6, 46.6], [46.6, 46.6]]) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.28, 5.2), trimMaterial);
      deck.position.set(x!, 16.2, z!);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.34, 5.8), towerMaterial);
      roof.position.set(x!, 18.6, z!);
      this.scene.add(deck, roof);
      this.worldRoots.push(deck, roof);
      for (const side of [-1, 1]) {
        const railX = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 4.7), towerMaterial);
        railX.position.set(x! + side * 2.45, 16.85, z!);
        const railZ = new THREE.Mesh(new THREE.BoxGeometry(4.7, 1.15, 0.12), towerMaterial);
        railZ.position.set(x!, 16.85, z! + side * 2.45);
        this.scene.add(railX, railZ);
        this.worldRoots.push(railX, railZ);
      }
    }

    const neon = this.getBasicMaterial("perimeter-neon", "#62cfd2", 0.12);
    this.perimeterNeonMaterials.push(neon);
    for (const side of [-1, 1]) {
      const xStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 91), neon);
      xStrip.position.set(side * 46.94, 7.6, 0);
      const zStrip = new THREE.Mesh(new THREE.BoxGeometry(91, 0.14, 0.08), neon);
      zStrip.position.set(0, 7.6, side * 46.94);
      this.scene.add(xStrip, zStrip);
      this.worldRoots.push(xStrip, zStrip);
    }
  }

  private createClouds(): void {
    const cloudMaterial = this.getStandardMaterial("cloud", "#fffdf2", 1);
    for (const position of [[-24, 19, -10], [-8, 22, 13], [12, 20, -18], [27, 23, 9]]) {
      const cloud = new THREE.Group();
      const points = [
        [-1.4, 0, 0, 3.3, 0.9, 1.7], [0.5, 0.25, -0.1, 3.6, 1.15, 2],
        [2.1, 0, 0.2, 2.4, 0.8, 1.5], [-0.2, 0.7, 0, 2.1, 1.1, 1.7],
      ];
      for (const [x, y, z, sx, sy, sz] of points) {
        const puff = new THREE.Mesh(new THREE.BoxGeometry(sx!, sy!, sz!), cloudMaterial);
        puff.position.set(x!, y!, z!);
        cloud.add(puff);
      }
      cloud.position.set(position[0]!, position[1]!, position[2]!);
      this.scene.add(cloud);
      this.worldRoots.push(cloud);
      this.clouds.push(cloud);
    }
  }

  private createBanners(): void {
    const poleMaterial = this.getStandardMaterial("banner-pole", "#776b56", 0.85);
    const fabricTextures = [
      pixelTexture(64, 64, (context) => {
        context.fillStyle = "#c55343";
        context.fillRect(0, 0, 64, 64);
        context.fillStyle = "#e5bd66";
        context.fillRect(25, 5, 14, 54);
        context.fillRect(10, 25, 44, 12);
        context.fillStyle = "rgba(53, 36, 28, .3)";
        context.fillRect(0, 58, 64, 6);
      }),
      pixelTexture(64, 64, (context) => {
        context.fillStyle = "#3e7774";
        context.fillRect(0, 0, 64, 64);
        context.fillStyle = "#e6d4a7";
        context.fillRect(8, 11, 48, 7);
        context.fillRect(8, 27, 48, 7);
        context.fillRect(8, 43, 48, 7);
      }),
    ];
    fabricTextures.forEach((texture, index) => this.avatarTextures.set(`banner-${index}`, texture));
    const corners = [[-44.5, -44.5], [44.5, -44.5], [-44.5, 44.5], [44.5, 44.5]];
    corners.forEach(([x, z], index) => {
      const pivot = new THREE.Group();
      pivot.position.set(x!, 16.1, z!);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 4.1, 6), poleMaterial);
      pole.position.y = 2.05;
      pivot.add(pole);
      const bannerMaterial = new THREE.MeshStandardMaterial({
        map: fabricTextures[index % 2]!,
        side: THREE.DoubleSide,
        roughness: 0.9,
      });
      this.materials.set(`banner-fabric-${index}`, bannerMaterial);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 2.15), bannerMaterial);
      banner.position.set(0.83, 2.7, 0);
      pivot.add(banner);
      this.scene.add(pivot);
      this.worldRoots.push(pivot);
      this.banners.push({ pivot, phase: index * 1.7 });
    });
  }

  private createAmbientProps(): void {
    const poleMaterial = this.getStandardMaterial("lamp-pole", "#3a4143", 0.68);
    const frameMaterial = this.getStandardMaterial("lamp-frame", "#6e6250", 0.54);
    const glowMaterial = this.getStandardMaterial("lamp-glow", "#ffb965", 0.36);
    glowMaterial.emissive.set("#ff9b42");
    glowMaterial.emissiveIntensity = 1.4;
    for (const [index, [x, z]] of [[-43, -43], [43, -43], [-43, 43], [43, 43]].entries()) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.7, 0.16), poleMaterial);
      pole.position.set(x!, 2.85, z!);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.14), frameMaterial);
      arm.position.set(x! + (x! < 0 ? 0.45 : -0.45), 5.42, z!);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.28, 0.4), glowMaterial);
      lamp.position.set(x! + (x! < 0 ? 0.7 : -0.7), 5.22, z!);
      const point = new THREE.PointLight("#ffb965", 0.04, 18, 2);
      point.position.copy(lamp.position);
      this.scene.add(pole, arm, lamp, point);
      this.worldRoots.push(pole, arm, lamp);
      this.cornerLamps.push(point);
      if (index < 2) this.cornerLampMaterials.push(glowMaterial);
    }
    const beaconMaterial = this.getBasicMaterial("roof-beacon", "#ff6955", 0.9);
    this.beaconMaterials.push(beaconMaterial);
    for (const [x, z] of [[0, -46.75], [0, 46.75], [-46.75, 0], [46.75, 0]]) {
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 0.75), beaconMaterial);
      beacon.position.set(x!, 15.9, z!);
      const light = new THREE.PointLight("#ff765c", 0, 24, 2);
      light.position.set(x!, 15.3, z!);
      this.scene.add(beacon, light);
      this.worldRoots.push(beacon);
      this.beaconLights.push(light);
    }
    const windowMaterial = new THREE.MeshBasicMaterial({
      color: "#ffbd79", transparent: true, opacity: 0.06, depthWrite: false,
    });
    this.materials.set("arena-window-strips", windowMaterial);
    this.windowMaterials.push(windowMaterial);
    for (const offset of [-24, -16, -8, 0, 8, 16, 24]) {
      for (const side of [-1, 1]) {
        const sideWindow = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.3, 1.65), windowMaterial);
        sideWindow.position.set(side * 30.96, 7.2, offset);
        this.scene.add(sideWindow);
        this.worldRoots.push(sideWindow);
        const endWindow = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.3, 0.045), windowMaterial);
        endWindow.position.set(offset, 7.2, side * 30.96);
        this.scene.add(endWindow);
        this.worldRoots.push(endWindow);
      }
    }

    const pillarMaterial = this.getStandardMaterial("lane-pillar", "#8a775b", 0.86);
    const archMaterial = this.getStandardMaterial("lane-arch", "#b79a70", 0.8);
    for (const z of [-19, 19]) {
      for (const x of [-9, 9]) {
        const left = new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.1, 0.72), pillarMaterial);
        const right = left.clone();
        left.position.set(x! - 2.3, 2.05, z!);
        right.position.set(x! + 2.3, 2.05, z!);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.65, 0.9), archMaterial);
        lintel.position.set(x!, 4.15, z!);
        this.scene.add(left, right, lintel);
        this.worldRoots.push(left, right, lintel);
      }
    }
    const pergolaWood = this.getStandardMaterial("pergola-wood", "#705239", 0.84);
    const pergolaSlat = this.getStandardMaterial("pergola-slat", "#98734a", 0.82);
    for (const x of [-24, 24]) {
      for (const z of [-2, 2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.5, 0.22), pergolaWood);
        post.position.set(x!, 1.75, z!);
        this.scene.add(post);
        this.worldRoots.push(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 5), pergolaWood);
      beam.position.set(x!, 3.5, 0);
      this.scene.add(beam);
      this.worldRoots.push(beam);
      for (const z of [-2, -1, 0, 1, 2]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 0.13), pergolaSlat);
        slat.position.set(x! + (x! < 0 ? 0.7 : -0.7), 3.64, z!);
        this.scene.add(slat);
        this.worldRoots.push(slat);
      }
    }

    const stencilTexture = pixelTexture(128, 32, (context) => {
      context.fillStyle = "rgba(17, 22, 21, .74)";
      context.fillRect(0, 0, 128, 32);
      context.fillStyle = "#d7bf8c";
      context.font = "bold 19px monospace";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("BS / 04", 64, 16);
    });
    this.avatarTextures.set("crate-stencil", stencilTexture);
    const stencilMaterial = new THREE.MeshBasicMaterial({
      map: stencilTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.materials.set("crate-stencil", stencilMaterial);
    const bracketMaterial = this.getStandardMaterial("crate-bracket", "#726c5d", 0.42);
    for (const x of [-7, 7]) {
      for (const z of [-21, 21]) {
        const front = z < 0 ? -1 : 1;
        const stencil = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.28), stencilMaterial);
        stencil.position.set(x!, 0.57, z! + front * 1.51);
        stencil.rotation.y = front < 0 ? Math.PI : 0;
        this.scene.add(stencil);
        this.worldRoots.push(stencil);
        for (const corner of [-1, 1]) {
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.66, 0.06), bracketMaterial);
          bracket.position.set(x! + corner * 1.43, 0.5, z! + front * 1.53);
          this.scene.add(bracket);
          this.worldRoots.push(bracket);
        }
      }
    }
    const emblem = new THREE.Mesh(
      new THREE.RingGeometry(1.25, 1.44, 8),
      new THREE.MeshBasicMaterial({ color: "#d8b56c", transparent: true, opacity: 0.58, side: THREE.DoubleSide }),
    );
    emblem.rotation.x = -Math.PI / 2;
    emblem.position.set(0, 2.014, 0);
    this.scene.add(emblem);
    this.worldRoots.push(emblem);
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({ color: "#e0c27e", transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0, 2.015, 0);
    this.scene.add(mark);
    this.worldRoots.push(mark);
  }

  private createDistantSkyline(): void {
    const silhouettes = [
      { x: -76, z: -47, width: 13, height: 22, depth: 12 },
      { x: -53, z: -71, width: 9, height: 36, depth: 10 },
      { x: -20, z: -88, width: 15, height: 28, depth: 13 },
      { x: 17, z: -78, width: 11, height: 42, depth: 9 },
      { x: 52, z: -65, width: 16, height: 25, depth: 12 },
      { x: 79, z: -43, width: 12, height: 34, depth: 11 },
      { x: -83, z: 32, width: 13, height: 30, depth: 10 },
      { x: -57, z: 66, width: 12, height: 44, depth: 9 },
      { x: -22, z: 83, width: 16, height: 28, depth: 12 },
      { x: 21, z: 82, width: 13, height: 37, depth: 10 },
      { x: 59, z: 65, width: 17, height: 26, depth: 13 },
      { x: 82, z: 30, width: 12, height: 39, depth: 10 },
    ];
    const materials = [
      this.getStandardMaterial("skyline-a", "#747c81", 1),
      this.getStandardMaterial("skyline-b", "#858587", 1),
      this.getStandardMaterial("skyline-c", "#68777a", 1),
    ];
    // Batched into 3 InstancedMesh draws (one per material) for bases and caps.
    const counts = [0, 0, 0];
    for (let index = 0; index < silhouettes.length; index++) counts[index % materials.length]!++;
    const baseMeshes = materials.map((material, slot) => {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, Math.max(1, counts[slot]!));
      mesh.count = counts[slot]!;
      this.scene.add(mesh);
      this.worldRoots.push(mesh);
      return mesh;
    });
    const capMeshes = materials.map((material, slot) => {
      const mesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 4), material, Math.max(1, counts[slot]!));
      mesh.count = counts[slot]!;
      this.scene.add(mesh);
      this.worldRoots.push(mesh);
      return mesh;
    });
    const cursor = [0, 0, 0];
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const yaw45 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);
    silhouettes.forEach((building, index) => {
      const slot = index % materials.length;
      const at = cursor[slot]!;
      cursor[slot] = at + 1;
      quaternion.identity();
      position.set(building.x, building.height / 2 - 1, building.z);
      scale.set(building.width, building.height, building.depth);
      matrix.compose(position, quaternion, scale);
      baseMeshes[slot]!.setMatrixAt(at, matrix);
    });
    // Caps use the next material slot; write them with correct per-slot indices.
    const capCursor = [0, 0, 0];
    silhouettes.forEach((building, index) => {
      const slot = (index + 1) % materials.length;
      const at = capCursor[slot]!;
      capCursor[slot] = at + 1;
      const capHeight = 4 + (index % 3);
      position.set(building.x, building.height + 1, building.z);
      scale.set(building.width * 0.68, capHeight, building.width * 0.68);
      matrix.compose(position, yaw45, scale);
      capMeshes[slot]!.setMatrixAt(at, matrix);
    });
    for (const mesh of [...baseMeshes, ...capMeshes]) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    const ridgeMaterial = this.getStandardMaterial("distant-ridge", "#7e898b", 1);
    for (const [x, z, radius] of [[-93, -24, 17], [-70, 62, 20], [0, -103, 24], [78, -57, 22], [99, 21, 19], [35, 103, 26]]) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(radius, radius * 1.25, 6), ridgeMaterial);
      hill.position.set(x!, radius * 0.48 - 2, z!);
      hill.rotation.y = Math.PI / 6;
      this.scene.add(hill);
      this.worldRoots.push(hill);
    }
  }

  private createViewModel(): void {
    this.viewModel.position.set(0.18, -0.17, -0.55);
    this.camera.add(this.viewModel);
    for (const classId of ["vanguard", "phantom", "strider", "breacher", "marshal", "bastion", "longshot"] as const) {
      const group = this.makeFirstPersonWeapon(classId);
      this.viewModels.set(classId, group);
      this.viewModel.add(group);
    }
    this.knifeViewModel.add(this.makeFirstPersonKnife());
    this.viewModel.add(this.knifeViewModel);
  }

  private makeFirstPersonKnife(): THREE.Group {
    const group = new THREE.Group();
    const dark = this.makeViewMaterial("#252c2c", 0.54, 0.16);
    const metal = this.makeViewMaterial("#b4c3c0", 0.24, 0.82);
    const edge = new THREE.LineBasicMaterial({ color: "#e5ffff" });
    this.viewModelMaterials.push(edge);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.3, 0.12), dark);
    handle.position.set(0, -0.2, 0.02);
    group.add(handle);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.11), metal);
    guard.position.set(0, -0.035, 0.02);
    group.add(guard);
    const shape = new THREE.Shape();
    shape.moveTo(-0.07, 0);
    shape.lineTo(0.07, 0.02);
    shape.quadraticCurveTo(0.12, 0.32, 0.015, 0.76);
    shape.quadraticCurveTo(-0.005, 0.51, -0.045, 0.26);
    shape.closePath();
    const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth: 0.035, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.012, bevelThickness: 0.01,
    }), metal);
    blade.rotation.x = -Math.PI / 2;
    blade.position.z = -0.005;
    group.add(blade);
    const edgeGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.055, 0.02, 0.015),
      new THREE.Vector3(-0.025, 0.25, 0.015),
      new THREE.Vector3(0.03, 0.51, 0.015),
      new THREE.Vector3(0.018, 0.73, 0.015),
    ]);
    const edgeLine = new THREE.Line(edgeGeometry, edge);
    edgeLine.rotation.x = -Math.PI / 2;
    group.add(edgeLine);
    for (let index = 0; index < 4; index++) {
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.13), metal);
      wrap.position.set(0, -0.29 + index * 0.055, 0.02);
      group.add(wrap);
    }
    // Finger ring + dual-tone bevel shine strip along the blade spine.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 8, 18), metal);
    ring.position.set(0.13, -0.06, 0.02);
    group.add(ring);
    const shine = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.62, 0.012), edge as unknown as THREE.Material);
    shine.position.set(0.045, 0.34, 0.045);
    shine.rotation.x = -Math.PI / 2 + 0.12;
    group.add(shine);
    group.position.set(0.05, -0.04, -0.12);
    group.rotation.z = -0.08;
    return group;
  }

  private makeFirstPersonWeapon(classId: ClassId): THREE.Group {
    const group = new THREE.Group();
    const dark = this.makeViewMaterial("#23282e", 0.72, 0.08);
    dark.userData.skinPart = "body";
    const metal = this.makeViewMaterial("#6d767f", 0.28, 0.78);
    const brass = this.makeViewMaterial("#c9973f", 0.32, 0.85);
    const optic = new THREE.MeshStandardMaterial({
      color: "#0a2e3d", roughness: 0.12, metalness: 0.4,
      emissive: new THREE.Color("#18b7d8"), emissiveIntensity: 0.55,
    });
    this.viewModelMaterials.push(optic);
    const opticRed = new THREE.MeshStandardMaterial({
      color: "#2d0a0a", roughness: 0.15, metalness: 0.3,
      emissive: new THREE.Color("#ff2d2d"), emissiveIntensity: 0.8,
    });
    this.viewModelMaterials.push(opticRed);
    const accent = this.makeViewMaterial(PALETTES[classId].accent, 0.5, 0.12);
    accent.userData.skinPart = "accent";
    const sleeve = this.makeViewMaterial(PALETTES[classId].cloth, 0.84, 0);
    const hand = this.makeViewMaterial(PALETTES[classId].skin, 0.86, 0);
    const box = (material: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };
    box(sleeve, 0.19, 0.28, 0.48, 0.48, -0.31, 0.1).rotation.x = -0.18;
    box(hand, 0.14, 0.13, 0.18, 0.42, -0.25, -0.04);
    const bodyLen = WEAPONS[classId].viewModelScale;
    box(dark, 0.19, 0.17, (classId === "phantom" ? 0.82 : classId === "strider" ? 0.46 : 0.6) * bodyLen, 0.08, -0.02, -0.19);
    if (classId === "vanguard") {
      box(metal, 0.055, 0.06, 0.54, 0.08, 0.03, -0.74);
      box(dark, 0.11, 0.31, 0.14, 0.08, -0.22, -0.24);
      box(accent, 0.12, 0.1, 0.2, 0.08, 0.15, -0.18);
      box(dark, 0.13, 0.16, 0.22, 0.08, 0, 0.22);
      box(accent, 0.035, 0.025, 0.36, 0.08, 0.1, -0.4);
      // Picatinny rail teeth + barrel shroud vents + holo sight + curved mag.
      for (let i = 0; i < 7; i++) box(metal, 0.16, 0.035, 0.045, 0.08, 0.115, -0.52 + i * 0.09);
      for (let i = 0; i < 4; i++) box(dark, 0.2, 0.03, 0.05, 0.08, 0.065, -0.62 - i * 0.11);
      box(dark, 0.13, 0.11, 0.16, 0.08, 0.19, -0.3);
      box(optic, 0.09, 0.07, 0.02, 0.08, 0.19, -0.38);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), opticRed);
      dot.position.set(0.08, 0.19, -0.395);
      group.add(dot);
      box(dark, 0.12, 0.26, 0.13, 0.08, -0.24, -0.42).rotation.x = 0.22;
      box(dark, 0.12, 0.18, 0.11, 0.08, -0.2, -0.5).rotation.x = 0.38;
      box(metal, 0.09, 0.09, 0.14, 0.08, 0.03, -0.98);
      box(dark, 0.075, 0.2, 0.2, 0.08, -0.1, 0.42).rotation.x = -0.12;
    } else if (classId === "phantom") {
      box(metal, 0.045, 0.045, 0.92, 0.08, 0.035, -0.82);
      box(dark, 0.12, 0.18, 0.54, 0.08, -0.02, -0.14);
      box(accent, 0.13, 0.1, 0.15, 0.08, 0.14, -0.16);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.42, 10), dark);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0.08, 0.18, -0.38);
      group.add(scope);
      for (const z of [-0.52, -0.22]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.035, 10), metal);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0.08, 0.18, z);
        group.add(ring);
      }
      box(dark, 0.12, 0.22, 0.16, 0.08, -0.2, 0.16);
      // Fluted barrel rings, muzzle brake, lens glass, turrets, bolt, bipod.
      for (let i = 0; i < 5; i++) {
        const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 10), dark);
        flute.rotation.x = Math.PI / 2;
        flute.position.set(0.08, 0.035, -0.55 - i * 0.16);
        group.add(flute);
      }
      box(metal, 0.11, 0.11, 0.2, 0.08, 0.035, -1.32);
      for (let i = 0; i < 3; i++) box(dark, 0.13, 0.035, 0.05, 0.08, 0.035, -1.24 - i * 0.07);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 12), optic);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0.08, 0.18, -0.6);
      group.add(lens);
      const turretTop = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), metal);
      turretTop.position.set(0.08, 0.27, -0.38);
      group.add(turretTop);
      const turretSide = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 8), metal);
      turretSide.rotation.z = Math.PI / 2;
      turretSide.position.set(0.15, 0.18, -0.38);
      group.add(turretSide);
      box(metal, 0.03, 0.03, 0.12, 0.17, 0.02, -0.12);
      const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), dark);
      boltKnob.position.set(0.19, 0.02, -0.06);
      group.add(boltKnob);
      box(dark, 0.03, 0.3, 0.03, 0.02, -0.22, -0.95).rotation.z = 0.35;
      box(dark, 0.03, 0.3, 0.03, 0.14, -0.22, -0.95).rotation.z = -0.35;
      box(dark, 0.1, 0.16, 0.24, 0.08, -0.06, 0.34);
    } else if (classId === "breacher") {
      // Tactical shotgun: fat barrel, pump tube, heat shield ribs.
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.78, 10), metal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0.08, 0.02, -0.62);
      group.add(barrel);
      box(metal, 0.09, 0.07, 0.34, 0.08, -0.045, -0.52);
      box(accent, 0.13, 0.1, 0.2, 0.08, 0.13, -0.2);
      box(dark, 0.13, 0.3, 0.16, 0.08, -0.22, -0.22);
      box(dark, 0.12, 0.24, 0.15, 0.08, -0.18, 0.14);
      for (let i = 0; i < 3; i++) box(metal, 0.1, 0.02, 0.05, 0.08, 0.085, -0.5 - i * 0.16);
      // Lower shell tube, ribbed pump forend, ghost-ring sight, shell rack.
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.66, 10), dark);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0.08, -0.055, -0.58);
      group.add(tube);
      for (let i = 0; i < 5; i++) {
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.035, 10), accent);
        rib.rotation.x = Math.PI / 2;
        rib.position.set(0.08, -0.055, -0.42 - i * 0.09);
        group.add(rib);
      }
      const ghost = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 14), metal);
      ghost.position.set(0.08, 0.13, -0.18);
      group.add(ghost);
      box(dark, 0.05, 0.12, 0.22, 0.2, -0.08, -0.3);
      for (let i = 0; i < 3; i++) {
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.13, 8), opticRed);
        shell.position.set(0.2, -0.02, -0.36 + i * 0.07);
        group.add(shell);
      }
      for (let i = 0; i < 4; i++) box(dark, 0.035, 0.02, 0.04, 0.08, 0.1, -0.48 - i * 0.13);
    } else if (classId === "marshal") {
      // Heavy revolver: short fat barrel, cylinder, wooden-style grip.
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 10), metal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0.08, 0.04, -0.44);
      group.add(barrel);
      const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 12), dark);
      cylinder.rotation.z = Math.PI / 2;
      cylinder.position.set(0.08, 0.0, -0.24);
      group.add(cylinder);
      box(accent, 0.12, 0.32, 0.13, 0.08, -0.22, -0.1).rotation.x = 0.35;
      box(metal, 0.04, 0.09, 0.05, 0.08, 0.1, -0.6);
      box(dark, 0.11, 0.14, 0.16, 0.08, -0.02, 0.16);
      // Fluted cylinder chambers, vented top rib, hammer, front sight blade.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        box(dark, 0.03, 0.03, 0.17, 0.08 + Math.cos(a) * 0.055, Math.sin(a) * 0.055, -0.24);
      }
      box(metal, 0.035, 0.03, 0.3, 0.08, 0.115, -0.42);
      for (let i = 0; i < 3; i++) box(dark, 0.04, 0.018, 0.045, 0.08, 0.132, -0.34 - i * 0.09);
      box(metal, 0.045, 0.1, 0.05, 0.08, 0.12, -0.08).rotation.x = -0.5;
      box(dark, 0.13, 0.2, 0.11, 0.08, -0.2, -0.02).rotation.x = 0.5;
    } else if (classId === "bastion") {
      // LMG: long barrel, big box magazine, carry handle.
      box(metal, 0.06, 0.06, 0.8, 0.08, 0.03, -0.72);
      box(dark, 0.13, 0.34, 0.3, 0.08, -0.24, -0.34);
      box(accent, 0.14, 0.1, 0.24, 0.08, 0.14, -0.2);
      box(dark, 0.05, 0.05, 0.5, 0.08, 0.2, -0.3);
      box(dark, 0.12, 0.14, 0.2, 0.08, -0.02, 0.18);
      box(metal, 0.14, 0.05, 0.1, 0.08, -0.1, -0.85);
      // Ammo drum with brass belt, cooling jacket, carry handle, bipod.
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 14), dark);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0.08, -0.3, -0.34);
      group.add(drum);
      for (let i = 0; i < 5; i++) box(brass, 0.05, 0.04, 0.06, 0.08, -0.16, -0.5 + i * 0.09);
      const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.5, 12), metal);
      jacket.rotation.x = Math.PI / 2;
      jacket.position.set(0.08, 0.03, -0.66);
      group.add(jacket);
      for (let i = 0; i < 4; i++) box(dark, 0.05, 0.05, 0.06, 0.08 + (i % 2 ? 0.06 : -0.06), 0.03 + (i < 2 ? 0.06 : -0.06), -0.52 - i * 0.11);
      box(metal, 0.04, 0.1, 0.04, 0.04, 0.16, -0.52);
      box(metal, 0.04, 0.1, 0.04, 0.12, 0.16, -0.52);
      box(dark, 0.03, 0.3, 0.03, 0.0, -0.24, -0.92).rotation.z = 0.4;
      box(dark, 0.03, 0.3, 0.03, 0.16, -0.24, -0.92).rotation.z = -0.4;
    } else if (classId === "longshot") {
      // DMR: medium barrel, mid scope, angled grip.
      box(metal, 0.05, 0.05, 0.72, 0.08, 0.03, -0.7);
      box(dark, 0.12, 0.17, 0.5, 0.08, -0.02, -0.16);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 10), dark);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0.08, 0.16, -0.3);
      group.add(scope);
      box(accent, 0.13, 0.09, 0.18, 0.08, 0.12, -0.14);
      box(dark, 0.11, 0.28, 0.14, 0.08, -0.2, -0.2).rotation.x = 0.2;
      box(dark, 0.12, 0.2, 0.16, 0.08, -0.16, 0.16);
      // ACOG optic with lens + center pip, flash hider, skeleton stock.
      const acogLens = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 12), optic);
      acogLens.rotation.x = Math.PI / 2;
      acogLens.position.set(0.08, 0.16, -0.48);
      group.add(acogLens);
      const pip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), opticRed);
      pip.position.set(0.08, 0.16, -0.492);
      group.add(pip);
      const hider = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10), dark);
      hider.rotation.x = Math.PI / 2;
      hider.position.set(0.08, 0.03, -1.08);
      group.add(hider);
      box(dark, 0.05, 0.14, 0.3, 0.04, -0.08, 0.3);
      box(dark, 0.05, 0.14, 0.3, 0.12, -0.08, 0.3);
      box(accent, 0.16, 0.2, 0.05, 0.08, -0.08, 0.44);
      box(dark, 0.17, 0.05, 0.24, 0.08, 0.05, 0.32).rotation.x = 0.18;
    } else {
      box(metal, 0.055, 0.055, 0.45, 0.08, 0.035, -0.64);
      box(accent, 0.22, 0.07, 0.3, 0.08, 0.1, -0.27);
      box(dark, 0.13, 0.27, 0.14, 0.08, -0.2, -0.18);
      box(dark, 0.11, 0.23, 0.13, 0.08, -0.16, 0.12);
      box(metal, 0.035, 0.035, 0.12, 0.08, 0.13, 0.04);
      // Recessed charging slot, extended mag, mini red-dot, suppressor, wire stock.
      box(dark, 0.2, 0.05, 0.12, 0.08, 0.045, -0.3);
      box(dark, 0.11, 0.34, 0.12, 0.08, -0.26, -0.3).rotation.x = 0.28;
      box(dark, 0.1, 0.09, 0.12, 0.08, 0.15, -0.26);
      const rdot = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), opticRed);
      rdot.position.set(0.08, 0.155, -0.32);
      group.add(rdot);
      const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 10), dark);
      suppressor.rotation.x = Math.PI / 2;
      suppressor.position.set(0.08, 0.035, -0.95);
      group.add(suppressor);
      box(accent, 0.025, 0.025, 0.34, 0.03, -0.1, 0.3);
      box(accent, 0.025, 0.025, 0.34, 0.13, -0.1, 0.3);
      box(dark, 0.14, 0.16, 0.04, 0.08, -0.1, 0.46);
      box(optic, 0.02, 0.03, 0.3, 0.195, 0.0, -0.2);
    }
    return group;
  }

  private makeViewMaterial(color: string, roughness: number, metalness: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.viewModelMaterials.push(material);
    return material;
  }

  private createAvatar(player: PublicPlayer): Avatar {
    const group = new THREE.Group();
    const palette = PALETTES[player.classId];
    const jacketTexture = this.getAvatarTexture(`jacket-${player.classId}-${player.bot}`, () => makeJacketTexture(player.classId, player.bot));
    const faceTextureMap = this.getAvatarTexture(`face-${player.classId}-${player.bot}`, () => makeFaceTexture(player.classId, player.bot));
    const jacket = new THREE.MeshStandardMaterial({ map: jacketTexture, color: "#ffffff", roughness: 0.82 });
    const pants = new THREE.MeshStandardMaterial({ color: player.bot ? "#343b36" : "#353e43", roughness: 0.88 });
    const skin = new THREE.MeshStandardMaterial({ color: player.bot ? "#b59b7d" : palette.skin, roughness: 0.85 });
    const face = new THREE.MeshStandardMaterial({ map: faceTextureMap, color: "#ffffff", roughness: 0.9 });
    const accent = new THREE.MeshStandardMaterial({
      color: player.team === "red" ? "#e0483c" : player.team === "blue" ? "#3c8de0" : palette.accent, roughness: 0.72,
    });
    const dark = new THREE.MeshStandardMaterial({ color: "#232d2d", roughness: 0.56, metalness: 0.15 });
    const metal = new THREE.MeshStandardMaterial({ color: SKIN_PALETTES[player.skinId].body, roughness: 0.34, metalness: SKIN_PALETTES[player.skinId].metalness });
    const materials: THREE.Material[] = [jacket, pants, skin, face, accent, dark, metal];
    const standardMaterials = [jacket, pants, skin, face, accent, dark, metal];
    const addBox = (
      parent: THREE.Object3D, material: THREE.Material, size: [number, number, number],
      position: [number, number, number],
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(...position);
      parent.add(mesh);
      return mesh;
    };

    const shadowMaterial = new THREE.MeshBasicMaterial({ color: "#423a2c", transparent: true, opacity: 0.22, depthWrite: false });
    materials.push(shadowMaterial);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.48, 20), shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.014;
    group.add(shadow);

    const torso = addBox(group, jacket, [0.68, 0.78, 0.43], [0, 1.08, 0]);
    addBox(group, accent, [0.52, 0.12, 0.47], [0, 1.43, 0]);
    addBox(group, dark, [0.2, 0.34, 0.035], [0, 1.08, -0.231]);
    addBox(group, accent, [0.14, 0.17, 0.04], [-0.18, 1.21, -0.24]);
    addBox(group, accent, [0.14, 0.17, 0.04], [0.18, 1.21, -0.24]);
    addBox(group, skin, [0.2, 0.13, 0.2], [0, 1.47, 0]);

    const headGroup = new THREE.Group();
    headGroup.position.y = STAND_HEIGHT - HEAD_HEIGHT / 2;
    group.add(headGroup);
    addBox(headGroup, skin, [HEAD_WIDTH, HEAD_HEIGHT, HEAD_WIDTH], [0, 0, 0]);
    const faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.34), face);
    faceMesh.position.set(0, -0.012, -HEAD_WIDTH / 2 - 0.003);
    headGroup.add(faceMesh);
    const cap = addBox(headGroup, accent, [0.55, 0.095, 0.55], [0, 0.17, 0]);
    cap.rotation.x = -0.035;
    addBox(headGroup, dark, [0.42, 0.065, 0.13], [0, 0.09, -0.23]);
    // Tactical backpack with live HP LED indicator
    addBox(group, dark, [0.4, 0.44, 0.18], [0, 1.12, 0.29]);
    const hpLedMaterial = new THREE.MeshBasicMaterial({ color: "#4ade80" });
    materials.push(hpLedMaterial);
    const hpLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.04), hpLedMaterial);
    hpLed.position.set(0, 1.24, 0.39);
    group.add(hpLed);

    const makeArm = (side: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.41, 1.27, 0.01);
      addBox(pivot, jacket, [0.23, 0.43, 0.25], [0, -0.2, 0]);
      addBox(pivot, accent, [0.235, 0.09, 0.26], [0, -0.07, 0]);
      const forearm = new THREE.Group();
      forearm.position.set(0, -0.38, -0.025);
      pivot.add(forearm);
      addBox(forearm, jacket, [0.2, 0.3, 0.22], [0, -0.13, -0.015]);
      addBox(forearm, skin, [0.16, 0.16, 0.19], [0, -0.31, -0.075]);
      return pivot;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    group.add(leftArm, rightArm);

    const makeLeg = (side: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.18, 0.7, 0);
      addBox(pivot, pants, [0.29, 0.41, 0.34], [0, -0.2, 0]);
      const shin = new THREE.Group();
      shin.position.y = -0.38;
      pivot.add(shin);
      addBox(shin, pants, [0.26, 0.34, 0.3], [0, -0.16, 0]);
      addBox(shin, dark, [0.3, 0.13, 0.42], [0, -0.33, -0.035]);
      return pivot;
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);
    group.add(leftLeg, rightLeg);

    const weaponGroup = new THREE.Group();
    weaponGroup.position.set(0, 1.06, -0.35);
    group.add(weaponGroup);
    addBox(weaponGroup, dark, [0.16, 0.15, player.classId === "phantom" ? 0.74 : player.classId === "strider" ? 0.4 : 0.54], [0, 0, -0.1]);
    addBox(weaponGroup, metal, [0.045, 0.045, player.classId === "phantom" ? 0.72 : 0.42], [0, 0.035, player.classId === "phantom" ? -0.67 : -0.5]);
    addBox(weaponGroup, accent, [0.12, 0.09, 0.18], [0, 0.1, -0.12]);
    if (player.classId === "phantom") {
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.31, 8), dark);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.15, -0.35);
      weaponGroup.add(scope);
      materials.push(dark);
      const stock = addBox(weaponGroup, accent, [0.13, 0.13, 0.28], [0, -0.05, 0.25]);
      void stock;
    } else if (player.classId === "strider") {
      addBox(weaponGroup, dark, [0.1, 0.28, 0.11], [0, -0.18, -0.1]);
      addBox(weaponGroup, accent, [0.21, 0.045, 0.23], [0, 0.11, -0.25]);
    } else {
      addBox(weaponGroup, dark, [0.11, 0.25, 0.13], [0, -0.16, -0.08]);
      addBox(weaponGroup, dark, [0.12, 0.13, 0.2], [0, 0, 0.21]);
    }
    const knifeGroup = new THREE.Group();
    knifeGroup.position.set(0.02, 1.06, -0.35);
    group.add(knifeGroup);
    const knifeHandle = addBox(knifeGroup, dark, [0.1, 0.27, 0.1], [0, -0.15, 0.04]);
    knifeHandle.rotation.x = -0.08;
    addBox(knifeGroup, metal, [0.21, 0.045, 0.09], [0, -0.005, 0.04]);
    const knifeShape = new THREE.Shape();
    knifeShape.moveTo(-0.055, 0);
    knifeShape.lineTo(0.055, 0.02);
    knifeShape.quadraticCurveTo(0.09, 0.24, 0.01, 0.55);
    knifeShape.quadraticCurveTo(-0.005, 0.36, -0.04, 0.18);
    knifeShape.closePath();
    const knifeBlade = new THREE.Mesh(new THREE.ExtrudeGeometry(knifeShape, {
      depth: 0.025, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.008, bevelThickness: 0.008,
    }), metal);
    knifeBlade.rotation.x = -Math.PI / 2;
    knifeGroup.add(knifeBlade);
    const knifeEdgeMaterial = new THREE.LineBasicMaterial({ color: "#e5ffff" });
    materials.push(knifeEdgeMaterial);
    const knifeEdge = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.04, 0.02, 0.014),
        new THREE.Vector3(-0.02, 0.19, 0.014),
        new THREE.Vector3(0.025, 0.37, 0.014),
        new THREE.Vector3(0.012, 0.52, 0.014),
      ]),
      knifeEdgeMaterial,
    );
    knifeEdge.rotation.x = -Math.PI / 2;
    knifeGroup.add(knifeEdge);
    const muzzleMaterial = new THREE.MeshBasicMaterial({
      color: "#fff0a1", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    materials.push(muzzleMaterial);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.2), muzzleMaterial);
    muzzle.position.set(0, 0.035, player.classId === "phantom" ? -1.08 : player.classId === "strider" ? -0.83 : -0.93);
    weaponGroup.add(muzzle);

    const outlineMaterial = new THREE.LineBasicMaterial({ color: "#5cf5ed", transparent: true, opacity: 0, depthWrite: false });
    materials.push(outlineMaterial);
    const shield = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 1.94, 0.9)), outlineMaterial);
    shield.position.y = 0.94;
    shield.visible = false;
    group.add(shield);

    const nameMap = nameTexture(player.name, player.team);
    const nameplateMaterial = new THREE.SpriteMaterial({ map: nameMap, transparent: true, depthWrite: false });
    materials.push(nameplateMaterial);
    const nameplate = new THREE.Sprite(nameplateMaterial);
    nameplate.position.y = 2.04;
    nameplate.scale.set(1.9, 0.48, 1);
    group.add(nameplate);

    const health = makeHealthTexture();
    updateHealthTexture(health.context, health.canvas, player.health / player.maxHealth);
    health.texture.needsUpdate = true;
    const healthMaterial = new THREE.SpriteMaterial({ map: health.texture, transparent: true, depthWrite: false });
    materials.push(healthMaterial);
    const healthBar = new THREE.Sprite(healthMaterial);
    healthBar.position.y = 1.79;
    healthBar.scale.set(1.05, 0.1, 1);
    healthBar.visible = player.health < player.maxHealth;
    group.add(healthBar);

    const speakingHaloMaterial = new THREE.MeshBasicMaterial({
      color: "#4ade80", transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
    });
    materials.push(speakingHaloMaterial);
    const speakingHalo = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.38, 16), speakingHaloMaterial);
    speakingHalo.rotation.x = -Math.PI / 2;
    speakingHalo.position.y = 2.3;
    speakingHalo.visible = false;
    group.add(speakingHalo);

    group.position.set(player.position.x, player.position.y, player.position.z);
    group.rotation.y = player.yaw;
    const uniqueMaterials = [...new Set(materials)];
    return {
      group,
      target: new THREE.Vector3(player.position.x, player.position.y, player.position.z),
      history: [],
      torso, headGroup, leftLeg, rightLeg, leftArm, rightArm, weaponGroup, knifeGroup,
      nameplate, healthBar, healthTexture: health.texture, speakingHalo, speakingHaloMaterial, hpLedMaterial, shadow, shield,
      shieldMaterial: outlineMaterial, muzzle, muzzleMaterial, knifeSlashUntil: 0,
      weaponSlot: player.weaponSlot, weaponChangedAt: performance.now(),
      materials: uniqueMaterials, standardMaterials,
      skinMetal: metal, skinAccent: accent, skinId: player.skinId, team: player.team,
      health: player.health, drawnHealth: Math.ceil(player.health), flashUntil: 0, muzzleUntil: 0,
      crouchBlend: player.crouching ? 1 : 0, deathStartedAt: player.alive ? 0 : performance.now(),
      wasAlive: player.alive, shieldFlashUntil: 0,
    };
  }

  private addTracerSegment(from: THREE.Vector3, to: THREE.Vector3, color: string, lifetime: number): void {
    let tracer = this.tracerPool.pop();
    if (!tracer) {
      tracer = this.tracers.shift();
      if (!tracer) return;
    }
    const difference = this.scratchVecA.copy(to).sub(from);
    const length = Math.max(0.01, difference.length());
    const direction = difference.normalize();
    tracer.group.visible = true;
    tracer.group.position.copy(from).add(to).multiplyScalar(0.5);
    this.scratchQuat.setFromUnitVectors(this.upAxis, direction);
    tracer.group.quaternion.copy(this.scratchQuat);
    tracer.group.children[0]!.scale.y = length;
    tracer.group.children[1]!.scale.y = length * 0.97;
    tracer.materials[0]!.color.set(color);
    tracer.materials[1]!.color.set(color);
    tracer.materials[0]!.opacity = 0.18;
    tracer.materials[1]!.opacity = 0.9;
    tracer.expiresAt = performance.now() + lifetime;
    tracer.duration = lifetime;
    this.tracers.push(tracer);
  }

  private addImpactSpark(position: THREE.Vector3, direction: Vec3): void {
    const block = this.nearestSurface(position);
    const color = block?.material === "crate" ? "#b78551"
      : block?.material === "wall" ? "#c1a77c"
        : block?.material === "platform" ? "#c8b995" : "#a99272";
    for (let index = 0; index < 6; index++) {
      const chip = this.takeChip(position, color);
      if (!chip) continue;
      chip.velocity.set(
        direction.x * 1.4 + (Math.random() - 0.5) * 4,
        direction.y * 1.4 + 1 + Math.random() * 3,
        direction.z * 1.4 + (Math.random() - 0.5) * 4,
      );
      chip.expiresAt = performance.now() + 560 + Math.random() * 240;
    }
  }

  private spawnVoxelBurst(position: THREE.Vector3, color: string, count: number): void {
    const scaled = Math.max(1, Math.round(count * this.particleScale));
    for (let index = 0; index < scaled; index++) {
      const chip = this.takeChip(position, color);
      if (!chip) continue;
      const direction = this.scratchVecB.set(
        Math.random() - 0.5,
        Math.random() * 0.9 + 0.15,
        Math.random() - 0.5,
      ).normalize();
      chip.velocity.copy(direction).multiplyScalar(2 + Math.random() * 4);
      chip.expiresAt = performance.now() + 720 + Math.random() * 300;
    }
  }

  private takeChip(position: THREE.Vector3, color: string): VoxelParticle | null {
    let chip = this.chipPool.pop();
    if (!chip) {
      chip = this.activeChips.shift();
      if (!chip) return null;
      chip.mesh.visible = false;
    }
    chip.mesh.position.copy(position);
    chip.mesh.scale.setScalar(0.045 + Math.random() * 0.055);
    chip.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    chip.mesh.visible = true;
    chip.bounces = 0;
    chip.expiresAt = performance.now() + 700;
    const material = chip.mesh.material as THREE.MeshBasicMaterial;
    material.color.set(color);
    material.opacity = 0.95;
    this.activeChips.push(chip);
    return chip;
  }

  private nearestSurface(position: THREE.Vector3): MapDefinition["blocks"][number] | undefined {
    let nearest: MapDefinition["blocks"][number] | undefined;
    let distance = Infinity;
    for (const block of this.mapDef.blocks) {
      const dx = Math.max(block.min.x - position.x, 0, position.x - block.max.x);
      const dy = Math.max(block.min.y - position.y, 0, position.y - block.max.y);
      const dz = Math.max(block.min.z - position.z, 0, position.z - block.max.z);
      const candidate = dx * dx + dy * dy + dz * dz;
      if (candidate < distance) {
        nearest = block;
        distance = candidate;
      }
    }
    return nearest;
  }

  private addImpactDecal(position: THREE.Vector3, direction: Vec3): void {
    let decal = this.decalPool.pop();
    if (!decal) decal = this.activeDecals.shift();
    if (!decal || ![direction.x, direction.y, direction.z].every(Number.isFinite)
      || Math.hypot(direction.x, direction.y, direction.z) < 1e-6) return;
    const normal = this.scratchVecB.set(-direction.x, -direction.y, -direction.z).normalize();
    decal.mesh.position.copy(position).addScaledVector(normal, 0.015);
    this.scratchQuat.setFromUnitVectors(this.zAxis, normal);
    decal.mesh.quaternion.copy(this.scratchQuat);
    decal.mesh.visible = true;
    decal.material.opacity = 0.7;
    decal.expiresAt = performance.now() + 8_000;
    this.activeDecals.push(decal);
  }

  private createEffectPools(): void {
    for (let index = 0; index < 28; index++) {
      const group = new THREE.Group();
      const glowMaterial = new THREE.MeshBasicMaterial({
        color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const coreMaterial = new THREE.MeshBasicMaterial({
        color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      group.add(
        new THREE.Mesh(this.tracerGlowGeometry, glowMaterial),
        new THREE.Mesh(this.tracerCoreGeometry, coreMaterial),
      );
      group.visible = false;
      this.scene.add(group);
      this.tracerPool.push({
        group,
        materials: [glowMaterial, coreMaterial],
        expiresAt: 0,
        duration: 0,
      });
    }
    const chipGeometry = new THREE.BoxGeometry(1, 1, 1);
    for (let index = 0; index < 72; index++) {
      const material = new THREE.MeshBasicMaterial({
        color: "#b8a37e", transparent: true, opacity: 0, depthWrite: false,
      });
      const mesh = new THREE.Mesh(chipGeometry, material);
      mesh.visible = false;
      this.scene.add(mesh);
      this.chipPool.push({ mesh, velocity: new THREE.Vector3(), expiresAt: 0, bounces: 0 });
    }
    for (let index = 0; index < 32; index++) {
      const material = new THREE.MeshBasicMaterial({
        color: "#29241e", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), material);
      mesh.visible = false;
      this.scene.add(mesh);
      this.decalPool.push({ mesh, material, expiresAt: 0 });
    }
    const shellGeometry = new THREE.BoxGeometry(0.045, 0.035, 0.09);
    const shellMaterial = new THREE.MeshStandardMaterial({
      color: "#c99a4b", metalness: 0.75, roughness: 0.28,
    });
    for (let index = 0; index < 12; index++) {
      const mesh = new THREE.Mesh(shellGeometry, shellMaterial);
      mesh.visible = false;
      this.camera.add(mesh);
      this.shellCasings.push({ mesh, velocity: new THREE.Vector3(), expiresAt: 0 });
    }
  }

  private ejectShell(): void {
    const shell = this.shellCasings.find((casing) => !casing.mesh.visible);
    if (!shell) return;
    shell.mesh.visible = true;
    shell.mesh.position.set(0.47, -0.28, -0.48);
    shell.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    shell.velocity.set(1.5 + Math.random() * 1.3, 1.2 + Math.random() * 1.2, Math.random() * 0.8);
    shell.expiresAt = performance.now() + 900;
  }

  private getAvatarTexture(key: string, create: () => THREE.CanvasTexture): THREE.CanvasTexture {
    let texture = this.avatarTextures.get(key);
    if (!texture) {
      texture = create();
      this.avatarTextures.set(key, texture);
    }
    return texture;
  }

  private getStandardMaterial(key: string, color: string, roughness: number): THREE.MeshStandardMaterial {
    let material = this.materials.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness });
      this.materials.set(key, material);
    }
    return material as THREE.MeshStandardMaterial;
  }

  private getBasicMaterial(key: string, color: string, opacity: number, map?: THREE.Texture): THREE.MeshBasicMaterial {
    let material = this.materials.get(key);
    if (!material) {
      material = new THREE.MeshBasicMaterial({
        color, ...(map ? { map } : {}), transparent: opacity < 1, opacity, depthWrite: opacity >= 1,
      });
      this.materials.set(key, material);
    }
    return material as THREE.MeshBasicMaterial;
  }

  private groundHeightAt(x: number, z: number, feetY: number): number {
    let highest = 0;
    for (const block of this.mapDef.blocks) {
      if (block.material === "floor" || block.material === "wall") continue;
      if (block.max.y > feetY + 0.12) continue;
      if (x >= block.min.x - 0.35 && x <= block.max.x + 0.35
        && z >= block.min.z - 0.35 && z <= block.max.z + 0.35) highest = Math.max(highest, block.max.y);
    }
    return highest;
  }

  private findAvatarPlayer(id: string): PublicPlayer | undefined {
    return this.latestPlayers.find((player) => player.id === id);
  }

  private interpolatePlayer(player: PublicPlayer, history: RemoteRenderFrame[], time: number): PublicPlayer {
    if (history.length < 2 || !Number.isFinite(time)) {
      const latest = history[history.length - 1];
      return latest ? { ...player, ...latest } : player;
    }
    let before = history[0]!;
    for (const after of history) {
      if (after.time >= time) {
        if (after === before || after.time <= before.time) return { ...player, ...after };
        const amount = clampNumber((time - before.time) / (after.time - before.time), 0, 1);
        return {
          ...player,
          position: interpolateVec3(before.position, after.position, amount),
          velocity: interpolateVec3(before.velocity, after.velocity, amount),
          yaw: before.yaw + wrapAngle(after.yaw - before.yaw) * amount,
          pitch: before.pitch + (after.pitch - before.pitch) * amount,
          crouching: amount < 0.5 ? before.crouching : after.crouching,
          isSliding: amount < 0.5 ? before.isSliding : after.isSliding,
          onGround: amount < 0.5 ? before.onGround : after.onGround,
          alive: amount < 0.5 ? before.alive : after.alive,
        };
      }
      before = after;
    }
    return { ...player, ...history[history.length - 1]! };
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function interpolateVec3(from: Vec3, to: Vec3, amount: number): Vec3 {
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
    z: from.z + (to.z - from.z) * amount,
  };
}

function wrapAngle(angle: number): number {
  return ((angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
}
