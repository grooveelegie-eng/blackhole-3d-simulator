/**
 * Exact 3D Schwarzschild & Kerr Null Geodesic Solver
 * Formulation: Hamiltonian equations in Cartesian Kerr-Schild coordinates (G = c = M = 1)
 *
 * Advantages:
 * - Zero coordinate singularities at the spin poles (theta = 0, pi)
 * - Zero coordinate singularity at the event horizon (r = r_+)
 * - Exact 3D General Relativity for both Schwarzschild (a = 0) and Kerr (0 < a < 1)
 * - Captures exact frame-dragging (Lense-Thirring twist out of initial plane) & Shapiro delay
 *
 * Coordinate convention:
 * - Internal physics: (x, y, z) with spin axis along +z (counter-clockwise in xy plane)
 * - Three.js Y-up output: X = x, Y = z, Z = -y (right-handed, spin axis along +Y)
 */

const M = 1.0;

/**
 * Compute Kerr-Schild ellipsoidal radius r from Cartesian physics coordinates (x, y, z).
 */
export function kerrSchildRadius(x, y, z, a) {
  const r2_euclid = x * x + y * y + z * z;
  if (a === 0) {
    return Math.sqrt(r2_euclid);
  }
  const a2 = a * a;
  const rho0 = r2_euclid - a2;
  const r2 = 0.5 * (rho0 + Math.sqrt(rho0 * rho0 + 4.0 * a2 * z * z));
  return Math.sqrt(Math.max(r2, 1e-12));
}

/**
 * Exact characteristic radii for Kerr black hole (units M = 1, r_s = 2).
 */
export function getBlackHoleMetrics(a) {
  const aClamped = Math.max(-0.998, Math.min(0.998, a));
  const aAbs = Math.abs(aClamped);
  const rPlus = M + Math.sqrt(Math.max(0, M * M - aAbs * aAbs));
  const rMinus = M - Math.sqrt(Math.max(0, M * M - aAbs * aAbs));

  // Equatorial prograde and retrograde circular photon orbits (Bardeen 1972)
  const rPhPrograde = 2.0 * M * (1.0 + Math.cos((2.0 / 3.0) * Math.acos(-aAbs / M)));
  const rPhRetrograde = 2.0 * M * (1.0 + Math.cos((2.0 / 3.0) * Math.acos(aAbs / M)));

  // Critical equatorial impact parameters (exact Bardeen formulas)
  // b = -(r^3 - 3*M*r^2 + a^2*r + a^2*M) / (a*(r - M)) for a > 0, or limit 3*sqrt(3)*M for a = 0
  let bCritPrograde = 3.0 * Math.sqrt(3.0) * M;
  let bCritRetrograde = 3.0 * Math.sqrt(3.0) * M;
  if (aAbs > 1e-6) {
    const r1 = rPhPrograde;
    const r2 = rPhRetrograde;
    // L_z / E = -(r^3 - 3r^2 + a^2 r + a^2) / (a (r - 1))
    // Prograde has L_z/E > 0 (positive b), Retrograde has L_z/E < 0 (magnitude |L_z/E|)
    bCritPrograde = -(r1 * r1 * r1 - 3.0 * r1 * r1 + aAbs * aAbs * (r1 + 1.0)) / (aAbs * (r1 - 1.0));
    bCritRetrograde = Math.abs(
      -(r2 * r2 * r2 - 3.0 * r2 * r2 + aAbs * aAbs * (r2 + 1.0)) / (aAbs * (r2 - 1.0))
    );
  }

  // Polar photon orbit radius (L_z = 0)
  const qTerm = 1.0 - (aAbs * aAbs) / 3.0;
  const cosArg = Math.max(-1, Math.min(1, (1.0 - aAbs * aAbs) / Math.pow(qTerm, 1.5)));
  const rPhPolar = M + 2.0 * M * Math.sqrt(qTerm) * Math.cos(Math.acos(cosArg) / 3.0);

  return {
    a: aClamped,
    rSchwarzschild: 2.0 * M,
    rPlus,
    rMinus,
    rErgoEquator: 2.0 * M,
    rPhPrograde,
    rPhRetrograde,
    rPhPolar,
    bCritPrograde,
    bCritRetrograde
  };
}

/**
 * Evaluate Kerr-Schild Hamiltonian H = 0.5*(-E^2 + |p|^2) - H_fn*(E + l.p)^2
 * Should remain ~0 along any null geodesic.
 */
export function evaluateHamiltonian(x, y, z, px, py, pz, a, E = 1.0) {
  const r = kerrSchildRadius(x, y, z, a);
  const r2 = r * r;
  const a2 = a * a;
  const D = r2 * r2 + a2 * z * z;
  const H = (M * r2 * r) / D;
  const Ra = r2 + a2;

  const lx = (r * x + a * y) / Ra;
  const ly = (r * y - a * x) / Ra;
  const lz = z / r;

  const Lp = E + lx * px + ly * py + lz * pz;
  return 0.5 * (px * px + py * py + pz * pz - E * E) - H * Lp * Lp;
}

/**
 * Right-hand side of Kerr-Schild Hamiltonian equations for state [x, y, z, px, py, pz, t].
 * Writes derivatives into out[0..6] to avoid GC allocation inside integration loops.
 */
function derivatives(state, a, out) {
  const x = state[0];
  const y = state[1];
  const z = state[2];
  const px = state[3];
  const py = state[4];
  const pz = state[5];

  const a2 = a * a;
  const r2_euc = x * x + y * y + z * z;
  let r, r2;
  if (a === 0) {
    r2 = r2_euc;
    r = Math.sqrt(r2);
  } else {
    const rho0 = r2_euc - a2;
    r2 = 0.5 * (rho0 + Math.sqrt(rho0 * rho0 + 4.0 * a2 * z * z));
    r = Math.sqrt(Math.max(r2, 1e-12));
  }

  const r3 = r2 * r;
  const r4 = r2 * r2;
  const az2 = a2 * z * z;
  const D = r4 + az2;
  const invD = 1.0 / D;
  const H = M * r3 * invD;
  const Ra = r2 + a2;
  const invRa = 1.0 / Ra;
  const invR = 1.0 / r;

  // Null covector l_i (l_0 = 1)
  const lx = (r * x + a * y) * invRa;
  const ly = (r * y - a * x) * invRa;
  const lz = z * invR;

  // E = -p_0 = 1.0
  const Lp = 1.0 + lx * px + ly * py + lz * pz;
  const twoHLp = 2.0 * H * Lp;

  // dx^i / dlambda = p_i - 2 H L_p l_i
  out[0] = px - twoHLp * lx;
  out[1] = py - twoHLp * ly;
  out[2] = pz - twoHLp * lz;

  // dr / dx^i
  const drdx = r3 * x * invD;
  const drdy = r3 * y * invD;
  const drdz = (r3 * z + a2 * r * z) * invD;

  // dH / dx^i
  const invD2 = invD * invD;
  const commonH = M * r2 * (3.0 * az2 - r4) * invD2;
  const dHdx = commonH * drdx;
  const dHdy = commonH * drdy;
  const dHdz = commonH * drdz - 2.0 * M * a2 * r3 * z * invD2;

  // dl_j / dr
  const invRa2 = invRa * invRa;
  const a2MinusR2 = a2 - r2;
  const twoAR = 2.0 * a * r;
  const dlx_dr = (x * a2MinusR2 - twoAR * y) * invRa2;
  const dly_dr = (y * a2MinusR2 + twoAR * x) * invRa2;
  const dlz_dr = -z * (invR * invR);

  const Sr = px * dlx_dr + py * dly_dr + pz * dlz_dr;

  // sum_j p_j (dl_j / dx^i)
  const sumDLx = Sr * drdx + (r * px - a * py) * invRa;
  const sumDLy = Sr * drdy + (a * px + r * py) * invRa;
  const sumDLz = Sr * drdz + pz * invR;

  // dp_i / dlambda = L_p^2 (dH/dx^i) + 2 H L_p sum_j p_j (dl_j/dx^i)
  const Lp2 = Lp * Lp;
  out[3] = Lp2 * dHdx + twoHLp * sumDLx;
  out[4] = Lp2 * dHdy + twoHLp * sumDLy;
  out[5] = Lp2 * dHdz + twoHLp * sumDLz;

  // dt / dlambda = E + 2 H L_p
  out[6] = 1.0 + twoHLp;
}

/**
 * Convert Three.js Y-up vector (X, Y, Z) -> Physics Z-up vector (x, y, z).
 */
export function threeToPhysics(v) {
  return [v.x, -v.z, v.y];
}

/**
 * Convert Physics Z-up vector (x, y, z) -> Three.js Y-up vector {x, y, z}.
 */
export function physicsToThree(x, y, z) {
  return { x, y: z, z: -y };
}

/**
 * Construct exact null initial covector p_i (with E = -p_0 = 1) for a photon
 * emitted at physics position (x0, y0, z0) in unit coordinate direction (dx, dy, dz).
 */
export function buildInitialState(posPhys, dirPhys, a) {
  const [x, y, z] = posPhys;
  const dLen = Math.hypot(dirPhys[0], dirPhys[1], dirPhys[2]) || 1.0;
  const dx = dirPhys[0] / dLen;
  const dy = dirPhys[1] / dLen;
  const dz = dirPhys[2] / dLen;

  const r = kerrSchildRadius(x, y, z, a);
  const r2 = r * r;
  const a2 = a * a;
  const D = r2 * r2 + a2 * z * z;
  const H = (M * r2 * r) / D;
  const Ra = r2 + a2;

  const lx = (r * x + a * y) / Ra;
  const ly = (r * y - a * x) / Ra;
  const lz = z / r;

  const cl = lx * dx + ly * dy + lz * dz;
  // Solve g_uv k^u k^v = 0 for k^u = (1, alpha * d)
  // (1 + 2 H cl^2) alpha^2 + (4 H cl) alpha + (2 H - 1) = 0
  const disc = Math.max(0.0, 1.0 - 2.0 * H + 2.0 * H * cl * cl);
  const alpha = (-2.0 * H * cl + Math.sqrt(disc)) / (1.0 + 2.0 * H * cl * cl);

  // Lower indices: p_u = eta_uv k^v + 2 H (l_v k^v) l_u
  const q = 1.0 + alpha * cl;
  const E_tilde = 1.0 - 2.0 * H * q;
  const invE = 1.0 / (Math.abs(E_tilde) > 1e-9 ? E_tilde : 1e-9);

  const px = (alpha * dx + 2.0 * H * q * lx) * invE;
  const py = (alpha * dy + 2.0 * H * q * ly) * invE;
  const pz = (alpha * dz + 2.0 * H * q * lz) * invE;

  return new Float64Array([x, y, z, px, py, pz, 0.0]);
}

// Dormand-Prince RK4(5) Butcher tableau coefficients
const C2 = 1 / 5;
const C3 = 3 / 10;
const C4 = 4 / 5;
const C5 = 8 / 9;

const A21 = 1 / 5;
const A31 = 3 / 40, A32 = 9 / 40;
const A41 = 44 / 45, A42 = -56 / 15, A43 = 32 / 9;
const A51 = 19372 / 6561, A52 = -25360 / 2187, A53 = 64448 / 6561, A54 = -212 / 729;
const A61 = 9017 / 3168, A62 = -355 / 33, A63 = 46732 / 5247, A64 = 49 / 176, A65 = -5103 / 18656;

// 5th-order solution weights
const B1 = 35 / 384, B3 = 500 / 1113, B4 = 125 / 192, B5 = -2187 / 6784, B6 = 11 / 84;
// Error estimator weights (5th - 4th order)
const E1 = 71 / 57600, E3 = -71 / 16695, E4 = 71 / 1920, E5 = -17253 / 339200, E6 = 22 / 525, E7 = -1 / 40;

/**
 * Trace a single 3D null geodesic using adaptive Dormand-Prince RK4(5).
 *
 * @param {object} params
 * @param {number[]} params.origin - Physics coordinates [x, y, z] (or set isThreeCoords=true for Three.js Y-up)
 * @param {number[]} params.direction - Unit direction [dx, dy, dz]
 * @param {number} [params.spin=0] - Dimensionless Kerr spin a/M in [-0.998, 0.998]
 * @param {boolean} [params.isThreeCoords=false] - If true, inputs & outputs are in Three.js Y-up coordinates
 * @param {number} [params.escapeRadius=45] - Stop when r > escapeRadius and moving outward
 * @param {number} [params.maxSteps=3000] - Maximum accepted integration steps
 * @param {number} [params.tolerance=1e-8] - Local truncation error tolerance
 * @param {number} [params.maxStepSize=0.8] - Cap step size for smooth 3D curve visualization
 */
export function traceNullGeodesic({
  origin,
  direction,
  spin = 0,
  isThreeCoords = false,
  escapeRadius = 46,
  maxSteps = 2600,
  tolerance = 1e-8,
  maxStepSize = 0.45
}) {
  const a = Math.max(-0.998, Math.min(0.998, spin));
  const rPlus = M + Math.sqrt(Math.max(0, M * M - a * a));
  const captureRadius = rPlus * 1.004;

  // Convert input to Physics Z-up if needed
  const posPhys = isThreeCoords ? [origin[0], -origin[2], origin[1]] : [origin[0], origin[1], origin[2]];
  const rawDir = isThreeCoords
    ? [direction[0], -direction[2], direction[1]]
    : [direction[0], direction[1], direction[2]];
  const dNorm = Math.hypot(rawDir[0], rawDir[1], rawDir[2]) || 1.0;
  const dirPhys = [rawDir[0] / dNorm, rawDir[1] / dNorm, rawDir[2] / dNorm];

  // Initial geometric impact parameter b = |pos x dir|
  const cx = posPhys[1] * dirPhys[2] - posPhys[2] * dirPhys[1];
  const cy = posPhys[2] * dirPhys[0] - posPhys[0] * dirPhys[2];
  const cz = posPhys[0] * dirPhys[1] - posPhys[1] * dirPhys[0];
  const impactParameter = Math.hypot(cx, cy, cz);

  // Initial plane unit normal for measuring 3D frame-dragging out-of-plane twist
  const planeNormLen = impactParameter;
  const planeNx = planeNormLen > 1e-6 ? cx / planeNormLen : 0;
  const planeNy = planeNormLen > 1e-6 ? cy / planeNormLen : 0;
  const planeNz = planeNormLen > 1e-6 ? cz / planeNormLen : 1;

  const y = buildInitialState(posPhys, dirPhys, a);
  const k1 = new Float64Array(7);
  const k2 = new Float64Array(7);
  const k3 = new Float64Array(7);
  const k4 = new Float64Array(7);
  const k5 = new Float64Array(7);
  const k6 = new Float64Array(7);
  const k7 = new Float64Array(7);
  const yTmp = new Float64Array(7);
  const yNext = new Float64Array(7);

  derivatives(y, a, k1);

  let h = 0.08;
  const hMin = 1e-5;
  const r0 = kerrSchildRadius(y[0], y[1], y[2], a);
  let minRadius = r0;
  let maxOutOfPlane = 0;
  let totalTurnAngle = 0;
  let arcLength = 0;

  let prevVx = k1[0], prevVy = k1[1], prevVz = k1[2];
  let prevVLen = Math.hypot(prevVx, prevVy, prevVz) || 1;
  prevVx /= prevVLen; prevVy /= prevVLen; prevVz /= prevVLen;

  const initVx = prevVx, initVy = prevVy, initVz = prevVz;

  // Output flat typed-friendly arrays for high performance in Three.js
  const points = [];
  const pushPoint = (state, rVal, sVal) => {
    const px = state[0], py = state[1], pz = state[2];
    if (isThreeCoords) {
      points.push({ x: px, y: pz, z: -py, t: state[6], r: rVal, s: sVal });
    } else {
      points.push({ x: px, y: py, z: pz, t: state[6], r: rVal, s: sVal });
    }
  };
  pushPoint(y, r0, 0);

  let fate = 'orbiting';
  let steps = 0;
  let rejected = 0;
  let maxHamiltonianErr = Math.abs(evaluateHamiltonian(y[0], y[1], y[2], y[3], y[4], y[5], a));

  while (steps < maxSteps && rejected < maxSteps * 4) {
    // Clamp step size near the black hole for smooth visual curvature
    const curR = kerrSchildRadius(y[0], y[1], y[2], a);
    const localMaxH = Math.min(maxStepSize, Math.max(0.03, (curR - rPlus) * 0.22));
    if (h > localMaxH) h = localMaxH;

    // Stage 2
    for (let i = 0; i < 7; i++) yTmp[i] = y[i] + h * A21 * k1[i];
    derivatives(yTmp, a, k2);

    // Stage 3
    for (let i = 0; i < 7; i++) yTmp[i] = y[i] + h * (A31 * k1[i] + A32 * k2[i]);
    derivatives(yTmp, a, k3);

    // Stage 4
    for (let i = 0; i < 7; i++) yTmp[i] = y[i] + h * (A41 * k1[i] + A42 * k2[i] + A43 * k3[i]);
    derivatives(yTmp, a, k4);

    // Stage 5
    for (let i = 0; i < 7; i++) {
      yTmp[i] = y[i] + h * (A51 * k1[i] + A52 * k2[i] + A53 * k3[i] + A54 * k4[i]);
    }
    derivatives(yTmp, a, k5);

    // Stage 6
    for (let i = 0; i < 7; i++) {
      yTmp[i] = y[i] + h * (A61 * k1[i] + A62 * k2[i] + A63 * k3[i] + A64 * k4[i] + A65 * k5[i]);
    }
    derivatives(yTmp, a, k6);

    // 5th-order candidate
    for (let i = 0; i < 7; i++) {
      yNext[i] = y[i] + h * (B1 * k1[i] + B3 * k3[i] + B4 * k4[i] + B5 * k5[i] + B6 * k6[i]);
    }
    derivatives(yNext, a, k7);

    // Error norm on spatial + momentum components
    let errSq = 0;
    for (let i = 0; i < 6; i++) {
      const err = h * (E1 * k1[i] + E3 * k3[i] + E4 * k4[i] + E5 * k5[i] + E6 * k6[i] + E7 * k7[i]);
      const scale = tolerance * (1.0 + Math.abs(yNext[i]));
      const ratio = err / scale;
      errSq += ratio * ratio;
    }
    const errNorm = Math.sqrt(errSq / 6.0);

    if (errNorm <= 1.0 || h <= hMin) {
      // Accept step
      const dxStep = yNext[0] - y[0];
      const dyStep = yNext[1] - y[1];
      const dzStep = yNext[2] - y[2];
      arcLength += Math.hypot(dxStep, dyStep, dzStep);

      for (let i = 0; i < 7; i++) {
        y[i] = yNext[i];
        k1[i] = k7[i]; // FSAL property
      }
      steps++;

      const rNew = kerrSchildRadius(y[0], y[1], y[2], a);
      if (rNew < minRadius) minRadius = rNew;

      // Measure out-of-plane twist (for 3D Kerr frame-dragging telemetry)
      if (planeNormLen > 1e-6) {
        const distPlane = Math.abs(y[0] * planeNx + y[1] * planeNy + y[2] * planeNz);
        if (distPlane > maxOutOfPlane) maxOutOfPlane = distPlane;
      }

      // Accumulate turning angle from tangent velocity vector
      const vLen = Math.hypot(k1[0], k1[1], k1[2]) || 1;
      const vx = k1[0] / vLen, vy = k1[1] / vLen, vz = k1[2] / vLen;
      const dotPrev = Math.max(-1, Math.min(1, prevVx * vx + prevVy * vy + prevVz * vz));
      totalTurnAngle += Math.acos(dotPrev);
      prevVx = vx; prevVy = vy; prevVz = vz;

      pushPoint(y, rNew, arcLength);

      // Periodic Hamiltonian conservation check
      if (steps % 25 === 0) {
        const hErr = Math.abs(evaluateHamiltonian(y[0], y[1], y[2], y[3], y[4], y[5], a));
        if (hErr > maxHamiltonianErr) maxHamiltonianErr = hErr;
      }

      // Capture check (crossed event horizon)
      if (rNew <= captureRadius || !Number.isFinite(rNew)) {
        fate = 'captured';
        break;
      }

      // Escape check (outside escapeRadius and heading outward)
      const radialDot = y[0] * k1[0] + y[1] * k1[1] + y[2] * k1[2];
      if (rNew >= escapeRadius && radialDot > 0) {
        fate = 'escaped';
        break;
      }

      // Update step size
      const factor = errNorm === 0 ? 2.0 : Math.min(2.0, Math.max(0.25, 0.9 * Math.pow(errNorm, -0.2)));
      h = Math.max(hMin, Math.min(localMaxH, h * factor));
    } else {
      // Reject step and shrink h
      const factor = Math.max(0.2, 0.9 * Math.pow(errNorm, -0.25));
      h = Math.max(hMin, h * factor);
      rejected++;
    }
  }

  // Final deflection angle between initial and final direction vectors
  const finalDot = Math.max(-1, Math.min(1, initVx * prevVx + initVy * prevVy + initVz * prevVz));
  const netDeflectionRad = Math.acos(finalDot);
  const netDeflectionDeg = (netDeflectionRad * 180) / Math.PI;
  const totalTurnDeg = (totalTurnAngle * 180) / Math.PI;
  const orbits = totalTurnAngle / (2.0 * Math.PI);

  return {
    points,
    fate,
    impactParameter,
    minRadius,
    netDeflectionDeg,
    totalTurnDeg,
    orbits,
    maxOutOfPlane,
    totalTime: y[6],
    arcLength,
    steps,
    maxHamiltonianErr
  };
}
