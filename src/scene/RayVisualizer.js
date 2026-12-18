import * as THREE from 'three';
import { traceNullGeodesic, getBlackHoleMetrics } from '../physics/kerrGeodesic.js';

// Color helpers
const COL_ESCAPED = new THREE.Color(0x38bdf8);   // Luminous cyan-blue
const COL_STRONGBEND = new THREE.Color(0xfbbf24); // Amber gold (orbiting / strong deflection)
const COL_CAPTURED = new THREE.Color(0xfb7185);  // Crimson rose (swallowed by event horizon)
const COL_PROGRADE = new THREE.Color(0x22d3ee);  // Cyan for prograde compare
const COL_RETROGRADE = new THREE.Color(0xf97316); // Warm orange for retrograde compare
const COL_POLAR = new THREE.Color(0xc084fc);     // Violet for polar compare

const COL_GRAV_FAR = new THREE.Color(0x38bdf8);
const COL_GRAV_MID = new THREE.Color(0xf59e0b);
const COL_GRAV_NEAR = new THREE.Color(0xef4444);

/**
 * Sample a ray's position and tangent at coordinate time `tVal` using binary search.
 */
function sampleRayAtTime(points, tVal) {
  const n = points.length;
  if (n === 0) return null;
  if (tVal <= points[0].t) {
    return { x: points[0].x, y: points[0].y, z: points[0].z, idx: 0, done: false };
  }
  if (tVal >= points[n - 1].t) {
    return { x: points[n - 1].x, y: points[n - 1].y, z: points[n - 1].z, idx: n - 1, done: true };
  }

  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= tVal) lo = mid;
    else hi = mid;
  }

  const p0 = points[lo];
  const p1 = points[hi];
  const span = p1.t - p0.t;
  const f = span > 1e-9 ? (tVal - p0.t) / span : 0;
  return {
    x: p0.x + (p1.x - p0.x) * f,
    y: p0.y + (p1.y - p0.y) * f,
    z: p0.z + (p1.z - p0.z) * f,
    idx: lo,
    done: false
  };
}

/**
 * Compute orthonormal basis (forward, right, up) from an emitter position aiming toward origin
 * in Three.js Y-up space.
 */
function buildBeamBasis(emitterDist, azimuthDeg, elevationDeg) {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;

  // Center of source plane on sphere of radius emitterDist
  // Default (az=180, el=0) -> (-emitterDist, 0, 0) aiming toward +X!
  const cx = emitterDist * Math.cos(el) * Math.cos(az);
  const cy = emitterDist * Math.sin(el);
  const cz = emitterDist * Math.cos(el) * Math.sin(az);
  const center = new THREE.Vector3(cx, cy, cz);

  // Forward points from source plane toward black hole origin
  const forward = center.clone().negate().normalize();

  // Reference up vector (avoid gimbal lock near poles)
  const worldUp = Math.abs(forward.y) > 0.96 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(forward, worldUp).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();

  return { center, forward, right, up };
}

/**
 * Create a 3D laser emitter cannon gizmo.
 */
function createEmitterGizmo() {
  const group = new THREE.Group();

  // Sleek cylindrical barrel pointing along +Z locally (aligned via lookAt)
  const bodyGeom = new THREE.CylinderGeometry(0.24, 0.34, 1.3, 20);
  bodyGeom.rotateX(Math.PI / 2);
  const bodyMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.78
  });
  const body = new THREE.Mesh(bodyGeom, bodyMat);
  group.add(body);

  // Glowing front emitter ring
  const ringGeom = new THREE.TorusGeometry(0.32, 0.05, 12, 32);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const ring = new THREE.Mesh(ringGeom, ringMat);
  ring.position.z = 0.65;
  group.add(ring);

  // Soft outer halo ring
  const haloGeom = new THREE.TorusGeometry(0.55, 0.02, 8, 32);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.45
  });
  const halo = new THREE.Mesh(haloGeom, haloMat);
  halo.position.z = 0.35;
  group.add(halo);

  return group;
}

export class RayVisualizer {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.trajectoriesGroup = new THREE.Group();
    this.auxGroup = new THREE.Group();
    this.tailsGroup = new THREE.Group();
    this.root.add(this.trajectoriesGroup);
    this.root.add(this.auxGroup);
    this.root.add(this.tailsGroup);

    // Emitter gizmo for single ray mode
    this.emitterGizmo = createEmitterGizmo();
    this.root.add(this.emitterGizmo);

    // Instanced photon heads (supports up to 128 simultaneous rays)
    this.maxPhotons = 128;
    const headGeom = new THREE.SphereGeometry(0.22, 16, 12);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.photonHeads = new THREE.InstancedMesh(headGeom, headMat, this.maxPhotons);
    this.photonHeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.photonHeads.count = 0;
    this.root.add(this.photonHeads);

    // Larger translucent glow halo around each photon head
    const haloGeom = new THREE.SphereGeometry(0.46, 14, 10);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.photonHalos = new THREE.InstancedMesh(haloGeom, haloMat, this.maxPhotons);
    this.photonHalos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.photonHalos.count = 0;
    this.root.add(this.photonHalos);

    // State
    this.rays = [];
    this.rayMeta = [];
    this.tailLines = [];
    this.trajMeshes = [];
    this.maxTime = 60;
    this.simTime = 0;
    this.colorMode = 'fate'; // 'fate' | 'gravity'
    this.progressiveTrail = false;
    this.showStraightRef = true;
    this.showPlaneDrop = true;

    this._dummy = new THREE.Object3D();
    this._tmpColor = new THREE.Color();
  }

  clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  /**
   * Recompute all geodesics for the current configuration and rebuild 3D meshes.
   * Returns summary telemetry for the HUD.
   */
  rebuild(config) {
    this.clearGroup(this.trajectoriesGroup);
    this.clearGroup(this.auxGroup);
    this.clearGroup(this.tailsGroup);
    this.rays = [];
    this.rayMeta = [];
    this.tailLines = [];
    this.trajMeshes = [];

    this.colorMode = config.colorMode || 'fate';
    this.progressiveTrail = Boolean(config.progressiveTrail);
    this.showStraightRef = config.showStraightRef !== false;
    this.showPlaneDrop = config.showPlaneDrop !== false;

    const spin = config.spin || 0;
    const emitterDist = config.emitterDist || 22;
    const escapeRadius = Math.max(36, emitterDist + 16);
    const basis = buildBeamBasis(emitterDist, config.emitterAzimuth ?? 180, config.emitterElevation ?? 0);

    const raySpecs = [];

    if (config.mode === 'single') {
      // Single 3D laser ray: offset laterally (impactH) and vertically (impactV) from center beam
      const bH = config.impactH ?? 5.35;
      const bV = config.impactV ?? 0.0;
      const originVec = basis.center
        .clone()
        .addScaledVector(basis.right, bH)
        .addScaledVector(basis.up, bV);
      const dirVec = basis.forward.clone();

      raySpecs.push({
        origin: [originVec.x, originVec.y, originVec.z],
        direction: [dirVec.x, dirVec.y, dirVec.z],
        label: 'single',
        isPrimary: true
      });

      // Position emitter gizmo
      this.emitterGizmo.visible = true;
      this.emitterGizmo.position.copy(originVec);
      this.emitterGizmo.lookAt(originVec.clone().add(dirVec));

      // Straight unbent Euclidean reference line
      if (this.showStraightRef) {
        const endRef = originVec.clone().addScaledVector(dirVec, emitterDist * 2.1);
        const refGeom = new THREE.BufferGeometry().setFromPoints([originVec, endRef]);
        const refMat = new THREE.LineDashedMaterial({
          color: 0x94a3b8,
          dashSize: 0.7,
          gapSize: 0.55,
          transparent: true,
          opacity: 0.36
        });
        const refLine = new THREE.Line(refGeom, refMat);
        refLine.computeLineDistances();
        this.auxGroup.add(refLine);
      }
    } else if (config.mode === 'ring') {
      this.emitterGizmo.visible = false;
      const count = Math.max(8, Math.min(64, config.ringCount ?? 32));
      const radius = config.ringRadius ?? 7.2;

      // Glowing circular emitter ring at source plane
      const ringPts = [];
      for (let i = 0; i <= 96; i++) {
        const phi = (i / 96) * Math.PI * 2;
        const p = basis.center
          .clone()
          .addScaledVector(basis.right, Math.cos(phi) * radius)
          .addScaledVector(basis.up, Math.sin(phi) * radius);
        ringPts.push(p);
      }
      const emitterRing = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(ringPts),
        new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.5
        })
      );
      this.auxGroup.add(emitterRing);

      for (let i = 0; i < count; i++) {
        const phi = (i / count) * Math.PI * 2;
        const originVec = basis.center
          .clone()
          .addScaledVector(basis.right, Math.cos(phi) * radius)
          .addScaledVector(basis.up, Math.sin(phi) * radius);
        raySpecs.push({
          origin: [originVec.x, originVec.y, originVec.z],
          direction: [basis.forward.x, basis.forward.y, basis.forward.z],
          label: 'ring'
        });
      }
    } else if (config.mode === 'grid') {
      this.emitterGizmo.visible = false;
      const n = config.gridSize ?? 7; // e.g., 5 or 7 -> 25 or 49 rays
      const halfSpan = config.gridHalfSpan ?? 9.0;

      // Draw square emitter frame
      const corners = [
        [-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]
      ].map(([u, v]) =>
        basis.center
          .clone()
          .addScaledVector(basis.right, u * halfSpan)
          .addScaledVector(basis.up, v * halfSpan)
      );
      this.auxGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(corners),
          new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 })
        )
      );

      for (let iy = 0; iy < n; iy++) {
        const v = n === 1 ? 0 : (iy / (n - 1)) * 2 - 1;
        for (let ix = 0; ix < n; ix++) {
          const u = n === 1 ? 0 : (ix / (n - 1)) * 2 - 1;
          // Slightly nudge exact (0,0) center ray by 0.01 to avoid trivial zero cross product
          const rx = u * halfSpan + (u === 0 && v === 0 ? 0.01 : 0);
          const ry = v * halfSpan;
          const originVec = basis.center
            .clone()
            .addScaledVector(basis.right, rx)
            .addScaledVector(basis.up, ry);
          raySpecs.push({
            origin: [originVec.x, originVec.y, originVec.z],
            direction: [basis.forward.x, basis.forward.y, basis.forward.z],
            label: 'grid'
          });
        }
      }
    } else if (config.mode === 'compare') {
      this.emitterGizmo.visible = false;
      const b = config.compareImpact ?? 4.8;
      // In default basis (az=180, el=0): center=(-dist, 0, 0), forward=(+1, 0, 0), right=(0, 0, +1), up=(0, +1, 0).
      // Remember physics y_p = -Z_three!
      // For spin > 0 (CCW in x_p y_p -> CCW looking from +Y):
      // Prograde ray passes on the +Z_three side (y_p < 0 -> L_z > 0)!
      // Retrograde ray passes on the -Z_three side (y_p > 0 -> L_z < 0)!
      const proOrigin = basis.center.clone().addScaledVector(basis.right, +b);
      const retroOrigin = basis.center.clone().addScaledVector(basis.right, -b);
      const polarOrigin = basis.center.clone().addScaledVector(basis.up, +b);

      raySpecs.push(
        {
          origin: [proOrigin.x, proOrigin.y, proOrigin.z],
          direction: [basis.forward.x, basis.forward.y, basis.forward.z],
          label: 'prograde',
          overrideColor: COL_PROGRADE,
          isPrimary: true
        },
        {
          origin: [retroOrigin.x, retroOrigin.y, retroOrigin.z],
          direction: [basis.forward.x, basis.forward.y, basis.forward.z],
          label: 'retrograde',
          overrideColor: COL_RETROGRADE,
          isPrimary: true
        },
        {
          origin: [polarOrigin.x, polarOrigin.y, polarOrigin.z],
          direction: [basis.forward.x, basis.forward.y, basis.forward.z],
          label: 'polar',
          overrideColor: COL_POLAR,
          isPrimary: true
        }
      );

        if (this.showStraightRef) {
          for (const orig of [proOrigin, retroOrigin, polarOrigin]) {
            const endRef = orig.clone().addScaledVector(basis.forward, emitterDist * 2.0);
            const g = new THREE.BufferGeometry().setFromPoints([orig, endRef]);
            const l = new THREE.Line(
              g,
              new THREE.LineDashedMaterial({
                color: 0x64748b,
                dashSize: 0.7,
                gapSize: 0.6,
                transparent: true,
                opacity: 0.28
              })
            );
            l.computeLineDistances();
            this.auxGroup.add(l);
          }
        }
      } else if (config.mode === 'sphere') {
        this.emitterGizmo.visible = false;
        const count = Math.max(16, Math.min(84, config.sphereCount ?? 48));
        const sphereType = config.sphereType || 'shell'; // 'shell' (3D 球殼向心射入) | 'star' (點光源球狀發散)
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));

        if (sphereType === 'shell') {
          // 3D Spherical Shell surrounding the black hole: rays launch inward from every direction!
          const alphaRad = ((config.sphereAimAngle ?? 0) * Math.PI) / 180;
          const cosA = Math.cos(alphaRad);
          const sinA = Math.sin(alphaRad);

          // Delicate outer wireframe sphere showing the 3D spherical emitter shell
          const shellWire = new THREE.LineSegments(
            new THREE.WireframeGeometry(new THREE.SphereGeometry(emitterDist, 18, 10)),
            new THREE.LineBasicMaterial({
              color: 0x38bdf8,
              transparent: true,
              opacity: 0.08,
              depthWrite: false
            })
          );
          this.auxGroup.add(shellWire);

          const emitterDotPositions = new Float32Array(count * 3);
          const yAxis = new THREE.Vector3(0, 1, 0);
          const xAxis = new THREE.Vector3(1, 0, 0);

          for (let i = 0; i < count; i++) {
            const y = 1 - (2 * (i + 0.5)) / count;
            const rho = Math.sqrt(Math.max(0, 1 - y * y));
            const phi = goldenAngle * i;
            const uVec = new THREE.Vector3(rho * Math.cos(phi), y, rho * Math.sin(phi));
            const originVec = uVec.clone().multiplyScalar(emitterDist);

            emitterDotPositions[i * 3] = originVec.x;
            emitterDotPositions[i * 3 + 1] = originVec.y;
            emitterDotPositions[i * 3 + 2] = originVec.z;

            // Inward radial unit vector
            const radialIn = uVec.clone().negate();

            // Prograde azimuthal tangent around +Y spin axis (fallback near exact poles)
            const tangent = new THREE.Vector3().crossVectors(yAxis, uVec);
            if (tangent.lengthSq() < 1e-4) {
              tangent.crossVectors(xAxis, uVec);
            }
            tangent.normalize();

            // Combine radial infall + tangential grazing offset (impact parameter b = R0 * |sin(alpha)|)
            const dirVec = radialIn.multiplyScalar(cosA).addScaledVector(tangent, sinA).normalize();

            raySpecs.push({
              origin: [originVec.x, originVec.y, originVec.z],
              direction: [dirVec.x, dirVec.y, dirVec.z],
              label: 'sphere-shell'
            });
          }

          // Subtle glowing points on the spherical shell marking each emitter position
          const dotsGeom = new THREE.BufferGeometry();
          dotsGeom.setAttribute('position', new THREE.BufferAttribute(emitterDotPositions, 3));
          const dotsMat = new THREE.PointsMaterial({
            color: 0x7dd3fc,
            size: 0.42,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          this.auxGroup.add(new THREE.Points(dotsGeom, dotsMat));
        } else {
          // Point Star Isotropic Spherical Burst placed next to the black hole!
          const originVec = basis.center.clone();
          const coneHalfRad = ((config.sphereStarCone ?? 48) * Math.PI) / 180;
          const cosMax = Math.cos(coneHalfRad);

          // Glowing star orb at emitter origin
          const starCore = new THREE.Mesh(
            new THREE.SphereGeometry(0.55, 20, 16),
            new THREE.MeshBasicMaterial({ color: 0xfffbeb })
          );
          starCore.position.copy(originVec);
          this.auxGroup.add(starCore);

          const starHalo = new THREE.Mesh(
            new THREE.SphereGeometry(1.15, 20, 16),
            new THREE.MeshBasicMaterial({
              color: 0x38bdf8,
              transparent: true,
              opacity: 0.32,
              blending: THREE.AdditiveBlending,
              depthWrite: false
            })
          );
          starHalo.position.copy(originVec);
          this.auxGroup.add(starHalo);

          for (let i = 0; i < count; i++) {
            const zLocal = 1 - ((i + 0.5) / count) * (1 - cosMax);
            const rLocal = Math.sqrt(Math.max(0, 1 - zLocal * zLocal));
            const phi = goldenAngle * i;
            const dirVec = basis.forward
              .clone()
              .multiplyScalar(zLocal)
              .addScaledVector(basis.right, rLocal * Math.cos(phi))
              .addScaledVector(basis.up, rLocal * Math.sin(phi))
              .normalize();

            raySpecs.push({
              origin: [originVec.x, originVec.y, originVec.z],
              direction: [dirVec.x, dirVec.y, dirVec.z],
              label: 'sphere-star'
            });
          }
        }
      }

    // Trace all rays using exact 3D Kerr-Schild geodesic integrator
    const metrics = getBlackHoleMetrics(spin);
    const maxSteps = raySpecs.length > 16 ? 1500 : 2800;
    const maxStepSize = raySpecs.length > 24 ? 0.55 : 0.35;
    const tol = raySpecs.length > 24 ? 1e-7 : 1e-8;

    let maxT = 10;
    let capturedCount = 0;
    let escapedCount = 0;
    let orbitingCount = 0;

    for (let i = 0; i < raySpecs.length; i++) {
      const spec = raySpecs[i];
      const trace = traceNullGeodesic({
        origin: spec.origin,
        direction: spec.direction,
        spin,
        isThreeCoords: true,
        escapeRadius,
        maxSteps,
        tolerance: tol,
        maxStepSize
      });

      if (trace.fate === 'captured') capturedCount++;
      else if (trace.fate === 'escaped') escapedCount++;
      else orbitingCount++;

      // Cap animation max time sensibly so one infinitely orbiting ray doesn't stall the whole loop
      const rayDuration = Math.min(trace.totalTime, 120);
      if (rayDuration > maxT) maxT = rayDuration;

      // Determine base color for this ray
      const baseColor = this._pickRayColor(trace, spec);
      this.rays.push(trace);
      this.rayMeta.push({ spec, baseColor });

      // Build trajectory visual mesh
      const trajObj = this._buildTrajectoryVisual(trace, spec, baseColor, metrics.rPlus);
      this.trajectoriesGroup.add(trajObj);
      this.trajMeshes.push(trajObj);

      // Build out-of-plane drop stems for single ray when Kerr frame dragging twists it in 3D
      if (
        config.mode === 'single' &&
        this.showPlaneDrop &&
        trace.maxOutOfPlane > 0.08 &&
        trace.points.length > 6
      ) {
        this._buildOutOfPlaneGuides(trace, spec);
      }

      // Build dynamic glowing comet tail line (24 segments)
      const tailSegs = 24;
      const tailPositions = new Float32Array(tailSegs * 3);
      const tailColors = new Float32Array(tailSegs * 3);
      for (let s = 0; s < tailSegs; s++) {
        const fade = s / (tailSegs - 1);
        const boost = 0.25 + 1.15 * fade * fade;
        tailColors[s * 3] = Math.min(1, baseColor.r * boost);
        tailColors[s * 3 + 1] = Math.min(1, baseColor.g * boost);
        tailColors[s * 3 + 2] = Math.min(1, baseColor.b * boost);
      }
      const tailGeom = new THREE.BufferGeometry();
      tailGeom.setAttribute('position', new THREE.BufferAttribute(tailPositions, 3));
      tailGeom.setAttribute('color', new THREE.BufferAttribute(tailColors, 3));
      const tailMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const tailLine = new THREE.Line(tailGeom, tailMat);
      tailLine.frustumCulled = false;
      this.tailsGroup.add(tailLine);
      this.tailLines.push(tailLine);
    }

    this.maxTime = Math.max(20, maxT + 4.0);
    if (this.simTime > this.maxTime) this.simTime = 0;

    // Update photon head instance count & colors
    const count = Math.min(this.rays.length, this.maxPhotons);
    this.photonHeads.count = count;
    this.photonHalos.count = count;
    for (let i = 0; i < count; i++) {
      const col = this.rayMeta[i].baseColor;
      this._tmpColor.copy(col).lerp(new THREE.Color(0xffffff), 0.55);
      this.photonHeads.setColorAt(i, this._tmpColor);
      this.photonHalos.setColorAt(i, col);
    }
    if (this.photonHeads.instanceColor) this.photonHeads.instanceColor.needsUpdate = true;
    if (this.photonHalos.instanceColor) this.photonHalos.instanceColor.needsUpdate = true;

    // Immediately position photons at current simTime
    this.updateAnimation(this.simTime);

    return {
      totalRays: this.rays.length,
      capturedCount,
      escapedCount,
      orbitingCount,
      maxTime: this.maxTime,
      primaryRay: this.rays[0] || null,
      compareRays:
        config.mode === 'compare'
          ? {
              prograde: this.rays[0],
              retrograde: this.rays[1],
              polar: this.rays[2]
            }
          : null
    };
  }

  _pickRayColor(trace, spec) {
    if (spec.overrideColor && this.colorMode === 'fate') {
      return spec.overrideColor.clone();
    }
    if (trace.fate === 'captured') return COL_CAPTURED.clone();
    if (trace.fate === 'orbiting' || trace.totalTurnDeg > 135) return COL_STRONGBEND.clone();
    // Smoothly blend cyan -> amber gold for strong deflections (30..135 deg)
    const bendT = Math.max(0, Math.min(1, (trace.totalTurnDeg - 28) / 110));
    return COL_ESCAPED.clone().lerp(COL_STRONGBEND, bendT);
  }

  _buildTrajectoryVisual(trace, spec, baseColor, rPlus) {
    const pts = trace.points;
    const n = pts.length;
    const positions = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const tmp = new THREE.Color();

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;

      if (this.colorMode === 'gravity') {
        // Color by gravitational potential depth (proximity to rPlus)
        const depth = Math.max(0, Math.min(1, (10.0 - p.r) / (10.0 - rPlus)));
        if (depth < 0.5) {
          tmp.copy(COL_GRAV_FAR).lerp(COL_GRAV_MID, depth * 2.0);
        } else {
          tmp.copy(COL_GRAV_MID).lerp(COL_GRAV_NEAR, (depth - 0.5) * 2.0);
        }
      } else {
        tmp.copy(baseColor);
      }

      // Slight dimming at extreme far ends so center interaction pops
      const endFade = i < 4 ? 0.5 + 0.5 * (i / 4) : 1.0;
      colors[i * 3] = tmp.r * endFade;
      colors[i * 3 + 1] = tmp.g * endFade;
      colors[i * 3 + 2] = tmp.b * endFade;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const opacity = spec.isPrimary ? 0.88 : this.rays.length > 25 ? 0.42 : 0.62;
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const line = new THREE.Line(geom, mat);
    line.userData.totalPoints = n;

    // For primary rays (Single / Compare modes), add a glowing 3D TubeGeometry core
    // so the laser beam has unmistakable volumetric presence in 3D space
    if (spec.isPrimary && n >= 4) {
      const group = new THREE.Group();
      group.add(line);

      // Subsample points slightly for smooth, fast CatmullRomCurve3 tube
      const maxCtrl = 240;
      const stride = Math.max(1, Math.floor(n / maxCtrl));
      const curvePts = [];
      for (let i = 0; i < n; i += stride) {
        curvePts.push(new THREE.Vector3(pts[i].x, pts[i].y, pts[i].z));
      }
      if ((n - 1) % stride !== 0) {
        const last = pts[n - 1];
        curvePts.push(new THREE.Vector3(last.x, last.y, last.z));
      }

      if (curvePts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(curvePts);
        const tubeSegs = Math.min(320, Math.max(48, curvePts.length * 2));
        const tubeGeom = new THREE.TubeGeometry(curve, tubeSegs, 0.065, 8, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const tubeMesh = new THREE.Mesh(tubeGeom, tubeMat);
        group.add(tubeMesh);
        group.userData.line = line;
        group.userData.tube = tubeMesh;
      }
      return group;
    }

    return line;
  }

  /**
   * For a single ray twisted out of its initial plane by Kerr frame-dragging,
   * render subtle perpendicular drop stems showing its displacement from the initial plane.
   */
  _buildOutOfPlaneGuides(trace, spec) {
    const o = new THREE.Vector3(...spec.origin);
    const d = new THREE.Vector3(...spec.direction).normalize();
    const normal = new THREE.Vector3().crossVectors(o, d);
    if (normal.lengthSq() < 1e-6) return;
    normal.normalize();

    const pts = trace.points;
    const stemVerts = [];
    const projPts = [];
    const stride = Math.max(1, Math.floor(pts.length / 48));

    for (let i = 0; i < pts.length; i += stride) {
      const p = new THREE.Vector3(pts[i].x, pts[i].y, pts[i].z);
      const dist = p.dot(normal);
      const proj = p.clone().addScaledVector(normal, -dist);
      projPts.push(proj);
      if (Math.abs(dist) > 0.08) {
        stemVerts.push(p.x, p.y, p.z, proj.x, proj.y, proj.z);
      }
    }

    if (projPts.length > 2) {
      const projGeom = new THREE.BufferGeometry().setFromPoints(projPts);
      const projLine = new THREE.Line(
        projGeom,
        new THREE.LineBasicMaterial({
          color: 0xa78bfa,
          transparent: true,
          opacity: 0.22,
          depthWrite: false
        })
      );
      this.auxGroup.add(projLine);
    }

    if (stemVerts.length > 0) {
      const stemGeom = new THREE.BufferGeometry();
      stemGeom.setAttribute('position', new THREE.Float32BufferAttribute(stemVerts, 3));
      const stems = new THREE.LineSegments(
        stemGeom,
        new THREE.LineBasicMaterial({
          color: 0xc084fc,
          transparent: true,
          opacity: 0.32,
          depthWrite: false
        })
      );
      this.auxGroup.add(stems);
    }
  }

  /**
   * Update photon packet positions, comet tails, and optional progressive trails for simTime.
   */
  updateAnimation(simTime) {
    this.simTime = simTime;
    const count = Math.min(this.rays.length, this.maxPhotons);
    const tailSpanT = 4.2;

    for (let i = 0; i < count; i++) {
      const trace = this.rays[i];
      const pts = trace.points;
      const sample = sampleRayAtTime(pts, simTime);
      const tailLine = this.tailLines[i];
      const trajLine = this.trajMeshes[i];

      if (!sample || (sample.done && trace.fate === 'captured' && simTime > trace.totalTime + tailSpanT)) {
        // Photon already swallowed and tail vanished
        this._dummy.scale.setScalar(0.0001);
        this._dummy.position.set(0, 0, 0);
        this._dummy.updateMatrix();
        this.photonHeads.setMatrixAt(i, this._dummy.matrix);
        this.photonHalos.setMatrixAt(i, this._dummy.matrix);
        if (tailLine) tailLine.visible = false;
      } else {
        // Hide head once captured or fully escaped past end
        const headVisible = !sample.done;
        this._dummy.position.set(sample.x, sample.y, sample.z);
        const scale = headVisible ? (this.rays.length <= 4 ? 1.35 : 0.88) : 0.0001;
        this._dummy.scale.setScalar(scale);
        this._dummy.updateMatrix();
        this.photonHeads.setMatrixAt(i, this._dummy.matrix);
        this.photonHalos.setMatrixAt(i, this._dummy.matrix);

        // Update comet tail along exact curved geodesic
        if (tailLine) {
          tailLine.visible = simTime > 0.05 && simTime < trace.totalTime + tailSpanT;
          if (tailLine.visible) {
            const posAttr = tailLine.geometry.attributes.position;
            const segs = posAttr.count;
            const headT = Math.min(simTime, trace.totalTime);
            const startT = Math.max(0, simTime - tailSpanT);
            for (let s = 0; s < segs; s++) {
              const frac = s / (segs - 1);
              const tSample = startT + (headT - startT) * frac;
              const sp = sampleRayAtTime(pts, tSample);
              if (sp) {
                posAttr.setXYZ(s, sp.x, sp.y, sp.z);
              }
            }
            posAttr.needsUpdate = true;
          }
        }
      }

      // Progressive trail draw range
      if (trajLine) {
        const targetLine = trajLine.userData.line || trajLine;
        const targetTube = trajLine.userData.tube || null;
        if (this.progressiveTrail) {
          const drawCount = sample ? Math.min(pts.length, sample.idx + 2) : 0;
          targetLine.geometry.setDrawRange(0, drawCount);
          if (targetTube) targetTube.visible = false;
        } else {
          targetLine.geometry.setDrawRange(0, pts.length);
          if (targetTube) targetTube.visible = true;
        }
      }
    }

    this.photonHeads.instanceMatrix.needsUpdate = true;
    this.photonHalos.instanceMatrix.needsUpdate = true;
  }
}
