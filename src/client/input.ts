import { clamp, wrapYaw } from "../shared/types";

export interface InputSnapshot {
  moveF: number;
  moveR: number;
  jump: boolean;
  crouch: boolean;
  ads: boolean;
  yaw: number;
  pitch: number;
}

export interface TouchControlElements {
  root: HTMLElement;
  joystick: HTMLElement;
  knob: HTMLElement;
  lookZone: HTMLElement;
  fire: HTMLElement;
}

type TouchState =
  | { type: "joystick"; centerX: number; centerY: number; radius: number }
  | { type: "look"; x: number; y: number }
  | { type: "fire"; lastX: number; lastY: number }
  | { type: "jump" }
  | { type: "slide"; startedAt: number }
  | { type: "ads" }
  | { type: "reload" };

export function isTouchDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const noHover = window.matchMedia("(hover: none)").matches;
  if (coarse && noHover) return true;
  const noFinePointer = !window.matchMedia("(pointer: fine)").matches;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  return noFinePointer && navigator.maxTouchPoints > 0 && (ios || android);
}

export class InputController {
  private readonly keys = new Set<string>();
  private locked = false;
  private rightMouseDown = false;
  private leftMouseDown = false;
  private yaw = 0;
  private pitch = 0;
  private lastUnlockAt = -Infinity;
  private readonly touchMode = isTouchDevice();
  private mobileActive = false;
  private readonly touches = new Map<number, TouchState>();
  private fireTouchId: number | null = null;
  private readonly jumpTouches = new Set<number>();
  private readonly slideTouches = new Set<number>();
  private readonly adsTouches = new Set<number>();
  private readonly elements: TouchControlElements | null;
  private touchMoveF = 0;
  private touchMoveR = 0;
  private mobileAds = false;
  private tapSlideUntil = 0;
  private reloadTouchActive = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: {
      shoot: () => void;
      reload: () => void;
      classSelect: (index: number) => void;
      scoreboard: (visible: boolean) => void;
      reset: () => void;
      unlocked: () => void;
      locked: () => void;
      jump: () => void;
      adsChanged?: (active: boolean) => void;
    },
    touchElements: TouchControlElements | null = null,
  ) {
    this.elements = this.touchMode ? touchElements : null;
    window.addEventListener("keydown", this.keyDown);
    window.addEventListener("keyup", this.keyUp);
    window.addEventListener("mousemove", this.mouseMove);
    window.addEventListener("mousedown", this.mouseDown);
    window.addEventListener("mouseup", this.mouseUp);
    window.addEventListener("blur", this.reset);
    document.addEventListener("visibilitychange", this.visibilityChange);
    document.addEventListener("pointerlockchange", this.pointerLockChange);
    document.addEventListener("pointerlockerror", this.pointerLockError);
    document.addEventListener("contextmenu", this.contextMenu);
    if (this.elements) {
      this.elements.root.addEventListener("touchstart", this.touchStart, { passive: false });
      this.elements.root.addEventListener("touchmove", this.touchMove, { passive: false });
      this.elements.root.addEventListener("touchend", this.touchEnd, { passive: false });
      this.elements.root.addEventListener("touchcancel", this.touchCancel, { passive: false });
      this.elements.fire.addEventListener("touchstart", this.fireTouchStart, { passive: false });
      this.elements.fire.addEventListener("touchmove", this.fireTouchMove, { passive: false });
      this.elements.fire.addEventListener("touchend", this.fireTouchEnd, { passive: false });
      this.elements.fire.addEventListener("touchcancel", this.fireTouchCancel, { passive: false });
    }
  }

  get isLocked(): boolean {
    return this.locked || (this.touchMode && this.mobileActive);
  }

  get isTouchMode(): boolean {
    return this.touchMode;
  }

  get isFiring(): boolean {
    return this.touchMode
      ? this.mobileActive && this.fireTouchId !== null
      : this.leftMouseDown && this.locked;
  }

  setAim(yaw: number, pitch: number): void {
    this.yaw = wrapYaw(yaw);
    this.pitch = clamp(pitch, -1.55, 1.55);
  }

  snapshot(): InputSnapshot {
    if (this.touchMode) {
      const active = this.mobileActive;
      return {
        moveF: active ? this.touchMoveF : 0,
        moveR: active ? this.touchMoveR : 0,
        jump: active && this.jumpTouches.size > 0,
        crouch: active && (this.slideTouches.size > 0 || performance.now() < this.tapSlideUntil),
        ads: active && this.mobileAds,
        yaw: this.yaw,
        pitch: this.pitch,
      };
    }
    let moveF = Number(this.keys.has("KeyW")) - Number(this.keys.has("KeyS"));
    let moveR = Number(this.keys.has("KeyD")) - Number(this.keys.has("KeyA"));
    const magnitude = Math.hypot(moveF, moveR);
    if (magnitude > 1) {
      moveF /= magnitude;
      moveR /= magnitude;
    }
    return {
      moveF,
      moveR,
      jump: this.keys.has("Space"),
      crouch: this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.keys.has("KeyC"),
      ads: this.rightMouseDown,
      yaw: this.yaw,
      pitch: this.pitch,
    };
  }

  requestPointerLock(): void {
    if (this.touchMode || this.locked || Date.now() - this.lastUnlockAt < 1_000) return;
    try {
      const result = this.canvas.requestPointerLock();
      if (result instanceof Promise) {
        void result.catch(() => {
          this.reset();
          this.callbacks.unlocked();
        });
      }
    } catch {
      this.reset();
      this.callbacks.unlocked();
    }
  }

  setMobileActive(active: boolean): void {
    if (!this.touchMode || this.mobileActive === active) return;
    this.mobileActive = active;
    if (!active) {
      this.clearTouchInputs();
      this.callbacks.scoreboard(false);
      this.callbacks.reset();
    }
  }

  setTouchAds(active: boolean): void {
    if (!this.touchMode || this.mobileAds === active) return;
    this.mobileAds = active;
    this.callbacks.adsChanged?.(active);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.keyDown);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("mousemove", this.mouseMove);
    window.removeEventListener("mousedown", this.mouseDown);
    window.removeEventListener("mouseup", this.mouseUp);
    window.removeEventListener("blur", this.reset);
    document.removeEventListener("visibilitychange", this.visibilityChange);
    document.removeEventListener("pointerlockchange", this.pointerLockChange);
    document.removeEventListener("pointerlockerror", this.pointerLockError);
    document.removeEventListener("contextmenu", this.contextMenu);
    if (this.elements) {
      this.elements.root.removeEventListener("touchstart", this.touchStart);
      this.elements.root.removeEventListener("touchmove", this.touchMove);
      this.elements.root.removeEventListener("touchend", this.touchEnd);
      this.elements.root.removeEventListener("touchcancel", this.touchCancel);
      this.elements.fire.removeEventListener("touchstart", this.fireTouchStart);
      this.elements.fire.removeEventListener("touchmove", this.fireTouchMove);
      this.elements.fire.removeEventListener("touchend", this.fireTouchEnd);
      this.elements.fire.removeEventListener("touchcancel", this.fireTouchCancel);
    }
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    return target instanceof HTMLElement
      && (target.isContentEditable || target.closest("input, textarea, select") !== null);
  }

  private keyDown = (event: KeyboardEvent): void => {
    if (this.isTypingTarget(event.target)) return;
    if (!this.locked) return;
    if (event.code === "Space" || event.code === "Tab") event.preventDefault();
    if (event.code === "Tab") {
      this.callbacks.scoreboard(true);
      return;
    }
    if (event.repeat) return;
    if (event.code === "Space") this.callbacks.jump();
    if (event.code === "KeyR") this.callbacks.reload();
    if (event.code === "Digit1") this.callbacks.classSelect(0);
    if (event.code === "Digit2") this.callbacks.classSelect(1);
    if (event.code === "Digit3") this.callbacks.classSelect(2);
    this.keys.add(event.code);
  };

  private keyUp = (event: KeyboardEvent): void => {
    if (event.code === "Tab") this.callbacks.scoreboard(false);
    this.keys.delete(event.code);
  };

  private mouseMove = (event: MouseEvent): void => {
    if (!this.locked) return;
    this.yaw = wrapYaw(this.yaw - event.movementX * 0.002);
    this.pitch = clamp(this.pitch - event.movementY * 0.002, -1.55, 1.55);
  };

  private mouseDown = (event: MouseEvent): void => {
    if (this.isTypingTarget(event.target)) return;
    if (event.button === 2 && this.locked) {
      this.rightMouseDown = true;
    }
    if (event.button === 0 && this.locked) {
      this.leftMouseDown = true;
      this.callbacks.shoot();
    }
  };

  private mouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.leftMouseDown = false;
    if (event.button === 2) this.rightMouseDown = false;
  };

  private touchStart = (event: TouchEvent): void => {
    if (!this.mobileActive || !this.elements) return;
    const target = event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-touch-action]") : null;
    const action = target?.dataset.touchAction;
    if (!action) return;
    event.preventDefault();
    for (const touch of Array.from(event.changedTouches)) {
      if (this.touches.has(touch.identifier)) continue;
      if (action === "joystick") {
        if (this.touchMoveF !== 0 || this.touchMoveR !== 0
          || [...this.touches.values()].some((state) => state.type === "joystick")) continue;
        const rect = this.elements.joystick.getBoundingClientRect();
        this.touches.set(touch.identifier, {
          type: "joystick",
          centerX: rect.left + rect.width / 2,
          centerY: rect.top + rect.height / 2,
          radius: rect.width * 0.36,
        });
      } else if (action === "look") {
        this.touches.set(touch.identifier, { type: "look", x: touch.clientX, y: touch.clientY });
      } else if (action === "fire") {
        if (this.fireTouchId !== null) continue;
        this.fireTouchId = touch.identifier;
        this.touches.set(touch.identifier, {
          type: "fire",
          lastX: touch.clientX,
          lastY: touch.clientY,
        });
        this.callbacks.shoot();
      } else if (action === "jump") {
        this.touches.set(touch.identifier, { type: "jump" });
        this.jumpTouches.add(touch.identifier);
        this.callbacks.jump();
      } else if (action === "slide") {
        this.touches.set(touch.identifier, { type: "slide", startedAt: performance.now() });
        this.slideTouches.add(touch.identifier);
      } else if (action === "ads") {
        this.touches.set(touch.identifier, { type: "ads" });
        const alreadyHeld = this.adsTouches.size > 0;
        this.adsTouches.add(touch.identifier);
        if (!alreadyHeld) this.setTouchAds(!this.mobileAds);
      } else if (action === "reload") {
        this.touches.set(touch.identifier, { type: "reload" });
        if (!this.reloadTouchActive) {
          this.reloadTouchActive = true;
          this.callbacks.reload();
        }
      }
    }
  };

  private touchMove = (event: TouchEvent): void => {
    if (!this.mobileActive || !this.elements) return;
    for (const touch of Array.from(event.changedTouches)) {
      const state = this.touches.get(touch.identifier);
      if (!state) continue;
      event.preventDefault();
      if (state.type === "joystick") {
        const dx = touch.clientX - state.centerX;
        const dy = touch.clientY - state.centerY;
        const distance = Math.hypot(dx, dy);
        const scale = distance > state.radius ? state.radius / distance : 1;
        const knobX = dx * scale;
        const knobY = dy * scale;
        const magnitude = Math.hypot(knobX, knobY) / state.radius;
        if (magnitude < 0.1) {
          this.touchMoveF = 0;
          this.touchMoveR = 0;
        } else {
          this.touchMoveR = clamp(knobX / state.radius, -1, 1);
          this.touchMoveF = clamp(-knobY / state.radius, -1, 1);
        }
        this.elements.knob.style.transform = `translate(calc(-50% + ${knobX}px), calc(-50% + ${knobY}px))`;
      } else if (state.type === "look") {
        const dx = touch.clientX - state.x;
        const dy = touch.clientY - state.y;
        state.x = touch.clientX;
        state.y = touch.clientY;
        this.yaw = wrapYaw(this.yaw - dx * 0.004);
        this.pitch = clamp(this.pitch - dy * 0.004, -1.55, 1.55);
      } else if (state.type === "fire" && touch.identifier === this.fireTouchId) {
        const dx = touch.clientX - state.lastX;
        const dy = touch.clientY - state.lastY;
        this.yaw = wrapYaw(this.yaw - dx * 0.004);
        this.pitch = clamp(this.pitch - dy * 0.004, -1.55, 1.55);
        state.lastX = touch.clientX;
        state.lastY = touch.clientY;
      }
    }
  };

  private fireTouchStart = (event: TouchEvent): void => {
    event.stopPropagation();
    event.preventDefault();
    this.touchStart(event);
  };

  private fireTouchMove = (event: TouchEvent): void => {
    event.stopPropagation();
    event.preventDefault();
    this.touchMove(event);
  };

  private fireTouchEnd = (event: TouchEvent): void => {
    event.stopPropagation();
    event.preventDefault();
    this.touchEnd(event);
  };

  private fireTouchCancel = (event: TouchEvent): void => {
    event.stopPropagation();
    event.preventDefault();
    this.touchEnd(event);
  };

  private touchEnd = (event: TouchEvent): void => {
    for (const touch of Array.from(event.changedTouches)) this.releaseTouch(touch.identifier);
  };

  private touchCancel = (): void => {
    this.clearTouchInputs();
    this.callbacks.reset();
  };

  private releaseTouch(identifier: number): void {
    const state = this.touches.get(identifier);
    if (!state) return;
    this.touches.delete(identifier);
    if (identifier === this.fireTouchId) this.fireTouchId = null;
    this.jumpTouches.delete(identifier);
    this.slideTouches.delete(identifier);
    this.adsTouches.delete(identifier);
    if (state.type === "joystick") {
      this.touchMoveF = 0;
      this.touchMoveR = 0;
      if (this.elements) this.elements.knob.style.transform = "translate(-50%, -50%)";
    }
    if (state.type === "slide" && performance.now() - state.startedAt < 180) {
      this.tapSlideUntil = performance.now() + 460;
    }
    if (state.type === "reload") {
      this.reloadTouchActive = [...this.touches.values()].some((touch) => touch.type === "reload");
    }
  }

  private clearTouchInputs(): void {
    this.touches.clear();
    this.fireTouchId = null;
    this.jumpTouches.clear();
    this.slideTouches.clear();
    this.adsTouches.clear();
    this.touchMoveF = 0;
    this.touchMoveR = 0;
    this.tapSlideUntil = 0;
    this.reloadTouchActive = false;
    if (this.elements) this.elements.knob.style.transform = "translate(-50%, -50%)";
    this.setTouchAds(false);
  }

  private reset = (): void => {
    this.keys.clear();
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.clearTouchInputs();
    this.callbacks.scoreboard(false);
    this.callbacks.reset();
  };

  private visibilityChange = (): void => {
    if (document.visibilityState === "hidden") this.reset();
  };

  private pointerLockChange = (): void => {
    const wasLocked = this.locked;
    this.locked = document.pointerLockElement === this.canvas;
    if (!wasLocked && this.locked) this.callbacks.locked();
    if (wasLocked && !this.locked) {
      this.lastUnlockAt = Date.now();
      this.reset();
      this.callbacks.unlocked();
    }
  };

  private pointerLockError = (): void => {
    this.reset();
    this.callbacks.unlocked();
  };

  private contextMenu = (event: MouseEvent): void => {
    if (!this.isTypingTarget(event.target)) event.preventDefault();
  };
}
