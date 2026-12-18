import * as THREE from 'three';
import { KERR_VERTEX_SHADER, createKerrFragmentShader } from './kerrShader.js';

/**
 * Exact Kerr prograde ISCO radius (Bardeen, Press, Teukolsky 1972) in units M = 1.
 */
export function computeKerrISCO(a) {
  const aAbs = Math.min(0.998, Math.abs(a));
  const c1 = Math.cbrt(1 - aAbs * aAbs);
  const z1 = 1 + c1 * (Math.cbrt(1 + aAbs) + Math.cbrt(1 - aAbs));
  const z2 = Math.sqrt(3 * aAbs * aAbs + z1 * z1);
  return 3 + z2 - Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
}

export class BlackHoleObserverView {
  constructor(container) {
    this.container = container;
    this.spin = 0;

    // Camera spherical coordinates in Three.js Y-up (matching BlackHoleScene!)
    this.inclinationDeg = 82;
    this.azimuthDeg = 20;
    this.distance = 22;
    this.fovDeg = 46;

    this.options = {
      showDisk: true,
      showDoppler: true,
      showSkyGrid: false,
      showEinstein: false,
      showShadowRef: false
    };

    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.qualityScale = 0.72;
    this.renderer.setPixelRatio(1);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.uniforms = {
      uResolution: { value: new THREE.Vector2(800, 600) },
      uTime: { value: 0 },
      uSpin: { value: 0 },
      uISCO: { value: 6.0 },
      uCamPosPhys: { value: new THREE.Vector3() },
      uCamForwardPhys: { value: new THREE.Vector3() },
      uCamRightPhys: { value: new THREE.Vector3() },
      uCamUpPhys: { value: new THREE.Vector3() },
      uFovTan: { value: Math.tan((this.fovDeg * Math.PI) / 360) },
      uShowDisk: { value: 1.0 },
      uShowDoppler: { value: 1.0 },
      uShowSkyGrid: { value: 0.0 },
      uShowEinstein: { value: 0.0 },
      uShowShadowRef: { value: 0.0 },
      uIntensity: { value: 1.0 },
      uEinsteinDir: { value: new THREE.Vector3(1, 0, 0) }
    };

    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: KERR_VERTEX_SHADER,
        fragmentShader: createKerrFragmentShader({ linearOutput: false, packCapturedAlpha: false }),
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false
      })
    );
    this.scene.add(quad);

    this._isDragging = false;
    this._lastPtr = { x: 0, y: 0 };
    this.onUserOrbit = null;

    this._bindPointerControls();
    this._updateCameraUniforms();
    this.resize();
  }

  _bindPointerControls() {
    const dom = this.renderer.domElement;
    dom.style.cursor = 'grab';

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this._isDragging = true;
      this._lastPtr.x = e.clientX;
      this._lastPtr.y = e.clientY;
      dom.setPointerCapture(e.pointerId);
      dom.style.cursor = 'grabbing';
    });

    dom.addEventListener('pointermove', (e) => {
      if (!this._isDragging) return;
      const dx = e.clientX - this._lastPtr.x;
      const dy = e.clientY - this._lastPtr.y;
      this._lastPtr.x = e.clientX;
      this._lastPtr.y = e.clientY;

      this.azimuthDeg = ((this.azimuthDeg - dx * 0.35) % 360 + 360) % 360;
      this.inclinationDeg = Math.max(1.5, Math.min(178.5, this.inclinationDeg - dy * 0.32));
      this._updateCameraUniforms();
      if (this.onUserOrbit) {
        this.onUserOrbit({
          inclinationDeg: this.inclinationDeg,
          azimuthDeg: this.azimuthDeg,
          distance: this.distance
        });
      }
    });

    const endDrag = () => {
      this._isDragging = false;
      dom.style.cursor = 'grab';
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.distance = Math.max(9.0, Math.min(48.0, this.distance * (1 + e.deltaY * 0.001)));
        this._updateCameraUniforms();
        if (this.onUserOrbit) {
          this.onUserOrbit({
            inclinationDeg: this.inclinationDeg,
            azimuthDeg: this.azimuthDeg,
            distance: this.distance
          });
        }
      },
      { passive: false }
    );
  }

  syncFromThreeCamera(threeCam, target = new THREE.Vector3(0, 0, 0)) {
    const pos = threeCam.position.clone().sub(target);
    const dist = Math.max(8.5, Math.min(55.0, pos.length()));
    this.distance = dist;

    const camPosPhys = new THREE.Vector3(pos.x, -pos.z, pos.y);
    const forward = camPosPhys.clone().negate().normalize();
    const worldUpPhys = Math.abs(forward.z) > 0.992 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const right = new THREE.Vector3().crossVectors(forward, worldUpPhys).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    this.uniforms.uCamPosPhys.value.copy(camPosPhys);
    this.uniforms.uCamForwardPhys.value.copy(forward);
    this.uniforms.uCamRightPhys.value.copy(right);
    this.uniforms.uCamUpPhys.value.copy(up);

    this.inclinationDeg = (Math.acos(THREE.MathUtils.clamp(pos.y / dist, -1, 1)) * 180) / Math.PI;
    this.azimuthDeg = ((Math.atan2(pos.z, pos.x) * 180) / Math.PI + 360) % 360;
  }

  setCameraSpherical(inclinationDeg, azimuthDeg, distance) {
    if (inclinationDeg !== undefined) this.inclinationDeg = Math.max(1.0, Math.min(179.0, inclinationDeg));
    if (azimuthDeg !== undefined) this.azimuthDeg = ((azimuthDeg % 360) + 360) % 360;
    if (distance !== undefined) this.distance = Math.max(9.0, Math.min(48.0, distance));
    this._updateCameraUniforms();
  }

  getThreeCameraPosition() {
    const theta = (this.inclinationDeg * Math.PI) / 180;
    const phi = (this.azimuthDeg * Math.PI) / 180;
    const sinT = Math.sin(theta);
    return [
      this.distance * sinT * Math.cos(phi),
      this.distance * Math.cos(theta),
      this.distance * sinT * Math.sin(phi)
    ];
  }

  _updateCameraUniforms() {
    const theta = (this.inclinationDeg * Math.PI) / 180;
    const phi = (this.azimuthDeg * Math.PI) / 180;
    const sinT = Math.sin(theta);

    const xThree = this.distance * sinT * Math.cos(phi);
    const yThree = this.distance * Math.cos(theta);
    const zThree = this.distance * sinT * Math.sin(phi);

    const camPosPhys = new THREE.Vector3(xThree, -zThree, yThree);
    const forward = camPosPhys.clone().negate().normalize();
    const worldUpPhys = Math.abs(forward.z) > 0.992 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const right = new THREE.Vector3().crossVectors(forward, worldUpPhys).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    this.uniforms.uCamPosPhys.value.copy(camPosPhys);
    this.uniforms.uCamForwardPhys.value.copy(forward);
    this.uniforms.uCamRightPhys.value.copy(right);
    this.uniforms.uCamUpPhys.value.copy(up);
  }

  alignEinsteinSourceBehindBH() {
    this.uniforms.uEinsteinDir.value.copy(this.uniforms.uCamForwardPhys.value).normalize();
  }

  setSpin(spin) {
    this.spin = Math.max(0, Math.min(0.99, spin));
    this.uniforms.uSpin.value = this.spin;
    this.uniforms.uISCO.value = computeKerrISCO(this.spin);
  }

  setOptions(opts) {
    Object.assign(this.options, opts);
    this.uniforms.uShowDisk.value = this.options.showDisk ? 1.0 : 0.0;
    this.uniforms.uShowDoppler.value = this.options.showDoppler ? 1.0 : 0.0;
    this.uniforms.uShowSkyGrid.value = this.options.showSkyGrid ? 1.0 : 0.0;
    this.uniforms.uShowEinstein.value = this.options.showEinstein ? 1.0 : 0.0;
    this.uniforms.uShowShadowRef.value = this.options.showShadowRef ? 1.0 : 0.0;
  }

  setQualityPreset(preset) {
    const map = { fast: 0.48, balanced: 0.72, high: 1.05 };
    this.qualityScale = map[preset] ?? 0.72;
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const rw = Math.max(160, Math.round(w * this.qualityScale));
    const rh = Math.max(90, Math.round(h * this.qualityScale));
    this.renderer.setSize(rw, rh, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.uniforms.uResolution.value.set(rw, rh);
  }

  render(elapsed) {
    this.uniforms.uTime.value = elapsed;
    this.renderer.render(this.scene, this.camera);
  }
}
