import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY } from './config.js';
import { RNG } from './random.js';
import { createGlowTexture } from './textures.js';

const BOUND = CITY.BLOCK_COUNT * CITY.BLOCK_PITCH;
const LOOP_HALF = BOUND + 20;
const LOOP_LENGTH = LOOP_HALF * 2;
const ROAD_HALF = CITY.ROAD_WIDTH / 2;
// Zebra stripes sit 1.8 m beyond the carriageway edge and are 2.5 m deep.
// Waiting cars stop their nose behind the outer stripe, not on top of it.
const CROSSWALK_CENTER = ROAD_HALF + 1.8;
const CROSSWALK_HALF_DEPTH = 1.25;
const CROSSWALK_STOP_OFFSET = CROSSWALK_CENTER + CROSSWALK_HALF_DEPTH + 0.3;
const INTERSECTION_CLAIM_RANGE = 18;
const INTERSECTION_BRAKE = 6.5;
const FOLLOW_BRAKE = 6;
const FOLLOW_GAP = 1.5;
const SKY_HOVER_HEIGHT = 1.0;
const SKY_HOVER_BOB = 0.09;
const SKY_UPPER_LAYER_OFFSET = 5.5;
const SKY_UPPER_LAYER_BACK_OFFSET = 4.0;
const SKY_UPPER_LAYER_CHANCE = 0.5;
const UPPER_CAR_COLORS = [
  0x4f86a6, 0xc9cf9a, 0xd98e5f, 0x7a6aa6, 0x5fa38b,
  0xe6c26a, 0xb8695d, 0x8fa9c4, 0xa7b87a, 0xc58aa0,
];
const SKY_CROSSWALK_GREEN_SECONDS = 17;
const SKY_CROSSWALK_YELLOW_SECONDS = 1;
const SKY_CROSSWALK_TOTAL_SECONDS = SKY_CROSSWALK_GREEN_SECONDS + SKY_CROSSWALK_YELLOW_SECONDS;
// Raise the whole traffic speed band by 20%: the old 5.4–9.3 m/s range
// becomes 6.48–11.16 m/s, so both cruising and top speed scale together.
const SPEED_SCALE = 1.2;
const TAU = Math.PI * 2;
const wrapProgress = (value) => ((value + LOOP_HALF) % LOOP_LENGTH + LOOP_LENGTH) % LOOP_LENGTH - LOOP_HALF;
const EMPTY_CARS = Object.freeze([]);
const CAR_COLORS = [
  0xcabfa8, 0x9c3f2f, 0x31534e, 0x253641, 0xd6c28d,
  0x7d847b, 0x72453b, 0xa7b3aa, 0xbf7548, 0x4a5a67,
];

export class Traffic {
  constructor({ scene, seed, city = null, player = null }) {
    this.scene = scene;
    this.seed = seed;
    this.city = city;
    this.player = player;
    this.skyMode = false;
    this.rng = new RNG(seed ^ 0xca75);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.lanes = this._createLanes();
    this.count = this.lanes.reduce((sum, lane) => sum + lane.carsPerLane, 0);
    this.cars = [];
    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';

    this._buildMeshes();
    this._buildRoutes();
    this._buildIntersections();
    this._deconflictInitialPositions();
    this.colliders = this.cars.map(() => ({ minX: 0, maxX: 0, minZ: 0, maxZ: 0, kind: 'car' }));
    this.update(0, 0, null);
  }

  _createLanes() {
    const lanes = [];
    for (const line of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) {
      for (const axis of ['z', 'x']) {
        for (const direction of [-1, 1]) {
          const absLine = Math.abs(line);
          const carsPerLane = absLine === 0 ? 12 : absLine <= 2 ? 6 : 3;
          lanes.push({
            line,
            axis,
            direction,
            road: line * CITY.BLOCK_PITCH,
            carsPerLane,
            speed: this.rng.float(5.4, 9.3) * SPEED_SCALE,
            start: this.rng.float(-LOOP_HALF, LOOP_HALF),
            targetSpeed: 0,
            cars: [],
          });
        }
      }
    }
    return lanes;
  }

  _buildMeshes() {
    const body = new RoundedBoxGeometry(1.82, 0.56, 4.25, 3, 0.2);
    body.translate(0, 0.53, 0);
    const roof = new RoundedBoxGeometry(1.4, 0.1, 1.75, 2, 0.06);
    roof.translate(0, 1.31, -0.2);
    const bodyGeometry = mergeGeometries([body, roof], false);
    body.dispose();
    roof.dispose();

    const cabin = new RoundedBoxGeometry(1.56, 0.64, 2.12, 3, 0.15);
    cabin.translate(0, 1.0, -0.18);

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheels = [];
    for (const sx of [-0.9, 0.9]) {
      for (const sz of [-1.4, 1.4]) {
        const w = wheelGeo.clone();
        w.translate(sx, 0.33, sz);
        wheels.push(w);
      }
    }
    const wheelGeometry = mergeGeometries(wheels, false);
    for (const w of wheels) w.dispose();
    wheelGeo.dispose();

    const headGeo = new THREE.BoxGeometry(0.38, 0.13, 0.055);
    const heads = [];
    for (const sx of [-0.58, 0.58]) {
      const h = headGeo.clone();
      h.translate(sx, 0.58, 2.13);
      heads.push(h);
    }
    const headlightGeometry = mergeGeometries(heads, false);
    for (const h of heads) h.dispose();
    headGeo.dispose();

    const tailGeo = new THREE.BoxGeometry(0.34, 0.12, 0.05);
    const tails = [];
    for (const sx of [-0.62, 0.62]) {
      const t = tailGeo.clone();
      t.translate(sx, 0.59, -2.12);
      tails.push(t);
    }
    const taillightGeometry = mergeGeometries(tails, false);
    for (const t of tails) t.dispose();
    tailGeo.dispose();

    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.38, metalness: 0.35,
      vertexColors: false, envMapIntensity: 1.0,
    });
    const glassMaterial = new THREE.MeshStandardMaterial({
      color: 0x243b3f, roughness: 0.15, metalness: 0.55,
      envMapIntensity: 1.45,
    });
    const wheelMaterial = new THREE.MeshStandardMaterial({
      color: 0x171b1b, roughness: 0.88, metalness: 0.02,
    });
    const headMaterial = new THREE.MeshBasicMaterial({
      color: 0xffdfaa, toneMapped: false, fog: true,
    });
    const tailMaterial = new THREE.MeshBasicMaterial({
      color: 0xd4513e, toneMapped: false, fog: true,
    });

    this.bodyMesh = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, this.count);
    this.cabinMesh = new THREE.InstancedMesh(cabin, glassMaterial, this.count);
    this.wheelMesh = new THREE.InstancedMesh(wheelGeometry, wheelMaterial, this.count);
    this.headMesh = new THREE.InstancedMesh(headlightGeometry, headMaterial, this.count);
    this.tailMesh = new THREE.InstancedMesh(taillightGeometry, tailMaterial, this.count);
    for (const mesh of [this.bodyMesh, this.cabinMesh, this.wheelMesh, this.headMesh, this.tailMesh]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
    }
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.cabinMesh.castShadow = true;
    this.cabinMesh.receiveShadow = true;
    this.wheelMesh.castShadow = true;
    this.headMesh.castShadow = false;
    this.tailMesh.castShadow = false;

    // Sky difficulty stacks a second purely visual car layer above the
    // hovering traffic; it shares the route/color but has no wheels and no
    // colliders.
    this.upperBodyMesh = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, this.count);
    this.upperCabinMesh = new THREE.InstancedMesh(cabin, glassMaterial, this.count);
    this.upperHeadMesh = new THREE.InstancedMesh(headlightGeometry, headMaterial, this.count);
    this.upperTailMesh = new THREE.InstancedMesh(taillightGeometry, tailMaterial, this.count);
    this.upperMeshes = [
      this.upperBodyMesh, this.upperCabinMesh, this.upperHeadMesh, this.upperTailMesh,
    ];
    for (const mesh of this.upperMeshes) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.visible = false;
      this.group.add(mesh);
    }
    this.upperBodyMesh.castShadow = true;
    this.upperBodyMesh.receiveShadow = true;
    this.upperCabinMesh.castShadow = true;
    this.upperCabinMesh.receiveShadow = true;
    this.upperHeadMesh.castShadow = false;
    this.upperTailMesh.castShadow = false;

    const glow = createGlowTexture();
    const positions = new Float32Array(this.count * 2 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.lightPoints = new THREE.Points(geo, new THREE.PointsMaterial({
      map: glow,
      color: 0xffd6a0,
      size: 1.0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));
    this.lightPoints.frustumCulled = false;
    this.group.add(this.lightPoints);

    const upperPositions = new Float32Array(this.count * 2 * 3);
    const upperGeo = new THREE.BufferGeometry();
    upperGeo.setAttribute('position', new THREE.BufferAttribute(upperPositions, 3));
    this.upperLightPoints = new THREE.Points(upperGeo, new THREE.PointsMaterial({
      map: glow,
      color: 0xffd6a0,
      size: 1.0,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));
    this.upperLightPoints.frustumCulled = false;
    this.upperLightPoints.visible = false;
    this.group.add(this.upperLightPoints);
  }

  _buildRoutes() {
    const palette = CAR_COLORS.map((value) => new THREE.Color(value));
    this.roadCars = new Map();
    let index = 0;
    for (const lane of this.lanes) {
      const spacing = LOOP_LENGTH / lane.carsPerLane;
      // Multiple vehicles per lane are placed at a fixed spacing and share a
      // speed. That makes the denser traffic look like actual flow instead of
      // cars driving through one another.
      for (let slot = 0; slot < lane.carsPerLane; slot++) {
        const scale = this.rng.float(0.92, 1.14);
        const car = {
          line: lane.line,
          axis: lane.axis,
          direction: lane.direction,
          road: lane.road,
          lane,
          speed: lane.speed,
          baseSpeed: lane.speed,
          scale,
          halfLength: 2.16 * scale + 0.08,
          progress: wrapProgress(lane.start + slot * spacing),
          phase: this.rng.float(0, TAU),
          color: palette[Math.floor(this.rng.float(0, palette.length))],
          claim: null,
          intersectionList: null,
        };
        this.cars.push(car);
        lane.cars.push(car);
        const roadKey = `${car.axis}:${car.line}`;
        let roadList = this.roadCars.get(roadKey);
        if (!roadList) {
          roadList = [];
          this.roadCars.set(roadKey, roadList);
        }
        roadList.push(car);
        this.bodyMesh.setColorAt(index, car.color);
        index++;
      }
    }
    if (this.bodyMesh.instanceColor) this.bodyMesh.instanceColor.needsUpdate = true;

    const upperPalette = UPPER_CAR_COLORS.map((value) => new THREE.Color(value));
    const upperRng = new RNG((this.seed ^ 0x51a7e5) >>> 0);
    let upperCount = 0;
    for (const car of this.cars) {
      if (!upperRng.bool(SKY_UPPER_LAYER_CHANCE)) {
        car.upperIndex = -1;
        car.upperColor = null;
        continue;
      }
      car.upperIndex = upperCount;
      car.upperColor = upperPalette[Math.floor(upperRng.float(0, upperPalette.length))];
      this.upperBodyMesh.setColorAt(upperCount, car.upperColor);
      upperCount++;
    }
    this.upperCount = upperCount;
    for (const mesh of this.upperMeshes) mesh.count = upperCount;
    this.upperLightPoints.geometry.setDrawRange(0, upperCount * 2);
    if (this.upperBodyMesh.instanceColor) this.upperBodyMesh.instanceColor.needsUpdate = true;
  }

  _lanePosition(car) {
    const fx = car.axis === 'z' ? 0 : car.direction;
    const fz = car.axis === 'z' ? car.direction : 0;
    const rightX = -fz;
    const rightZ = fx;
    if (car.axis === 'z') {
      return { x: car.road + rightX * 2.7, z: car.progress, fx, fz, rightX, rightZ };
    }
    return { x: car.progress, z: car.road + rightZ * 2.7, fx, fz, rightX, rightZ };
  }

  _buildIntersections() {
    this.intersections = [];
    this.intersectionMap = new Map();
    const rows = new Map();
    const cols = new Map();
    const minLine = -CITY.BLOCK_COUNT + 1;
    const maxLine = CITY.BLOCK_COUNT - 1;
    for (let ix = minLine; ix <= maxLine; ix++) {
      for (let iz = minLine; iz <= maxLine; iz++) {
        const intersection = {
          ix,
          iz,
          cx: ix * CITY.BLOCK_PITCH,
          cz: iz * CITY.BLOCK_PITCH,
          ownerAxis: null,
          lastServedAxis: null,
          grantAxis: null,
          // Pedestrians standing on a crosswalk across an axis' road set these
          // holds every frame; that axis may not claim a new turn until clear.
          holdX: false,
          holdZ: false,
          skyHoldX: false,
          skyHoldZ: false,
          solidAxis: null,
          skyPhaseTime: 0,
          skyPendingAxis: null,
          skySignalX: null,
          skySignalZ: null,
          _demandX: 0,
          _demandZ: 0,
          claims: new Set(),
        };
        this.intersections.push(intersection);
        this.intersectionMap.set(`${ix},${iz}`, intersection);
        if (!rows.has(ix)) rows.set(ix, []);
        rows.get(ix).push(intersection);
        if (!cols.has(iz)) cols.set(iz, []);
        cols.get(iz).push(intersection);
      }
    }
    for (const car of this.cars) {
      car.intersectionList = car.axis === 'z' ? rows.get(car.line) : cols.get(car.line);
    }
  }

  getIntersection(ix, iz) {
    return this.intersectionMap?.get(`${ix},${iz}`) || null;
  }

  carsOnRoad(axis, line) {
    return this.roadCars?.get(`${axis}:${line}`) || EMPTY_CARS;
  }

  // Crosswalk holds are rebuilt by Pedestrians.update() every frame and read
  // by the next traffic step, so a pedestrian on the stripes keeps the cars of
  // that road from claiming a fresh turn through the intersection.
  resetCrosswalkHolds() {
    for (const intersection of this.intersections) {
      intersection.holdX = false;
      intersection.holdZ = false;
    }
  }

  holdCrosswalk(ix, iz, axis) {
    const intersection = this.getIntersection(ix, iz);
    if (!intersection) return;
    if (axis === 'x') intersection.holdX = true;
    else if (axis === 'z') intersection.holdZ = true;
  }

  setSkyMode(enabled) {
    const on = Boolean(enabled);
    if (this.skyMode === on) return;
    this.skyMode = on;
    if (this.wheelMesh) this.wheelMesh.visible = !on;
    for (const mesh of this.upperMeshes || []) mesh.visible = on;
    if (this.upperLightPoints) this.upperLightPoints.visible = on;
    for (const intersection of this.intersections || []) {
      intersection.solidAxis = null;
      intersection.skyPendingAxis = null;
      intersection.skyPhaseTime = 0;
      intersection.skyHoldX = false;
      intersection.skyHoldZ = false;
      intersection.skySignalX = null;
      intersection.skySignalZ = null;
    }
    if (on) {
      this._initializeSkyCrosswalks();
      this.update(0, 0);
    }
  }

  _initializeSkyCrosswalks() {
    if (!this.intersections) return;
    for (const intersection of this.intersections) {
      intersection.solidAxis = 'x';
      intersection.skyPendingAxis = null;
      intersection.skyPhaseTime = 0;
      intersection.skySignalX = null;
      intersection.skySignalZ = null;
      this._applySkySolid(intersection);
      this._applySkySignals(intersection);
    }
  }

  _applySkySolid(intersection) {
    if (!this.city) return;
    const axis = intersection.solidAxis;
    this.city.setCrosswalkSolid(intersection.ix, intersection.iz, 'x', axis === 'x');
    this.city.setCrosswalkSolid(intersection.ix, intersection.iz, 'z', axis === 'z');
  }

  _applySkySignals(intersection) {
    if (!this.city) return;
    const axis = intersection.solidAxis;
    const activeColor = axis === null
      ? 'red'
      : (intersection.skyPhaseTime >= SKY_CROSSWALK_GREEN_SECONDS ? 'yellow' : 'green');
    const signalX = axis === 'x' ? activeColor : 'red';
    const signalZ = axis === 'z' ? activeColor : 'red';
    if (signalX !== intersection.skySignalX) {
      intersection.skySignalX = signalX;
      this.city.setCrosswalkLight(intersection.ix, intersection.iz, 'x', signalX);
    }
    if (signalZ !== intersection.skySignalZ) {
      intersection.skySignalZ = signalZ;
      this.city.setCrosswalkLight(intersection.ix, intersection.iz, 'z', signalZ);
    }
  }

  isCrosswalkSolid(ix, iz, axis) {
    if (!this.skyMode) return true;
    if (this.city) return this.city.isCrosswalkSolid(ix, iz, axis);
    return false;
  }

  skyCrosswalkRemaining(ix, iz, axis) {
    if (!this.skyMode) return Infinity;
    const intersection = this.getIntersection(ix, iz);
    if (!intersection || intersection.solidAxis !== axis || intersection.skyPendingAxis !== null) {
      return 0;
    }
    return Math.max(0, SKY_CROSSWALK_TOTAL_SECONDS - intersection.skyPhaseTime);
  }

  // Fixed-time sky crosswalk schedule: a crosswalk exists only during its
  // green + yellow phase (yellow is the final second). Vehicles on the road it
  // crosses are held for that whole time. Nobody extends the phase; NPCs check
  // the remaining time before stepping on and wait at the kerb if it is short.
  _prepareSkyTrafficHolds(dt) {
    for (const intersection of this.intersections) {
      if (intersection.skyPendingAxis !== null) {
        intersection.skyHoldX = true;
        intersection.skyHoldZ = true;
        continue;
      }
      const axis = intersection.solidAxis;
      if (axis === null) {
        intersection.skyHoldX = true;
        intersection.skyHoldZ = true;
        continue;
      }
      intersection.skyHoldX = axis === 'x';
      intersection.skyHoldZ = axis === 'z';
      intersection.skyPhaseTime += dt;
    }
  }

  _updateSkyCrosswalks() {
    for (const intersection of this.intersections) {
      if (intersection.skyPendingAxis !== null) {
        this._applySkySignals(intersection);
        if (intersection.ownerAxis === null && intersection.claims.size === 0) {
          intersection.solidAxis = intersection.skyPendingAxis;
          intersection.skyPendingAxis = null;
          intersection.skyPhaseTime = 0;
          this._applySkySolid(intersection);
          this._applySkySignals(intersection);
        }
        continue;
      }
      if (intersection.solidAxis === null) {
        intersection.solidAxis = 'x';
        intersection.skyPhaseTime = 0;
        this._applySkySolid(intersection);
      }
      if (intersection.skyPhaseTime >= SKY_CROSSWALK_TOTAL_SECONDS) {
        const active = intersection.solidAxis;
        const next = active === 'x' ? 'z' : 'x';
        intersection.solidAxis = null;
        intersection.skyPendingAxis = next;
        intersection.skyPhaseTime = 0;
        this._applySkySolid(intersection);
        if (intersection.ownerAxis === null && intersection.claims.size === 0) {
          intersection.solidAxis = next;
          intersection.skyPendingAxis = null;
          this._applySkySolid(intersection);
        }
      }
      this._applySkySignals(intersection);
    }
  }

  _deconflictInitialPositions() {
    // The first frame must not begin with a car straddling an intersection.
    // Shift such cars just beyond the box before anything is rendered.
    for (const car of this.cars) {
      for (let pass = 0; pass < 2; pass++) {
        for (const intersection of car.intersectionList) {
          const center = car.axis === 'z' ? intersection.cz : intersection.cx;
          const clearance = CROSSWALK_STOP_OFFSET + car.halfLength + 0.6;
          if (Math.abs(car.progress - center) < clearance) {
            car.progress = wrapProgress(center + car.direction * clearance);
          }
        }
      }
    }
  }

  _intersectionAhead(car) {
    let intersection = null;
    let bestDistance = Infinity;
    for (const candidate of car.intersectionList) {
      const center = car.axis === 'z' ? candidate.cz : candidate.cx;
      let distance = (center - car.progress) * car.direction;
      distance = ((distance % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH;
      if (distance < bestDistance) {
        bestDistance = distance;
        intersection = candidate;
      }
    }
    return { intersection, distance: bestDistance };
  }

  _updateIntersectionClaims() {
    // 1. Release intersections only after the claiming car's rear has cleared
    //    the whole crossing box. Remember which axis just had its turn so the
    //    next free turn can go to the other axis instead of letting one dense
    //    stream starve the cross street forever.
    for (const intersection of this.intersections) {
      for (const car of [...intersection.claims]) {
        const center = car.axis === 'z' ? intersection.cz : intersection.cx;
        const relative = (car.progress - center) * car.direction;
        if (relative > ROAD_HALF + car.halfLength + 0.5) {
          intersection.claims.delete(car);
          car.claim = null;
        }
      }
      if (intersection.claims.size === 0 && intersection.ownerAxis !== null) {
        intersection.lastServedAxis = intersection.ownerAxis;
        intersection.ownerAxis = null;
      }
      intersection._demandX = 0;
      intersection._demandZ = 0;
      intersection.grantAxis = null;
    }

    // 2. Collect approaching cars. A car only counts as claimable when there
    //    is enough room past the box for it to clear the crossing completely:
    //    if the lane ahead is backed up, the car waits before the stop line
    //    instead of stopping inside the junction and gridlocking cross traffic.
    const pending = [];
    for (const car of this.cars) {
      car._approach = null;
      if (car.claim) continue;
      const ahead = this._intersectionAhead(car);
      const intersection = ahead.intersection;
      if (!intersection) continue;
      const stopOffset = CROSSWALK_STOP_OFFSET + car.halfLength;
      const stopDistance = ahead.distance - stopOffset;
      if (stopDistance >= INTERSECTION_CLAIM_RANGE) continue;
      let boxRoom = true;
      const follow = this._leaderFor(car);
      if (follow) {
        // Car centre must reach ROAD_HALF + 0.5 + halfLength past the junction
        // centre, while still leaving FOLLOW_GAP to the leader's tail.
        const clearance = ROAD_HALF + 0.5 + car.halfLength * 2
          + follow.leader.halfLength + FOLLOW_GAP;
        boxRoom = follow.gap >= ahead.distance + clearance;
      }
      car._approach = { intersection, stopDistance, stopOffset, boxRoom };
      pending.push(car);
      if (boxRoom && intersection.ownerAxis === null) {
        if (car.axis === 'x') intersection._demandX += 1;
        else intersection._demandZ += 1;
      }
    }

    // 3. Free intersections pick one axis per turn. When both axes are waiting
    //    the axis that did not just go wins; pedestrian holds remove an axis
    //    from eligibility while someone is on its crosswalk.
    for (const intersection of this.intersections) {
      if (intersection.ownerAxis !== null) continue;
      const holdX = intersection.holdX || intersection.skyHoldX;
      const holdZ = intersection.holdZ || intersection.skyHoldZ;
      const demandX = holdX ? 0 : intersection._demandX;
      const demandZ = holdZ ? 0 : intersection._demandZ;
      if (demandX === 0 && demandZ === 0) continue;
      if (demandX > 0 && demandZ > 0) {
        intersection.grantAxis = intersection.lastServedAxis === 'x'
          ? 'z'
          : intersection.lastServedAxis === 'z'
            ? 'x'
            : (demandX >= demandZ ? 'x' : 'z');
      } else {
        intersection.grantAxis = demandX > 0 ? 'x' : 'z';
      }
    }

    for (const car of pending) {
      const approach = car._approach;
      if (!approach || !approach.boxRoom) continue;
      const intersection = approach.intersection;
      const held = car.axis === 'x'
        ? (intersection.holdX || intersection.skyHoldX)
        : (intersection.holdZ || intersection.skyHoldZ);
      if (held) continue;
      const mayEnter = intersection.ownerAxis === car.axis
        || (intersection.ownerAxis === null && intersection.grantAxis === car.axis);
      if (!mayEnter) continue;
      if (intersection.ownerAxis === null) {
        intersection.ownerAxis = car.axis;
        intersection.grantAxis = null;
      }
      intersection.claims.add(car);
      car.claim = intersection;
      car._approach = null;
    }
  }

  _leaderFor(car) {
    let leader = null;
    let gap = Infinity;
    for (const other of car.lane.cars) {
      if (other === car) continue;
      let distance = (other.progress - car.progress) * car.direction;
      distance = ((distance % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH;
      if (distance > 1e-4 && distance < gap) {
        gap = distance;
        leader = other;
      }
    }
    return leader ? { leader, gap } : null;
  }

  update(dt, elapsed) {
    dt = Math.min(dt, 1 / 25);
    const dummy = this.dummy;
    const lightPositions = this.lightPoints.geometry.attributes.position.array;
    const upperLightPositions = this.upperLightPoints.geometry.attributes.position.array;

    // Traffic no longer brakes for the player: stepping into a lane is
    // dangerous, and a moving car launches the player on contact.
    for (const lane of this.lanes) lane.targetSpeed = lane.speed;

    if (this.skyMode) this._prepareSkyTrafficHolds(dt);
    this._updateIntersectionClaims();
    if (this.skyMode) this._updateSkyCrosswalks();

    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const lane = car.lane;
      const follow = this._leaderFor(car);
      let targetSpeed = lane.targetSpeed;

      if (follow) {
        const clearance = follow.gap - car.halfLength - follow.leader.halfLength;
        const followSpeed = clearance <= FOLLOW_GAP
          ? 0
          : Math.sqrt(2 * FOLLOW_BRAKE * Math.max(0, clearance - FOLLOW_GAP));
        if (followSpeed < targetSpeed) targetSpeed = followSpeed;
      }

      if (car._approach && !car.claim) {
        const stopDistance = car._approach.stopDistance;
        const yieldSpeed = stopDistance <= 0.4
          ? 0
          : Math.sqrt(2 * INTERSECTION_BRAKE * Math.max(0, stopDistance - 0.4));
        if (yieldSpeed < targetSpeed) targetSpeed = yieldSpeed;
      }

      const rate = targetSpeed < car.speed ? 6.2 : 1.25;
      car.speed += (targetSpeed - car.speed) * (1 - Math.exp(-rate * dt));
      if (targetSpeed === 0 && car.speed < 0.12) car.speed = 0;
      let nextProgress = wrapProgress(car.progress + car.direction * car.speed * dt);

      // Never cross a yield line while another axis owns the crossing.
      if (car._approach && !car.claim) {
        const { intersection, stopOffset } = car._approach;
        const center = car.axis === 'z' ? intersection.cz : intersection.cx;
        const stopCoord = wrapProgress(center - car.direction * stopOffset);
        let distanceToStop = ((stopCoord - car.progress) * car.direction
          % LOOP_LENGTH + LOOP_LENGTH) % LOOP_LENGTH;
        if (distanceToStop > 1e-4 && car.speed * dt >= distanceToStop) {
          nextProgress = stopCoord;
          car.speed = 0;
        }
      }

      // Keep a hard safety gap behind the car ahead in the same lane.
      if (follow) {
        const minGap = car.halfLength + follow.leader.halfLength + 0.6;
        let gapNow = ((follow.leader.progress - car.progress) * car.direction
          % LOOP_LENGTH + LOOP_LENGTH) % LOOP_LENGTH;
        let nextGap = ((follow.leader.progress - nextProgress) * car.direction
          % LOOP_LENGTH + LOOP_LENGTH) % LOOP_LENGTH;
        if (nextGap < minGap) {
          if (gapNow > minGap) {
            nextProgress = wrapProgress(follow.leader.progress - car.direction * minGap);
          } else {
            nextProgress = car.progress;
          }
          car.speed = 0;
        }
      }

      car.progress = nextProgress;
      const pos = this._lanePosition(car);
      const x = car.axis === 'z' ? pos.x : car.progress;
      const z = car.axis === 'z' ? car.progress : pos.z;
      const yaw = Math.atan2(pos.fx, pos.fz);

      const suspension = Math.sin(elapsed * 9.5 + car.phase) * 0.0045 * Math.min(1, car.speed / 5);
      const hover = this.skyMode
        ? SKY_HOVER_HEIGHT + Math.sin(elapsed * 1.7 + car.phase) * SKY_HOVER_BOB
          + Math.sin(elapsed * 2.9 + car.phase * 0.6) * SKY_HOVER_BOB * 0.35
        : 0;
      dummy.position.set(x, this.skyMode ? hover : suspension, z);
      dummy.rotation.set(
        Math.sin(elapsed * 6.7 + car.phase) * 0.0012
          + (this.skyMode ? Math.sin(elapsed * 1.1 + car.phase * 0.7) * 0.018 : 0),
        yaw,
        Math.sin(elapsed * 8.2 + car.phase) * 0.0018
          + (this.skyMode ? Math.sin(elapsed * 1.4 + car.phase) * 0.026 : 0),
      );
      dummy.scale.setScalar(car.scale);
      dummy.updateMatrix();
      this.bodyMesh.setMatrixAt(i, dummy.matrix);
      this.cabinMesh.setMatrixAt(i, dummy.matrix);
      if (!this.skyMode) this.wheelMesh.setMatrixAt(i, dummy.matrix);
      this.headMesh.setMatrixAt(i, dummy.matrix);
      this.tailMesh.setMatrixAt(i, dummy.matrix);

      // Headlamp glow just in front of each lamp.
      const ix = i * 6;
      const forwardX = Math.sin(yaw);
      const forwardZ = Math.cos(yaw);
      const sideX = Math.cos(yaw);
      const sideZ = -Math.sin(yaw);
      const lightY = (this.skyMode ? hover : 0) + 0.6 * car.scale;
      for (let s = 0; s < 2; s++) {
        const offset = s === 0 ? -0.58 : 0.58;
        lightPositions[ix + s * 3] = x + forwardX * 2.4 + sideX * offset;
        lightPositions[ix + s * 3 + 1] = lightY;
        lightPositions[ix + s * 3 + 2] = z + forwardZ * 2.4 + sideZ * offset;
      }

      const upperSlot = car.upperIndex;
      if (this.skyMode && upperSlot >= 0) {
        const upperProgress = wrapProgress(car.progress - car.direction * SKY_UPPER_LAYER_BACK_OFFSET);
        const upperX = car.axis === 'z' ? x : upperProgress;
        const upperZ = car.axis === 'z' ? upperProgress : z;
        const upperHover = hover + SKY_UPPER_LAYER_OFFSET
          + Math.sin(elapsed * 1.35 + car.phase * 1.3) * SKY_HOVER_BOB * 0.5;
        dummy.position.set(upperX, upperHover, upperZ);
        dummy.rotation.set(
          Math.sin(elapsed * 0.95 + car.phase * 0.8) * 0.02,
          yaw,
          Math.sin(elapsed * 1.2 + car.phase * 1.1) * 0.024,
        );
        dummy.scale.setScalar(car.scale);
        dummy.updateMatrix();
        this.upperBodyMesh.setMatrixAt(upperSlot, dummy.matrix);
        this.upperCabinMesh.setMatrixAt(upperSlot, dummy.matrix);
        this.upperHeadMesh.setMatrixAt(upperSlot, dummy.matrix);
        this.upperTailMesh.setMatrixAt(upperSlot, dummy.matrix);
        const upperLightY = upperHover + 0.6 * car.scale;
        const uix = upperSlot * 6;
        for (let s = 0; s < 2; s++) {
          const offset = s === 0 ? -0.58 : 0.58;
          upperLightPositions[uix + s * 3] = upperX + forwardX * 2.4 + sideX * offset;
          upperLightPositions[uix + s * 3 + 1] = upperLightY;
          upperLightPositions[uix + s * 3 + 2] = upperZ + forwardZ * 2.4 + sideZ * offset;
        }
      }

      // The car body is axis aligned on this grid, so a slightly padded AABB is
      // enough for player collision and cheaper than an oriented box.
      const collider = this.colliders[i];
      const halfWidth = 0.99 * car.scale + 0.08;
      const halfLength = 2.16 * car.scale + 0.08;
      collider.x = x;
      collider.z = z;
      collider.speed = car.speed;
      collider.dirX = pos.fx;
      collider.dirZ = pos.fz;
      if (car.axis === 'z') {
        collider.minX = x - halfWidth;
        collider.maxX = x + halfWidth;
        collider.minZ = z - halfLength;
        collider.maxZ = z + halfLength;
      } else {
        collider.minX = x - halfLength;
        collider.maxX = x + halfLength;
        collider.minZ = z - halfWidth;
        collider.maxZ = z + halfWidth;
      }
    }

    const meshesToUpdate = [this.bodyMesh, this.cabinMesh, this.wheelMesh, this.headMesh, this.tailMesh];
    // Upper meshes are compactly indexed by car.upperIndex; unused capacity is
    // excluded through InstancedMesh.count / geometry drawRange.
    if (this.skyMode) meshesToUpdate.push(...this.upperMeshes);
    for (const mesh of meshesToUpdate) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.lightPoints.geometry.attributes.position.needsUpdate = true;
    if (this.skyMode) this.upperLightPoints.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          for (const value of Object.values(material)) {
            if (value && value.isTexture) value.dispose();
          }
          material.dispose();
        }
      }
    });
  }
}
