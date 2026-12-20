import * as THREE from 'three';
import type { MapDef } from '../sim/map';
import { clamp } from '../sim/math';
import { on } from './lifecycle';

/** Tilted RTS camera orbiting a target point on the battle plane. */
export class CameraController {
  target = new THREE.Vector2(0, 0);
  yaw = 0;
  distance = 900;
  private goalDistance = 900;
  private goalTarget: THREE.Vector2 | null = null;
  keys = new Set<string>();
  mouse = { x: -1, y: -1, inside: false };
  private rotating = false;
  private lastX = 0;
  pitchOffset = 0;
  edgePan = true;
  /** When false (e.g. cinematic camera running) wheel/rotate input is ignored. */
  enabled = true;
  private readonly baseFov: number;
  private blend: { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; t: number; dur: number } | null = null;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private map: MapDef,
    dom: HTMLElement,
  ) {
    this.baseFov = camera.fov;
    on(dom, 'wheel', (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      this.goalDistance = clamp(this.goalDistance * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 120, 2600);
    }, { passive: false });
    on(dom, 'pointerdown', (e) => {
      if (e.button === 1 && this.enabled) {
        this.rotating = true;
        this.lastX = e.clientX;
        e.preventDefault();
      }
    });
    on(window, 'pointerup', (e) => {
      if (e.button === 1) this.rotating = false;
    });
    on(window, 'pointermove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.inside = true;
      if (this.rotating) {
        this.yaw += (e.clientX - this.lastX) * 0.005;
        this.lastX = e.clientX;
      }
    });
    on(document, 'mouseleave', () => (this.mouse.inside = false));
  }

  focus(x: number, y: number) {
    this.goalTarget = new THREE.Vector2(x, y);
  }

  jumpTo(x: number, y: number) {
    this.target.set(x, y);
    this.goalTarget = null;
  }

  /** Ease from a given camera pose (e.g. where the cinematic camera left off) back to the RTS view. */
  blendFrom(pos: THREE.Vector3, quat: THREE.Quaternion, fov: number, duration = 1) {
    this.blend = { pos: pos.clone(), quat: quat.clone(), fov, t: 0, dur: duration };
  }

  update(dt: number) {
    const k = this.keys;
    const speed = this.distance * 1.1 * dt;
    let dx = 0, dy = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) dy -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) dy += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) dx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) dx += 1;
    if (this.edgePan && this.mouse.inside && !this.rotating) {
      const m = 6;
      if (this.mouse.x <= m) dx -= 1;
      if (this.mouse.x >= window.innerWidth - m) dx += 1;
      if (this.mouse.y <= m) dy -= 1;
      if (this.mouse.y >= window.innerHeight - m) dy += 1;
    }
    if (k.has('KeyQ')) this.yaw -= dt * 1.4;
    if (k.has('KeyE')) this.yaw += dt * 1.4;
    if (dx || dy) {
      this.goalTarget = null;
      // pan relative to camera yaw
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      this.target.x += (dx * c + dy * s) * speed;
      this.target.y += (-dx * s + dy * c) * speed;
    }
    if (this.goalTarget) {
      this.target.lerp(this.goalTarget, Math.min(1, dt * 6));
      if (this.target.distanceTo(this.goalTarget) < 1) this.goalTarget = null;
    }
    this.target.x = clamp(this.target.x, -this.map.halfWidth - 200, this.map.halfWidth + 200);
    this.target.y = clamp(this.target.y, -this.map.halfHeight - 200, this.map.halfHeight + 200);
    this.distance += (this.goalDistance - this.distance) * Math.min(1, dt * 8);

    // closer = more cinematic (flatter), farther = more top-down
    const t = clamp((this.distance - 120) / 2000, 0, 1);
    const pitch = THREE.MathUtils.lerp(0.42, 1.1, Math.sqrt(t)) + this.pitchOffset;
    const horiz = Math.cos(pitch) * this.distance;
    const cx = this.target.x + Math.sin(this.yaw) * horiz;
    const cz = this.target.y + Math.cos(this.yaw) * horiz;
    this.camera.position.set(cx, Math.sin(pitch) * this.distance, cz);
    this.camera.lookAt(this.target.x, 0, this.target.y);

    let fov = this.baseFov;
    if (this.blend) {
      const b = this.blend;
      b.t = Math.min(1, b.t + dt / b.dur);
      const e = b.t * b.t * (3 - 2 * b.t);
      this.camera.position.lerpVectors(b.pos, this.camera.position, e);
      this.camera.quaternion.slerpQuaternions(b.quat, this.camera.quaternion.clone(), e);
      fov = b.fov + (this.baseFov - b.fov) * e;
      if (b.t >= 1) this.blend = null;
    }
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
