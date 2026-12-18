import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { getBlackHoleMetrics } from '../physics/kerrGeodesic.js';
import { KERR_VERTEX_SHADER, createKerrFragmentShader, KERR_COMPOSITE_FRAGMENT_SHADER } from './kerrShader.js';
import { computeKerrISCO } from './BlackHoleObserverView.js';

/**
 * Create a soft circular radial gradient texture for stars & glow sprites.
 */
function createGlowTexture(innerColor, outerColor) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.28, innerColor);
  grad.addColorStop(0.65, outerColor);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Build custom Fresnel shader material for translucent relativistic shells
 * (Event horizon rim, Photon sphere, Ergosphere).
 */
function createFresnelMaterial({
  color = 0xf59e0b,
  opacity = 0.35,
  power = 2.6,
  rimOnly = true,
  baseOpacity = 0.04,
  additive = true,
  side = THREE.FrontSide
}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uBaseOpacity: { value: baseOpacity },
      uPower: { value: power },
      uRimOnly: { value: rimOnly ? 1.0 : 0.0 }
    },
    vertexShader: `
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uBaseOpacity;
      uniform float uPower;
      uniform float uRimOnly;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      void main() {
        float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
        float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), uPower);
        float alpha = mix(uBaseOpacity, uOpacity, fresnel);
        if (uRimOnly < 0.5) {
          alpha = max(alpha, uBaseOpacity);
        }
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });
}

/**
 * Create parametric geometry for the exact Kerr Ergosphere surface:
 * r_ergo(theta) = M + sqrt(M^2 - a^2 * cos^2(theta))
 * Mapped into Kerr-Schild Cartesian (Three.js Y-up, spin along +Y).
 */
function createErgosphereGeometry(a, uSegs = 64, vSegs = 36) {
  const geom = new THREE.BufferGeometry();
  const positions = [];
  const normals = [];
  const indices = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const theta = (iv / vSegs) * Math.PI;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const rErgo = 1.0 + Math.sqrt(Math.max(0, 1.0 - a * a * cosT * cosT));
    const rho = Math.sqrt(rErgo * rErgo + a * a) * sinT;
    const y = rErgo * cosT;

    for (let iu = 0; iu <= uSegs; iu++) {
      const phi = (iu / uSegs) * Math.PI * 2;
      const x = rho * Math.cos(phi);
      const z = -rho * Math.sin(phi);
      positions.push(x, y, z);

      // Approximate outward normal
      const len = Math.hypot(x, y, z) || 1;
      normals.push(x / len, y / len, z / len);
    }
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const aIdx = iv * (uSegs + 1) + iu;
      const bIdx = aIdx + uSegs + 1;
      indices.push(aIdx, bIdx, aIdx + 1);
      indices.push(bIdx, bIdx + 1, aIdx + 1);
    }
  }

  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Create an equatorial circular ring line at radius r in Three.js XZ plane.
 */
function createOrbitRing(radius, color, opacity = 0.85, segments = 128) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
  }
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  return new THREE.Line(geom, mat);
}

/**
 * Create a curved spin direction indicator arc around the +Y axis.
 */
function createSpinArrowsGroup() {
  const group = new THREE.Group();

  // Central spin axis line
  const axisGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -6.2, 0),
    new THREE.Vector3(0, 6.2, 0)
  ]);
  const axisMat = new THREE.LineBasicMaterial({
    color: 0xa78bfa,
    transparent: true,
    opacity: 0.55
  });
  group.add(new THREE.Line(axisGeom, axisMat));

  // North pole arrowhead
  const coneGeom = new THREE.ConeGeometry(0.22, 0.7, 16);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xc4b5fd,
    transparent: true,
    opacity: 0.85
  });
  const northCone = new THREE.Mesh(coneGeom, coneMat);
  northCone.position.set(0, 6.45, 0);
  group.add(northCone);

  // Two curved counter-clockwise rotation arcs around +Y (right-hand rule!)
  const rotGroup = new THREE.Group();
  const arcRadius = 2.6;
  const arcY = 4.6;
  const arcMat = new THREE.LineBasicMaterial({
    color: 0xc4b5fd,
    transparent: true,
    opacity: 0.8
  });

  for (let k = 0; k < 2; k++) {
    const startAngle = k * Math.PI;
    const span = Math.PI * 0.62;
    const pts = [];
    const segs = 32;
    // Counter-clockwise looking down from +Y: angle increases from +X toward -Z -> x=cos(t), z=-sin(t)
    for (let i = 0; i <= segs; i++) {
      const t = startAngle + (i / segs) * span;
      pts.push(new THREE.Vector3(Math.cos(t) * arcRadius, arcY, -Math.sin(t) * arcRadius));
    }
    const arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), arcMat);
    rotGroup.add(arcLine);

    // Tangent arrowhead at end of arc
    const endT = startAngle + span;
    const endPos = new THREE.Vector3(Math.cos(endT) * arcRadius, arcY, -Math.sin(endT) * arcRadius);
    const tangent = new THREE.Vector3(-Math.sin(endT), 0, -Math.cos(endT)).normalize();
    const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 12), coneMat);
    arrowTip.position.copy(endPos);
    arrowTip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    rotGroup.add(arrowTip);
  }

  group.add(rotGroup);
  group.userData.rotGroup = rotGroup;
  return group;
}

/**
 * Create a clean 3D polar + Cartesian equatorial reference grid & optional gravity funnel.
 */
function createSpacetimeGridGroup() {
  const group = new THREE.Group();

  // Equatorial polar grid (XZ plane, very subtle so rays pop)
  const polarGroup = new THREE.Group();
  const ringRadii = [4, 8, 12, 16, 20, 26];
  for (const r of ringRadii) {
    const pts = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const isMajor = r === 12 || r === 20;
    const mat = new THREE.LineBasicMaterial({
      color: isMajor ? 0x3b82f6 : 0x1e3a5f,
      transparent: true,
      opacity: isMajor ? 0.24 : 0.14,
      depthWrite: false
    });
    polarGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }

  // Radial spokes every 30 degrees
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const isAxis = i % 3 === 0;
    const mat = new THREE.LineBasicMaterial({
      color: isAxis ? 0x475569 : 0x1e293b,
      transparent: true,
      opacity: isAxis ? 0.28 : 0.14,
      depthWrite: false
    });
    const geom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(Math.cos(angle) * 3.5, 0, Math.sin(angle) * 3.5),
      new THREE.Vector3(Math.cos(angle) * 26, 0, Math.sin(angle) * 26)
    ]);
    polarGroup.add(new THREE.Line(geom, mat));
  }
  group.add(polarGroup);

  // Subtle curved Flamm's paraboloid embedding funnel below the black hole
  const funnelGroup = new THREE.Group();
  const yOffset = -9.5;
  const maxR = 24;
  const minR = 2.05;
  const yMaxFunnel = 2.0 * Math.sqrt(2.0 * (maxR - 2.0));
  const funnelY = (r) => yOffset - (yMaxFunnel - 2.0 * Math.sqrt(Math.max(0, 2.0 * (r - 2.0)))) * 0.45;

  const funnelRings = [2.2, 3.0, 4.2, 6.0, 8.5, 11.5, 15.0, 19.0, 24.0];
  for (const r of funnelRings) {
    const y = funnelY(r);
    const pts = [];
    for (let i = 0; i <= 96; i++) {
      const ang = (i / 96) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
    }
    const mat = new THREE.LineBasicMaterial({
      color: r < 4.5 ? 0x6366f1 : 0x1e3a5f,
      transparent: true,
      opacity: r < 4.5 ? 0.34 : 0.18,
      depthWrite: false
    });
    funnelGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }

  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const pts = [];
    for (let j = 0; j <= 36; j++) {
      const t = j / 36;
      const r = minR + (maxR - minR) * (t * t);
      pts.push(new THREE.Vector3(Math.cos(ang) * r, funnelY(r), Math.sin(ang) * r));
    }
    const mat = new THREE.LineBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.16,
      depthWrite: false
    });
    funnelGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }
  group.add(funnelGroup);

  group.userData.polarGroup = polarGroup;
  group.userData.funnelGroup = funnelGroup;
  return group;
}

/**
 * Create a subtle deep-space background starfield.
 */
function createStarfield() {
  const count = 2400;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color(0xcbd5e1),
    new THREE.Color(0x93c5fd),
    new THREE.Color(0xfde68a),
    new THREE.Color(0xe2e8f0),
    new THREE.Color(0xc4b5fd)
  ];

  // Deterministic pseudo-random for consistent beauty
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    const u = rand();
    const v = rand();
    const theta = u * 2.0 * Math.PI;
    const phi = Math.acos(2.0 * v - 1.0);
    const radius = 140 + rand() * 140;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    const col = palette[Math.floor(rand() * palette.length)];
    const brightness = 0.35 + rand() * 0.65;
    colors[i * 3] = col.r * brightness;
    colors[i * 3 + 1] = col.g * brightness;
    colors[i * 3 + 2] = col.b * brightness;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const tex = createGlowTexture('rgba(255,255,255,1)', 'rgba(200,220,255,0.2)');
  const mat = new THREE.PointsMaterial({
    size: 1.35,
    map: tex,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  return new THREE.Points(geom, mat);
}

/**
 * Create an optional subtle translucent accretion disk glow (off by default or soft).
 */
function createAccretionDisk() {
  const geom = new THREE.RingGeometry(2.6, 13.5, 128, 8);
  geom.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSpin: { value: 0 },
      uInnerR: { value: 3.0 }
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSpin;
      uniform float uInnerR;
      varying vec3 vPos;
      void main() {
        float r = length(vPos.xz);
        float angle = atan(-vPos.z, vPos.x);
        float innerFade = smoothstep(uInnerR, uInnerR + 1.4, r);
        float outerFade = 1.0 - smoothstep(6.5, 13.5, r);
        float spiral = 0.5 + 0.5 * sin(angle * 3.0 - r * 1.15 + uTime * (1.2 + uSpin * 2.2));
        float spiral2 = 0.5 + 0.5 * sin(angle * 5.0 - r * 1.9 + uTime * (1.8 + uSpin * 2.8));
        float intensity = innerFade * outerFade * (0.45 + 0.35 * spiral + 0.2 * spiral2);
        vec3 innerCol = vec3(1.0, 0.82, 0.45);
        vec3 outerCol = vec3(0.85, 0.28, 0.12);
        vec3 col = mix(innerCol, outerCol, smoothstep(uInnerR, 11.5, r));
        gl_FragColor = vec4(col, intensity * 0.26);
      }
    `
  });
  return new THREE.Mesh(geom, mat);
}

export class BlackHoleScene {
  constructor(container) {
    this.container = container;
    this.spin = 0;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030612);

    // Camera
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 800);
    this.camera.position.set(14, 15, 25);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    // Post-processing (subtle bloom for lasers, photons & photon sphere)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.55, // strength
      0.42, // radius
      0.22  // threshold
    );
    this.composer.addPass(this.bloomPass);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 95;
    this.controls.target.set(0, 0, 0);

    // Camera animation target
    this.cameraAnim = null;

    // Build scene objects
    this.starfield = createStarfield();
    this.scene.add(this.starfield);

    this.spacetimeGrid = createSpacetimeGridGroup();
    this.scene.add(this.spacetimeGrid);

    // Black Hole Group
    this.bhGroup = new THREE.Group();
    this.scene.add(this.bhGroup);

    // 1. Event Horizon (pure black core + faint Fresnel silhouette rim)
    const ehGeom = new THREE.SphereGeometry(1, 64, 48);
    this.eventHorizonMesh = new THREE.Mesh(
      ehGeom,
      new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    this.bhGroup.add(this.eventHorizonMesh);

    this.eventHorizonRim = new THREE.Mesh(
      new THREE.SphereGeometry(1.018, 64, 48),
      createFresnelMaterial({
        color: 0x60a5fa,
        opacity: 0.42,
        baseOpacity: 0.0,
        power: 4.5
      })
    );
    this.bhGroup.add(this.eventHorizonRim);

    // 2. Photon Sphere Shell & Prograde/Retrograde Photon Orbit Rings
    this.photonSphereGroup = new THREE.Group();
    this.photonSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(3.0, 48, 32),
      createFresnelMaterial({
        color: 0xf59e0b,
        opacity: 0.28,
        baseOpacity: 0.02,
        power: 2.8
      })
    );
    this.photonSphereGroup.add(this.photonSphereMesh);

    // Delicate wireframe longitude/latitude circles on photon sphere
    this.photonWireframe = new THREE.LineSegments(
      new THREE.WireframeGeometry(new THREE.SphereGeometry(3.0, 24, 14)),
      new THREE.LineBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.photonSphereGroup.add(this.photonWireframe);

    // Prograde & retrograde equatorial photon orbit rings (visible when spin > 0)
    this.progradeRing = createOrbitRing(3.0, 0x22d3ee, 0.72);
    this.retrogradeRing = createOrbitRing(3.0, 0xfb7185, 0.65);
    this.progradeRing.visible = false;
    this.retrogradeRing.visible = false;
    this.photonSphereGroup.add(this.progradeRing);
    this.photonSphereGroup.add(this.retrogradeRing);

    this.bhGroup.add(this.photonSphereGroup);

    // 3. Ergosphere (Kerr static limit surface, swells at equator when spin > 0)
    this.ergosphereGroup = new THREE.Group();
    this.ergoMesh = new THREE.Mesh(
      createErgosphereGeometry(0),
      createFresnelMaterial({
        color: 0x8b5cf6,
        opacity: 0.32,
        baseOpacity: 0.03,
        power: 2.2
      })
    );
    this.ergoWire = new THREE.LineSegments(
      new THREE.WireframeGeometry(createErgosphereGeometry(0, 24, 14)),
      new THREE.LineBasicMaterial({
        color: 0xa78bfa,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.ergosphereGroup.add(this.ergoMesh);
    this.ergosphereGroup.add(this.ergoWire);
    this.ergosphereGroup.visible = false;
    this.bhGroup.add(this.ergosphereGroup);

    // 4. Spin Axis & Rotation Indicator
    this.spinArrows = createSpinArrowsGroup();
    this.spinArrows.visible = false;
    this.bhGroup.add(this.spinArrows);

    // 5. Optional Accretion Disk (off by default so laser rays stay super crisp)
    this.accretionDisk = createAccretionDisk();
    this.accretionDisk.visible = false;
    this.bhGroup.add(this.accretionDisk);

    // 6. High-Performance Offscreen GPU Kerr Backdrop for Unified 3D Overlay Mode!
    // Renders Kerr geodesic raytracing into a scaled offscreen RenderTarget (~0.55x CSS res = 5-13x faster!),
    // then composites at full Retina resolution with exact gl_FragDepth black-hole shadow occlusion!
    this.overlayEnabled = false;
    this.kerrScale = 0.55; // 'low': 0.40, 'balanced': 0.55, 'high': 0.85
    this._tmpFwd = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpViewProj = new THREE.Matrix4();

    const rtW = Math.max(160, Math.round(width * this.kerrScale));
    const rtH = Math.max(90, Math.round(height * this.kerrScale));
    this.kerrRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false
    });

    this.overlayUniforms = {
      uResolution: { value: new THREE.Vector2(rtW, rtH) },
      uTime: { value: 0 },
      uSpin: { value: 0 },
      uISCO: { value: 6.0 },
      uCamPosPhys: { value: new THREE.Vector3() },
      uCamForwardPhys: { value: new THREE.Vector3() },
      uCamRightPhys: { value: new THREE.Vector3() },
      uCamUpPhys: { value: new THREE.Vector3() },
      uFovTan: { value: Math.tan((this.camera.fov * Math.PI) / 360) },
      uShowDisk: { value: 1.0 },
      uShowDoppler: { value: 1.0 },
      uShowSkyGrid: { value: 0.0 },
      uShowEinstein: { value: 0.0 },
      uShowShadowRef: { value: 0.0 },
      uIntensity: { value: 0.72 },
      uEinsteinDir: { value: new THREE.Vector3(1, 0, 0) }
    };

    // Offscreen Kerr RT scene
    this.kerrRTScene = new THREE.Scene();
    this.kerrRTCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const kerrRTMat = new THREE.ShaderMaterial({
      vertexShader: KERR_VERTEX_SHADER,
      fragmentShader: createKerrFragmentShader({ linearOutput: true, packCapturedAlpha: true }),
      uniforms: this.overlayUniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
    this.kerrRTScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), kerrRTMat));

    // Ultra-fast full-res composite quad inside the main 3D scene (1 texture sample + gl_FragDepth!)
    this.compositeUniforms = {
      uKerrTex: { value: this.kerrRT.texture },
      uViewProj: { value: new THREE.Matrix4() },
      uOccludeRays: { value: 1.0 }
    };
    const compositeMat = new THREE.ShaderMaterial({
      vertexShader: KERR_VERTEX_SHADER,
      fragmentShader: KERR_COMPOSITE_FRAGMENT_SHADER,
      uniforms: this.compositeUniforms,
      depthTest: false,
      depthWrite: true,
      toneMapped: false
    });
    this.kerrBackdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compositeMat);
    this.kerrBackdropMesh.renderOrder = -1000;
    this.kerrBackdropMesh.frustumCulled = false;
    this.kerrBackdropMesh.visible = false;
    this.scene.add(this.kerrBackdropMesh);

    // Layer visibility flags
    this.layers = {
      photonSphere: true,
      ergosphere: true,
      grid: true,
      funnel: true,
      accretionDisk: false
    };

    this.updateSpin(0);
    window.addEventListener('resize', () => this.onResize());
  }

  /**
   * Adjust GPU raytracing resolution scale ('fast' | 'balanced' | 'high').
   */
  setQualityPreset(preset) {
    const map = { fast: 0.38, balanced: 0.55, high: 0.85 };
    this.kerrScale = map[preset] ?? 0.55;
    this._resizeKerrRT();
  }

  _resizeKerrRT() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const rtW = Math.max(160, Math.round(width * this.kerrScale));
    const rtH = Math.max(90, Math.round(height * this.kerrScale));
    this.kerrRT.setSize(rtW, rtH);
    this.overlayUniforms.uResolution.value.set(rtW, rtH);
  }

  /**
   * Toggle unified 3D Overlay mode (Real-time GPU Kerr Black Hole + 3D Light-Ray Trajectories).
   */
  setOverlayEnabled(enabled) {
    this.overlayEnabled = Boolean(enabled);
    this.kerrBackdropMesh.visible = this.overlayEnabled;

    // Hide duplicate geometric starfield/event horizon when real GPU black hole is active
    this.starfield.visible = !this.overlayEnabled;
    this.eventHorizonMesh.visible = !this.overlayEnabled;
    this.eventHorizonRim.visible = !this.overlayEnabled;
    this.accretionDisk.visible = !this.overlayEnabled && this.layers.accretionDisk;

    // Raise bloom threshold in overlay mode so the accretion disk stays razor-sharp & richly textured
    // while glowing photons and laser beams still pop cleanly!
    this.bloomPass.strength = this.overlayEnabled ? 0.28 : 0.55;
    this.bloomPass.threshold = this.overlayEnabled ? 0.58 : 0.22;

    // Keep 3D laser rays & UI crisp at native Retina resolution while Kerr RT renders efficiently!
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.onResize();
  }

  setOverlayOptions(opts) {
    if (opts.showDisk !== undefined) this.overlayUniforms.uShowDisk.value = opts.showDisk ? 1.0 : 0.0;
    if (opts.showDoppler !== undefined) this.overlayUniforms.uShowDoppler.value = opts.showDoppler ? 1.0 : 0.0;
    if (opts.showSkyGrid !== undefined) this.overlayUniforms.uShowSkyGrid.value = opts.showSkyGrid ? 1.0 : 0.0;
    if (opts.showEinstein !== undefined) this.overlayUniforms.uShowEinstein.value = opts.showEinstein ? 1.0 : 0.0;
    if (opts.showShadowRef !== undefined) this.overlayUniforms.uShowShadowRef.value = opts.showShadowRef ? 1.0 : 0.0;
    if (opts.occludeRays !== undefined) this.compositeUniforms.uOccludeRays.value = opts.occludeRays ? 1.0 : 0.0;
  }

  alignOverlayEinsteinSource() {
    this._syncOverlayCameraUniforms();
    this.overlayUniforms.uEinsteinDir.value.copy(this.overlayUniforms.uCamForwardPhys.value).normalize();
  }

  _syncOverlayCameraUniforms() {
    this.camera.updateMatrixWorld();
    const p = this.camera.position;
    this.overlayUniforms.uCamPosPhys.value.set(p.x, -p.z, p.y);

    // Exact camera basis from Three.js quaternion (even supports panning!)
    this._tmpFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this._tmpRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    this._tmpUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    this.overlayUniforms.uCamForwardPhys.value.set(this._tmpFwd.x, -this._tmpFwd.z, this._tmpFwd.y);
    this.overlayUniforms.uCamRightPhys.value.set(this._tmpRight.x, -this._tmpRight.z, this._tmpRight.y);
    this.overlayUniforms.uCamUpPhys.value.set(this._tmpUp.x, -this._tmpUp.z, this._tmpUp.y);

    this.overlayUniforms.uFovTan.value = Math.tan((this.camera.fov * Math.PI) / 360);
    this._tmpViewProj.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.compositeUniforms.uViewProj.value.copy(this._tmpViewProj);
  }

  updateSpin(spin) {
    this.spin = spin;
    const a = Math.abs(spin);
    const m = getBlackHoleMetrics(a);

    // Event horizon oblate spheroid in Kerr-Schild Cartesian coordinates:
    // equatorial radius = sqrt(r_+^2 + a^2), polar radius = r_+
    const eqR = Math.sqrt(m.rPlus * m.rPlus + a * a);
    const polR = m.rPlus;
    this.eventHorizonMesh.scale.set(eqR, polR, eqR);
    this.eventHorizonRim.scale.set(eqR, polR, eqR);

    // Update photon sphere & equatorial photon orbit rings
    const polarPhR = m.rPhPolar;
    const eqPhScale = Math.sqrt(polarPhR * polarPhR + a * a) / 3.0;
    const polPhScale = polarPhR / 3.0;
    this.photonSphereMesh.scale.set(eqPhScale, polPhScale, eqPhScale);
    this.photonWireframe.scale.set(eqPhScale, polPhScale, eqPhScale);

    const isSpinning = a > 0.015;
    this.progradeRing.visible = isSpinning;
    this.retrogradeRing.visible = isSpinning;
    if (isSpinning) {
      const rPro = Math.sqrt(m.rPhPrograde * m.rPhPrograde + a * a);
      const rRetro = Math.sqrt(m.rPhRetrograde * m.rPhRetrograde + a * a);
      this.progradeRing.scale.setScalar(rPro / 3.0);
      this.retrogradeRing.scale.setScalar(rRetro / 3.0);
    }

    // Update ergosphere geometry
    this.ergosphereGroup.visible = isSpinning && this.layers.ergosphere;
    if (isSpinning) {
      this.ergoMesh.geometry.dispose();
      this.ergoMesh.geometry = createErgosphereGeometry(a, 56, 32);
      this.ergoWire.geometry.dispose();
      this.ergoWire.geometry = new THREE.WireframeGeometry(createErgosphereGeometry(a, 24, 12));
    }

    // Spin axis arrows
    this.spinArrows.visible = isSpinning;
    this.spinArrows.scale.y = spin < 0 ? -1 : 1;

    // Accretion disk inner edge follows prograde photon orbit / ISCO
    this.accretionDisk.material.uniforms.uSpin.value = a;
    this.accretionDisk.material.uniforms.uInnerR.value = Math.max(2.0, m.rPhPrograde + 0.5);

    // Sync GPU Kerr overlay backdrop uniforms
    this.overlayUniforms.uSpin.value = Math.max(0, Math.min(0.99, a));
    this.overlayUniforms.uISCO.value = computeKerrISCO(a);
  }

  setLayerVisibility(key, visible) {
    this.layers[key] = visible;
    if (key === 'photonSphere') this.photonSphereGroup.visible = visible;
    if (key === 'ergosphere') this.ergosphereGroup.visible = visible && Math.abs(this.spin) > 0.015;
    if (key === 'grid') this.spacetimeGrid.userData.polarGroup.visible = visible;
    if (key === 'funnel') this.spacetimeGrid.userData.funnelGroup.visible = visible;
    if (key === 'accretionDisk') this.accretionDisk.visible = !this.overlayEnabled && visible;
  }

  /**
   * Smoothly transition camera to a preset 3D viewpoint.
   */
  animateCameraTo(pos, target = [0, 0, 0], duration = 0.75) {
    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...pos),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...target),
      elapsed: 0,
      duration
    };
  }

  update(dt, elapsed) {
    // Rotate spin indicator arrows proportional to black hole spin
    if (this.spinArrows.visible && this.spinArrows.userData.rotGroup) {
      this.spinArrows.userData.rotGroup.rotation.y += dt * (0.6 + Math.abs(this.spin) * 2.2);
    }

    // Subtle accretion disk shimmer
    if (this.accretionDisk.visible) {
      this.accretionDisk.material.uniforms.uTime.value = elapsed;
    }

    // Smooth camera preset transition
    if (this.cameraAnim) {
      this.cameraAnim.elapsed += dt;
      const t = Math.min(1, this.cameraAnim.elapsed / this.cameraAnim.duration);
      // Cubic ease out
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, ease);
      this.controls.target.lerpVectors(this.cameraAnim.startTarget, this.cameraAnim.endTarget, ease);
      if (t >= 1) this.cameraAnim = null;
    }

    this.controls.update();

    if (this.overlayEnabled) {
      this.overlayUniforms.uTime.value = elapsed;
      this._syncOverlayCameraUniforms();
      // Pass 1: Render Kerr black hole to compact offscreen RenderTarget (~5-13x faster!)
      this.renderer.setRenderTarget(this.kerrRT);
      this.renderer.render(this.kerrRTScene, this.kerrRTCam);
      this.renderer.setRenderTarget(null);
    }

    // Pass 2: Full-res 3D scene + composite quad + bloom
    this.composer.render();
  }

  onResize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this._resizeKerrRT();
  }
}
