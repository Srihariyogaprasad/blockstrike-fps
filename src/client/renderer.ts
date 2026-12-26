import * as THREE from "three";
import { ARENA_BLOCKS } from "../shared/map";
import { CROUCH_EYE_Y, HEAD_HEIGHT, HEAD_WIDTH, STAND_EYE_Y, STAND_HEIGHT, type ClassId, type PublicPlayer, type Vec3 } from "../shared/types";
import { rayAabb } from "../shared/physics";
import { WEAPONS } from "../shared/weapons";

interface Avatar {
  group: THREE.Group;
  target: THREE.Vector3;
  torso: THREE.Mesh;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponGroup: THREE.Group;
  nameplate: THREE.Sprite;
  healthBar: THREE.Sprite;
  healthTexture: THREE.CanvasTexture;
  shadow: THREE.Mesh;
  shield: THREE.LineSegments;
  shieldMaterial: THREE.LineBasicMaterial;
  muzzle: THREE.Mesh;
  muzzleMaterial: THREE.MeshBasicMaterial;
  materials: THREE.Material[];
  standardMaterials: THREE.MeshStandardMaterial[];
  health: number;
  drawnHealth: number;
  flashUntil: number;
  muzzleUntil: number;
  crouchBlend: number;
  deathStartedAt: number;
  wasAlive: boolean;
}

interface Tracer {
  line: THREE.Line;
  expiresAt: number;
}

interface ImpactSpark {
  points: THREE.Points;
  velocities: THREE.Vector3[];
  expiresAt: number;
}

const PALETTES: Record<ClassId, { cloth: string; accent: string; skin: string }> = {
  triggerman: { cloth: "#41634e", accent: "#e0a84d", skin: "#d1a17b" },
  hunter: { cloth: "#48576d", accent: "#df775a", skin: "#e2bd93" },
  runner: { cloth: "#744f3e", accent: "#67c6c0", skin: "#c99370" },
};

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
  if (!context) throw new Error("Canvas 2D is unavailable.");
  paint(context);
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
    context.fillStyle = classId === "hunter" ? "#e8d99d" : "#d8e8dc";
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

function nameTexture(name: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable.");
  context.fillStyle = "rgba(19, 28, 25, .82)";
  context.fillRect(16, 19, 480, 88);
  context.fillStyle = "#d4b66f";
  context.fillRect(25, 28, 5, 70);
  context.font = "bold 42px Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#f5f1df";
  context.fillText(name, 264, 65, 438);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  return texture;
}

function makeHealthTexture(): { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 24;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable.");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  return { texture, canvas, context };
}

function updateHealthTexture(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement, ratio: number): void {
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
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) object.geometry.dispose();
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
  private readonly sparks: ImpactSpark[] = [];
  private readonly viewModel = new THREE.Group();
  private readonly viewModels = new Map<ClassId, THREE.Group>();
  private readonly viewModelMaterials: THREE.Material[] = [];
  private readonly flash: THREE.Mesh;
  private readonly flashLight: THREE.PointLight;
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
  private readonly resizeObserver: ResizeObserver;
  private readonly damageShakeDirection = new THREE.Vector3();
  private latestPlayers: PublicPlayer[] = [];
  private flashUntil = 0;
  private damageShakeUntil = 0;
  private recoil = 0;
  private targetFov = 75;
  private disposed = false;

  constructor(private readonly container: HTMLElement, mobileMode = false) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileMode ? 1.5 : 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.className = "game-canvas";
    this.renderer.domElement.setAttribute("aria-label", "BLOCKSTRIKE arena");
    container.append(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 180);
    this.camera.rotation.order = "YXZ";
    this.scene.background = this.skyTexture;
    this.scene.fog = new THREE.Fog("#c4d0c9", 88, 180);
    this.scene.add(new THREE.HemisphereLight("#d9f2ff", "#82785f", 2.5));
    const sun = new THREE.DirectionalLight("#fff0cb", 3.0);
    sun.position.set(-22, 38, 17);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight("#c1e0ed", 1.15);
    fill.position.set(24, 18, -28);
    this.scene.add(fill);
    this.createMap();
    this.createArenaDecorations();
    this.createViewModel();

    const flashMaterial = new THREE.MeshBasicMaterial({
      color: "#fff2ac", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.flash = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.32), flashMaterial);
    this.flash.position.set(0.37, -0.27, -1.32);
    this.camera.add(this.flash);
    this.flashLight = new THREE.PointLight("#ffc46a", 0, 7, 2);
    this.flashLight.position.set(0.35, -0.25, -1.1);
    this.camera.add(this.flashLight);
    this.scene.add(this.camera);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setPlayers(players: PublicPlayer[], localId: string | null): void {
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
      avatar.healthBar.visible = player.health < player.maxHealth || now < avatar.flashUntil + 2_400;
      avatar.shield.visible = player.spawnShield;
      avatar.shieldMaterial.opacity = player.spawnShield ? 0.82 : 0;
      if (!player.alive && avatar.wasAlive) avatar.deathStartedAt = now;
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
  ): void {
    if (this.disposed) return;
    const frame = Math.min(delta, 0.05);
    if (locked && localPlayer?.alive) {
      const position = predictedPosition ?? localPlayer.position;
      this.camera.position.set(
        position.x,
        position.y + (localPlayer.crouching ? CROUCH_EYE_Y : STAND_EYE_Y),
        position.z,
      );
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.y = yaw;
      this.camera.rotation.x = pitch;
      const speed = Math.hypot(localPlayer.velocity.x, localPlayer.velocity.z);
      this.targetFov = ads ? WEAPONS[localPlayer.classId].adsFov : 75 + Math.min(speed * 0.28, 6);
    } else {
      const time = now * 0.00008;
      this.camera.position.set(Math.sin(time) * 24, 15.5 + Math.sin(time * 2) * 1, Math.cos(time) * 24);
      this.camera.lookAt(0, 1, 0);
      this.targetFov = 75;
    }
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
      this.updateAvatar(avatar, player, now, frame);
    }
    for (const cloud of this.clouds) {
      cloud.position.x += frame * 0.55;
      if (cloud.position.x > 40) cloud.position.x = -40;
      cloud.position.z += Math.sin(now * 0.00016 + cloud.position.y) * frame * 0.12;
    }
    for (const banner of this.banners) {
      banner.pivot.rotation.z = Math.sin(now * 0.0011 + banner.phase) * 0.075;
    }
    this.updateViewModel(now, frame, localPlayer, locked, ads, yaw);
    const flashMaterial = this.flash.material as THREE.MeshBasicMaterial;
    const flashStrength = this.flashUntil > now ? Math.min(1, (this.flashUntil - now) / 55) : 0;
    flashMaterial.opacity = flashStrength * 0.95;
    this.flashLight.intensity = flashStrength * 5;
    this.updateEffects(now, frame);
    this.renderer.render(this.scene, this.camera);
  }

  noteShot(classId: ClassId): void {
    this.recoil = Math.min(0.22, this.recoil + WEAPONS[classId].recoil);
    this.flashUntil = performance.now() + 55;
  }

  noteDamage(source: Vec3): void {
    const dx = source.x - this.camera.position.x;
    const dz = source.z - this.camera.position.z;
    this.damageShakeDirection.set(Math.sign(dx * Math.cos(this.camera.rotation.y) - dz * Math.sin(this.camera.rotation.y)), 0, 0);
    this.damageShakeUntil = performance.now() + 240;
  }

  addTracer(origin: Vec3, direction: Vec3): void {
    const from = new THREE.Vector3(origin.x, origin.y, origin.z);
    const wallDistance = ARENA_BLOCKS.reduce((nearest, box) => {
      const distance = rayAabb(origin, direction, box);
      return distance === null ? nearest : Math.min(nearest, distance);
    }, Number.POSITIVE_INFINITY);
    const length = Math.min(32, wallDistance);
    const to = from.clone().add(new THREE.Vector3(direction.x, direction.y, direction.z).multiplyScalar(length));
    this.addTracerSegment(from, to, "#fff0c4", 70);
    if (Number.isFinite(wallDistance) && wallDistance <= 32) this.addImpactSpark(to, direction);
  }

  addShotEvent(shooterId: string, origin: Vec3, end: Vec3, hit: boolean, wallHit: boolean): void {
    if (![origin.x, origin.y, origin.z, end.x, end.y, end.z].every(Number.isFinite)) return;
    this.addTracerSegment(
      new THREE.Vector3(origin.x, origin.y, origin.z),
      new THREE.Vector3(end.x, end.y, end.z),
      "#ffe7b0",
      95,
    );
    const avatar = this.avatars.get(shooterId);
    if (avatar) avatar.muzzleUntil = performance.now() + 70;
    if (!hit && wallHit) {
      const direction = new THREE.Vector3(end.x - origin.x, end.y - origin.y, end.z - origin.z).normalize();
      this.addImpactSpark(new THREE.Vector3(end.x, end.y, end.z), direction);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.resizeObserver.disconnect();
    for (const avatar of this.avatars.values()) {
      this.scene.remove(avatar.group);
      disposeAvatar(avatar);
    }
    this.avatars.clear();
    this.latestPlayers = [];
    for (const root of this.worldRoots) {
      root.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) object.geometry.dispose();
      });
    }
    this.worldRoots.length = 0;
    this.viewModel.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    this.viewModelMaterials.forEach((material) => material.dispose());
    this.flash.geometry.dispose();
    (this.flash.material as THREE.Material).dispose();
    this.flashLight.dispose();
    this.materials.forEach((material) => material.dispose());
    this.floorTexture.dispose();
    this.wallTexture.dispose();
    this.crateTexture.dispose();
    this.platformTexture.dispose();
    this.hazardTexture.dispose();
    this.skyTexture.dispose();
    this.avatarTextures.forEach((texture) => texture.dispose());
    for (const tracer of this.tracers) {
      tracer.line.geometry.dispose();
      (tracer.line.material as THREE.Material).dispose();
    }
    for (const spark of this.sparks) {
      spark.points.geometry.dispose();
      (spark.points.material as THREE.Material).dispose();
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private updateAvatar(avatar: Avatar, player: PublicPlayer, now: number, frame: number): void {
    const amount = 1 - Math.exp(-frame * 15);
    avatar.group.position.lerp(avatar.target, amount);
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
    avatar.weaponGroup.position.y = 1.06 - 0.38 * crouch;
    avatar.weaponGroup.rotation.x = player.pitch;

    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const gait = Math.sin(now * 0.009 * Math.min(1.4, speed / 4));
    const gaitBlend = Math.min(1, speed / 3.2) * (1 - crouch * 0.55);
    avatar.leftLeg.rotation.x = gait * 0.62 * gaitBlend + (player.onGround ? 0 : -0.42);
    avatar.rightLeg.rotation.x = -gait * 0.62 * gaitBlend + (player.onGround ? 0 : -0.42);
    avatar.leftArm.rotation.x = -0.14 + gait * 0.1 * gaitBlend + player.pitch * 0.55;
    avatar.rightArm.rotation.x = -0.16 - gait * 0.1 * gaitBlend + player.pitch * 0.55;
    avatar.nameplate.position.y = (player.crouching ? 1.58 : 2.04) + (player.isSliding ? -0.08 : 0);
    avatar.healthBar.position.y = avatar.nameplate.position.y - 0.25;
    avatar.shield.position.y = 0.94 - 0.3 * crouch;
    avatar.shield.scale.y = 1 - 0.34 * crouch;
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
    this.viewModel.visible = locked && Boolean(player?.alive) && !ads;
    if (!player) return;
    for (const [classId, model] of this.viewModels) model.visible = classId === player.classId;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const strafe = player.velocity.x * Math.cos(yaw) - player.velocity.z * Math.sin(yaw);
    const reloadDip = player.reloading ? 1 : 0;
    this.viewModel.position.x = 0.18 + Math.sin(now * 0.009) * Math.min(speed / 60, 0.045);
    this.viewModel.position.y = -0.17 + Math.abs(Math.sin(now * 0.012)) * Math.min(speed / 120, 0.026) - reloadDip * 0.12;
    this.viewModel.position.z = -0.55 + this.recoil * 0.9 + reloadDip * 0.08;
    this.recoil += (0 - this.recoil) * Math.min(1, frame * 10);
    this.viewModel.rotation.x = -this.recoil + reloadDip * 0.2;
    this.viewModel.rotation.z = clampNumber(-strafe * 0.012 + reloadDip * 0.3, -0.38, 0.38);
  }

  private updateEffects(now: number, frame: number): void {
    for (let index = this.tracers.length - 1; index >= 0; index--) {
      const tracer = this.tracers[index]!;
      if (now < tracer.expiresAt) continue;
      this.scene.remove(tracer.line);
      tracer.line.geometry.dispose();
      (tracer.line.material as THREE.Material).dispose();
      this.tracers.splice(index, 1);
    }
    for (let index = this.sparks.length - 1; index >= 0; index--) {
      const spark = this.sparks[index]!;
      if (now >= spark.expiresAt) {
        this.scene.remove(spark.points);
        spark.points.geometry.dispose();
        (spark.points.material as THREE.Material).dispose();
        this.sparks.splice(index, 1);
        continue;
      }
      const positions = spark.points.geometry.getAttribute("position");
      spark.velocities.forEach((velocity, particleIndex) => {
        const position = new THREE.Vector3().fromBufferAttribute(positions, particleIndex);
        position.addScaledVector(velocity, frame);
        velocity.y -= 3.2 * frame;
        positions.setXYZ(particleIndex, position.x, position.y, position.z);
      });
      positions.needsUpdate = true;
      (spark.points.material as THREE.PointsMaterial).opacity = Math.max(0, (spark.expiresAt - now) / 240);
    }
  }

  private createMap(): void {
    const textureByType: Record<string, THREE.CanvasTexture> = {
      floor: this.floorTexture,
      wall: this.wallTexture,
      cover: this.wallTexture,
      crate: this.crateTexture,
      platform: this.platformTexture,
    };
    const colors: Record<string, string> = {
      floor: "#fff8e4", wall: "#fff8e8", cover: "#e1d8c5", crate: "#fff0d7", platform: "#fff5db",
    };
    for (const block of ARENA_BLOCKS) {
      const materialKey = `map:${block.material}`;
      let material = this.materials.get(materialKey);
      if (!material) {
        material = new THREE.MeshStandardMaterial({
          map: textureByType[block.material]!,
          color: colors[block.material]!,
          roughness: 0.92,
          metalness: 0.015,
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
  }

  private addWallTrim(): void {
    const trimMaterial = this.getStandardMaterial("wall-trim", "#e5d09d", 0.76);
    const bandMaterial = this.getStandardMaterial("wall-band", "#887858", 0.82);
    const walls = [
      { x: -30.985, z: 0, sx: 0.035, sz: 61.8 },
      { x: 30.985, z: 0, sx: 0.035, sz: 61.8 },
      { x: 0, z: -30.985, sx: 61.8, sz: 0.035 },
      { x: 0, z: 30.985, sx: 61.8, sz: 0.035 },
    ];
    for (const wall of walls) {
      for (const y of [0.27, 11.78]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(wall.sx, 0.24, wall.sz), trimMaterial);
        trim.position.set(wall.x, y, wall.z);
        this.scene.add(trim);
        this.worldRoots.push(trim);
      }
      const band = new THREE.Mesh(new THREE.BoxGeometry(wall.sx, 0.045, wall.sz), bandMaterial);
      band.position.set(wall.x, 0.1, wall.z);
      this.scene.add(band);
      this.worldRoots.push(band);
    }
  }

  private addMapDecals(): void {
    const floorPaint = this.getBasicMaterial("lane-paint", "#e4bf68", 0.42);
    for (const x of [-24, -8, 8, 24]) {
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 43), floorPaint);
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(x, 0.006, 0);
      this.scene.add(lane);
      this.worldRoots.push(lane);
    }
    const hazardMaterial = this.getBasicMaterial("hazard-paint", "#ffffff", 1, this.hazardTexture);
    for (const z of [-6.87, 6.87]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(13.72, 0.2), hazardMaterial);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 2.008, z);
      this.scene.add(stripe);
      this.worldRoots.push(stripe);
    }
    for (const x of [-6.87, 6.87]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 13.72), hazardMaterial);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(x, 2.008, 0);
      this.scene.add(stripe);
      this.worldRoots.push(stripe);
    }
  }

  private createArenaDecorations(): void {
    this.createSun();
    this.createClouds();
    this.createBanners();
  }

  private createSun(): void {
    const sunMaterial = this.getBasicMaterial("sun-disc", "#ffe1a0", 1);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(3.1, 16, 12), sunMaterial);
    sun.position.set(-22, 27, -39);
    this.scene.add(sun);
    this.worldRoots.push(sun);
    const glow = new THREE.PointLight("#ffe2ab", 1.3, 48, 2);
    glow.position.copy(sun.position);
    this.scene.add(glow);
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
    const corners = [[-28.5, -28.5], [28.5, -28.5], [-28.5, 28.5], [28.5, 28.5]];
    corners.forEach(([x, z], index) => {
      const pivot = new THREE.Group();
      pivot.position.set(x!, 12.1, z!);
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

  private createViewModel(): void {
    this.viewModel.position.set(0.18, -0.17, -0.55);
    this.camera.add(this.viewModel);
    for (const classId of ["triggerman", "hunter", "runner"] as const) {
      const group = this.makeFirstPersonWeapon(classId);
      this.viewModels.set(classId, group);
      this.viewModel.add(group);
    }
  }

  private makeFirstPersonWeapon(classId: ClassId): THREE.Group {
    const group = new THREE.Group();
    const dark = this.makeViewMaterial("#202a2a", 0.4, 0.3);
    const metal = this.makeViewMaterial("#738080", 0.28, 0.72);
    const accent = this.makeViewMaterial(PALETTES[classId].accent, 0.5, 0.12);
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
    box(dark, 0.19, 0.17, classId === "hunter" ? 0.82 : classId === "runner" ? 0.46 : 0.6, 0.08, -0.02, -0.19);
    if (classId === "triggerman") {
      box(metal, 0.055, 0.06, 0.54, 0.08, 0.03, -0.74);
      box(dark, 0.11, 0.31, 0.14, 0.08, -0.22, -0.24);
      box(accent, 0.12, 0.1, 0.2, 0.08, 0.15, -0.18);
      box(dark, 0.13, 0.16, 0.22, 0.08, 0, 0.22);
      box(accent, 0.035, 0.025, 0.36, 0.08, 0.1, -0.4);
    } else if (classId === "hunter") {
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
    } else {
      box(metal, 0.055, 0.055, 0.45, 0.08, 0.035, -0.64);
      box(accent, 0.22, 0.07, 0.3, 0.08, 0.1, -0.27);
      box(dark, 0.13, 0.27, 0.14, 0.08, -0.2, -0.18);
      box(dark, 0.11, 0.23, 0.13, 0.08, -0.16, 0.12);
      box(metal, 0.035, 0.035, 0.12, 0.08, 0.13, 0.04);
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
    const accent = new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.72 });
    const dark = new THREE.MeshStandardMaterial({ color: "#232d2d", roughness: 0.56, metalness: 0.15 });
    const metal = new THREE.MeshStandardMaterial({ color: "#778381", roughness: 0.34, metalness: 0.65 });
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
    addBox(weaponGroup, dark, [0.16, 0.15, player.classId === "hunter" ? 0.74 : player.classId === "runner" ? 0.4 : 0.54], [0, 0, -0.1]);
    addBox(weaponGroup, metal, [0.045, 0.045, player.classId === "hunter" ? 0.72 : 0.42], [0, 0.035, player.classId === "hunter" ? -0.67 : -0.5]);
    addBox(weaponGroup, accent, [0.12, 0.09, 0.18], [0, 0.1, -0.12]);
    if (player.classId === "hunter") {
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.31, 8), dark);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.15, -0.35);
      weaponGroup.add(scope);
      materials.push(dark);
      const stock = addBox(weaponGroup, accent, [0.13, 0.13, 0.28], [0, -0.05, 0.25]);
      void stock;
    } else if (player.classId === "runner") {
      addBox(weaponGroup, dark, [0.1, 0.28, 0.11], [0, -0.18, -0.1]);
      addBox(weaponGroup, accent, [0.21, 0.045, 0.23], [0, 0.11, -0.25]);
    } else {
      addBox(weaponGroup, dark, [0.11, 0.25, 0.13], [0, -0.16, -0.08]);
      addBox(weaponGroup, dark, [0.12, 0.13, 0.2], [0, 0, 0.21]);
    }
    const muzzleMaterial = new THREE.MeshBasicMaterial({
      color: "#fff0a1", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    materials.push(muzzleMaterial);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.2), muzzleMaterial);
    muzzle.position.set(0, 0.035, player.classId === "hunter" ? -1.08 : player.classId === "runner" ? -0.83 : -0.93);
    weaponGroup.add(muzzle);

    const outlineMaterial = new THREE.LineBasicMaterial({ color: "#5cf5ed", transparent: true, opacity: 0, depthWrite: false });
    materials.push(outlineMaterial);
    const shield = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 1.94, 0.9)), outlineMaterial);
    shield.position.y = 0.94;
    shield.visible = false;
    group.add(shield);

    const nameMap = nameTexture(player.name);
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

    group.position.set(player.position.x, player.position.y, player.position.z);
    group.rotation.y = player.yaw;
    const uniqueMaterials = [...new Set(materials)];
    return {
      group,
      target: new THREE.Vector3(player.position.x, player.position.y, player.position.z),
      torso, headGroup, leftLeg, rightLeg, leftArm, rightArm, weaponGroup,
      nameplate, healthBar, healthTexture: health.texture, shadow, shield,
      shieldMaterial: outlineMaterial, muzzle, muzzleMaterial,
      materials: uniqueMaterials, standardMaterials,
      health: player.health, drawnHealth: Math.ceil(player.health), flashUntil: 0, muzzleUntil: 0,
      crouchBlend: player.crouching ? 1 : 0, deathStartedAt: player.alive ? 0 : performance.now(),
      wasAlive: player.alive,
    };
  }

  private addTracerSegment(from: THREE.Vector3, to: THREE.Vector3, color: string, lifetime: number): void {
    while (this.tracers.length >= 28) {
      const oldest = this.tracers.shift()!;
      this.scene.remove(oldest.line);
      oldest.line.geometry.dispose();
      (oldest.line.material as THREE.Material).dispose();
    }
    const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 });
    const line = new THREE.Line(geometry, material);
    this.scene.add(line);
    this.tracers.push({ line, expiresAt: performance.now() + lifetime });
  }

  private addImpactSpark(position: THREE.Vector3, direction: Vec3): void {
    while (this.sparks.length >= 16) {
      const oldest = this.sparks.shift()!;
      this.scene.remove(oldest.points);
      oldest.points.geometry.dispose();
      (oldest.points.material as THREE.Material).dispose();
    }
    const velocities: THREE.Vector3[] = [];
    const vertices: number[] = [];
    for (let index = 0; index < 8; index++) {
      vertices.push(position.x, position.y, position.z);
      velocities.push(new THREE.Vector3(
        direction.x * 1.2 + (Math.random() - 0.5) * 4,
        direction.y * 1.2 + Math.random() * 3,
        direction.z * 1.2 + (Math.random() - 0.5) * 4,
      ));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    const material = new THREE.PointsMaterial({
      color: "#ffd17b", size: 0.13, transparent: true, opacity: 0.9, depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.scene.add(points);
    this.sparks.push({ points, velocities, expiresAt: performance.now() + 240 });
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
    for (const block of ARENA_BLOCKS) {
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
