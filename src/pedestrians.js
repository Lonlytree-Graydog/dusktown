import * as THREE from 'three';
import { CITY } from './config.js';
import { RNG } from './random.js';
import { createExclamationTexture } from './textures.js';
import { TRADE_RULES, buildTraderTrades } from './traders.js';

const { PI, cos, sin, hypot, min, max } = Math;
const TAU = Math.PI * 2;
const P = CITY.BLOCK_PITCH;
const N = CITY.BLOCK_COUNT;
const BOUND = N * P;
const LOOP_LENGTH = 2 * (BOUND + 20);
const ROAD_HALF = CITY.ROAD_WIDTH / 2;
// Matches the road markings in city.js: zebra stripes are centred 1.8 m past
// the carriageway edge. Pedestrians step off the kerb 0.15 m outside the road.
const CROSSWALK_OFFSET = ROAD_HALF + 1.8;
const CURB_OFFSET = ROAD_HALF + 0.15;
const SIDEWALK_RING = 13.2;
const SIDEWALK_LEVEL = CITY.SIDEWALK_HEIGHT + 0.002;
const ROAD_LEVEL = 0.004;
// A pedestrian only steps onto the road when the crossing road's cars have no
// right of way and nothing is rolling within 14 m of the zebra; if a car does
// start moving while they are on the stripes they freeze until it is clear.
const CROSSWALK_START_CLEARANCE = 14;
const CROSSWALK_DANGER_CLEARANCE = 10;
const CAR_MOVING_SPEED = 0.25;
const SKY_CROSSWALK_TIME_MARGIN = 0.4;
const ROAMER_COUNT = 100;
const BLOCK_MIN = -N;
const BLOCK_MAX = N - 1;

const CLOTHES = [0x813f32, 0x31524d, 0xd6c3a0, 0x2e4353, 0xb4894e, 0x5e604c, 0x796987, 0x8d6d57];
const PANTS = [0x303539, 0x434037, 0x282f36, 0x5a5145];
const SKIN = [0xc8a17d, 0xb48766, 0xe0bd9b, 0x8b6549, 0xd1a987];
const HAIR = [0x2c241d, 0x49372a, 0x171919, 0x69503a];
// One marked trader per selected classic loop: ten of the fourteen loops carry
// a talkable resident, from the park out to the four compass directions and
// the two far corners the player is most likely to reach first.
const NPC_PATH_INDICES = [0, 1, 4, 5, 6, 7, 8, 9, 10, 11];
// Every other walker roams the whole city: sidewalk rings around all 100
// blocks, joined by the four zebra crossings at every intersection. With one
// hundred roamers every block starts with exactly one walker.
const PEOPLE_CAPACITY = NPC_PATH_INDICES.length + ROAMER_COUNT;

class LoopPath {
  constructor(points) {
    this.points = points;
    this.segments = [];
    this.total = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      this.segments.push({ a, dx, dz, length });
      this.total += length;
    }
  }

  sample(distance, out) {
    let d = ((distance % this.total) + this.total) % this.total;
    for (const segment of this.segments) {
      if (d <= segment.length) {
        const t = d / segment.length;
        out.x = segment.a[0] + segment.dx * t;
        out.z = segment.a[1] + segment.dz * t;
        out.tx = segment.dx / segment.length;
        out.tz = segment.dz / segment.length;
        return out;
      }
      d -= segment.length;
    }
    const segment = this.segments[this.segments.length - 1];
    out.x = segment.a[0] + segment.dx;
    out.z = segment.a[1] + segment.dz;
    out.tx = segment.dx / segment.length;
    out.tz = segment.dz / segment.length;
    return out;
  }
}

function makePolyline(points) {
  const cum = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    cum.push(total);
  }
  return { points, cum, length: total };
}

function samplePolyline(polyline, distance, out) {
  const d = max(0, min(polyline.length, distance));
  const { points, cum } = polyline;
  let i = 1;
  // At an exact corner prefer the outgoing segment, so a pedestrian waiting
  // at the kerb faces across the road rather than back along the approach.
  while (i < cum.length - 1 && d >= cum[i]) i++;
  const a = points[i - 1];
  const b = points[i];
  const segLength = cum[i] - cum[i - 1];
  const t = segLength > 1e-9 ? (d - cum[i - 1]) / segLength : 0;
  out.x = a[0] + (b[0] - a[0]) * t;
  out.z = a[1] + (b[1] - a[1]) * t;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  out.tx = dx / len;
  out.tz = dz / len;
  return out;
}

function loopDistance(a, b) {
  const d = Math.abs(a - b) % LOOP_LENGTH;
  return d > LOOP_LENGTH / 2 ? LOOP_LENGTH - d : d;
}

/**
 * 110 instanced pedestrians keep the sidewalks from feeling like an
 * architectural model. Ten marked residents still circle their classic loops;
 * the other hundred roam the entire city on a graph of block-sidewalk rings
 * joined by the zebra crossings at every intersection. They wait at the kerb
 * while cars are moving through, cross while those cars are held, and freeze
 * on the stripes if a car starts rolling. Five draw calls cover every coat,
 * head, leg and arm.
 */
export class Pedestrians {
  constructor({ scene, seed, traffic = null }) {
    this.scene = scene;
    this.seed = seed;
    this.traffic = traffic;
    this.rng = new RNG(seed ^ 0x9e1e);
    this.group = new THREE.Group();
    this.group.name = 'pedestrians';
    scene.add(this.group);
    this.peds = [];
    this.npcs = [];
    this.sample = { x: 0, z: 0, tx: 0, tz: 1 };
    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';
    this.cameraWorld = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.npcMarkerTexture = null;
    this.npcMarkerMaterial = null;
    this._buildPaths();
    this._buildRoamerGraph();
    this._buildMeshes();
    this._spawnPeople();
    this._buildNpcMarkers();
    this.beginRound(seed);
    this.colliders = this.peds.map(() => ({ minX: 0, maxX: 0, minZ: 0, maxZ: 0, kind: 'pedestrian' }));
    this.update(0.016, 0, null);
  }

  _buildPaths() {
    const fountainX = -22;
    const fountainZ = 22;
    const fountainLoop = [];
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * PI * 2;
      fountainLoop.push([fountainX + cos(angle) * 7.55, fountainZ + sin(angle) * 7.55]);
    }
    // A ring loop on the pavement bordering a normal city block. The ring sits
    // between the building fronts (±12.3 m) and the tree/lamp line (±14.4 m),
    // so walkers stay clear of both without per-block obstacle checks.
    const ringHalf = SIDEWALK_RING;
    const blockLoop = (bx, bz) => {
      const cx = (bx + 0.5) * P;
      const cz = (bz + 0.5) * P;
      return new LoopPath([
        [cx - ringHalf, cz - ringHalf],
        [cx + ringHalf, cz - ringHalf],
        [cx + ringHalf, cz + ringHalf],
        [cx - ringHalf, cz + ringHalf],
      ]);
    };
    this.classicPaths = [
      new LoopPath([[-35.3, 9.0], [-9.4, 9.0], [-9.4, 35.2], [-35.3, 35.2]]),
      new LoopPath([[9.0, 8.6], [35.2, 8.6], [35.2, 35.2], [9.0, 35.2]]),
      new LoopPath([[9.0, -35.2], [35.2, -35.2], [35.2, -8.6], [9.0, -8.6]]),
      new LoopPath(fountainLoop),
      // Promenade loops hug the two central-avenue pavements, each on a
      // stretch where no block ring runs: the east side north of the park
      // crossing (block 0,1) and the west side south of it (block -1,-1).
      new LoopPath([[8.9, 53.0], [9.1, 53.0], [9.1, 79.5], [8.9, 79.5]]),
      new LoopPath([[-9.28, -35.0], [-8.94, -35.0], [-8.94, -9.0], [-9.28, -9.0]]),
      // Outer loops: one per compass direction, then all four far corners.
      blockLoop(-3, 0),
      blockLoop(2, -1),
      blockLoop(-1, 2),
      blockLoop(0, -3),
      blockLoop(-4, -4),
      blockLoop(3, 3),
      blockLoop(-4, 3),
      blockLoop(3, -4),
    ];
    // Every block ring is also handed to the vending placement pass so that
    // wall-mounted machines never intrude on a sidewalk lane a walker uses.
    this.blockRings = [];
    for (let bx = BLOCK_MIN; bx <= BLOCK_MAX; bx++) {
      for (let bz = BLOCK_MIN; bz <= BLOCK_MAX; bz++) {
        this.blockRings.push(blockLoop(bx, bz));
      }
    }
    this.paths = [...this.classicPaths, ...this.blockRings];
  }

  // ------------------------------------------------------------------ graph

  _buildRoamerGraph() {
    this.roamerNodes = [];
    this.roamerEdges = [];
    this.roamerBlocks = new Map();
    const nodeMap = new Map();
    const addNode = (x, z) => {
      const key = `${Math.round(x * 100)},${Math.round(z * 100)}`;
      const existing = nodeMap.get(key);
      if (existing !== undefined) return existing;
      const id = this.roamerNodes.length;
      nodeMap.set(key, id);
      this.roamerNodes.push({ id, x, z, links: [] });
      return id;
    };
    const addEdge = (kind, a, b, points, crosswalk = null) => {
      const polyAB = makePolyline(points);
      const polyBA = makePolyline([...points].reverse());
      const spanFor = (poly) => {
        if (kind !== 'crosswalk') return { poly, approachLength: 0, roadLength: 0 };
        return {
          poly,
          approachLength: poly.cum[1],
          roadLength: poly.cum[2] - poly.cum[1],
        };
      };
      const edge = {
        id: this.roamerEdges.length,
        kind,
        a,
        b,
        length: polyAB.length,
        forward: spanFor(polyAB),
        backward: spanFor(polyBA),
        crosswalk,
      };
      this.roamerEdges.push(edge);
      this.roamerNodes[a].links.push({ edgeId: edge.id, to: b });
      this.roamerNodes[b].links.push({ edgeId: edge.id, to: a });
      return edge.id;
    };

    const R = SIDEWALK_RING;
    for (let bx = BLOCK_MIN; bx <= BLOCK_MAX; bx++) {
      for (let bz = BLOCK_MIN; bz <= BLOCK_MAX; bz++) {
        const cx = (bx + 0.5) * P;
        const cz = (bz + 0.5) * P;
        const nw = addNode(cx - R, cz - R);
        const ne = addNode(cx + R, cz - R);
        const se = addNode(cx + R, cz + R);
        const sw = addNode(cx - R, cz + R);
        const north = addEdge('sidewalk', nw, ne, [[cx - R, cz - R], [cx + R, cz - R]]);
        const east = addEdge('sidewalk', ne, se, [[cx + R, cz - R], [cx + R, cz + R]]);
        const south = addEdge('sidewalk', se, sw, [[cx + R, cz + R], [cx - R, cz + R]]);
        const west = addEdge('sidewalk', sw, nw, [[cx - R, cz + R], [cx - R, cz - R]]);
        this.roamerBlocks.set(`${bx},${bz}`, {
          bx, bz, cx, cz,
          corners: { nw, ne, se, sw },
          sides: [north, east, south, west],
        });
      }
    }

    const block = (bx, bz) => this.roamerBlocks.get(`${bx},${bz}`);
    const corner = (nodeId) => [this.roamerNodes[nodeId].x, this.roamerNodes[nodeId].z];
    const off = CROSSWALK_OFFSET;
    const curb = CURB_OFFSET;
    const minLine = -N + 1;
    const maxLine = N - 1;
    for (let ix = minLine; ix <= maxLine; ix++) {
      for (let iz = minLine; iz <= maxLine; iz++) {
        const Ix = ix * P;
        const Iz = iz * P;
        const nNW = block(ix - 1, iz - 1).corners.se;
        const nNE = block(ix, iz - 1).corners.sw;
        const nSE = block(ix, iz).corners.nw;
        const nSW = block(ix - 1, iz).corners.ne;
        // North and south zebras cross the north/south road (cars on axis z).
        addEdge('crosswalk', nNW, nNE, [
          corner(nNW), [Ix - curb, Iz - off], [Ix + curb, Iz - off], corner(nNE),
        ], { ix, iz, axis: 'z', line: ix, coord: Iz - off });
        addEdge('crosswalk', nSW, nSE, [
          corner(nSW), [Ix - curb, Iz + off], [Ix + curb, Iz + off], corner(nSE),
        ], { ix, iz, axis: 'z', line: ix, coord: Iz + off });
        // West and east zebras cross the east/west road (cars on axis x).
        addEdge('crosswalk', nNW, nSW, [
          corner(nNW), [Ix - off, Iz - curb], [Ix - off, Iz + curb], corner(nSW),
        ], { ix, iz, axis: 'x', line: iz, coord: Ix - off });
        addEdge('crosswalk', nNE, nSE, [
          corner(nNE), [Ix + off, Iz - curb], [Ix + off, Iz + curb], corner(nSE),
        ], { ix, iz, axis: 'x', line: iz, coord: Ix + off });
      }
    }
  }

  _makeStep(edgeId, fromNode, toNode) {
    const edge = this.roamerEdges[edgeId];
    return {
      edge,
      from: fromNode,
      to: toNode,
      dir: edge.a === fromNode ? 1 : -1,
    };
  }

  _chooseRoamerTarget(fromNode) {
    const from = this.roamerNodes[fromNode];
    const count = this.roamerNodes.length;
    for (let attempt = 0; attempt < 28; attempt++) {
      const node = this.roamerNodes[this.rng.int(0, count - 1)];
      if (hypot(node.x - from.x, node.z - from.z) > 150) return node.id;
    }
    let best = fromNode;
    let bestDistance = -1;
    for (let attempt = 0; attempt < 60; attempt++) {
      const node = this.roamerNodes[this.rng.int(0, count - 1)];
      const distance = hypot(node.x - from.x, node.z - from.z);
      if (distance > bestDistance) {
        bestDistance = distance;
        best = node.id;
      }
    }
    return best;
  }

  _bfsRoute(fromNode, toNode) {
    if (fromNode === toNode) return [];
    const nodes = this.roamerNodes;
    const prevNode = new Int32Array(nodes.length).fill(-1);
    const prevEdge = new Int32Array(nodes.length).fill(-1);
    const queue = [fromNode];
    prevNode[fromNode] = fromNode;
    let head = 0;
    while (head < queue.length) {
      const current = queue[head++];
      if (current === toNode) break;
      for (const link of nodes[current].links) {
        if (prevNode[link.to] !== -1) continue;
        prevNode[link.to] = current;
        prevEdge[link.to] = link.edgeId;
        queue.push(link.to);
      }
    }
    if (prevNode[toNode] === -1) return [];
    const steps = [];
    let cursor = toNode;
    while (cursor !== fromNode) {
      const previous = prevNode[cursor];
      steps.push(this._makeStep(prevEdge[cursor], previous, cursor));
      cursor = previous;
    }
    steps.reverse();
    return steps;
  }

  // Pick a far-away destination and walk there along the shortest sidewalk
  // and crosswalk route. Called on spawn and whenever a destination is reached.
  _assignRoamerRoute(ped, fromNode) {
    let target = this._chooseRoamerTarget(fromNode);
    let route = this._bfsRoute(fromNode, target);
    if (route.length === 0) {
      const links = this.roamerNodes[fromNode].links;
      const link = links[this.rng.int(0, links.length - 1)];
      route = [this._makeStep(link.edgeId, fromNode, link.to)];
    }
    ped.route = route;
  }

  // ------------------------------------------------------------------ meshes

  _makeMaterial(roughness = 0.86) {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness,
      metalness: 0.01,
      envMapIntensity: 0.25,
    });
  }

  _buildMeshes() {
    const torsoGeometry = new THREE.CapsuleGeometry(0.172, 0.42, 3, 7);
    const headGeometry = new THREE.SphereGeometry(0.135, 9, 7);
    const hairGeometry = new THREE.SphereGeometry(0.143, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const legGeometry = new THREE.CapsuleGeometry(0.062, 0.58, 2, 5);
    legGeometry.translate(0, -0.352, 0);
    const armGeometry = new THREE.CapsuleGeometry(0.052, 0.38, 2, 5);
    armGeometry.translate(0, -0.25, 0);

    this.materials = {
      torso: this._makeMaterial(0.9),
      head: this._makeMaterial(0.72),
      hair: this._makeMaterial(0.93),
      leg: this._makeMaterial(0.9),
      arm: this._makeMaterial(0.9),
    };

    this.torso = new THREE.InstancedMesh(torsoGeometry, this.materials.torso, PEOPLE_CAPACITY);
    this.head = new THREE.InstancedMesh(headGeometry, this.materials.head, PEOPLE_CAPACITY);
    this.hair = new THREE.InstancedMesh(hairGeometry, this.materials.hair, PEOPLE_CAPACITY);
    this.legs = new THREE.InstancedMesh(legGeometry, this.materials.leg, PEOPLE_CAPACITY * 2);
    this.arms = new THREE.InstancedMesh(armGeometry, this.materials.arm, PEOPLE_CAPACITY * 2);
    this.torso.count = 0;
    this.head.count = 0;
    this.hair.count = 0;
    this.legs.count = 0;
    this.arms.count = 0;
    for (const mesh of [this.torso, this.head, this.hair, this.legs, this.arms]) {
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
    }
  }

  _pushPed(ped) {
    const index = this.peds.length;
    const clothes = new THREE.Color(this.rng.pick(CLOTHES));
    const skin = new THREE.Color(this.rng.pick(SKIN));
    const pants = new THREE.Color(this.rng.pick(PANTS));
    const hair = new THREE.Color(this.rng.pick(HAIR));
    ped.index = index;
    ped.speed = this.rng.float(0.82, 1.22);
    ped.scale = this.rng.float(0.84, 1.03);
    ped.phase = this.rng.float(0, TAU);
    ped.offset = this.rng.float(-0.27, 0.27);
    ped.walkBlend = 1;
    ped.yaw = 0;
    ped.x = 0;
    ped.z = 0;
    this.peds.push(ped);
    this.torso.setColorAt(index, clothes);
    this.head.setColorAt(index, skin);
    this.hair.setColorAt(index, hair);
    this.legs.setColorAt(index * 2, pants);
    this.legs.setColorAt(index * 2 + 1, pants);
    this.arms.setColorAt(index * 2, clothes);
    this.arms.setColorAt(index * 2 + 1, clothes);
  }

  _spawnPeople() {
    // 1. The ten marked residents keep their original loops and order, so the
    //    trader list and every trade role stay exactly where they were.
    for (const pathIndex of NPC_PATH_INDICES) {
      const path = this.classicPaths[pathIndex];
      const distance = this.rng.float(0, path.total);
      path.sample(distance, this.sample);
      const ped = {
        mode: 'loop',
        path,
        pathIndex,
        level: SIDEWALK_LEVEL,
        distance,
        isNpc: true,
        npcIndex: this.npcs.length,
        trade: null,
        traded: false,
        talking: false,
        marker: null,
        received: null,
        targetYaw: Math.atan2(this.sample.tx, this.sample.tz),
      };
      this._pushPed(ped);
      ped.yaw = ped.targetYaw;
      this.npcs.push(ped);
    }

    // 2. One hundred roamers start on the hundred blocks, one per block spread
    //    over the whole city, then walk toward random destinations far away.
    const blocks = [...this.roamerBlocks.values()];
    this.rng.shuffle(blocks);
    for (let i = 0; i < ROAMER_COUNT; i++) {
      const block = blocks[i % blocks.length];
      const sideEdgeId = block.sides[this.rng.int(0, block.sides.length - 1)];
      const edge = this.roamerEdges[sideEdgeId];
      const dir = this.rng.bool() ? 1 : -1;
      const fromNode = dir > 0 ? edge.a : edge.b;
      const toNode = dir > 0 ? edge.b : edge.a;
      const firstStep = { edge, from: fromNode, to: toNode, dir };
      const ped = {
        mode: 'roamer',
        node: fromNode,
        route: [firstStep],
        step: firstStep,
        edge,
        dir,
        edgeDist: this.rng.float(0.08, 0.92) * edge.length,
        crossingActive: false,
        level: SIDEWALK_LEVEL,
        targetYaw: 0,
      };
      this._assignRoamerRoute(ped, toNode);
      ped.route.unshift(firstStep);
      this._pushPed(ped);
    }

    const used = this.peds.length;
    this.torso.count = used;
    this.head.count = used;
    this.hair.count = used;
    this.legs.count = used * 2;
    this.arms.count = used * 2;
    this.torso.instanceColor.needsUpdate = true;
    this.head.instanceColor.needsUpdate = true;
    this.hair.instanceColor.needsUpdate = true;
    this.legs.instanceColor.needsUpdate = true;
    this.arms.instanceColor.needsUpdate = true;
  }

  _buildNpcMarkers() {
    this.npcMarkerTexture = createExclamationTexture();
    this.npcMarkerMaterial = new THREE.SpriteMaterial({
      map: this.npcMarkerTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    for (const npc of this.npcs) {
      const marker = new THREE.Sprite(this.npcMarkerMaterial);
      marker.scale.set(0.46, 0.69, 1);
      marker.visible = false;
      marker.renderOrder = 3;
      this.group.add(marker);
      npc.marker = marker;
    }
  }

  // A new round deals a fresh set of offers to the same ten people. Their
  // requests stay tied to who they are; only what is in their pockets changes.
  beginRound(seed) {
    const rng = new RNG((seed ^ 0x51ed5a3b) >>> 0);
    const trades = buildTraderTrades(rng);
    this.npcs.forEach((npc, index) => {
      npc.trade = trades[index] || null;
      npc.traded = false;
      npc.talking = false;
      npc.received = null;
      if (npc.marker) npc.marker.visible = Boolean(npc.trade);
    });
  }

  // The untraded marked walker inside talking range that sits closest to the
  // centre of the view. Two people standing near each other are both inside the
  // range, so the one the player is aiming at (the reticle) wins, and distance
  // only breaks ties between people at almost the same angle.
  findTalkTarget(camera) {
    if (!camera || this.npcs.length === 0) return null;
    camera.getWorldPosition(this.cameraWorld);
    camera.getWorldDirection(this.forward);
    let fx = this.forward.x;
    let fz = this.forward.z;
    const headingLength = Math.hypot(fx, fz);
    const hasHeading = headingLength > 1e-3;
    if (hasHeading) {
      fx /= headingLength;
      fz /= headingLength;
    }
    let best = null;
    let bestScore = Infinity;
    const rangeSq = TRADE_RULES.interactRange * TRADE_RULES.interactRange;
    for (const npc of this.npcs) {
      if (!npc.trade || npc.traded || npc.talking) continue;
      if (!Number.isFinite(npc.x) || !Number.isFinite(npc.z)) continue;
      const dx = npc.x - this.cameraWorld.x;
      const dz = npc.z - this.cameraWorld.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq > rangeSq) continue;
      const distance = Math.sqrt(distanceSq);
      let offCentre = 0;
      if (hasHeading && distance > 1e-3) {
        const facing = (dx * fx + dz * fz) / distance;
        if (facing < TRADE_RULES.minFacing) continue;
        offCentre = 1 - Math.max(-1, Math.min(1, facing));
      }
      const score = offCentre * 4 + distance * 0.04;
      if (score < bestScore) {
        bestScore = score;
        best = npc;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ crossing

  _crosswalkAllowed(crosswalk) {
    const traffic = this.traffic;
    if (!traffic) return true;
    if (traffic.skyMode && !traffic.isCrosswalkSolid(crosswalk.ix, crosswalk.iz, crosswalk.axis)) {
      return false;
    }
    const intersection = traffic.getIntersection(crosswalk.ix, crosswalk.iz);
    // Cars on the crossed road currently own the junction: they are streaming
    // through, so wait at the kerb.
    if (intersection?.ownerAxis === crosswalk.axis) return false;
    for (const car of traffic.carsOnRoad(crosswalk.axis, crosswalk.line)) {
      if (car.speed > CAR_MOVING_SPEED
        && loopDistance(car.progress, crosswalk.coord) < CROSSWALK_START_CLEARANCE) {
        return false;
      }
    }
    return true;
  }

  _crosswalkHasEnoughTime(crosswalk, ped, edgeDist, roadEnd) {
    const traffic = this.traffic;
    if (!traffic?.skyMode) return true;
    const remaining = traffic.skyCrosswalkRemaining(crosswalk.ix, crosswalk.iz, crosswalk.axis);
    const distance = Math.max(0, roadEnd - edgeDist);
    const needed = distance / Math.max(0.01, ped.speed) + SKY_CROSSWALK_TIME_MARGIN;
    return remaining >= needed;
  }

  _crosswalkDanger(crosswalk) {
    const traffic = this.traffic;
    if (!traffic) return false;
    for (const car of traffic.carsOnRoad(crosswalk.axis, crosswalk.line)) {
      if (car.speed > CAR_MOVING_SPEED
        && loopDistance(car.progress, crosswalk.coord) < CROSSWALK_DANGER_CLEARANCE) {
        return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------------ update

  _updateLoopPed(ped, dt, player, sample) {
    const previousDistance = ped.distance;
    ped.path.sample(previousDistance + ped.speed * dt, sample);
    let blocked = false;
    let facePlayer = false;
    let playerDx = 0;
    let playerDz = 0;
    if (player) {
      const dx = player.x - sample.x;
      const dz = player.z - sample.z;
      const distanceSq = dx * dx + dz * dz;
      const ahead = dx * sample.tx + dz * sample.tz > 0;
      blocked = distanceSq < 0.62 * 0.62 || (distanceSq < 0.9 * 0.9 && ahead);
      if (ped.isNpc && !ped.traded
        && distanceSq < TRADE_RULES.noticeRange * TRADE_RULES.noticeRange) {
        blocked = true;
        facePlayer = true;
        playerDx = dx;
        playerDz = dz;
      }
    }
    if (blocked) {
      ped.distance = previousDistance;
      ped.path.sample(previousDistance, sample);
    } else {
      ped.distance = previousDistance + ped.speed * dt;
      ped.phase += dt * ped.speed * 5.4;
    }
    ped.walkBlend += ((blocked ? 0 : 1) - ped.walkBlend) * (1 - Math.exp(-8 * dt));
    ped.baseX = sample.x;
    ped.baseZ = sample.z;
    ped.level = SIDEWALK_LEVEL;
    ped.targetYaw = facePlayer
      ? Math.atan2(playerDx, playerDz)
      : Math.atan2(sample.tx, sample.tz);
  }

  _updateRoamerPed(ped, dt, player, sample) {
    const edge = ped.edge;
    const step = ped.step;
    const span = ped.dir > 0 ? edge.forward : edge.backward;
    const crosswalk = edge.crosswalk;
    let d = ped.edgeDist;
    let crossing = ped.crossingActive;
    let move = ped.speed * dt;
    let moved = false;

    if (crosswalk) {
      const approach = span.approachLength;
      const roadEnd = approach + span.roadLength;
      if (crossing && d >= roadEnd - 1e-4) crossing = false;
      if (crossing) {
        // Already on the zebra: hold this road's cars and freeze in place if
        // any car on it has started rolling near the crossing.
        if (this.traffic) this.traffic.holdCrosswalk(crosswalk.ix, crosswalk.iz, crosswalk.axis);
        if (this._crosswalkDanger(crosswalk)) {
          move = 0;
        }
      } else if (d <= approach + 1e-4 && d + move > approach + 1e-4) {
        // At the kerb, about to step onto the carriageway. The d check keeps
        // the exit-side kerb from being mistaken for the entry kerb once a
        // crossing has finished.
        if (this._crosswalkAllowed(crosswalk) && !this._crosswalkDanger(crosswalk)
          && this._crosswalkHasEnoughTime(crosswalk, ped, d, roadEnd)) {
          crossing = true;
          if (this.traffic) this.traffic.holdCrosswalk(crosswalk.ix, crosswalk.iz, crosswalk.axis);
        } else {
          move = Math.min(move, Math.max(0, approach - d));
        }
      }
    }

    if (move > 1e-5) samplePolyline(span.poly, Math.min(edge.length, d + move), sample);
    else samplePolyline(span.poly, d, sample);

    if (player && move > 1e-5) {
      const dx = player.x - sample.x;
      const dz = player.z - sample.z;
      const distanceSq = dx * dx + dz * dz;
      const ahead = dx * sample.tx + dz * sample.tz > 0;
      if (distanceSq < 0.62 * 0.62 || (distanceSq < 0.9 * 0.9 && ahead)) move = 0;
    }

    if (move > 0) {
      d += move;
      moved = true;
      ped.phase += dt * ped.speed * 5.4;
    }
    if (crossing && d >= span.approachLength + span.roadLength - 1e-4) crossing = false;

    if (d >= edge.length - 1e-4) {
      // Arrived at the far node: take the next planned sidewalk or zebra edge.
      ped.node = step.to;
      ped.route.shift();
      if (ped.route.length === 0) this._assignRoamerRoute(ped, step.to);
      const next = ped.route[0];
      ped.step = next;
      ped.edge = next.edge;
      ped.dir = next.dir;
      ped.edgeDist = 0;
      ped.crossingActive = false;
      const nextSpan = next.dir > 0 ? next.edge.forward : next.edge.backward;
      samplePolyline(nextSpan.poly, 0, sample);
    } else {
      ped.edgeDist = d;
      ped.crossingActive = crossing;
      samplePolyline(span.poly, d, sample);
    }

    ped.walkBlend += ((moved ? 1 : 0) - ped.walkBlend) * (1 - Math.exp(-8 * dt));

    const currentEdge = ped.edge;
    const currentSpan = ped.dir > 0 ? currentEdge.forward : currentEdge.backward;
    const onRoad = currentEdge.kind === 'crosswalk'
      && ped.edgeDist > currentSpan.approachLength - 0.02
      && ped.edgeDist < currentSpan.approachLength + currentSpan.roadLength;
    const skyWalk = Boolean(this.traffic?.skyMode);
    const targetLevel = onRoad
      ? (skyWalk ? CITY.SKY_CROSSWALK_HEIGHT + 0.002 : ROAD_LEVEL)
      : SIDEWALK_LEVEL;
    ped.level += (targetLevel - ped.level) * (1 - Math.exp(-12 * dt));

    ped.baseX = sample.x;
    ped.baseZ = sample.z;
    ped.targetYaw = Math.atan2(sample.tx, sample.tz);
  }

  update(dt, elapsed, player) {
    if (this.traffic) this.traffic.resetCrosswalkHolds();
    const sample = this.sample;
    const dummy = this.dummy;
    for (let i = 0; i < this.peds.length; i++) {
      const ped = this.peds[i];
      if (ped.mode === 'roamer') this._updateRoamerPed(ped, dt, player, sample);
      else this._updateLoopPed(ped, dt, player, sample);

      const delta = ((ped.targetYaw - ped.yaw + PI * 3) % TAU) - PI;
      ped.yaw += delta * (1 - Math.exp(-5.5 * dt));

      const cycle = sin(ped.phase) * ped.walkBlend;
      const bob = Math.abs(cycle) * 0.014;
      const scale = ped.scale;
      const yaw = ped.yaw;
      const cy = cos(yaw);
      const sy = sin(yaw);
      // Lateral offset keeps walkers from looking like they share a rail.
      const lateral = ped.offset;
      const x = ped.baseX + cy * lateral;
      const z = ped.baseZ - sy * lateral;
      const bodyY = ped.level + bob;
      ped.x = x;
      ped.z = z;

      if (ped.isNpc && ped.marker) {
        ped.marker.position.set(
          x,
          bodyY + 1.7 * scale + 0.52 + Math.sin(elapsed * 2.3 + ped.phase) * 0.045,
          z,
        );
        const pulse = 1 + Math.sin(elapsed * 3.1 + ped.phase) * 0.035;
        ped.marker.scale.set(0.46 * pulse, 0.69 * pulse, 1);
        ped.marker.visible = !ped.traded && !ped.talking;
      }

      const collider = this.colliders[i];
      const bodyRadius = 0.23 * scale;
      collider.minX = x - bodyRadius;
      collider.maxX = x + bodyRadius;
      collider.minZ = z - bodyRadius;
      collider.maxZ = z + bodyRadius;

      const setPart = (mesh, instanceIndex, px, py, pz, rx, rz, sx = scale) => {
        dummy.position.set(px, py, pz);
        dummy.rotation.set(rx, yaw, rz);
        dummy.scale.set(sx, sx, sx);
        dummy.updateMatrix();
        mesh.setMatrixAt(instanceIndex, dummy.matrix);
      };

      setPart(this.torso, i, x, bodyY + 1.06 * scale, z, 0, 0);
      setPart(this.head, i, x, bodyY + 1.56 * scale, z, 0, 0);
      setPart(this.hair, i, x, bodyY + 1.575 * scale, z, 0, 0);

      const hipY = bodyY + 0.71 * scale;
      const swing = cycle * 0.58;
      for (let side = 0; side < 2; side++) {
        const sx = side === 0 ? -1 : 1;
        const legSwing = side === 0 ? swing : -swing;
        const hx = cy * (sx * 0.095 * scale);
        const hz = -sy * (sx * 0.095 * scale);
        setPart(this.legs, i * 2 + side, x + hx, hipY, z + hz, legSwing, 0);
      }

      const shoulderY = bodyY + 1.31 * scale;
      const armSwing = -swing * 0.72;
      for (let side = 0; side < 2; side++) {
        const sx = side === 0 ? -1 : 1;
        const ax = sx * 0.225 * scale;
        const hx = cy * ax;
        const hz = -sy * ax;
        setPart(this.arms, i * 2 + side, x + hx, shoulderY, z + hz, armSwing + (side === 0 ? 0.03 : -0.03), sx * 0.12);
      }
    }

    for (const mesh of [this.torso, this.head, this.hair, this.legs, this.arms]) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    if (this.npcMarkerTexture) this.npcMarkerTexture.dispose();
  }
}
