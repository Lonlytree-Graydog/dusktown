import * as THREE from 'three';

const vertexShader = /* glsl */`
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */`
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 groundColor;
  uniform vec3 sunColor;
  uniform vec3 cloudColor;
  uniform vec3 sunDirection;
  uniform float uTime;
  uniform float uBelowSky;
  varying vec3 vDirection;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 4; i++) {
      value += noise(p) * amplitude;
      p = p * 2.03 + vec2(13.1, 7.7);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float h = max(dir.y, 0.0);
    float horizon = pow(clamp(1.0 - h, 0.0, 1.0), 1.42);
    vec3 sky = mix(topColor, horizonColor, horizon);

    // A rose-coloured belt sits above the hotter horizon, like a real clear dusk.
    float belt = smoothstep(0.015, 0.22, h) * (1.0 - smoothstep(0.2, 0.62, h));
    sky = mix(sky, horizonColor * vec3(1.02, 0.72, 0.7), belt * 0.2);

    float sunDot = max(dot(dir, sunDirection), 0.0);
    float sunHalo = pow(sunDot, 5.0) * 0.21 + pow(sunDot, 90.0) * 0.72;
    sky += sunColor * sunHalo;
    sky += sunColor * smoothstep(0.99955, 0.99994, sunDot) * 5.4;

    // High cloud, stretched by the perspective of the sky dome. The sun-facing
    // edges are warmed while the undersides stay a dusty mauve.
    if (h > 0.012) {
      vec2 p = dir.xz / (h + 0.2);
      p.x *= 0.52;
      p.y *= 1.5;
      vec2 drift = vec2(uTime * 0.0026, uTime * 0.0009);
      float base = fbm(p * 1.15 + drift);
      float detail = fbm(p * 3.2 + drift * 1.7 + vec2(2.4, 7.1));
      float cloud = smoothstep(0.47, 0.62, base + detail * 0.25);
      cloud *= smoothstep(0.018, 0.09, h) * (1.0 - smoothstep(0.58, 0.97, h));
      float lit = pow(sunDot, 2.4);
      vec3 cloudDark = cloudColor * vec3(0.68, 0.6, 0.64);
      vec3 cloudLit = mix(cloudColor, sunColor, lit * 0.42) * (0.96 + lit * 0.3);
      vec3 cloudTint = mix(cloudDark, cloudLit, smoothstep(0.5, 0.82, cloud));
      sky = mix(sky, cloudTint, cloud * 0.58);
    }

    // Soft haze hugging the horizon; below the horizon the dome fades to earth,
    // or to a lower cloud sea in the sky difficulty.
    sky = mix(sky, horizonColor, exp(-h * 15.0) * 0.3);
    if (uBelowSky > 0.5) {
      float below = max(-dir.y, 0.0);
      vec3 lower = mix(horizonColor, mix(horizonColor, topColor, 0.72), clamp(below * 2.4, 0.0, 1.0));
      vec2 q = dir.xz / (below + 0.22);
      q.x *= 0.44;
      q.y *= 1.2;
      vec2 driftLow = vec2(-uTime * 0.0018, uTime * 0.0007);
      float lowBase = fbm(q * 1.45 + driftLow);
      float lowDetail = fbm(q * 3.8 + driftLow * 1.6 + vec2(4.1, 2.7));
      float lowCloud = smoothstep(0.44, 0.66, lowBase * 0.72 + lowDetail * 0.4);
      vec3 cloudLow = mix(cloudColor * vec3(0.64, 0.58, 0.67), mix(cloudColor, sunColor, 0.38), 0.5);
      lower = mix(lower, cloudLow, lowCloud * smoothstep(0.0, 0.32, below) * 0.66);
      float edge = smoothstep(-0.06, 0.015, dir.y);
      sky = mix(lower, sky, edge);
    } else {
      sky = mix(groundColor, sky, smoothstep(-0.06, 0.015, dir.y));
    }

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Sky {
  constructor({ sunDirection, colors }) {
    this.radius = 740;
    this.sunDirection = sunDirection.clone().normalize();
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        topColor: { value: new THREE.Color(colors.top) },
        horizonColor: { value: new THREE.Color(colors.horizon) },
        groundColor: { value: new THREE.Color(colors.ground) },
        sunColor: { value: new THREE.Color(colors.sun) },
        cloudColor: { value: new THREE.Color(colors.cloud) },
        sunDirection: { value: this.sunDirection },
        uTime: { value: 0 },
        uBelowSky: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(this.radius, 32, 18), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.name = 'sky';
  }

  update(camera, elapsed) {
    this.mesh.position.copy(camera.position);
    this.material.uniforms.uTime.value = elapsed;
  }

  setBelowSky(enabled) {
    this.material.uniforms.uBelowSky.value = enabled ? 1 : 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
