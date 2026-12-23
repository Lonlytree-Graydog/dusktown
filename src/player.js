import * as THREE from 'three';
import { CITY } from './config.js';

const WALK_SPEED = 4.15;
const RUN_SPEED = 7.1;
const ACCEL_GROUND = 15;
const ACCEL_AIR = 4.2;
// Sprint (keyboard Shift or the touch joystick) winds up from walking speed to
// full running speed over this many seconds on every platform. Holding shift
// or pinning the joystick to its rim both follow the same ramp.
const TOUCH_SPRINT_RAMP_SECONDS = 1.25;
// Double impact damage only applies once the player is actually at (nearly)
// full running speed; a sprint that is still winding up, or one that was just
// released, hits and gets hit with normal walking damage.
const SPRINT_DAMAGE_SPEED_RATIO = 0.97;
const GRAVITY = 23.5;
const JUMP_SPEED = 7.15;
const COYOTE_TIME = 0.11;
const JUMP_BUFFER = 0.14;
const PLAYER_RADIUS = 0.37;
const STEP_HEIGHT = 0.5;
const MOVING_CAR_SPEED = 0.35;
const VOID_FALL_LIMIT = -8;
const LOOK_SENSITIVITY = 0.003;
const BASE_FOV = 67;
const EYE_HEIGHT = CITY.EYE_HEIGHT;
const WORLD_EDGE = CITY.WORLD_BOUND - 1.4;
const TAU = Math.PI * 2;
// Rate-limit look input before it reaches yaw. This removes the visual "pop"
// from a single bad pointer-lock sample without making normal turns feel slow.
const MAX_LOOK_INPUT = 180;
const MAX_LOOK_PER_FRAME = 160;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));
const wrapAngle = (angle) => angle - TAU * Math.floor((angle + Math.PI) / TAU);

export class Player {
  constructor({ camera, city, audio, canvas, spawn, onImpact = null, onVoidRespawn = null }) {
    this.camera = camera;
    this.city = city;
    this.audio = audio;
    this.canvas = canvas;
    this.spawn = spawn;
    this.onImpact = onImpact;
    this.onVoidRespawn = onVoidRespawn;
    this.active = false;
    this.movementLocked = false;
    this.dynamicColliderGroups = [];
    this.previousContacts = new Set();
    this.knockbackTime = 0;
    this.knockbackIgnore = null;
    this.fellThisFrame = false;
    this.overVoid = false;
    this.voidRespawns = 0;

    const ground = city.surfaceHeightAt(spawn.x, spawn.z);
    this.pos = new THREE.Vector3(spawn.x, ground, spawn.z);
    this.lastSafeX = spawn.x;
    this.lastSafeZ = spawn.z;
    this.vel = new THREE.Vector3();
    this.onGround = true;
    this.groundY = ground;
    this.cameraFeetY = ground;

    this.yaw = spawn.yaw;
    this.targetYaw = spawn.yaw;
    this.pitch = spawn.pitch;
    this.targetPitch = spawn.pitch;
    this.fov = BASE_FOV;
    this.lookAccumX = 0;
    this.lookAccumY = 0;

    this.keys = new Set();
    this.jumpBuffer = 0;
    this.coyote = COYOTE_TIME;
    this.jumpedThisFrame = false;

    this.bobPhase = 0;
    this.bobStrength = 0;
    this.lastStepIndex = 0;
    this.stepCount = 0;
    this.lastSoundStepIndex = 0;
    this.soundStepCount = 0;
    this.wasMovingOnFoot = false;
    this.footDip = 0;
    this.landOffset = 0;
    this.landVelocity = 0;
    this.landPitch = 0;
    this.landPitchVelocity = 0;
    this.landKick = 0;
    this.landShake = 0;
    this.airTime = 0;
    this.bobEnabled = true;
    this.currentSurface = 'pavement';
    this.surfaceRoughness = 1;

    this.touchX = 0;
    this.touchY = 0;
    this.touchSprint = false;
    // 0 → 1 wind-up of sprint; target speed climbs from WALK to RUN with it.
    this.touchSprintRamp = 0;
    // Light cloth shoes raise the top running speed by a quarter.
    this.sprintSpeedMultiplier = 1;
    // Difficulty scales the base running cap before equipment bonuses apply.
    this.baseSpeedMultiplier = 1;
    this.sprintLocked = false;

    this.camera.rotation.order = 'YXZ';
    this.camera.fov = BASE_FOV;
    this.camera.updateProjectionMatrix();

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);

    this.syncCamera();
  }

  setActive(active) {
    this.active = active;
    if (!active) {
      this.keys.clear();
      this.jumpBuffer = 0;
      this.lookAccumX = 0;
      this.lookAccumY = 0;
      this.touchSprint = false;
      this.touchSprintRamp = 0;
    }
  }

  /**
   * Pin the player to the spot while a safe or parcel is being cracked open.
   * Look input still works and gravity keeps the feet on the ground, but
   * walking, sprinting and jumping are ignored until the lock is released.
   */
  setMovementLocked(locked) {
    const next = Boolean(locked);
    if (this.movementLocked === next) return;
    this.movementLocked = next;
    if (next) {
      this.jumpBuffer = 0;
      this.vel.x = 0;
      this.vel.z = 0;
    }
  }

  setDynamicColliders(...groups) {
    this.dynamicColliderGroups = groups.filter(Boolean);
  }

  setSprintSpeedMultiplier(multiplier) {
    const next = Number(multiplier);
    this.sprintSpeedMultiplier = Number.isFinite(next) && next > 0 ? next : 1;
  }

  setBaseSpeedMultiplier(multiplier) {
    const next = Number(multiplier);
    this.baseSpeedMultiplier = Number.isFinite(next) && next > 0 ? next : 1;
  }

  setSprintLocked(locked) {
    const next = Boolean(locked);
    if (this.sprintLocked === next) return;
    this.sprintLocked = next;
    if (next) this.touchSprintRamp = 0;
  }

  get maxRunSpeed() {
    if (this.sprintLocked) return WALK_SPEED;
    return RUN_SPEED * this.baseSpeedMultiplier * this.sprintSpeedMultiplier;
  }

  _onKeyDown(event) {
    if (!this.active) return;
    const code = event.code;
    const isMove = code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD'
      || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight';
    if (isMove || code === 'Space') event.preventDefault();
    if (event.repeat) return;
    this.keys.add(code);
    if (code === 'Space') this.jumpBuffer = JUMP_BUFFER;
  }

  _onKeyUp(event) {
    this.keys.delete(event.code);
  }

  _onBlur() {
    this.keys.clear();
    this.lookAccumX = 0;
    this.lookAccumY = 0;
  }

  addLook(dx, dy, sensitivity = 1) {
    if (!this.active) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    let x = dx * sensitivity;
    let y = dy * sensitivity;
    const magnitude = Math.hypot(x, y);
    if (magnitude > MAX_LOOK_INPUT) {
      const scale = MAX_LOOK_INPUT / magnitude;
      x *= scale;
      y *= scale;
    }
    // Queue until the next update so multiple pointer events in one frame
    // can still never yank the camera in a single step.
    this.lookAccumX += x;
    this.lookAccumY += y;
  }

  // `sprint` is true when the floating touch joystick is pushed towards its
  // rim, so running is part of the stick itself instead of a separate button.
  // Letting go of the rim clears the wind-up so the next sprint ramps again.
  setTouchMove(x, y, sprint = false) {
    this.touchX = clamp(x, -1, 1);
    this.touchY = clamp(y, -1, 1);
    this.touchSprint = Boolean(sprint);
    if (!this.touchSprint) this.touchSprintRamp = 0;
  }

  triggerJump() {
    if (this.active && !this.movementLocked) this.jumpBuffer = JUMP_BUFFER;
  }

  _input() {
    if (this.movementLocked) return { forward: 0, strafe: 0, sprint: false, keySprint: false, moving: false };
    const keys = this.keys;
    let forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
      - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
      - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    if (Math.abs(this.touchX) > 0.01 || Math.abs(this.touchY) > 0.01) {
      forward += this.touchY;
      strafe += this.touchX;
    }
    const length = Math.hypot(strafe, forward);
    if (length > 1) {
      strafe /= length;
      forward /= length;
    }
    const keySprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const sprint = !this.sprintLocked && (keySprint || this.touchSprint);
    return { forward, strafe, sprint, keySprint, moving: length > 0.04 };
  }

  _overlaps(c, x, z, r) {
    if (c.shape === 'circle') {
      const dx = x - c.x;
      const dz = z - c.z;
      const reach = c.radius + r;
      return dx * dx + dz * dz < reach * reach;
    }
    return x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ;
  }

  _withinWorld(x, z) {
    return x >= -WORLD_EDGE && x <= WORLD_EDGE && z >= -WORLD_EDGE && z <= WORLD_EDGE;
  }

  /**
   * Moving cars update after the player capsule has been placed. If one drives
   * into the player, simply treating the car as a wall would trap the player
   * inside its expanded AABB forever. Resolve the smallest overlap instead,
   * preferring a direction that is clear of every static and dynamic obstacle.
   */
  _resolveDynamicPenetration(contacts = null) {
    if (this.dynamicColliderGroups.length === 0) return false;
    // A player falling through the void is below the hovering cars and
    // crosswalks; dynamic bodies must not shove or report them back onto land.
    if (this.city.surfaceInfoAt(this.pos.x, this.pos.z).height == null) return false;
    const r = PLAYER_RADIUS;
    const epsilon = 0.015;
    let moved = false;

    for (let pass = 0; pass < 3; pass++) {
      let overlapped = false;
      for (const group of this.dynamicColliderGroups) {
        for (const collider of group) {
          if (collider === this.knockbackIgnore) continue;
          const x = this.pos.x;
          const z = this.pos.z;
          const leftEdge = collider.minX - r;
          const rightEdge = collider.maxX + r;
          const nearEdge = collider.minZ - r;
          const farEdge = collider.maxZ + r;
          if (!(x > leftEdge && x < rightEdge && z > nearEdge && z < farEdge)) continue;
          overlapped = true;
          if (contacts) contacts.add(collider);

          const options = [
            { dx: -(x - leftEdge + epsilon), dz: 0, cost: x - leftEdge },
            { dx: rightEdge - x + epsilon, dz: 0, cost: rightEdge - x },
            { dx: 0, dz: -(z - nearEdge + epsilon), cost: z - nearEdge },
            { dx: 0, dz: farEdge - z + epsilon, cost: farEdge - z },
          ].sort((a, b) => a.cost - b.cost);

          let resolved = false;
          for (const option of options) {
            const nx = x + option.dx;
            const nz = z + option.dz;
            if (!this._withinWorld(nx, nz) || this._collides(nx, nz)) continue;
            this.pos.x = nx;
            this.pos.z = nz;
            resolved = true;
            moved = true;
            break;
          }

          // If the player is wedged between a car and a wall, search outwards
          // for the nearest free spot rather than freezing indefinitely.
          if (!resolved) {
            search: for (let radius = 0.45; radius <= 2.4; radius += 0.35) {
              for (let step = 0; step < 16; step++) {
                const angle = (step / 16) * Math.PI * 2;
                const nx = x + Math.cos(angle) * radius;
                const nz = z + Math.sin(angle) * radius;
                if (!this._withinWorld(nx, nz) || this._collides(nx, nz)) continue;
                this.pos.x = nx;
                this.pos.z = nz;
                resolved = true;
                moved = true;
                break search;
              }
            }
          }

          if (resolved && collider.kind === 'car') {
            // A small outward nudge makes the contact read as a shove instead
            // of the player sticking to the bumper. Keep steering authority.
            const dx = this.pos.x - x;
            const dz = this.pos.z - z;
            const push = 0.9;
            if (Math.abs(dx) > Math.abs(dz)) this.vel.x = dx > 0 ? Math.max(this.vel.x, push) : Math.min(this.vel.x, -push);
            else this.vel.z = dz > 0 ? Math.max(this.vel.z, push) : Math.min(this.vel.z, -push);
            this.landShake = Math.max(this.landShake, 0.012);
          }
        }
      }
      if (!overlapped) break;
    }
    return moved;
  }

  _collides(x, z) {
    const r = PLAYER_RADIUS;
    for (let i = 0; i < this.city.colliders.length; i++) {
      if (this._overlaps(this.city.colliders[i], x, z, r)) return true;
    }
    for (let g = 0; g < this.dynamicColliderGroups.length; g++) {
      const group = this.dynamicColliderGroups[g];
      for (let i = 0; i < group.length; i++) {
        if (group[i] === this.knockbackIgnore) continue;
        if (this._overlaps(group[i], x, z, r)) return true;
      }
    }
    return false;
  }

  _collectContacts(x, z, contacts) {
    if (!contacts) return;
    const r = PLAYER_RADIUS;
    for (const collider of this.city.colliders) {
      if (this._overlaps(collider, x, z, r)) contacts.add(collider);
    }
    for (const group of this.dynamicColliderGroups) {
      for (const collider of group) {
        if (collider === this.knockbackIgnore) continue;
        if (this._overlaps(collider, x, z, r)) contacts.add(collider);
      }
    }
  }

  _moveHorizontal(dt, dx, dz, contacts = null) {
    if (dx !== 0) {
      const nx = clamp(this.pos.x + dx, -WORLD_EDGE, WORLD_EDGE);
      if (!this._collides(nx, this.pos.z)) {
        this.pos.x = nx;
      } else {
        this._collectContacts(nx, this.pos.z, contacts);
        this.vel.x = 0;
      }
      if (nx === -WORLD_EDGE || nx === WORLD_EDGE) this.vel.x = 0;
    }
    if (dz !== 0) {
      const nz = clamp(this.pos.z + dz, -WORLD_EDGE, WORLD_EDGE);
      if (!this._collides(this.pos.x, nz)) {
        this.pos.z = nz;
      } else {
        this._collectContacts(this.pos.x, nz, contacts);
        this.vel.z = 0;
      }
      if (nz === -WORLD_EDGE || nz === WORLD_EDGE) this.vel.z = 0;
    }
  }

  _reportImpacts(contacts, sprinting) {
    let chosen = null;
    for (const collider of contacts) {
      if (this.previousContacts.has(collider)) continue;
      const movingCar = collider.kind === 'car' && (collider.speed ?? 0) > MOVING_CAR_SPEED;
      const chosenMovingCar = chosen?.kind === 'car' && (chosen.speed ?? 0) > MOVING_CAR_SPEED;
      if (!chosen || (movingCar && !chosenMovingCar)) chosen = collider;
    }
    this.previousContacts = contacts;
    if (!chosen || !this.onImpact) return;
    const movingCar = chosen.kind === 'car' && (chosen.speed ?? 0) > MOVING_CAR_SPEED;
    this.onImpact({
      type: movingCar ? 'car' : 'obstacle',
      kind: chosen.kind,
      sprinting,
      collider: chosen,
      afterVoidFall: this.fellThisFrame || this.overVoid,
    });
  }

  resetImpacts() {
    this.previousContacts.clear();
  }

  _respawnFromVoid() {
    let x = this.lastSafeX;
    let z = this.lastSafeZ;
    let height = this.city.surfaceHeightAt(x, z);
    if (height == null) {
      x = this.spawn.x;
      z = this.spawn.z;
      height = this.city.surfaceHeightAt(x, z);
    }
    if (height == null) height = 0;
    this.pos.set(x, height, z);
    this.vel.set(0, 0, 0);
    this.onGround = true;
    this.coyote = COYOTE_TIME;
    this.airTime = 0;
    this.knockbackTime = 0;
    this.knockbackIgnore = null;
    this.fellThisFrame = true;
    this.overVoid = false;
    this.cameraFeetY = height;
    this.previousContacts.clear();
    this.voidRespawns += 1;
    this.onVoidRespawn?.();
    this.syncCamera();
  }

  /**
   * Launch the player away from a moving car. Input is ignored for a short
   * stagger while the existing horizontal velocity, gravity and collisions
   * carry the body through the air. The hitting car itself is ignored for the
   * stagger so its own collider does not cancel the forward momentum.
   */
  applyKnockback({ dirX = 0, dirZ = 0, force = 12, lift = 6.4, stun = 0.9, ignoreCollider = null } = {}) {
    const length = Math.hypot(dirX, dirZ);
    if (length > 1e-4) {
      dirX /= length;
      dirZ /= length;
    } else {
      dirX = 0;
      dirZ = 0;
    }
    this.vel.x = dirX * force;
    this.vel.z = dirZ * force;
    this.vel.y = Math.max(this.vel.y, lift);
    this.onGround = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.airTime = 0;
    this.knockbackTime = Math.max(this.knockbackTime, stun);
    this.knockbackIgnore = ignoreCollider;
    this.bobStrength *= 0.15;
    this.landKick = Math.max(this.landKick, 6.4);
    this.landShake = Math.max(this.landShake, 0.04);
    this.landPitchVelocity -= 1.25;
  }

  _land(impact) {
    this.onGround = true;
    this.airTime = 0;
    this.coyote = COYOTE_TIME;
    if (impact > 2.2) {
      const heavy = clamp(impact, 0, 15);
      this.landVelocity -= clamp(heavy * 0.052, 0.1, 0.74);
      this.landPitchVelocity -= clamp(heavy * 0.0062, 0.015, 0.095);
      this.landShake = Math.min(0.034, heavy * 0.0022);
      this.landKick = Math.min(3.6, heavy * 0.23);
      this.audio?.land(impact);
    }
  }

  _updateLook(dt) {
    const pending = Math.hypot(this.lookAccumX, this.lookAccumY);
    if (pending > 1e-6) {
      // Consume at most MAX_LOOK_PER_FRAME per rendered frame. The excess is
      // intentionally dropped: it is either a bad sample or a physically
      // impossible burst, and replaying it later would feel like a delayed jerk.
      const scale = Math.min(1, MAX_LOOK_PER_FRAME / pending);
      this.targetYaw = wrapAngle(
        this.targetYaw - this.lookAccumX * scale * LOOK_SENSITIVITY,
      );
      this.targetPitch = clamp(
        this.targetPitch - this.lookAccumY * scale * LOOK_SENSITIVITY,
        -1.34,
        1.34,
      );
      this.lookAccumX = 0;
      this.lookAccumY = 0;
    }

    const response = 1 - Math.exp(-27 * dt);
    // Always interpolate along the shortest arc. This makes the ±π seam
    // invisible during a full 360° turn.
    this.yaw = wrapAngle(this.yaw + wrapAngle(this.targetYaw - this.yaw) * response);
    this.pitch += (this.targetPitch - this.pitch) * response;
  }

  update(dt, elapsed) {
    dt = Math.min(dt, 1 / 30);
    this.fellThisFrame = false;
    this.overVoid = false;
    this._updateLook(dt);
    const contacts = new Set();
    // Cars and pedestrians have already advanced this frame. Separate from any
    // newly overlapping dynamic body before reading movement input.
    this._resolveDynamicPenetration(contacts);

    const rawInput = this._input();
    const staggered = this.knockbackTime > 0;
    if (staggered) {
      this.knockbackTime = Math.max(0, this.knockbackTime - dt);
      if (this.knockbackTime === 0 && this.knockbackIgnore) {
        const ignored = this.knockbackIgnore;
        if (!this._overlaps(ignored, this.pos.x, this.pos.z, PLAYER_RADIUS)) {
          this.knockbackIgnore = null;
        }
      }
    }
    const input = staggered
      ? { forward: 0, strafe: 0, sprint: false, keySprint: false, moving: false }
      : rawInput;
    // Sprint wind-up (keyboard Shift and touch joystick alike): the target
    // speed climbs from WALK_SPEED to the top running speed over
    // TOUCH_SPRINT_RAMP_SECONDS. Releasing sprint clears the ramp at once, but
    // a knockback stagger must not erase an already-earned wind-up.
    if (!rawInput.sprint) {
      this.touchSprintRamp = 0;
    } else if (rawInput.moving) {
      this.touchSprintRamp = Math.min(1, this.touchSprintRamp + dt / TOUCH_SPRINT_RAMP_SECONDS);
    }
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const dirX = forwardX * input.forward + rightX * input.strafe;
    const dirZ = forwardZ * input.forward + rightZ * input.strafe;
    const dirLength = Math.hypot(dirX, dirZ);
    const nx = dirLength > 0.001 ? dirX / dirLength : 0;
    const nz = dirLength > 0.001 ? dirZ / dirLength : 0;

    // Jump input can be buffered before the feet touch the pavement, and a
    // short coyote window makes stepping off the kerb forgiving.
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.onGround) this.coyote = COYOTE_TIME;
    else this.coyote = Math.max(0, this.coyote - dt);
    this.jumpedThisFrame = false;
    if (this.jumpBuffer > 0 && !staggered && !this.movementLocked && (this.onGround || this.coyote > 0)) {
      this.vel.y = JUMP_SPEED;
      this.onGround = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.jumpedThisFrame = true;
      this.airTime = 0;
      this.bobStrength *= 0.35;
    }

    const maxRunSpeed = this.maxRunSpeed;
    if (staggered) {
      // Keep most of the launched momentum; ground friction slowly bleeds it
      // off so the arc reads as a hit rather than a teleport.
      const drag = Math.exp(-0.9 * dt);
      this.vel.x *= drag;
      this.vel.z *= drag;
    } else {
      // Every input source follows the same wind-up ramp (0 = walking,
      // 1 = full running), then tops out at the equipment-adjusted run speed.
      const sprintFactor = input.sprint ? this.touchSprintRamp : 0;
      const targetSpeed = input.moving ? WALK_SPEED + (maxRunSpeed - WALK_SPEED) * sprintFactor : 0;
      const targetVelX = nx * targetSpeed;
      const targetVelZ = nz * targetSpeed;
      const lambda = this.onGround
        ? (input.moving ? ACCEL_GROUND : ACCEL_GROUND + 6)
        : ACCEL_AIR;
      const response = 1 - Math.exp(-lambda * dt);
      this.vel.x += (targetVelX - this.vel.x) * response;
      this.vel.z += (targetVelZ - this.vel.z) * response;
    }

    // Speed carried into this frame's movement: _moveHorizontal zeroes the
    // velocity component when a wall is hit, so the impact speed has to be
    // read before the collision resolves.
    const impactSpeed = Math.hypot(this.vel.x, this.vel.z);
    this._moveHorizontal(dt, this.vel.x * dt, this.vel.z * dt, contacts);

    let surface = this.city.surfaceInfoAt(this.pos.x, this.pos.z);
    this.currentSurface = surface.type;
    this.surfaceRoughness = surface.type === 'road' ? 0.62 : surface.type === 'park' ? 1.15 : 1;

    if (this.onGround && !this.jumpedThisFrame) {
      if (surface.height != null && surface.height >= this.pos.y - STEP_HEIGHT) {
        this.pos.y = surface.height;
        this.vel.y = 0;
      } else {
        this.onGround = false;
        this.coyote = 0;
      }
    }

    if (!this.onGround) {
      this.airTime += dt;
      this.vel.y -= GRAVITY * dt;
      this.pos.y += this.vel.y * dt;
      const nowSurface = this.city.surfaceInfoAt(this.pos.x, this.pos.z);
      if (nowSurface.height != null && this.pos.y <= nowSurface.height) {
        const impact = Math.max(0, -this.vel.y);
        this.pos.y = nowSurface.height;
        this.vel.y = 0;
        this._land(impact);
        surface = nowSurface;
        this.currentSurface = surface.type;
        this.surfaceRoughness = surface.type === 'road' ? 0.62 : surface.type === 'park' ? 1.15 : 1;
      }
    }

    if (this.onGround && (surface.type === 'pavement' || surface.type === 'park')) {
      this.lastSafeX = this.pos.x;
      this.lastSafeZ = this.pos.z;
    }

    if (this.pos.y < VOID_FALL_LIMIT) {
      this._respawnFromVoid();
      this.currentSurface = 'pavement';
      this.surfaceRoughness = 1;
      this.overVoid = false;
    } else {
      this.overVoid = surface.height == null;
    }

    const groundHeight = this.city.surfaceHeightAt(this.pos.x, this.pos.z);
    this.groundY = groundHeight == null ? -Infinity : groundHeight;

    const speed = Math.hypot(this.vel.x, this.vel.z);
    const speedRatio = clamp(speed / WALK_SPEED, 0, 1.6);
    const movingOnFoot = this.onGround && speed > 0.28;
    // Stop the frame a walk ends (or a jump starts): the last step was fired
    // early to offset audio latency and would otherwise still be on its way.
    if (!movingOnFoot && this.wasMovingOnFoot) this.audio?.stopFootsteps?.();
    this.wasMovingOnFoot = movingOnFoot;
    if (movingOnFoot) {
      const bobRate = 3.7 + 0.92 * speed;
      this.bobPhase += dt * bobRate;
      const stepIndex = Math.floor(this.bobPhase / Math.PI);
      if (stepIndex !== this.lastStepIndex) {
        this.lastStepIndex = stepIndex;
        if (this.bobStrength > 0.18) {
          this.stepCount++;
          this.footDip = Math.max(this.footDip, 0.0055 + speedRatio * 0.0018);
        }
      }
      // Audio output latency (tens of ms on phones, more inside a WebView)
      // would otherwise make every step land after the camera dip. Trigger
      // the sound that much earlier in the gait cycle so it reaches the
      // speaker together with the dip on screen.
      const leadSeconds = this.audio?.stepLeadTime?.() || 0;
      const soundIndex = Math.floor((this.bobPhase + leadSeconds * bobRate) / Math.PI);
      if (soundIndex !== this.lastSoundStepIndex) {
        this.lastSoundStepIndex = soundIndex;
        if (this.bobStrength > 0.18) {
          this.soundStepCount++;
          const pan = this.soundStepCount % 2 === 0 ? 0.22 : -0.22;
          this.audio?.step({ pan, surface: this.currentSurface, speed });
        }
      }
    }
    const bobTarget = movingOnFoot ? clamp(0.42 + speedRatio * 0.58, 0, 1.35) : 0;
    this.bobStrength = damp(this.bobStrength, this.bobEnabled ? bobTarget : 0, movingOnFoot ? 8.4 : 5.5, dt);
    this.footDip = damp(this.footDip, 0, 10.5, dt);

    // Landing and step damped suspension.
    const steps = 4;
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.landVelocity += (-105 * this.landOffset - 15.5 * this.landVelocity) * h;
      this.landOffset += this.landVelocity * h;
      this.landPitchVelocity += (-88 * this.landPitch - 13 * this.landPitchVelocity) * h;
      this.landPitch += this.landPitchVelocity * h;
    }
    this.landOffset = clamp(this.landOffset, -0.19, 0.07);
    this.landPitch = clamp(this.landPitch, -0.08, 0.05);
    this.landShake = damp(this.landShake, 0, 9, dt);
    this.landKick = damp(this.landKick, 0, 6.5, dt);

    // Camera feet follow slightly more slowly than the capsule for kerbs and
    // landings; in the air it follows tightly so jumps read clearly.
    this.cameraFeetY = this.onGround
      ? damp(this.cameraFeetY, this.pos.y, 17, dt)
      : this.pos.y;

    const targetFov = BASE_FOV
      + clamp((speed - WALK_SPEED * 0.7) * 0.95, 0, 3.7)
      + (this.onGround ? 0 : 0.5)
      - this.landKick;
    this.fov = damp(this.fov, targetFov, 5.2, dt);
    if (Math.abs(this.fov - this.camera.fov) > 0.008) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }

    // Double damage belongs to full-speed sprinting only: while the sprint is
    // still winding up or after easing off, impacts count as a normal walk.
    // Knockback (staggered input) never counts either.
    const sprintingAtImpact = input.moving && input.sprint
      && impactSpeed >= maxRunSpeed * SPRINT_DAMAGE_SPEED_RATIO;
    this._reportImpacts(contacts, sprintingAtImpact);
    this._applyCamera(dt, elapsed);
  }

  _applyCamera(dt, elapsed) {
    const influence = this.bobStrength * this.surfaceRoughness;
    const phase = this.bobPhase;
    const micro = this.bobEnabled ? influence : 0;
    const bobY = (
      Math.sin(phase * 2) * 0.022
      + Math.sin(phase * 4.12 + 1.2) * 0.0065
      + Math.sin(phase * 7.3 + 0.5) * 0.0022
    ) * influence
      + Math.sin(elapsed * 1.35) * 0.0012 * (this.bobStrength < 0.2 && this.onGround ? 1 : 0)
      - this.footDip * 0.55;
    const sway = (Math.cos(phase) * 0.017 + Math.sin(phase * 2 + 0.8) * 0.005) * influence;
    const microSway = Math.sin(phase * 5.1 + 1.3) * 0.0018 * micro;
    const rightSpeed = this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw);
    const strafeLean = clamp(-rightSpeed * 0.00055, -0.0032, 0.0032);
    const bobRoll = (Math.cos(phase) * 0.0026 + Math.sin(phase * 3.1 + 0.7) * 0.0008) * influence;
    const shake = this.landShake;
    const shakeX = Math.sin(elapsed * 43.0) * shake;
    const shakeRoll = Math.sin(elapsed * 37.0 + 1.1) * shake * 0.7;
    const bobPitch = (
      Math.sin(phase * 2 + 0.25) * 0.00125
      + Math.sin(phase * 5.3 + 0.6) * 0.00042
    ) * influence;

    const finalPitch = this.pitch + bobPitch + this.landPitch;
    const finalRoll = bobRoll + strafeLean + shakeRoll;
    this.camera.rotation.set(finalPitch, this.yaw, finalRoll);
    this.camera.position.set(
      this.pos.x + Math.cos(this.yaw) * (sway + microSway + shakeX),
      this.cameraFeetY + EYE_HEIGHT + bobY + this.landOffset,
      this.pos.z - Math.sin(this.yaw) * (sway + microSway + shakeX),
    );
  }

  syncCamera() {
    this.cameraFeetY = this.pos.y;
    this._applyCamera(0, performance.now() / 1000);
  }

  get heading() {
    return ((THREE.MathUtils.radToDeg(-this.yaw) % 360) + 360) % 360;
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  get state() {
    if (!this.onGround) return 'air';
    return this.speed > WALK_SPEED * 1.06 ? 'run' : this.speed > 0.3 ? 'walk' : 'idle';
  }

  setView({ x, z, yaw, pitch }) {
    if (typeof x === 'number') this.pos.x = x;
    if (typeof z === 'number') this.pos.z = z;
    if (typeof yaw === 'number') {
      this.yaw = wrapAngle(yaw);
      this.targetYaw = this.yaw;
    }
    if (typeof pitch === 'number') {
      this.pitch = pitch;
      this.targetPitch = pitch;
    }
    this.lookAccumX = 0;
    this.lookAccumY = 0;
    let ground = this.city.surfaceHeightAt(this.pos.x, this.pos.z);
    if (ground == null) {
      this.pos.x = this.spawn.x;
      this.pos.z = this.spawn.z;
      ground = this.city.surfaceHeightAt(this.pos.x, this.pos.z);
    }
    this.pos.y = ground == null ? 0 : ground;
    this.vel.set(0, 0, 0);
    this.onGround = true;
    this.knockbackTime = 0;
    this.knockbackIgnore = null;
    this.fellThisFrame = false;
    this.overVoid = false;
    this.previousContacts.clear();
    this.lastSafeX = this.pos.x;
    this.lastSafeZ = this.pos.z;
    this.cameraFeetY = this.pos.y;
    this.syncCamera();
  }

  debugState() {
    return {
      x: this.pos.x, y: this.pos.y, z: this.pos.z,
      yaw: this.yaw, pitch: this.pitch,
      speed: this.speed, onGround: this.onGround,
      bob: this.bobStrength, surface: this.currentSurface,
      voidRespawns: this.voidRespawns,
      lastSafeX: this.lastSafeX, lastSafeZ: this.lastSafeZ,
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
