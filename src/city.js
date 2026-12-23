import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY, STREET_NAMES_NS, STREET_NAMES_EW, SHOP_LABELS } from './config.js';
import { RNG, seededRng, fbm2D } from './random.js';
import {
  FACADE_TILE, SHOP_TILE, createFacadeTextures, createShopTextures,
  createPavingTexture, createAsphaltTexture, createGrassTexture,
  createSignAtlas, createGlowTexture, createEnvironmentTexture,
} from './textures.js';
import { MeshBatch, makeMesh, addLampGeometry, addBenchGeometry } from './geometry.js';

const { PI, round, sin, cos, hypot, min, max } = Math;
const clamp = (value, lower, upper) => Math.max(lower, Math.min(upper, value));
const HALF_ROAD = CITY.ROAD_WIDTH / 2;
const HALF_BLOCK = CITY.BLOCK_SPAN / 2;
const HALF_BUILD = HALF_BLOCK - CITY.SIDEWALK_MARGIN;
const BOUND = CITY.BLOCK_COUNT * CITY.BLOCK_PITCH;
const STOREY = 3.2;
const BASE_HEIGHT = 4.2;

function weighted(rng, entries) {
  const total = entries.reduce((s, e) => s + e[1], 0);
  let r = rng.next() * total;
  for (const [value, weight] of entries) {
    r -= weight;
    if (r <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

function color(r, g, b) {
  return [r, g, b];
}

function createBlossomGeometry() {
  const parts = [];
  const petal = new THREE.IcosahedronGeometry(0.048, 0);
  petal.scale(1.35, 0.32, 0.78);
  petal.translate(0.055, 0, 0);
  for (let i = 0; i < 5; i++) {
    const g = petal.clone();
    g.rotateZ(0.2);
    g.rotateY((i / 5) * PI * 2);
    parts.push(g);
  }
  petal.dispose();
  const center = new THREE.IcosahedronGeometry(0.034, 0);
  center.scale(1, 0.8, 1);
  center.translate(0, 0.02, 0);
  parts.push(center);
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

export class ProceduralCity {
  constructor({ scene, seed }) {
    this.scene = scene;
    this.seed = seed;
    this.rng = new RNG(seed);
    this.group = new THREE.Group();
    this.group.name = 'procedural-city';
    scene.add(this.group);

    this.colliders = [];
    this.mapBlocks = [];
    this.trees = [];
    this.flowers = [];
    this.awnings = [];
    this.animated = [];
    this.skyMode = false;
    this.crosswalkSolid = new Map();
    this.crosswalks = [];
    this.spawn = { ...CITY.SPAWN, y: CITY.SIDEWALK_HEIGHT + CITY.EYE_HEIGHT };

    this._initBatches();
    this._initMaterials();
    this._buildGround();
    this._buildSidewalkSlabs();
    this._buildCityBlocks();
    this._buildAvenueTrees();
    this._buildRoadMarkings();
    this._buildLamps();
    this._buildTrees();
    this._buildFlowers();
    this._buildAtmosphere();
    this._buildFarSkyline();
    this._finalizeMeshes();
    this._buildSkyCrosswalks();
    this._buildIslandBases();
    this._findSpawn();

    this.environment = createEnvironmentTexture();
  }

  _initBatches() {
    this.batches = {
      shop: new MeshBatch(),
      roof: new MeshBatch(),
      props: new MeshBatch(),
      sidewalk: new MeshBatch(),
      curb: new MeshBatch(),
      laneMarkings: new MeshBatch(),
      zebraMarkings: new MeshBatch(),
      grass: new MeshBatch(),
      signs: new MeshBatch(),
      ground: new MeshBatch(),
      bulbs: new MeshBatch(),
      far: new MeshBatch(),
    };
    this.facadeBatches = new Map();
    this.facadeStyles = ['limestone', 'brick', 'plaster', 'concrete', 'glass'];
    for (const style of this.facadeStyles) this.facadeBatches.set(style, new MeshBatch());
  }

  _initMaterials() {
    this.facadeTextures = {};
    this.facadeMaterials = {};
    const roughness = {
      limestone: 0.92, brick: 0.96, plaster: 0.94,
      concrete: 0.76, glass: 0.3,
    };
    const metalness = { glass: 0.34, concrete: 0.04, limestone: 0.01, brick: 0, plaster: 0 };
    for (let i = 0; i < this.facadeStyles.length; i++) {
      const style = this.facadeStyles[i];
      const textures = createFacadeTextures(style, this.seed + i * 31);
      this.facadeTextures[style] = textures;
      this.facadeMaterials[style] = new THREE.MeshStandardMaterial({
        map: textures.map,
        emissiveMap: textures.emissiveMap,
        emissive: new THREE.Color(0xffbc7c),
        emissiveIntensity: style === 'glass' ? 0.3 : 0.38,
        vertexColors: true,
        roughness: roughness[style],
        metalness: metalness[style],
        envMapIntensity: style === 'glass' ? 1.25 : 0.42,
      });
    }

    const shopTex = createShopTextures(this.seed + 77);
    this.shopMaterial = new THREE.MeshStandardMaterial({
      map: shopTex.map,
      emissiveMap: shopTex.emissiveMap,
      emissive: new THREE.Color(0xffc487),
      emissiveIntensity: 0.9,
      vertexColors: true,
      roughness: 0.64,
      metalness: 0.05,
      envMapIntensity: 0.5,
    });

    const paving = createPavingTexture(this.seed + 16);
    this.sidewalkMaterial = new THREE.MeshStandardMaterial({
      map: paving, roughness: 0.93, metalness: 0.02, color: 0xe6dfd2,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      envMapIntensity: 0.2,
    });
    this.curbMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.9, metalness: 0.02,
    });
    this.asphalt = createAsphaltTexture(this.seed + 5);
    this.groundMaterial = new THREE.MeshStandardMaterial({
      map: this.asphalt, roughness: 0.94, metalness: 0.01, color: 0xcac4b8,
      envMapIntensity: 0.18,
    });
    this.grassTexture = createGrassTexture(this.seed + 22);
    this.grassMaterial = new THREE.MeshStandardMaterial({
      map: this.grassTexture, roughness: 1, metalness: 0, color: 0xccc9b1,
      envMapIntensity: 0.14,
    });
    this.roofMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.94, metalness: 0.02, envMapIntensity: 0.25,
    });
    this.propMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.76, metalness: 0.18, envMapIntensity: 0.35,
    });
    this.markingMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.76, metalness: 0.02,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      envMapIntensity: 0.18,
    });
    this.skyCrosswalkMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.8, metalness: 0.02, envMapIntensity: 0.2,
      transparent: true, depthWrite: false,
    });
    this.skyCrosswalkMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float instanceAlpha;\nvarying float vInstanceAlpha;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceAlpha = instanceAlpha;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vInstanceAlpha;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vInstanceAlpha;');
    };
    this.skyCrosswalkMaterial.customProgramCacheKey = () => 'dusktown-sky-crosswalk-alpha';
    this.skyCrosswalkLightMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff, toneMapped: false, fog: true,
    });
    this.islandBaseMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.95, metalness: 0.01, envMapIntensity: 0.12,
    });
    this.bulbMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true, toneMapped: false, fog: true,
    });
    this.signAtlas = createSignAtlas(SHOP_LABELS);
    this.signMaterial = new THREE.MeshBasicMaterial({
      map: this.signAtlas.texture,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: true,
    });
    this.glowTexture = createGlowTexture();
    this.treeLeafMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.96, metalness: 0.0,
      flatShading: true, envMapIntensity: 0.18, vertexColors: true,
    });
    this.treeTrunkMaterial = new THREE.MeshStandardMaterial({
      color: 0x544431, roughness: 1, metalness: 0,
    });
    this.farMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1, metalness: 0,
    });
    this.waterMaterial = new THREE.MeshStandardMaterial({
      color: 0x4e7778, roughness: 0.05, metalness: 0.3,
      transparent: true, opacity: 0.88, envMapIntensity: 1.5,
      side: THREE.DoubleSide,
    });
    this.fountainStoneMaterial = new THREE.MeshStandardMaterial({
      color: 0x8c8170, roughness: 0.93, metalness: 0.02,
    });
    this.fountainDarkMaterial = new THREE.MeshStandardMaterial({
      color: 0x414a45, roughness: 0.4, metalness: 0.2,
    });
  }

  _buildGround() {
    const size = 940;
    this.batches.ground.addWorldPlane(0, 0, size, size, 0, [1, 1, 1], 1 / 7.5);
  }

  _buildSidewalkSlabs() {
    for (let bx = -CITY.BLOCK_COUNT; bx < CITY.BLOCK_COUNT; bx++) {
      for (let bz = -CITY.BLOCK_COUNT; bz < CITY.BLOCK_COUNT; bz++) {
        const cx = (bx + 0.5) * CITY.BLOCK_PITCH;
        const cz = (bz + 0.5) * CITY.BLOCK_PITCH;
        this.batches.curb.addBuildingWalls({
          x: cx, z: cz, width: CITY.BLOCK_SPAN, depth: CITY.BLOCK_SPAN,
          baseY: 0, height: CITY.SIDEWALK_HEIGHT, tile: 1,
          tint: 0.86, bottomShade: 0.88,
        });
        if (bx === -1 && bz === 0) {
          // The park block is grass in the middle. Keep only a sidewalk border
          // so no hidden paving plane sits underneath the lawn.
          const span = CITY.BLOCK_SPAN;
          const grass = 24.2;
          const edge = (span - grass) / 2;
          const outer = grass / 2 + edge / 2;
          this.batches.sidewalk.addWorldPlane(cx, cz - outer, span, edge, CITY.SIDEWALK_HEIGHT, [1, 1, 1], 1 / 2.55);
          this.batches.sidewalk.addWorldPlane(cx, cz + outer, span, edge, CITY.SIDEWALK_HEIGHT, [1, 1, 1], 1 / 2.55);
          this.batches.sidewalk.addWorldPlane(cx - outer, cz, edge, grass, CITY.SIDEWALK_HEIGHT, [1, 1, 1], 1 / 2.55);
          this.batches.sidewalk.addWorldPlane(cx + outer, cz, edge, grass, CITY.SIDEWALK_HEIGHT, [1, 1, 1], 1 / 2.55);
        } else {
          this.batches.sidewalk.addWorldPlane(
            cx, cz, CITY.BLOCK_SPAN, CITY.BLOCK_SPAN,
            CITY.SIDEWALK_HEIGHT, [1, 1, 1], 1 / 2.55,
          );
        }
      }
    }
  }

  _buildCityBlocks() {
    for (let bx = -CITY.BLOCK_COUNT; bx < CITY.BLOCK_COUNT; bx++) {
      for (let bz = -CITY.BLOCK_COUNT; bz < CITY.BLOCK_COUNT; bz++) {
        const cx = (bx + 0.5) * CITY.BLOCK_PITCH;
        const cz = (bz + 0.5) * CITY.BLOCK_PITCH;
        const rng = seededRng(this.seed, 509 + (bx + 11) * 73 + (bz + 17) * 131);
        const park = bx === -1 && bz === 0;
        const landmark = bx === -1 && bz === -2;
        const meta = { cx, cz, park, buildings: [] };
        this.mapBlocks.push(meta);

        if (park) {
          this._buildPark(cx, cz, rng, meta);
          continue;
        }
        const profile = this._heightProfile(cx, cz, rng);
        if (landmark) {
          this._buildLandmarkBlock(cx, cz, rng, meta);
        } else {
          this._buildRegularBlock(cx, cz, rng, profile, meta);
        }
        this._addBlockTrees(cx, cz, rng, park);
      }
    }
  }

  _heightProfile(cx, cz, rng) {
    const d = hypot(cx - CITY.DOWNTOWN.x, cz - CITY.DOWNTOWN.z);
    const core = Math.exp(-Math.pow(d / 112, 2));
    const variation = fbm2D(cx * 0.010, cz * 0.010, this.seed + 8, 3);
    return clamp(8 + core * 75 + variation * 15 + rng.float(-4, 6), 9, 87);
  }

  _buildRegularBlock(cx, cz, rng, profile, meta) {
    const high = profile > 49;
    const mid = profile > 27;
    const roll = rng.next();
    let mode;
    if (high) {
      mode = roll < 0.46 ? 'splitX' : roll < 0.77 ? 'splitZ' : roll < 0.91 ? 'full' : 'quad';
    } else if (mid) {
      mode = roll < 0.42 ? 'full' : roll < 0.72 ? 'splitX' : roll < 0.92 ? 'splitZ' : 'quad';
    } else {
      mode = roll < 0.25 ? 'full' : roll < 0.57 ? 'splitX' : roll < 0.82 ? 'splitZ' : 'quad';
    }
    const gap = 1.15;
    const minX = cx - HALF_BUILD;
    const maxX = cx + HALF_BUILD;
    const minZ = cz - HALF_BUILD;
    const maxZ = cz + HALF_BUILD;
    const lots = [];
    if (mode === 'full') {
      lots.push({ minX, maxX, minZ, maxZ });
    } else if (mode === 'splitX') {
      const middle = cx;
      lots.push(
        { minX, maxX: middle - gap / 2, minZ, maxZ },
        { minX: middle + gap / 2, maxX, minZ, maxZ },
      );
    } else if (mode === 'splitZ') {
      const middle = cz;
      lots.push(
        { minX, maxX, minZ, maxZ: middle - gap / 2 },
        { minX, maxX, minZ: middle + gap / 2, maxZ },
      );
    } else {
      lots.push(
        { minX, maxX: cx - gap / 2, minZ, maxZ: cz - gap / 2 },
        { minX: cx + gap / 2, maxX, minZ, maxZ: cz - gap / 2 },
        { minX, maxX: cx - gap / 2, minZ: cz + gap / 2, maxZ },
        { minX: cx + gap / 2, maxX, minZ: cz + gap / 2, maxZ },
      );
    }

    let built = 0;
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i];
      const skipped = lots.length > 1 && rng.bool(0.1);
      if (skipped) {
        const w = lot.maxX - lot.minX;
        const d = lot.maxZ - lot.minZ;
        this.batches.grass.addWorldPlane(
          (lot.minX + lot.maxX) / 2, (lot.minZ + lot.maxZ) / 2,
          w - 2.2, d - 2.2, CITY.SIDEWALK_HEIGHT + 0.012, [1, 1, 1], 1 / 3.4,
        );
        if (w > 6 && d > 6) {
          this._addTree(
            (lot.minX + lot.maxX) / 2 + rng.float(-1, 1),
            (lot.minZ + lot.maxZ) / 2 + rng.float(-1, 1),
            CITY.SIDEWALK_HEIGHT, rng.float(0.72, 1.12), rng, false,
          );
        }
        continue;
      }
      const inset = rng.float(0.12, high ? 0.55 : 0.8);
      const rect = {
        minX: lot.minX + inset,
        maxX: lot.maxX - inset,
        minZ: lot.minZ + inset,
        maxZ: lot.maxZ - inset,
      };
      if (rect.maxX - rect.minX < 4.6 || rect.maxZ - rect.minZ < 4.6) continue;
      const share = lots.length === 1 ? 1 : lots.length === 2 ? rng.float(0.54, 0.96) : rng.float(0.32, 0.78);
      const requested = max(8, BASE_HEIGHT + (profile - BASE_HEIGHT) * share);
      const height = this._snapHeight(requested);
      const style = this._pickStyle(height, rng);
      this._buildBuilding(rect, {
        height, style, rng, meta,
        blockX: cx, blockZ: cz,
        isLandmark: false,
      });
      built++;
    }

    if (built === 0) {
      const rect = { minX: minX + 0.4, maxX: maxX - 0.4, minZ: minZ + 0.4, maxZ: maxZ - 0.4 };
      this._buildBuilding(rect, {
        height: this._snapHeight(Math.max(12, profile * 0.55)),
        style: this._pickStyle(profile * 0.55, rng),
        rng, meta, blockX: cx, blockZ: cz, isLandmark: false,
      });
    }
  }

  _snapHeight(target) {
    const floors = max(1, round((target - BASE_HEIGHT) / STOREY));
    return BASE_HEIGHT + floors * STOREY;
  }

  _pickStyle(height, rng) {
    if (height > 54) {
      return weighted(rng, [['glass', 36], ['concrete', 31], ['limestone', 25], ['brick', 8]]);
    }
    if (height > 27) {
      return weighted(rng, [['concrete', 28], ['brick', 27], ['limestone', 23], ['plaster', 12], ['glass', 10]]);
    }
    return weighted(rng, [['brick', 31], ['plaster', 28], ['limestone', 22], ['concrete', 13], ['glass', 6]]);
  }

  _buildLandmarkBlock(cx, cz, rng, meta) {
    const rect = { minX: cx - 8.1, maxX: cx + 8.1, minZ: cz - 8.1, maxZ: cz + 8.1 };
    this._buildBuilding(rect, {
      height: BASE_HEIGHT + 21 * STOREY, // 71.4 m, plus the lit crown and mast
      style: 'limestone',
      rng,
      meta,
      blockX: cx,
      blockZ: cz,
      isLandmark: true,
    });

    // A low market wing makes the tower feel planted on a real street corner.
    const wing = { minX: cx - 11.9, maxX: cx - 4.2, minZ: cz + 7.4, maxZ: cz + 11.8 };
    this._buildBuilding(wing, {
      height: BASE_HEIGHT + 1 * STOREY,
      style: 'brick',
      rng,
      meta,
      blockX: cx,
      blockZ: cz,
      isLandmark: false,
    });

    this.batches.grass.addWorldPlane(
      cx + 0.8, cz + 4.4, 11.5, 6.2, CITY.SIDEWALK_HEIGHT + 0.012, [1, 1, 1], 1 / 3.3,
    );
    this._addTree(cx + 5.0, cz + 4.6, CITY.SIDEWALK_HEIGHT, 0.92, rng, false);
    this._addTree(cx - 0.2, cz + 4.0, CITY.SIDEWALK_HEIGHT, 0.78, rng, false);
  }

  _buildBuilding(rect, opts) {
    const { height, style, rng, meta, blockX, blockZ, isLandmark } = opts;
    const x = (rect.minX + rect.maxX) / 2;
    const z = (rect.minZ + rect.maxZ) / 2;
    const width = rect.maxX - rect.minX;
    const depth = rect.maxZ - rect.minZ;
    const baseY = CITY.SIDEWALK_HEIGHT;
    const floors = max(1, round((height - BASE_HEIGHT) / STOREY));
    const upperTotal = floors * STOREY;
    const totalHeight = BASE_HEIGHT + upperTotal;
    const batch = this.facadeBatches.get(style);
    const tint = rng.float(0.88, 1.04);
    const facadeU = rng.float(0, 1);

    // Storefront / lobby podium.
    this.batches.shop.addBuildingWalls({
      x, z, width, depth, baseY, height: BASE_HEIGHT,
      tileX: SHOP_TILE, tileY: 4.4,
      uOffset: rng.float(0, 1),
      vOffset: -baseY / 4.4,
      tint: rng.float(0.8, 0.98),
      bottomShade: 0.84,
      topShade: 0.99,
    });

    let tiers;
    if (isLandmark) {
      tiers = [
        { floors: 11, width, depth },
        { floors: 6, width: width * 0.82, depth: depth * 0.82 },
        { floors: 4, width: width * 0.66, depth: depth * 0.66 },
      ];
    } else if (floors >= 15) {
      const f1 = Math.round(floors * 0.54);
      const f2 = Math.round(floors * 0.28);
      const f3 = floors - f1 - f2;
      tiers = [
        { floors: f1, width, depth },
        { floors: f2, width: width * rng.float(0.81, 0.89), depth: depth * rng.float(0.81, 0.89) },
        { floors: f3, width: width * rng.float(0.6, 0.72), depth: depth * rng.float(0.6, 0.72) },
      ];
    } else if (floors >= 8) {
      const f1 = Math.round(floors * 0.68);
      tiers = [
        { floors: f1, width, depth },
        { floors: floors - f1, width: width * rng.float(0.8, 0.9), depth: depth * rng.float(0.8, 0.9) },
      ];
    } else {
      tiers = [{ floors, width, depth }];
    }

    let cursorY = baseY + BASE_HEIGHT;
    let previousWidth = width;
    let previousDepth = depth;
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i];
      const tierHeight = tier.floors * STOREY;
      if (tierHeight <= 0) continue;
      const tierWidth = i === 0 ? width : tier.width;
      const tierDepth = i === 0 ? depth : tier.depth;
      batch.addBuildingWalls({
        x, z, width: tierWidth, depth: tierDepth,
        baseY: cursorY, height: tierHeight,
        tile: FACADE_TILE,
        uOffset: facadeU + i * 0.17,
        vOffset: 0,
        tint,
        bottomShade: 0.83,
        topShade: 1.02,
      });
      this.batches.roof.addTop(
        x, z, tierWidth, tierDepth, cursorY + tierHeight,
        color(0.25, 0.26, 0.24), 0.06,
      );
      if (i > 0 || tiers.length > 1) {
        this.batches.props.addSolidBox(
          x, cursorY - 0.12, z, tierWidth + 0.3, 0.24, tierDepth + 0.3,
          color(0.47, 0.43, 0.36),
          { topColor: color(0.62, 0.56, 0.46) },
        );
      }
      if (i > 0 && (previousWidth - tierWidth > 0.8 || previousDepth - tierDepth > 0.8)) {
        // A narrow ledge at the setback catches the evening sun.
        this.batches.props.addSolidBox(
          x, cursorY - 0.1, z, tierWidth + 0.45, 0.2, tierDepth + 0.45,
          color(0.56, 0.5, 0.4),
          { topColor: color(0.74, 0.64, 0.49) },
        );
      }
      cursorY += tierHeight;
      previousWidth = tierWidth;
      previousDepth = tierDepth;
    }

    // Base cornice.
    this.batches.props.addSolidBox(
      x, baseY + BASE_HEIGHT - 0.16, z, width + 0.24, 0.3, depth + 0.24,
      color(0.35, 0.33, 0.29),
      { topColor: color(0.54, 0.49, 0.4) },
    );

    const topWidth = previousWidth;
    const topDepth = previousDepth;
    const roofY = baseY + totalHeight;
    // Parapet.
    const parapetColor = color(0.34, 0.33, 0.29);
    this.batches.roof.addSolidBox(x, roofY, z - topDepth / 2 + 0.1, topWidth, 0.55, 0.2, parapetColor);
    this.batches.roof.addSolidBox(x, roofY, z + topDepth / 2 - 0.1, topWidth, 0.55, 0.2, parapetColor);
    this.batches.roof.addSolidBox(x - topWidth / 2 + 0.1, roofY, z, 0.2, 0.55, topDepth, parapetColor);
    this.batches.roof.addSolidBox(x + topWidth / 2 - 0.1, roofY, z, 0.2, 0.55, topDepth, parapetColor);

    this._addRoofClutter(x, z, topWidth, topDepth, roofY, totalHeight, rng, isLandmark, style);
    if (isLandmark) this._addLandmarkCrown(x, z, topWidth, topDepth, roofY, rng);

    // Collision uses the base footprint. Roof terraces aren't reachable.
    this.colliders.push({
      minX: rect.minX, maxX: rect.maxX, minZ: rect.minZ, maxZ: rect.maxZ,
      kind: 'building',
    });
    meta.buildings.push({ minX: rect.minX, maxX: rect.maxX, minZ: rect.minZ, maxZ: rect.maxZ, height: totalHeight });

    this._addStreetFront(rect, baseY, width, depth, totalHeight, rng, blockX, blockZ);
  }

  _addRoofClutter(x, z, width, depth, roofY, totalHeight, rng, isLandmark, style) {
    const inset = 1.2;
    const count = totalHeight > 55 ? rng.int(1, 3) : rng.int(1, 4);
    for (let i = 0; i < count; i++) {
      const bw = rng.float(0.7, min(3.2, width * 0.22));
      const bd = rng.float(0.7, min(3.0, depth * 0.22));
      const bx = x + rng.float(-width / 2 + inset, width / 2 - inset);
      const bz = z + rng.float(-depth / 2 + inset, depth / 2 - inset);
      const bh = rng.float(0.25, 1.0);
      const gray = rng.float(0.27, 0.38);
      this.batches.roof.addSolidBox(bx, roofY, bz, bw, bh, bd, color(gray, gray * 0.98, gray * 0.92));
    }
    if (totalHeight < 58 && rng.bool(0.55)) {
      const tankX = x + rng.float(-width * 0.22, width * 0.22);
      const tankZ = z + rng.float(-depth * 0.22, depth * 0.22);
      this.batches.roof.addSolidBox(tankX, roofY, tankZ, 0.16, 1.1, 0.16, color(0.19, 0.17, 0.14));
      this.batches.roof.addSolidBox(tankX, roofY + 1.1, tankZ, 1.6, 1.35, 1.6, color(0.41, 0.35, 0.25));
      this.batches.roof.addSolidBox(tankX, roofY + 2.45, tankZ, 1.8, 0.12, 1.8, color(0.28, 0.25, 0.2));
    }
    if (isLandmark || (totalHeight > 42 && rng.bool(0.7))) {
      const ah = isLandmark ? 10.5 : rng.float(3, 9);
      this.batches.props.addSolidBox(x, roofY + 0.4, z, 0.09, ah, 0.09, color(0.16, 0.18, 0.18));
      this.batches.props.addSolidBox(x, roofY + 0.4 + ah * 0.7, z, 0.72, 0.06, 0.06, color(0.16, 0.18, 0.18));
      if (isLandmark) {
        this._landmarkTip = new THREE.Vector3(x, roofY + 0.4 + ah + 0.15, z);
      }
    }
  }

  _addLandmarkCrown(x, z, width, depth, roofY, rng) {
    // Glowing crown band and a warm beacon make the one authored silhouette legible.
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.18, 0.25, depth + 0.18),
      new THREE.MeshBasicMaterial({ color: 0xffc177, transparent: true, opacity: 0.74, toneMapped: false }),
    );
    crown.position.set(x, roofY - 2.4, z);
    this.group.add(crown);
    this.animated.push((dt, t) => {
      crown.material.opacity = 0.62 + sin(t * 0.45) * 0.08;
    });

    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xff7450,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }));
    beacon.scale.setScalar(5.5);
    this.landmarkBeacon = beacon;
    this.group.add(beacon);
    this.animated.push((dt, t) => {
      if (!this.landmarkBeacon) return;
      const pulse = Math.pow(max(0, sin(t * 1.25 + 0.3)), 4);
      this.landmarkBeacon.material.opacity = 0.26 + pulse * 0.68;
      this.landmarkBeacon.scale.setScalar(4.2 + pulse * 1.8);
    });
  }

  _addStreetFront(rect, baseY, width, depth, totalHeight, rng, blockX, blockZ) {
    const envelope = {
      minX: blockX - HALF_BUILD, maxX: blockX + HALF_BUILD,
      minZ: blockZ - HALF_BUILD, maxZ: blockZ + HALF_BUILD,
    };
    const faces = [
      { key: 'px', normal: [1, 0, 0], face: rect.maxX, dist: envelope.maxX - rect.maxX, span: depth, along: 'z' },
      { key: 'nx', normal: [-1, 0, 0], face: rect.minX, dist: rect.minX - envelope.minX, span: depth, along: 'z' },
      { key: 'pz', normal: [0, 0, 1], face: rect.maxZ, dist: envelope.maxZ - rect.maxZ, span: width, along: 'x' },
      { key: 'nz', normal: [0, 0, -1], face: rect.minZ, dist: rect.minZ - envelope.minZ, span: width, along: 'x' },
    ].filter((f) => f.dist < 2.9 && f.dist > -0.2 && f.span > 4.0);

    if (faces.length === 0) return;
    rng.shuffle(faces);
    const maxFronts = totalHeight > 50 ? 2 : 3;
    const frontCount = min(faces.length, rng.int(1, maxFronts));
    const usedLabels = new Set();

    // At most one awning per building, on its widest storefront front. This
    // keeps corner shops from growing a pile of overlapping coloured canopies.
    const awningFace = faces.slice(0, frontCount).reduce(
      (best, face) => (face.span > best.span ? face : best),
      faces[0],
    );
    const awningSignIndex = rng.int(0, awningFace.span > 15 ? 1 : 0);
    const placeAwning = rng.bool(0.64);
    const awningColor = rng.pick([
      [0.19, 0.34, 0.3], [0.48, 0.23, 0.18], [0.68, 0.49, 0.26],
      [0.22, 0.28, 0.34], [0.72, 0.62, 0.44], [0.34, 0.42, 0.27],
    ]);

    for (let i = 0; i < frontCount; i++) {
      const f = faces[i];
      const span = f.span;
      const baseX = (rect.minX + rect.maxX) / 2;
      const baseZ = (rect.minZ + rect.maxZ) / 2;
      const signCount = span > 15 ? 2 : 1;
      const offsets = signCount === 2 ? [-span * 0.235, span * 0.235] : [rng.float(-span * 0.08, span * 0.08)];

      for (let offsetIndex = 0; offsetIndex < offsets.length; offsetIndex++) {
        const faceOffset = offsets[offsetIndex];
        const centerX = f.along === 'x' ? baseX + faceOffset : f.face;
        const centerZ = f.along === 'z' ? baseZ + faceOffset : f.face;
        let labelIndex = rng.int(0, SHOP_LABELS.length - 1);
        while (labelIndex === 6 || usedLabels.has(labelIndex)) labelIndex = (labelIndex + 1) % SHOP_LABELS.length;
        usedLabels.add(labelIndex);
        const signWidth = clamp(span * 0.32, 2.25, 3.4);
        const uv = this.signAtlas.uvFor(labelIndex);
        this.batches.signs.addSign(
          centerX, baseY + 3.27, centerZ, f.normal,
          signWidth, signWidth * 0.5, uv, 0.07,
        );

        if (placeAwning && f === awningFace && offsetIndex === awningSignIndex) {
          const awningWidth = clamp(span * 0.3, 2.1, 2.9);
          this._addAwning(centerX, centerZ, f, awningWidth, baseY, awningColor);
        }
      }
    }
  }

  _addAwning(centerX, centerZ, face, width, baseY, awningColor) {
    const out = 1.0;
    const mount = 0.012;
    const y = baseY + 2.35;
    let minX;
    let maxX;
    let minZ;
    let maxZ;
    if (face.along === 'x') {
      // Normal runs along Z; the awning width runs along X.
      minX = centerX - width / 2;
      maxX = centerX + width / 2;
      const z = face.face + face.normal[2] * (out + mount);
      minZ = min(face.face, z);
      maxZ = max(face.face, z);
    } else {
      // Normal runs along X; the awning width runs along Z.
      minZ = centerZ - width / 2;
      maxZ = centerZ + width / 2;
      const x = face.face + face.normal[0] * (out + mount);
      minX = min(face.face, x);
      maxX = max(face.face, x);
    }

    // Awnings are only 2 cm below each other in height, so a plan-view gap is
    // enough to prevent two canopies from intersecting at corners.
    for (const other of this.awnings) {
      if (minX < other.maxX + 0.16 && maxX > other.minX - 0.16
        && minZ < other.maxZ + 0.16 && maxZ > other.minZ - 0.16) {
        return false;
      }
    }
    this.awnings.push({ minX, maxX, minZ, maxZ });

    const edgeColor = awningColor.map((v) => v * 0.82);
    const topColor = awningColor.map((v) => min(1.2, v * 1.18));
    const bottomColor = awningColor.map((v) => v * 0.68);
    if (face.along === 'x') {
      const z = face.face + face.normal[2] * (out / 2 + mount);
      const edgeZ = face.face + face.normal[2] * (out + mount);
      this.batches.props.addSolidBox(centerX, y, z, width, 0.075, out, awningColor, {
        topColor, bottomColor,
      });
      this.batches.props.addSolidBox(centerX, y - 0.26, edgeZ, width, 0.28, 0.07, edgeColor);
      // Side panels tie the canopy back to the shop wall and remove the
      // unsupported-slab look when seen from below.
      for (const side of [-1, 1]) {
        this.batches.props.addSolidBox(
          centerX + side * (width / 2 - 0.045), y - 0.26, z,
          0.06, 0.28, out, edgeColor,
        );
      }
    } else {
      const x = face.face + face.normal[0] * (out / 2 + mount);
      const edgeX = face.face + face.normal[0] * (out + mount);
      this.batches.props.addSolidBox(x, y, centerZ, out, 0.075, width, awningColor, {
        topColor, bottomColor,
      });
      this.batches.props.addSolidBox(edgeX, y - 0.26, centerZ, 0.07, 0.28, width, edgeColor);
      for (const side of [-1, 1]) {
        this.batches.props.addSolidBox(
          x, y - 0.26, centerZ + side * (width / 2 - 0.045),
          out, 0.28, 0.06, edgeColor,
        );
      }
    }
    return true;
  }

  _buildPark(cx, cz, rng, meta) {
    meta.park = true;
    const y = CITY.SIDEWALK_HEIGHT;
    // The central plaza is all lawn; the fountain stays exactly as it is.
    // Keeping a single grass surface here also removes the old paved ring /
    // square overlap that could z-fight at a distance.
    this.batches.grass.addWorldPlane(cx, cz, 24.2, 24.2, y, [1, 1, 1], 1 / 3.2);

    this._buildFountain(cx, cz, y);

    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * PI * 2 + 0.4;
      const radius = 8.7;
      const bx = cx + cos(angle) * radius;
      const bz = cz + sin(angle) * radius;
      const yaw = PI / 2 - angle;
      this._addBench(bx, bz, yaw, y);
    }
    this._addBench(cx - 8.5, cz - 5.8, -PI / 2, y);
    this._addBench(cx + 8.5, cz - 5.8, PI / 2, y);

    this._addFlowerBed(cx + 5.4, cz + 9.4, 3.0, 1.35, y, rng);
    this._addFlowerBed(cx - 8.6, cz + 4.6, 2.7, 1.2, y, rng);
    this._addFlowerBed(cx - 3.1, cz - 8.7, 3.1, 1.3, y, rng);

    // Park notice board, placed inside the lawn so it reads from the avenue.
    // Two copies of the face sit on either side of a dark backing panel. A
    // single double-sided quad showed mirrored text from the park side; the
    // paired fronts now read correctly from both directions.
    const signX = cx + 9.2;
    const signZ = cz - 4.2;
    const signUv = this.signAtlas.uvFor(6);
    const signCenterY = y + 2.0;
    this.batches.props.addSolidBox(signX, y, signZ - 1.45, 0.11, 2.8, 0.11, color(0.16, 0.18, 0.17));
    this.batches.props.addSolidBox(signX, y, signZ + 1.45, 0.11, 2.8, 0.11, color(0.16, 0.18, 0.17));
    this.batches.props.addSolidBox(signX, signCenterY - 0.96, signZ, 0.10, 1.92, 3.85, color(0.12, 0.14, 0.13));
    this.batches.signs.addSign(signX + 0.061, signCenterY, signZ, [1, 0, 0], 3.85, 1.92, signUv, 0);
    this.batches.signs.addSign(signX - 0.061, signCenterY, signZ, [-1, 0, 0], 3.85, 1.92, signUv, 0);
    this._addCollider(signX, signZ, 0.14, 1.96, 'park-sign');

    if (this.trees.length < 340) {
      const parkTrees = [
        [-8.8, -8.4], [8.4, -8.8], [-9.2, 8.0], [-5.4, -5.8],
        [5.8, -5.2], [-5.6, 5.1], [-10.2, -1.2], [-1.8, 9.8],
        [2.0, -9.4], [-8.8, 6.3], [7.2, -1.2],
      ];
      for (const [dx, dz] of parkTrees) {
        this._addTree(cx + dx + rng.float(-0.45, 0.45), cz + dz + rng.float(-0.45, 0.45), y + 0.02, rng.float(0.88, 1.25), rng, false);
      }
      // A smaller tree close to the southeast entrance frames the view without
      // closing the sight line from the pavement to the fountain.
      this._addTree(cx + 8.0, cz + 11.1, y + 0.02, 0.82, rng, false);
    }
  }

  _buildFountain(cx, cz, y) {
    // Exposed as a landmark/point of interest in the centre of the park.
    this.fountain = { x: cx, z: cz, radius: 4.35 };
    const group = new THREE.Group();
    group.position.set(cx, y, cz);
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(4.15, 4.35, 0.5, 40), this.fountainStoneMaterial);
    outer.position.y = 0.25;
    outer.castShadow = true;
    outer.receiveShadow = true;
    group.add(outer);

    const inner = new THREE.Mesh(new THREE.CylinderGeometry(3.75, 3.75, 0.44, 40), this.fountainDarkMaterial);
    inner.position.y = 0.28;
    group.add(inner);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.99, 0.17, 10, 48), this.fountainStoneMaterial);
    rim.rotation.x = PI / 2;
    rim.position.y = 0.53;
    rim.castShadow = true;
    group.add(rim);

    const water = new THREE.Mesh(new THREE.CircleGeometry(3.77, 48), this.waterMaterial);
    water.rotation.x = -PI / 2;
    water.position.y = 0.53;
    group.add(water);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.08, 0.26, 20), this.fountainStoneMaterial);
    plinth.position.y = 0.58;
    plinth.castShadow = true;
    group.add(plinth);

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.58, 1.45, 18), this.fountainStoneMaterial);
    pedestal.position.y = 1.15;
    pedestal.castShadow = true;
    group.add(pedestal);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.22, 0.32, 24), this.fountainStoneMaterial);
    bowl.position.y = 1.99;
    bowl.castShadow = true;
    group.add(bowl);

    const upperWater = new THREE.Mesh(new THREE.CircleGeometry(1.45, 32), this.waterMaterial);
    upperWater.rotation.x = -PI / 2;
    upperWater.position.y = 2.16;
    group.add(upperWater);

    // A slim central plume.
    const jetMaterial = new THREE.MeshBasicMaterial({
      color: 0xbadfe0, transparent: true, opacity: 0.28,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.13, 2.65, 9, 1, true), jetMaterial);
    jet.position.y = 3.48;
    group.add(jet);
    const spray = new THREE.Mesh(new THREE.ConeGeometry(0.98, 1.1, 18, 1, true), new THREE.MeshBasicMaterial({
      color: 0xcce9e4, transparent: true, opacity: 0.055,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    spray.position.y = 2.92;
    group.add(spray);

    // Eight thin falling arcs tie the plume to the basin and read from a distance.
    const arcGeometries = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * PI * 2 + 0.2;
      const ca = cos(angle);
      const sa = sin(angle);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ca * 1.38, 2.28, sa * 1.38),
        new THREE.Vector3(ca * 2.2, 1.65, sa * 2.2),
        new THREE.Vector3(ca * 3.15, 0.58, sa * 3.15),
      ]);
      arcGeometries.push(new THREE.TubeGeometry(curve, 9, 0.022, 4, false));
    }
    const arcGeometry = mergeGeometries(arcGeometries, false);
    for (const g of arcGeometries) g.dispose();
    const arcMaterial = new THREE.MeshBasicMaterial({
      color: 0xbfe2e0, transparent: true, opacity: 0.2,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const arcs = new THREE.Mesh(arcGeometry, arcMaterial);
    group.add(arcs);
    this.group.add(group);

    const count = 180;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const life = new Float32Array(count);
    const effectRng = new RNG(this.seed ^ 0x7578);
    const reset = (i, immediate = false) => {
      const a = effectRng.float(0, PI * 2);
      const r = effectRng.float(0, 0.16);
      positions[i * 3] = cx + cos(a) * r;
      positions[i * 3 + 1] = y + 2.35 + effectRng.float(0, 0.4);
      positions[i * 3 + 2] = cz + sin(a) * r;
      const radial = effectRng.float(0.2, 0.78);
      velocities[i * 3] = cos(a) * radial;
      velocities[i * 3 + 1] = effectRng.float(3.0, 5.1);
      velocities[i * 3 + 2] = sin(a) * radial;
      life[i] = immediate ? effectRng.float(0.05, 1.4) : effectRng.float(1.1, 2.0);
    };
    for (let i = 0; i < count; i++) reset(i, true);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xbfe1dd,
      size: 0.11,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));
    points.frustumCulled = false;
    this.group.add(points);

    // The basin is round: use a circular footprint (with an AABB fallback for
    // spatial broadphase and item placement) instead of an invisible square.
    const fountainRadius = 4.35;
    this.colliders.push({
      minX: cx - fountainRadius, maxX: cx + fountainRadius,
      minZ: cz - fountainRadius, maxZ: cz + fountainRadius,
      x: cx, z: cz, radius: fountainRadius, shape: 'circle',
      kind: 'fountain',
    });

    this.animated.push((dt) => {
      for (let i = 0; i < count; i++) {
        life[i] -= dt;
        if (life[i] <= 0) {
          reset(i);
          continue;
        }
        velocities[i * 3 + 1] -= 9.4 * dt;
        positions[i * 3] += velocities[i * 3] * dt;
        positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
        positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
        if (positions[i * 3 + 1] < y + 0.58) {
          life[i] = 0;
        }
      }
      geo.attributes.position.needsUpdate = true;
      jet.material.opacity = 0.34 + sin(performance.now() * 0.006) * 0.06;
    });
  }

  _addBlockTrees(cx, cz, rng, park) {
    if (park) return;
    const edge = HALF_BLOCK - 1.05;
    const trees = [];
    const sides = [
      { axis: 'x', fixed: cz - edge, min: cx - 10.5, max: cx + 10.5 },
      { axis: 'x', fixed: cz + edge, min: cx - 10.5, max: cx + 10.5 },
      { axis: 'z', fixed: cx - edge, min: cz - 10.5, max: cz + 10.5 },
      { axis: 'z', fixed: cx + edge, min: cz - 10.5, max: cz + 10.5 },
    ];
    for (const side of sides) {
      if (!rng.bool(0.62)) continue;
      const count = rng.bool(0.18) ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const along = rng.float(side.min, side.max);
        const x = side.axis === 'x' ? along : side.fixed;
        const z = side.axis === 'x' ? side.fixed : along;
        if (hypot(x - this.spawn.x, z - this.spawn.z) < 5.4) continue;
        this._addTree(x, z, CITY.SIDEWALK_HEIGHT, rng.float(0.75, 1.18), rng, true);
      }
    }
  }

  _addTree(x, z, y, scale, rng, pit) {
    this.trees.push({ x, z, y, scale, rotation: rng.float(0, PI * 2) });
    const trunkHalf = clamp(0.19 * scale + 0.06, 0.16, 0.33);
    this._addCollider(x, z, trunkHalf, trunkHalf, 'tree');
    if (pit) {
      this.batches.props.addWorldPlane(x, z, 1.05, 1.05, y + 0.004, color(0.20, 0.17, 0.13), 1);
    }
  }

  _addCollider(x, z, halfX, halfZ, kind = 'prop') {
    this.colliders.push({
      minX: x - halfX,
      maxX: x + halfX,
      minZ: z - halfZ,
      maxZ: z + halfZ,
      kind,
    });
  }

  _addBench(x, z, yaw, y) {
    addBenchGeometry(this.batches.props, x, z, yaw, y);
    const halfW = 1.02;
    const halfD = 0.5;
    const c = Math.abs(cos(yaw));
    const s = Math.abs(sin(yaw));
    this._addCollider(
      x, z,
      halfW * c + halfD * s,
      halfW * s + halfD * c,
      'bench',
    );
  }

  _addFlowerBed(x, z, width, depth, y, rng) {
    this.batches.props.addSolidBox(
      x, y + 0.02, z, width, 0.24, depth,
      color(0.43, 0.38, 0.31),
      { topColor: color(0.15, 0.12, 0.085) },
    );
    this._addCollider(x, z, width / 2, depth / 2, 'planter');
    const palette = [
      new THREE.Color(0xb74e41), new THREE.Color(0xda8f96),
      new THREE.Color(0xe0b94b), new THREE.Color(0xe8ddc3), new THREE.Color(0x9c84b6),
    ];
    const leaves = [
      new THREE.Color(0x435c31), new THREE.Color(0x526a3a), new THREE.Color(0x617747),
    ];
    const top = y + 0.26;
    const leafCount = 16;
    for (let i = 0; i < 32; i++) {
      const isLeaf = i < leafCount;
      const lx = x + rng.float(-width / 2 + 0.16, width / 2 - 0.16);
      const lz = z + rng.float(-depth / 2 + 0.12, depth / 2 - 0.12);
      if (isLeaf) {
        this.flowers.push({
          x: lx, z: lz,
          y: top + rng.float(0.015, 0.065),
          scale: rng.float(0.85, 1.4),
          color: rng.pick(leaves),
          leaf: true,
        });
      } else {
        const stemHeight = rng.float(0.1, 0.25);
        this.flowers.push({
          x: lx, z: lz,
          y: top + stemHeight,
          baseY: top,
          stemHeight,
          scale: rng.float(0.82, 1.13),
          color: rng.pick(palette),
          yaw: rng.float(0, PI * 2),
          tiltX: rng.float(-0.16, 0.16),
          tiltZ: rng.float(-0.16, 0.16),
          leaf: false,
        });
      }
    }
  }

  _buildAvenueTrees() {
    // The central avenue gets a deliberate, human-scaled row of street trees.
    const avenueTrees = [
      [8.15, -7.5, 1.1], [8.15, 16.5, 1.02], [8.15, 33.0, 1.0],
      [-8.15, -8.0, 0.92], [-8.15, 55.0, 1.06],
      [8.15, -29.0, 0.9], [-8.15, -32.0, 0.96],
    ];
    for (const [x, z, scale] of avenueTrees) {
      if (hypot(x - this.spawn.x, z - this.spawn.z) < 4.2) continue;
      this._addTree(x, z, CITY.SIDEWALK_HEIGHT, scale, this.rng, true);
    }
  }

  _buildLamps() {
    const headPositions = [];
    const isNearSpawn = (x, z) => hypot(x - this.spawn.x, z - this.spawn.z) < 15.5;
    const isNearTree = (x, z) => this.trees.some((t) => hypot(t.x - x, t.z - z) < 2.15);

    for (let line = -CITY.BLOCK_COUNT; line <= CITY.BLOCK_COUNT; line++) {
      const road = line * CITY.BLOCK_PITCH;
      for (let t = -BOUND + 11; t <= BOUND - 11; t += 27.5) {
        const nearest = Math.abs(t - round(t / CITY.BLOCK_PITCH) * CITY.BLOCK_PITCH);
        if (nearest < 8.2) continue;
        const side = ((Math.floor((t + BOUND) / 27.5) + line) & 1) ? 1 : -1;
        const lx = road + side * (HALF_ROAD + 1.15);
        if (!isNearTree(lx, t) && !isNearSpawn(lx, t)) {
          const yaw = side > 0 ? PI : 0;
          const head = addLampGeometry(this.batches.props, lx, CITY.SIDEWALK_HEIGHT, t, yaw);
          this._addLampBulb(head);
          this._addCollider(lx, t, 0.16, 0.16, 'street-lamp');
          headPositions.push(head);
        }

        const sideH = ((Math.floor((t + BOUND) / 27.5) + line + 1) & 1) ? 1 : -1;
        const lz = road + sideH * (HALF_ROAD + 1.15);
        if (!isNearTree(t + line * 0.01, lz) && !isNearSpawn(t + line * 0.01, lz)) {
          // South-side lamps reach north over the road; north-side lamps reach
          // south. The local arm is +X, so ±90° maps it onto the Z axis.
          const yaw = sideH > 0 ? PI / 2 : -PI / 2;
          const head = addLampGeometry(this.batches.props, t + line * 0.01, CITY.SIDEWALK_HEIGHT, lz, yaw);
          this._addLampBulb(head);
          this._addCollider(t + line * 0.01, lz, 0.16, 0.16, 'street-lamp');
          headPositions.push(head);
        }
      }
    }

    if (this.landmarkBeacon && this._landmarkTip) {
      this.landmarkBeacon.position.copy(this._landmarkTip);
    }
    // The landmark antenna is added after rooftops; place its beacon now.
    if (this._landmarkTip) {
      if (this.landmarkBeacon) this.landmarkBeacon.position.copy(this._landmarkTip);
    }

    const positions = new Float32Array(headPositions.length * 3);
    for (let i = 0; i < headPositions.length; i++) {
      positions[i * 3] = headPositions[i].x;
      positions[i * 3 + 1] = headPositions[i].y + 0.02;
      positions[i * 3 + 2] = headPositions[i].z;
    }
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const glowPoints = new THREE.Points(glowGeo, new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xffce8a,
      size: 1.5,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));
    glowPoints.frustumCulled = false;
    this.group.add(glowPoints);
    this.lampGlowPoints = glowPoints;
  }

  _addLampBulb(head) {
    this.batches.bulbs.addSolidBox(
      head.x, head.y - 0.02, head.z,
      0.34, 0.065, 0.2,
      [1, 0.8, 0.53],
      { topColor: [1, 0.9, 0.68], yaw: head.yaw },
    );
  }

  _buildRoadMarkings() {
    const dashLength = 2.7;
    const yellow = [0.76, 0.58, 0.23];
    const white = [0.86, 0.85, 0.79];
    const skipNearIntersection = (v) => Math.abs(v - round(v / CITY.BLOCK_PITCH) * CITY.BLOCK_PITCH) < 8.8;

    for (let line = -CITY.BLOCK_COUNT; line <= CITY.BLOCK_COUNT; line++) {
      const road = line * CITY.BLOCK_PITCH;
      for (let d = -BOUND + 9; d <= BOUND - 9; d += 7.6) {
        if (!skipNearIntersection(d)) {
          this.batches.laneMarkings.addWorldPlane(road, d, 0.14, dashLength, 0.014, yellow, 1);
        }
        if (!skipNearIntersection(d)) {
          this.batches.laneMarkings.addWorldPlane(d, road, dashLength, 0.14, 0.014, yellow, 1);
        }
      }
    }

    // Zebra crossings around the central intersections.
    for (let ix = -CITY.BLOCK_COUNT + 1; ix <= CITY.BLOCK_COUNT - 1; ix++) {
      for (let iz = -CITY.BLOCK_COUNT + 1; iz <= CITY.BLOCK_COUNT - 1; iz++) {
        const cx = ix * CITY.BLOCK_PITCH;
        const cz = iz * CITY.BLOCK_PITCH;
        for (const signZ of [-1, 1]) {
          const z = cz + signZ * (HALF_ROAD + 1.8);
          for (let k = -4; k <= 4; k++) {
            this.batches.zebraMarkings.addWorldPlane(cx + k * 1.25, z, 0.58, 2.5, 0.015, white, 1);
          }
        }
        for (const signX of [-1, 1]) {
          const x = cx + signX * (HALF_ROAD + 1.8);
          for (let k = -4; k <= 4; k++) {
            this.batches.zebraMarkings.addWorldPlane(x, cz + k * 1.25, 2.5, 0.58, 0.015, white, 1);
          }
        }
      }
    }
  }

  _buildTrees() {
    const trunkGeometry = new THREE.CylinderGeometry(0.11, 0.22, 2.9, 7);
    trunkGeometry.translate(0, 1.45, 0);

    const blobs = [];
    const addBlob = (radius, sx, sy, sz, x, y, z) => {
      const g = new THREE.IcosahedronGeometry(radius, 1);
      g.scale(sx, sy, sz);
      g.translate(x, y, z);
      blobs.push(g);
    };
    addBlob(1.45, 1.05, 0.9, 1.0, 0, 3.45, 0);
    addBlob(1.05, 0.95, 0.75, 0.9, 0.9, 3.05, 0.2);
    addBlob(1.0, 0.9, 0.8, 0.95, -0.85, 3.15, -0.25);
    addBlob(0.9, 0.9, 0.72, 0.86, 0.1, 4.05, 0.25);
    addBlob(0.72, 0.9, 0.75, 0.9, -0.5, 3.85, 0.55);
    const crownGeometry = mergeGeometries(blobs, false);
    for (const g of blobs) g.dispose();

    // Fake a little vertical light falloff inside each canopy. Flat-shaded
    // normals already give the crowns their faceted, painterly look.
    {
      const position = crownGeometry.attributes.position;
      const shade = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i);
        const t = clamp((y - 2.15) / 2.9, 0, 1);
        const value = 0.74 + t * 0.32;
        shade[i * 3] = value * 0.97;
        shade[i * 3 + 1] = value;
        shade[i * 3 + 2] = value * 0.9;
      }
      crownGeometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    }

    const trunks = new THREE.InstancedMesh(trunkGeometry, this.treeTrunkMaterial, this.trees.length);
    const crowns = new THREE.InstancedMesh(crownGeometry, this.treeLeafMaterial, this.trees.length);
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    crowns.castShadow = true;
    crowns.receiveShadow = true;
    trunks.frustumCulled = false;
    crowns.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const palette = [
      new THREE.Color(0x7d8a50), new THREE.Color(0x8c9858), new THREE.Color(0x9b9e60),
      new THREE.Color(0x6a7a48), new THREE.Color(0xa79f67), new THREE.Color(0x87905a),
    ];
    for (let i = 0; i < this.trees.length; i++) {
      const tree = this.trees[i];
      const wobble = 0.92 + (i % 11) * 0.018;
      dummy.position.set(tree.x, tree.y, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.set(tree.scale * wobble, tree.scale, tree.scale * (0.93 + (i % 5) * 0.025));
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
      const leaf = palette[i % palette.length].clone().offsetHSL(0, 0, ((i % 7) - 3) * 0.012);
      crowns.setColorAt(i, leaf);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    this.group.add(trunks, crowns);
  }

  _buildFlowers() {
    if (this.flowers.length === 0) return;
    const dummy = new THREE.Object3D();
    const leaves = this.flowers.filter((flower) => flower.leaf);
    const blooms = this.flowers.filter((flower) => !flower.leaf);

    if (leaves.length > 0) {
      const geometry = new THREE.IcosahedronGeometry(0.115, 0);
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.9, metalness: 0, flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, leaves.length);
      leaves.forEach((flower, i) => {
        dummy.position.set(flower.x, flower.y, flower.z);
        dummy.rotation.set(0, (i * 1.7) % (PI * 2), 0);
        dummy.scale.set(flower.scale * 1.75, flower.scale * 0.52, flower.scale * 1.75);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, flower.color);
      });
      this._finishFlowerMesh(mesh);
    }

    if (blooms.length > 0) {
      const geometry = createBlossomGeometry();
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.74, metalness: 0, flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, blooms.length);
      blooms.forEach((flower, i) => {
        dummy.position.set(flower.x, flower.y, flower.z);
        dummy.rotation.set(flower.tiltX, flower.yaw, flower.tiltZ);
        dummy.scale.setScalar(flower.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, flower.color);
      });
      this._finishFlowerMesh(mesh);

      const stemGeometry = new THREE.CylinderGeometry(0.011, 0.016, 1, 5);
      stemGeometry.translate(0, 0.5, 0);
      const stemMaterial = new THREE.MeshStandardMaterial({
        color: 0x49643a, roughness: 0.95, metalness: 0,
      });
      const stems = new THREE.InstancedMesh(stemGeometry, stemMaterial, blooms.length);
      blooms.forEach((flower, i) => {
        dummy.position.set(flower.x, flower.baseY, flower.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, flower.stemHeight, 1);
        dummy.updateMatrix();
        stems.setMatrixAt(i, dummy.matrix);
      });
      this._finishFlowerMesh(stems);
    }
  }

  _finishFlowerMesh(mesh) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  _buildAtmosphere() {
    // A little flock of gulls catches the last light above the park.
    const count = 18;
    const positions = new Float32Array(count * 3);
    const meta = [];
    const birdRng = new RNG(this.seed ^ 0xa17d);
    for (let i = 0; i < count; i++) {
      meta.push({
        radius: birdRng.float(24, 58),
        height: birdRng.float(25, 46),
        speed: birdRng.float(0.025, 0.06) * birdRng.sign(),
        phase: birdRng.float(0, PI * 2),
        x: 0, z: 0,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x393c38,
      size: 0.44,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const birds = new THREE.Points(geo, mat);
    birds.frustumCulled = false;
    this.group.add(birds);
    this.animated.push((dt, t) => {
      for (let i = 0; i < count; i++) {
        const b = meta[i];
        const angle = t * b.speed + b.phase;
        const r = b.radius + sin(t * 0.21 + i) * 3;
        positions[i * 3] = CITY.DOWNTOWN.x + cos(angle) * r;
        positions[i * 3 + 1] = 30 + b.height + sin(t * 0.5 + i * 2.4) * 2.4;
        positions[i * 3 + 2] = 20 + sin(angle) * r;
      }
      geo.attributes.position.needsUpdate = true;
    });

    // Sunlit dust in the street canyon.
    const dustCount = 180;
    const dustPositions = new Float32Array(dustCount * 3);
    const dustRng = new RNG(this.seed ^ 0xd057);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = dustRng.float(-38, 38);
      dustPositions[i * 3 + 1] = dustRng.float(0.4, 16);
      dustPositions[i * 3 + 2] = dustRng.float(-28, 44);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xffe0b0,
      size: 0.09,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));
    dust.frustumCulled = false;
    this.group.add(dust);
    this.dust = dust;
  }

  _buildFarSkyline() {
    const rng = new RNG(this.seed ^ 0xfa4);
    for (let i = 0; i < 150; i++) {
      const angle = rng.float(0, PI * 2);
      const radius = rng.float(275, 510);
      const x = cos(angle) * radius + rng.float(-18, 18);
      const z = sin(angle) * radius + rng.float(-18, 18);
      if (Math.abs(x) < 245 && Math.abs(z) < 245) continue;
      const w = rng.float(8, 27);
      const d = rng.float(8, 27);
      const h = rng.float(9, 58) * (rng.bool(0.12) ? rng.float(1.6, 2.8) : 1);
      const tone = rng.float(0.33, 0.54);
      const warm = rng.float(0.04, 0.12);
      this.batches.far.addSolidBox(x, 0, z, w, h, d, color(tone + warm, tone, tone - warm));
      if (rng.bool(0.22)) {
        this.batches.far.addSolidBox(x, h, z, 0.22, rng.float(3, 14), 0.22, color(0.22, 0.21, 0.19));
      }
    }
  }


  _finalizeMeshes() {
    for (const style of this.facadeStyles) {
      const mesh = makeMesh(this.facadeBatches.get(style), this.facadeMaterials[style]);
      if (mesh) {
        mesh.name = `facades-${style}`;
        this.group.add(mesh);
      }
    }
    const add = (batch, material, opts = {}) => {
      const mesh = makeMesh(batch, material, opts);
      if (mesh) this.group.add(mesh);
      return mesh;
    };
    add(this.batches.shop, this.shopMaterial);
    add(this.batches.roof, this.roofMaterial);
    add(this.batches.props, this.propMaterial);
    add(this.batches.sidewalk, this.sidewalkMaterial, { castShadow: false });
    add(this.batches.curb, this.curbMaterial, { castShadow: false });
    add(this.batches.grass, this.grassMaterial, { castShadow: false });
    this.laneMarkingsMesh = add(this.batches.laneMarkings, this.markingMaterial, { castShadow: false });
    this.zebraMarkingsMesh = add(this.batches.zebraMarkings, this.markingMaterial, { castShadow: false });
    add(this.batches.signs, this.signMaterial, { castShadow: false, receiveShadow: false });
    const ground = add(this.batches.ground, this.groundMaterial, { castShadow: false });
    this.groundMesh = ground;
    if (ground) ground.renderOrder = -2;
    add(this.batches.bulbs, this.bulbMaterial, { castShadow: false, receiveShadow: false });
    add(this.batches.far, this.farMaterial, { castShadow: false, receiveShadow: false });
  }

  _buildSkyCrosswalks() {
    const off = HALF_ROAD + 1.8;
    const stripeCount = 9;
    const list = [];
    for (let ix = -CITY.BLOCK_COUNT + 1; ix <= CITY.BLOCK_COUNT - 1; ix++) {
      for (let iz = -CITY.BLOCK_COUNT + 1; iz <= CITY.BLOCK_COUNT - 1; iz++) {
        const cx = ix * CITY.BLOCK_PITCH;
        const cz = iz * CITY.BLOCK_PITCH;
        for (const signZ of [-1, 1]) {
          list.push({ ix, iz, axis: 'z', cx, cz, x: cx, z: cz + signZ * off, baseX: cx, baseZ: cz + signZ * off });
        }
        for (const signX of [-1, 1]) {
          list.push({ ix, iz, axis: 'x', cx, cz, x: cx + signX * off, z: cz, baseX: cx + signX * off, baseZ: cz });
        }
      }
    }
    const total = list.length * stripeCount;
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const alphas = new Float32Array(total);
    const alphaAttr = new THREE.InstancedBufferAttribute(alphas, 1);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('instanceAlpha', alphaAttr);
    const mesh = new THREE.InstancedMesh(geometry, this.skyCrosswalkMaterial, total);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible = false;
    mesh.name = 'sky-crosswalks';
    this.group.add(mesh);
    this.skyCrosswalkMesh = mesh;
    this._skyCrosswalkDummy = new THREE.Object3D();
    this._skyZebraColor = new THREE.Color(0xf3ecdc);
    this._skyCrosswalkAlphas = alphas;
    this._skyCrosswalkAlphaAttr = alphaAttr;

    const lightTotal = list.length * 2;
    const lightGeometry = new THREE.BoxGeometry(1, 1, 1);
    const lightMesh = new THREE.InstancedMesh(
      lightGeometry, this.skyCrosswalkLightMaterial, lightTotal,
    );
    lightMesh.frustumCulled = false;
    lightMesh.castShadow = false;
    lightMesh.receiveShadow = false;
    lightMesh.visible = false;
    lightMesh.name = 'sky-crosswalk-lights';
    this.group.add(lightMesh);
    this.skyCrosswalkLightMesh = lightMesh;
    this._skyCrosswalkLightDummy = new THREE.Object3D();
    this._skyCrosswalkLightColors = {
      green: new THREE.Color(0x37e283),
      yellow: new THREE.Color(0xffc84a),
      red: new THREE.Color(0xff5a4f),
    };
    this._skyCrosswalksByKey = new Map();

    let cursor = 0;
    let lightCursor = 0;
    for (const cw of list) {
      cw.stripes = [];
      for (let k = -4; k <= 4; k++) {
        cw.stripes.push({ index: cursor, k });
        mesh.setColorAt(cursor, this._skyZebraColor);
        cursor++;
      }
      cw.solid = false;
      cw.blend = 0;
      cw.lights = [];
      cw.lightState = 'red';
      const key = `${cw.ix},${cw.iz}:${cw.axis}`;
      let group = this._skyCrosswalksByKey.get(key);
      if (!group) {
        group = [];
        this._skyCrosswalksByKey.set(key, group);
      }
      group.push(cw);
      const lightY = CITY.SIDEWALK_HEIGHT * 0.5;
      const lightThickness = 0.035;
      const lightHeight = 0.14;
      const lightLength = 2.2;
      const lightDummy = this._skyCrosswalkLightDummy;
      for (const sign of [-1, 1]) {
        if (cw.axis === 'z') {
          lightDummy.position.set(cw.cx + sign * (HALF_ROAD - lightThickness / 2), lightY, cw.z);
          lightDummy.scale.set(lightThickness, lightHeight, lightLength);
        } else {
          lightDummy.position.set(cw.x, lightY, cw.cz + sign * (HALF_ROAD - lightThickness / 2));
          lightDummy.scale.set(lightLength, lightHeight, lightThickness);
        }
        lightDummy.rotation.set(0, 0, 0);
        lightDummy.updateMatrix();
        lightMesh.setMatrixAt(lightCursor, lightDummy.matrix);
        lightMesh.setColorAt(lightCursor, this._skyCrosswalkLightColors.red);
        cw.lights.push(lightCursor);
        lightCursor++;
      }
      this.crosswalks.push(cw);
    }
    for (const cw of this.crosswalks) this._writeSkyCrosswalk(cw);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    lightMesh.instanceMatrix.needsUpdate = true;
    if (lightMesh.instanceColor) lightMesh.instanceColor.needsUpdate = true;
  }

  _writeSkyCrosswalk(cw) {
    const mesh = this.skyCrosswalkMesh;
    if (!mesh) return;
    const dummy = this._skyCrosswalkDummy;
    const t = cw.blend;
    const fade = t * t * (3 - 2 * t);
    const spacing = 1.25;
    const width = 0.58;
    const depth = 2.5;
    const thickness = 0.02;
    const top = CITY.SKY_CROSSWALK_HEIGHT + 0.004;
    const centerY = top - thickness / 2;
    for (const stripe of cw.stripes) {
      if (cw.axis === 'z') {
        dummy.position.set(cw.x + stripe.k * spacing, centerY, cw.z);
        dummy.scale.set(width, thickness, depth);
      } else {
        dummy.position.set(cw.x, centerY, cw.z + stripe.k * spacing);
        dummy.scale.set(depth, thickness, width);
      }
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(stripe.index, dummy.matrix);
      this._skyCrosswalkAlphas[stripe.index] = fade;
    }
  }

  _buildIslandBases() {
    const batch = new MeshBatch();
    const topHalf = CITY.BLOCK_SPAN / 2;
    const bottomHalf = topHalf * 0.68;
    const depth = 3.4;
    const quadOut = (p0, p1, p2, p3, cTop, cBottom) => {
      const ax = p1[0] - p0[0];
      const ay = p1[1] - p0[1];
      const az = p1[2] - p0[2];
      const bx = p2[0] - p0[0];
      const by = p2[1] - p0[1];
      const bz = p2[2] - p0[2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const shade = (p) => (p[1] >= -1e-6 ? cTop : cBottom);
      batch.quad(
        p0, p1, p2, p3,
        [nx / len, ny / len, nz / len],
        [0, 0], [1, 0], [1, 1], [0, 1],
        shade(p0), shade(p1), shade(p2), shade(p3),
      );
    };
    for (let bx = -CITY.BLOCK_COUNT; bx < CITY.BLOCK_COUNT; bx++) {
      for (let bz = -CITY.BLOCK_COUNT; bz < CITY.BLOCK_COUNT; bz++) {
        const cx = (bx + 0.5) * CITY.BLOCK_PITCH;
        const cz = (bz + 0.5) * CITY.BLOCK_PITCH;
        const h = topHalf;
        const b = bottomHalf;
        const y0 = 0;
        const y1 = -depth;
        const tone = 0.92 + (((bx * 7 + bz * 13) & 7) / 7) * 0.12;
        const cTop = [0.43 * tone, 0.39 * tone, 0.33 * tone];
        const cBottom = [0.17 * tone, 0.155 * tone, 0.14 * tone];
        // West (-X), east (+X), north (-Z), south (+Z); each wound
        // counter-clockwise as seen from outside so the closed base is visible
        // from every direction.
        quadOut(
          [cx - b, y1, cz - b], [cx - b, y1, cz + b],
          [cx - h, y0, cz + h], [cx - h, y0, cz - h],
          cTop, cBottom,
        );
        quadOut(
          [cx + b, y1, cz + b], [cx + b, y1, cz - b],
          [cx + h, y0, cz - h], [cx + h, y0, cz + h],
          cTop, cBottom,
        );
        quadOut(
          [cx + b, y1, cz - b], [cx - b, y1, cz - b],
          [cx - h, y0, cz - h], [cx + h, y0, cz - h],
          cTop, cBottom,
        );
        quadOut(
          [cx - b, y1, cz + b], [cx + b, y1, cz + b],
          [cx + h, y0, cz + h], [cx - h, y0, cz + h],
          cTop, cBottom,
        );
        const bottomColor = [0.13 * tone, 0.12 * tone, 0.11 * tone];
        batch.quad(
          [cx - b, y1, cz + b], [cx - b, y1, cz - b],
          [cx + b, y1, cz - b], [cx + b, y1, cz + b],
          [0, -1, 0],
          [0, 0], [1, 0], [1, 1], [0, 1],
          bottomColor, bottomColor, bottomColor, bottomColor,
        );
      }
    }
    const mesh = makeMesh(batch, this.islandBaseMaterial, { castShadow: true, receiveShadow: true });
    if (mesh) {
      mesh.visible = false;
      mesh.name = 'sky-island-bases';
      this.group.add(mesh);
    }
    this.islandBaseMesh = mesh;
  }

  setSkyMode(enabled) {
    const on = Boolean(enabled);
    if (this.skyMode === on) return;
    this.skyMode = on;
    if (this.groundMesh) this.groundMesh.visible = !on;
    if (this.laneMarkingsMesh) this.laneMarkingsMesh.visible = !on;
    if (this.zebraMarkingsMesh) this.zebraMarkingsMesh.visible = !on;
    if (this.skyCrosswalkMesh) this.skyCrosswalkMesh.visible = on;
    if (this.skyCrosswalkLightMesh) this.skyCrosswalkLightMesh.visible = on;
    if (this.islandBaseMesh) this.islandBaseMesh.visible = on;
    for (const cw of this.crosswalks) {
      if (!on) this.crosswalkSolid.set(`${cw.ix},${cw.iz}:${cw.axis}`, false);
      cw.solid = false;
      cw.blend = 0;
      this._writeSkyCrosswalk(cw);
    }
    if (this.skyCrosswalkMesh) {
      this.skyCrosswalkMesh.instanceMatrix.needsUpdate = true;
      if (this.skyCrosswalkMesh.instanceColor) this.skyCrosswalkMesh.instanceColor.needsUpdate = true;
      if (this._skyCrosswalkAlphaAttr) this._skyCrosswalkAlphaAttr.needsUpdate = true;
    }
  }

  setCrosswalkSolid(ix, iz, axis, solid) {
    const key = `${ix},${iz}:${axis}`;
    const next = Boolean(solid);
    if (this.crosswalkSolid.get(key) === next) return;
    this.crosswalkSolid.set(key, next);
    if (!this.skyMode) return;
    for (const cw of this.crosswalks) {
      if (cw.ix === ix && cw.iz === iz && cw.axis === axis) cw.solid = next;
    }
  }

  isCrosswalkSolid(ix, iz, axis) {
    return Boolean(this.crosswalkSolid.get(`${ix},${iz}:${axis}`));
  }

  setCrosswalkLight(ix, iz, axis, colorName) {
    const mesh = this.skyCrosswalkLightMesh;
    if (!mesh) return;
    const palette = this._skyCrosswalkLightColors;
    const color = palette && (palette[colorName] || palette.red);
    if (!color) return;
    const group = this._skyCrosswalksByKey?.get(`${ix},${iz}:${axis}`);
    if (!group) return;
    let changed = false;
    for (const cw of group) {
      if (cw.lightState === colorName) continue;
      cw.lightState = colorName;
      for (const index of cw.lights) {
        mesh.setColorAt(index, color);
        changed = true;
      }
    }
    if (changed && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  _findSpawn() {
    // Use the curated avenue spawn, but keep a small search around it in case a
    // tree, bench or lamp landed exactly on the pavement spot.
    const baseX = this.spawn.x;
    const baseZ = this.spawn.z;
    const candidates = [
      [0, 0], [0.9, -2.0], [-0.9, -2.0], [0, -3.0],
      [1.8, -1.0], [-1.8, -1.0], [0, 2.0], [0, -5.0],
    ];
    for (const [dx, dz] of candidates) {
      const x = baseX + dx;
      const z = baseZ + dz;
      const blocked = this.colliders.some((c) => (
        x > c.minX - 0.48 && x < c.maxX + 0.48 &&
        z > c.minZ - 0.48 && z < c.maxZ + 0.48
      ));
      if (!blocked) {
        this.spawn.x = x;
        this.spawn.z = z;
        return;
      }
    }
  }

  surfaceHeightAt(x, z) {
    return this.surfaceInfoAt(x, z).height;
  }

  surfaceInfoAt(x, z) {
    const kx = Math.floor(x / CITY.BLOCK_PITCH);
    const kz = Math.floor(z / CITY.BLOCK_PITCH);
    if (kx >= -CITY.BLOCK_COUNT && kx < CITY.BLOCK_COUNT && kz >= -CITY.BLOCK_COUNT && kz < CITY.BLOCK_COUNT) {
      const cx = (kx + 0.5) * CITY.BLOCK_PITCH;
      const cz = (kz + 0.5) * CITY.BLOCK_PITCH;
      if (Math.abs(x - cx) <= HALF_BLOCK && Math.abs(z - cz) <= HALF_BLOCK) {
        const park = kx === -1 && kz === 0;
        return { height: CITY.SIDEWALK_HEIGHT, type: park ? 'park' : 'pavement' };
      }
    }
    if (this.skyMode) {
      if (this._solidCrosswalkAt(x, z)) {
        return { height: CITY.SKY_CROSSWALK_HEIGHT, type: 'crosswalk' };
      }
      return { height: null, type: 'void' };
    }
    return { height: 0, type: 'road' };
  }

  _solidCrosswalkAt(x, z) {
    const ix = Math.round(x / CITY.BLOCK_PITCH);
    const iz = Math.round(z / CITY.BLOCK_PITCH);
    const minLine = -CITY.BLOCK_COUNT + 1;
    const maxLine = CITY.BLOCK_COUNT - 1;
    if (ix < minLine || ix > maxLine || iz < minLine || iz > maxLine) return false;
    const cx = ix * CITY.BLOCK_PITCH;
    const cz = iz * CITY.BLOCK_PITCH;
    const off = HALF_ROAD + 1.8;
    if (this.isCrosswalkSolid(ix, iz, 'z')) {
      for (const sign of [-1, 1]) {
        if (Math.abs(x - cx) <= HALF_ROAD && Math.abs(z - (cz + sign * off)) <= 1.25) return true;
      }
    }
    if (this.isCrosswalkSolid(ix, iz, 'x')) {
      for (const sign of [-1, 1]) {
        if (Math.abs(x - (cx + sign * off)) <= 1.25 && Math.abs(z - cz) <= HALF_ROAD) return true;
      }
    }
    return false;
  }

  nearestPlace(x, z) {
    const nsIndex = clamp(round(x / CITY.BLOCK_PITCH) + CITY.BLOCK_COUNT, 0, STREET_NAMES_NS.length - 1);
    const ewIndex = clamp(round(z / CITY.BLOCK_PITCH) + CITY.BLOCK_COUNT, 0, STREET_NAMES_EW.length - 1);
    const parkX = -CITY.BLOCK_PITCH / 2;
    const parkZ = CITY.BLOCK_PITCH / 2;
    const nearPark = hypot(x - parkX, z - parkZ) < 48;
    return {
      primary: nearPark ? '槐树公园' : STREET_NAMES_NS[nsIndex],
      secondary: nearPark ? STREET_NAMES_NS[nsIndex] : STREET_NAMES_EW[ewIndex],
    };
  }

  update(dt, elapsed) {
    for (const fn of this.animated) fn(dt, elapsed);
    if (this.skyMode && this.skyCrosswalkMesh) {
      let dirty = false;
      for (const cw of this.crosswalks) {
        const target = cw.solid ? 1 : 0;
        if (cw.blend === target) continue;
        if (target > cw.blend) {
          cw.blend = Math.min(1, cw.blend + dt / 1.0);
        } else {
          // Vanish together with the walkable deck: a lingering visual would
          // keep the stripes on screen over void after support is gone.
          cw.blend = 0;
        }
        this._writeSkyCrosswalk(cw);
        dirty = true;
      }
      if (dirty) {
        this.skyCrosswalkMesh.instanceMatrix.needsUpdate = true;
        if (this._skyCrosswalkAlphaAttr) this._skyCrosswalkAlphaAttr.needsUpdate = true;
      }
    }
    if (this.dust) {
      this.dust.position.x = Math.sin(elapsed * 0.08) * 1.5;
      this.dust.position.y = Math.sin(elapsed * 0.16) * 0.35;
    }
  }

  dispose() {
    this.group.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of mats) {
          for (const value of Object.values(material)) {
            if (value && value.isTexture) value.dispose();
          }
          material.dispose();
        }
      }
    });
    this.scene.remove(this.group);
  }
}
