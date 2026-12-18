import { getBlackHoleMetrics } from '../physics/kerrGeodesic.js';
import { computeKerrISCO } from '../scene/BlackHoleObserverView.js';

export const PRESETS = [
  {
    id: 'einstein-ring',
    name: '3D 愛因斯坦聚焦',
    tag: 'a*=0 · 圓環重力透鏡',
    config: {
      mode: 'ring',
      spin: 0,
      ringRadius: 6.8,
      ringCount: 32,
      emitterDist: 22,
      emitterAzimuth: 180,
      emitterElevation: 0,
      colorMode: 'fate',
      progressiveTrail: false
    },
    camera: [16, 13, 24]
  },
  {
    id: 'photon-graze',
    name: '單束擦過光子球',
    tag: 'a*=0 · 繞行一圈逃逸',
    config: {
      mode: 'single',
      spin: 0,
      impactH: 5.203,
      impactV: 0,
      emitterDist: 20,
      emitterAzimuth: 180,
      emitterElevation: 0,
      colorMode: 'fate',
      progressiveTrail: false
    },
    camera: [4, 21, 18]
  },
  {
    id: 'kerr-vortex',
    name: '克爾 3D 渦旋扭曲',
    tag: 'a*=0.96 · 參考系拖曳',
    config: {
      mode: 'ring',
      spin: 0.96,
      ringRadius: 5.8,
      ringCount: 32,
      emitterDist: 22,
      emitterAzimuth: 180,
      emitterElevation: 12,
      colorMode: 'fate',
      progressiveTrail: false
    },
    camera: [17, 15, 22]
  },
  {
    id: 'pro-retro',
    name: '順轉 vs 逆轉對比',
    tag: 'a*=0.95 · 不對稱吞噬',
    config: {
      mode: 'compare',
      spin: 0.95,
      compareImpact: 4.8,
      emitterDist: 22,
      emitterAzimuth: 180,
      emitterElevation: 0,
      colorMode: 'fate',
      progressiveTrail: false
    },
    camera: [6, 22, 20]
  },
  {
    id: 'photon-lotus',
    name: '3D 光子蓮花籠',
    tag: 'a*=0 · 臨界多重繞行',
    config: {
      mode: 'ring',
      spin: 0,
      ringRadius: 5.32,
      ringCount: 36,
      emitterDist: 20,
      emitterAzimuth: 180,
      emitterElevation: 0,
      colorMode: 'gravity',
      progressiveTrail: false
    },
    camera: [14, 12, 19]
  },
  {
    id: 'wavefront-grid',
    name: '立體光牆波前',
    tag: 'a*=0.65 · 49道光陣列',
    config: {
      mode: 'grid',
      spin: 0.65,
      gridSize: 7,
      gridHalfSpan: 8.5,
      emitterDist: 22,
      emitterAzimuth: 180,
      emitterElevation: 0,
      colorMode: 'fate',
      progressiveTrail: false
    },
    camera: [18, 14, 24]
  },
  {
    id: 'sphere-vortex',
    name: '3D 球殼漩渦吸入',
    tag: 'a*=0.96 · 四面八方射入',
    config: {
      mode: 'sphere',
      sphereType: 'shell',
      spin: 0.96,
      sphereAimAngle: 0,
      sphereCount: 56,
      emitterDist: 20,
      colorMode: 'gravity',
      progressiveTrail: false
    },
    camera: [16, 15, 22]
  },
  {
    id: 'sphere-cage',
    name: '3D 球殼光子光籠',
    tag: 'a*=0 · 球面擦過光子球',
    config: {
      mode: 'sphere',
      sphereType: 'shell',
      spin: 0,
      sphereAimAngle: 15.2,
      sphereCount: 52,
      emitterDist: 20,
      colorMode: 'fate',
      progressiveTrail: false
    },
    camera: [16, 12, 23]
  }
];

export const OBSERVER_PRESETS = [
  {
    id: 'interstellar',
    name: '星際效應視角',
    tag: 'a*=0.90 · 傾角 84°',
    spin: 0.9,
    observer: {
      inclinationDeg: 84,
      azimuthDeg: 20,
      distance: 22,
      showDisk: true,
      showDoppler: true,
      showSkyGrid: false,
      showEinstein: false,
      showShadowRef: false
    }
  },
  {
    id: 'm87',
    name: 'EHT M87* 視角',
    tag: 'a*=0.70 · 近極軸 17°',
    spin: 0.7,
    observer: {
      inclinationDeg: 17,
      azimuthDeg: 20,
      distance: 21,
      showDisk: true,
      showDoppler: true,
      showSkyGrid: false,
      showEinstein: false,
      showShadowRef: false
    }
  },
  {
    id: 'kerr-d',
    name: '極端克爾 D 型陰影',
    tag: 'a*=0.99 · 參考圓對照',
    spin: 0.99,
    observer: {
      inclinationDeg: 89,
      azimuthDeg: 20,
      distance: 19,
      showDisk: true,
      showDoppler: true,
      showSkyGrid: false,
      showEinstein: false,
      showShadowRef: true
    }
  },
  {
    id: 'schw-disk',
    name: '史瓦西對稱盤',
    tag: 'a*=0.00 · 傾角 78°',
    spin: 0.0,
    observer: {
      inclinationDeg: 78,
      azimuthDeg: 20,
      distance: 23,
      showDisk: true,
      showDoppler: true,
      showSkyGrid: false,
      showEinstein: false,
      showShadowRef: false
    }
  },
  {
    id: 'einstein-lens',
    name: '愛因斯坦環透鏡',
    tag: 'a*=0.00 · 純星空扭曲',
    spin: 0.0,
    alignEinstein: true,
    observer: {
      inclinationDeg: 85,
      azimuthDeg: 20,
      distance: 22,
      showDisk: false,
      showDoppler: true,
      showSkyGrid: true,
      showEinstein: true,
      showShadowRef: false
    }
  },
  {
    id: 'polar-top',
    name: '極軸俯視 ISCO',
    tag: 'a*=0.95 · 傾角 2°',
    spin: 0.95,
    observer: {
      inclinationDeg: 2,
      azimuthDeg: 0,
      distance: 20,
      showDisk: true,
      showDoppler: true,
      showSkyGrid: false,
      showEinstein: false,
      showShadowRef: false
    }
  }
];

const MODE_SLIDERS = {
  single: [
    { key: 'impactH', label: '水平瞄準偏移 bₕ', min: -14, max: 14, step: 0.02, unit: ' M' },
    { key: 'impactV', label: '垂直高度偏移 bᵥ (3D)', min: -12, max: 12, step: 0.05, unit: ' M' },
    { key: 'emitterElevation', label: '光源立體仰角 θ', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'emitterDist', label: '光源距離 R₀', min: 10, max: 28, step: 0.5, unit: ' M' }
  ],
  ring: [
    { key: 'ringRadius', label: '光環瞄準半徑 b', min: 2.2, max: 14.0, step: 0.02, unit: ' M' },
    { key: 'ringCount', label: '圓環光線數量', min: 12, max: 48, step: 4, unit: ' 道' },
    { key: 'emitterElevation', label: '入射立體仰角 θ', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'emitterDist', label: '光源距離 R₀', min: 12, max: 28, step: 0.5, unit: ' M' }
  ],
  grid: [
    { key: 'gridHalfSpan', label: '光網半寬跨距', min: 4.5, max: 14.0, step: 0.25, unit: ' M' },
    { key: 'gridSize', label: '網格維度 N×N', min: 3, max: 7, step: 2, unit: '×N' },
    { key: 'emitterElevation', label: '入射立體仰角 θ', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'emitterDist', label: '光源距離 R₀', min: 12, max: 28, step: 0.5, unit: ' M' }
  ],
  compare: [
    { key: 'compareImpact', label: '對稱瞄準距離 b', min: 2.6, max: 10.0, step: 0.05, unit: ' M' },
    { key: 'emitterDist', label: '光源距離 R₀', min: 12, max: 28, step: 0.5, unit: ' M' }
  ],
  sphere_shell: [
    { key: 'sphereAimAngle', label: '向心切線偏角 α', min: -28, max: 28, step: 0.2, unit: '°' },
    { key: 'sphereCount', label: '球面光線數量', min: 16, max: 84, step: 4, unit: ' 道' },
    { key: 'emitterDist', label: '球殼半徑 R₀', min: 10, max: 28, step: 0.5, unit: ' M' }
  ],
  sphere_star: [
    { key: 'sphereStarCone', label: '球狀發散半角', min: 15, max: 180, step: 5, unit: '°' },
    { key: 'sphereCount', label: '光線數量', min: 16, max: 84, step: 4, unit: ' 道' },
    { key: 'emitterElevation', label: '恆星立體仰角 θ', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'emitterDist', label: '恆星距離 R₀', min: 10, max: 26, step: 0.5, unit: ' M' }
  ]
};

export class ControlPanel {
  constructor(initialConfig, initialObserver, callbacks) {
    this.config = { ...initialConfig };
    this.observer = { ...initialObserver };
    this.viewMode = 'overlay'; // 'overlay' | 'rays' | 'observer' | 'split'
    this.cb = callbacks;
    this.activePresetId = 'kerr-vortex';
    this.activeObsPresetId = 'interstellar';
    this.speeds = [0.5, 1.0, 1.8, 3.0];
    this.speedIdx = 1;
    this.isPlaying = true;
    this.lastRaySummary = null;

    this._cacheElements();
    this._renderPresets();
    this._renderObserverPresets();
    this._renderModeSliders();
    this._bindEvents();
    this.setViewMode(this.viewMode);
  }

  _cacheElements() {
    this.elPanel = document.getElementById('control-panel');
    this.elPanelHeading = document.getElementById('panel-heading');
    this.elTogglePanel = document.getElementById('btn-toggle-panel');
    this.elHeaderSubtitle = document.getElementById('header-subtitle');
    this.elObserverPaneTag = document.getElementById('observer-pane-tag');

    this.elViewTabs = document.querySelectorAll('.view-tab');
    this.elRaysBlock = document.getElementById('rays-controls-block');
    this.elObserverBlock = document.getElementById('observer-controls-block');

    this.elPresetsGrid = document.getElementById('presets-grid');
    this.elObsPresetsGrid = document.getElementById('obs-presets-grid');
    this.elModeTabs = document.getElementById('mode-tabs');
    this.elColorTabs = document.getElementById('color-tabs');
    this.elSpin = document.getElementById('ctrl-spin');
    this.elSpinVal = document.getElementById('val-spin');
    this.elModeParamsBody = document.getElementById('mode-params-body');
    this.elMetricBadge = document.getElementById('metric-badge');
    this.elBhRadiiPill = document.getElementById('bh-radii-pill');
    this.elTelemetryBody = document.getElementById('telemetry-body');
    this.elColorLegend = document.getElementById('color-legend');

    // Bottom bar groups
    this.elPlaybackGroup = document.getElementById('playback-group');
    this.elBottomDivider = document.getElementById('bottom-divider');
    this.elRaysCameraGroup = document.getElementById('rays-camera-group');
    this.elObserverAngleGroup = document.getElementById('observer-angle-group');

    this.elBtnPlay = document.getElementById('btn-play');
    this.elBtnReplay = document.getElementById('btn-replay');
    this.elBtnSpeed = document.getElementById('btn-speed');
    this.elTimeScrub = document.getElementById('time-scrub');
    this.elTimeLabel = document.getElementById('time-label');

    // Observer sliders & toggles
    this.elObsInc = document.getElementById('ctrl-obs-inc');
    this.elObsIncVal = document.getElementById('val-obs-inc');
    this.elObsAz = document.getElementById('ctrl-obs-az');
    this.elObsAzVal = document.getElementById('val-obs-az');
    this.elObsDist = document.getElementById('ctrl-obs-dist');
    this.elObsDistVal = document.getElementById('val-obs-dist');
    this.elBtnAlignEinstein = document.getElementById('btn-align-einstein');
    this.elQualityTabs = document.getElementById('quality-tabs');
    this.elFpsBadge = document.getElementById('fps-badge');

    this.elObsOccludeWrap = document.getElementById('tog-obs-occlude-wrap');
    this.obsToggles = {
      showDisk: document.getElementById('tog-obs-disk'),
      showDoppler: document.getElementById('tog-obs-doppler'),
      showSkyGrid: document.getElementById('tog-obs-skygrid'),
      showEinstein: document.getElementById('tog-obs-einstein'),
      showShadowRef: document.getElementById('tog-obs-shadowref'),
      occludeRays: document.getElementById('tog-obs-occlude')
    };

    this.toggles = {
      photonSphere: document.getElementById('tog-photonSphere'),
      ergosphere: document.getElementById('tog-ergosphere'),
      grid: document.getElementById('tog-grid'),
      funnel: document.getElementById('tog-funnel'),
      straightRef: document.getElementById('tog-straightRef'),
      progressive: document.getElementById('tog-progressive'),
      accretion: document.getElementById('tog-accretion')
    };
  }

  _renderPresets() {
    this.elPresetsGrid.innerHTML = '';
    for (const preset of PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'preset-btn';
      btn.dataset.preset = preset.id;
      btn.innerHTML = `
        <span class="preset-name">${preset.name}</span>
        <span class="preset-tag">${preset.tag}</span>
      `;
      btn.addEventListener('click', () => {
        this.activePresetId = preset.id;
        Object.assign(this.config, preset.config);
        this._renderModeSliders();
        this.syncUI();
        this.cb.onConfigChange(this.config, { resetTime: true, camera: preset.camera });
      });
      this.elPresetsGrid.appendChild(btn);
    }
  }

  _renderObserverPresets() {
    this.elObsPresetsGrid.innerHTML = '';
    for (const preset of OBSERVER_PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'preset-btn';
      btn.dataset.obsPreset = preset.id;
      btn.innerHTML = `
        <span class="preset-name">${preset.name}</span>
        <span class="preset-tag">${preset.tag}</span>
      `;
      btn.addEventListener('click', () => {
        this.activeObsPresetId = preset.id;
        this.config.spin = preset.spin;
        Object.assign(this.observer, preset.observer);
        this.syncUI();
        this.cb.onObserverPreset(this.config.spin, this.observer, {
          alignEinstein: Boolean(preset.alignEinstein)
        });
      });
      this.elObsPresetsGrid.appendChild(btn);
    }
  }

  _renderModeSliders() {
    this.elModeParamsBody.innerHTML = '';
    this.modeSliderEls = {};

    // In 3D Sphere mode, show sub-selector: 球殼四面射入 vs 恆星球狀發散
    let sliderKey = this.config.mode;
    if (this.config.mode === 'sphere') {
      const sType = this.config.sphereType || 'shell';
      sliderKey = sType === 'star' ? 'sphere_star' : 'sphere_shell';

      const subCtrl = document.createElement('div');
      subCtrl.className = 'segmented-control small';
      subCtrl.innerHTML = `
        <button class="seg-btn ${sType === 'shell' ? 'active' : ''}" data-stype="shell">球殼四面射入</button>
        <button class="seg-btn ${sType === 'star' ? 'active' : ''}" data-stype="star">恆星球狀發散</button>
      `;
      subCtrl.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.sphereType = btn.dataset.stype;
          this.activePresetId = null;
          this._renderModeSliders();
          this.syncUI();
          this.cb.onConfigChange(this.config, { resetTime: true });
        });
      });
      this.elModeParamsBody.appendChild(subCtrl);
    }

    const defs = MODE_SLIDERS[sliderKey] || [];

    for (const def of defs) {
      const val = this.config[def.key];
      const row = document.createElement('div');
      row.className = 'slider-row';

      const header = document.createElement('div');
      header.className = 'slider-header';
      const labelEl = document.createElement('span');
      labelEl.textContent = def.label;
      const valEl = document.createElement('span');
      valEl.className = 'mono-val';
      valEl.textContent = this._formatVal(def, val);
      header.appendChild(labelEl);
      header.appendChild(valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = def.min;
      input.max = def.max;
      input.step = def.step;
      input.value = val;

      input.addEventListener('input', () => {
        const num = parseFloat(input.value);
        this.config[def.key] = num;
        valEl.textContent = this._formatVal(def, num);
        // If emitterDist changes in sphere_shell mode, also refresh b readout on sphereAimAngle
        if (def.key === 'emitterDist' && this.modeSliderEls.sphereAimAngle) {
          const aimItem = this.modeSliderEls.sphereAimAngle;
          aimItem.valEl.textContent = this._formatVal(aimItem.def, this.config.sphereAimAngle);
        }
        this.activePresetId = null;
        this._updatePresetHighlight();
        this.cb.onConfigChange(this.config, { resetTime: false });
      });

      row.appendChild(header);
      row.appendChild(input);
      this.elModeParamsBody.appendChild(row);
      this.modeSliderEls[def.key] = { input, valEl, def };
    }
  }

  _formatVal(def, val) {
    if (def.key === 'gridSize') return `${val}×${val} (${val * val}道)`;
    if (def.key === 'sphereAimAngle') {
      const bEq = (this.config.emitterDist || 20) * Math.abs(Math.sin((val * Math.PI) / 180));
      const sign = val > 0 ? '+' : '';
      return `${sign}${Number(val).toFixed(1)}° (b=${bEq.toFixed(1)}M)`;
    }
    if (def.key === 'sphereStarCone' && Number(val) >= 180) {
      return `180° (全向 4π)`;
    }
    if (def.step >= 1) return `${Math.round(val)}${def.unit}`;
    if (def.step >= 0.1) return `${Number(val).toFixed(1)}${def.unit}`;
    return `${Number(val).toFixed(2)}${def.unit}`;
  }

  _bindEvents() {
    // Top view-mode switcher
    this.elViewTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        this.setViewMode(tab.dataset.view);
        this.cb.onViewModeChange(this.viewMode);
      });
    });

    // Collapse panel
    this.elTogglePanel.addEventListener('click', () => {
      const collapsed = this.elPanel.classList.toggle('collapsed');
      document.body.classList.toggle('panel-collapsed', collapsed);
      this.elTogglePanel.textContent = collapsed ? '展開' : '收合';
      if (this.cb.onPanelToggle) this.cb.onPanelToggle(collapsed);
    });

    // Mode tabs
    this.elModeTabs.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.config.mode = btn.dataset.mode;
        this.activePresetId = null;
        this._renderModeSliders();
        this.syncUI();
        this.cb.onConfigChange(this.config, { resetTime: true });
      });
    });

    // Color mode tabs
    this.elColorTabs.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.config.colorMode = btn.dataset.color;
        this.syncUI();
        this.cb.onConfigChange(this.config, { resetTime: false });
      });
    });

    // Shared Spin slider
    this.elSpin.addEventListener('input', () => {
      this.config.spin = parseFloat(this.elSpin.value);
      this.activePresetId = null;
      this.activeObsPresetId = null;
      this.syncUI();
      this.cb.onConfigChange(this.config, { resetTime: false });
    });

    // Observer angle/distance sliders
    const onObsSlider = () => {
      this.observer.inclinationDeg = parseFloat(this.elObsInc.value);
      this.observer.azimuthDeg = parseFloat(this.elObsAz.value);
      this.observer.distance = parseFloat(this.elObsDist.value);
      this.activeObsPresetId = null;
      this.syncUI();
      this.cb.onObserverCameraChange(this.observer);
    };
    this.elObsInc.addEventListener('input', onObsSlider);
    this.elObsAz.addEventListener('input', onObsSlider);
    this.elObsDist.addEventListener('input', onObsSlider);

    // Observer quick inclination buttons
    document.querySelectorAll('.obs-angle-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.observer.inclinationDeg = parseFloat(btn.dataset.inc);
        this.activeObsPresetId = null;
        this.syncUI();
        this.cb.onObserverCameraChange(this.observer);
      });
    });

    // Observer layer toggles
    for (const [key, el] of Object.entries(this.obsToggles)) {
      el.addEventListener('change', (e) => {
        this.observer[key] = e.target.checked;
        this.activeObsPresetId = null;
        this.syncUI();
        this.cb.onObserverOptionsChange(this.observer, {
          alignEinstein: key === 'showEinstein' && e.target.checked
        });
      });
    }

    this.elBtnAlignEinstein.addEventListener('click', () => {
      this.cb.onAlignEinstein();
    });

    // GPU Quality selector
    if (this.elQualityTabs) {
      this.elQualityTabs.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const q = btn.dataset.quality;
          this.elQualityTabs.querySelectorAll('.seg-btn').forEach((b) => {
            b.classList.toggle('active', b === btn);
          });
          if (this.cb.onQualityChange) this.cb.onQualityChange(q);
        });
      });
    }

    // 3D Ray layer toggles
    this.toggles.photonSphere.addEventListener('change', (e) => {
      this.cb.onLayerToggle('photonSphere', e.target.checked);
    });
    this.toggles.ergosphere.addEventListener('change', (e) => {
      this.cb.onLayerToggle('ergosphere', e.target.checked);
    });
    this.toggles.grid.addEventListener('change', (e) => {
      this.cb.onLayerToggle('grid', e.target.checked);
    });
    this.toggles.funnel.addEventListener('change', (e) => {
      this.cb.onLayerToggle('funnel', e.target.checked);
    });
    this.toggles.accretion.addEventListener('change', (e) => {
      this.cb.onLayerToggle('accretionDisk', e.target.checked);
    });
    this.toggles.straightRef.addEventListener('change', (e) => {
      this.config.showStraightRef = e.target.checked;
      this.cb.onConfigChange(this.config, { resetTime: false });
    });
    this.toggles.progressive.addEventListener('change', (e) => {
      this.config.progressiveTrail = e.target.checked;
      this.cb.onConfigChange(this.config, { resetTime: false });
    });

    // Playback controls
    this.elBtnPlay.addEventListener('click', () => this.togglePlay());
    this.elBtnReplay.addEventListener('click', () => this.cb.onReplay());
    this.elBtnSpeed.addEventListener('click', () => {
      this.speedIdx = (this.speedIdx + 1) % this.speeds.length;
      const spd = this.speeds[this.speedIdx];
      this.elBtnSpeed.textContent = `${spd.toFixed(1)}×`;
      this.cb.onSpeedChange(spd);
    });

    this.elTimeScrub.addEventListener('input', () => {
      const t = parseFloat(this.elTimeScrub.value);
      if (this.isPlaying) this.setPlaying(false);
      this.cb.onScrubTime(t);
    });

    // Camera preset buttons (3D rays)
    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onCameraPreset(btn.dataset.cam);
      });
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        this.cb.onReplay();
      }
    });
  }

  setViewMode(viewMode) {
    this.viewMode = viewMode;
    document.body.dataset.view = viewMode;

    this.elViewTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.view === viewMode);
    });

    const showRays = viewMode === 'overlay' || viewMode === 'rays' || viewMode === 'split';
    const showObs = viewMode === 'overlay' || viewMode === 'observer' || viewMode === 'split';

    this.elRaysBlock.classList.toggle('hidden', !showRays);
    this.elObserverBlock.classList.toggle('hidden', !showObs);
    if (this.elObsOccludeWrap) {
      this.elObsOccludeWrap.classList.toggle('hidden', viewMode !== 'overlay');
    }

    // Bottom bar adapts cleanly per view mode
    this.elPlaybackGroup.classList.toggle('hidden', viewMode === 'observer');
    this.elBottomDivider.classList.toggle('hidden', viewMode === 'observer');
    this.elRaysCameraGroup.classList.toggle('hidden', viewMode === 'observer');
    this.elObserverAngleGroup.classList.toggle('hidden', viewMode !== 'observer');

    if (viewMode === 'overlay') {
      this.elPanelHeading.textContent = '3D 疊加融合參數';
      this.elHeaderSubtitle.textContent = '黑洞真實成像 × 3D 光線軌跡深度融合（左鍵旋轉・滾輪縮放）';
    } else if (viewMode === 'observer') {
      this.elPanelHeading.textContent = '黑洞成像參數控制';
      this.elHeaderSubtitle.textContent = 'GPU 克爾光線追蹤成像（拖曳旋轉角度・滾輪縮放）';
    } else if (viewMode === 'split') {
      this.elPanelHeading.textContent = '雙視角同步參數';
      this.elHeaderSubtitle.textContent = '左：3D 光路徑 ｜ 右：同角度黑洞真實成像（雙向同步）';
    } else {
      this.elPanelHeading.textContent = '模擬參數控制';
      this.elHeaderSubtitle.textContent = '廣義相對論 3D 零測地線即時積分（左鍵旋轉・滾輪縮放）';
    }

    this.syncUI();
    if (viewMode === 'observer') {
      this.updateObserverTelemetry();
    } else if (this.lastRaySummary) {
      this.updateTelemetry(this.lastRaySummary);
    }
  }

  /**
   * Called when user drags the camera directly (either in observer view or 3D split view)
   * so sliders, pane tags, and telemetry stay 100% live!
   */
  syncObserverCameraReadout({ inclinationDeg, azimuthDeg, distance }) {
    this.observer.inclinationDeg = inclinationDeg;
    this.observer.azimuthDeg = azimuthDeg;
    this.observer.distance = distance;

    this.elObsInc.value = Math.round(inclinationDeg);
    this.elObsIncVal.textContent = `${Math.round(inclinationDeg)}°`;
    this.elObsAz.value = Math.round(azimuthDeg);
    this.elObsAzVal.textContent = `${Math.round(azimuthDeg)}°`;
    this.elObsDist.value = distance.toFixed(1);
    this.elObsDistVal.textContent = `${distance.toFixed(1)} M`;

    if (this.elObserverPaneTag) {
      this.elObserverPaneTag.textContent = `同步黑洞真實成像 · 傾角 ${Math.round(inclinationDeg)}° · R=${distance.toFixed(1)}M`;
    }

    if (this.viewMode === 'observer') {
      this.updateObserverTelemetry();
    }
  }

  togglePlay() {
    this.setPlaying(!this.isPlaying);
  }

  setPlaying(playing) {
    this.isPlaying = playing;
    this.elBtnPlay.textContent = playing ? '⏸' : '▶';
    this.cb.onPlayStateChange(playing);
  }

  _updatePresetHighlight() {
    this.elPresetsGrid.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === this.activePresetId);
    });
    this.elObsPresetsGrid.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.obsPreset === this.activeObsPresetId);
    });
  }

  syncUI() {
    this._updatePresetHighlight();

    // Mode & color buttons
    this.elModeTabs.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.config.mode);
    });
    this.elColorTabs.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.color === this.config.colorMode);
    });

    // Spin & badge
    const a = this.config.spin;
    this.elSpin.value = a;
    this.elSpinVal.textContent = a.toFixed(2);
    const m = getBlackHoleMetrics(a);
    const rIsco = computeKerrISCO(a);

    if (a < 0.015) {
      this.elMetricBadge.textContent = '史瓦西 Schwarzschild';
      this.elMetricBadge.className = 'badge badge-schw';
      this.elBhRadiiPill.textContent =
        this.viewMode === 'observer'
          ? `rₛ=2.0M · r_ISCO=6.0M · bᶜ=5.2M`
          : `rₛ=2.0M · rₚₕ=3.0M · bᶜ=5.2M`;
    } else {
      this.elMetricBadge.textContent = `克爾 Kerr 自轉 a* = ${a.toFixed(2)}`;
      this.elMetricBadge.className = 'badge badge-kerr';
      this.elBhRadiiPill.textContent =
        this.viewMode === 'observer'
          ? `r₊=${m.rPlus.toFixed(2)}M · ISCO=${rIsco.toFixed(2)}M`
          : `r₊=${m.rPlus.toFixed(2)}M · 順=${m.rPhPrograde.toFixed(2)}M · 逆=${m.rPhRetrograde.toFixed(2)}M`;
    }

    // Observer controls sync
    this.elObsInc.value = Math.round(this.observer.inclinationDeg);
    this.elObsIncVal.textContent = `${Math.round(this.observer.inclinationDeg)}°`;
    this.elObsAz.value = Math.round(this.observer.azimuthDeg);
    this.elObsAzVal.textContent = `${Math.round(this.observer.azimuthDeg)}°`;
    this.elObsDist.value = this.observer.distance;
    this.elObsDistVal.textContent = `${Number(this.observer.distance).toFixed(1)} M`;

    for (const [key, el] of Object.entries(this.obsToggles)) {
      el.checked = Boolean(this.observer[key]);
    }
    this.elBtnAlignEinstein.classList.toggle('hidden', !this.observer.showEinstein);

    // Progressive toggle sync
    this.toggles.progressive.checked = Boolean(this.config.progressiveTrail);

    // Sync sliders
    if (this.modeSliderEls) {
      for (const [key, item] of Object.entries(this.modeSliderEls)) {
        item.input.value = this.config[key];
        item.valEl.textContent = this._formatVal(item.def, this.config[key]);
      }
    }

    // Legend sync
    if (this.viewMode === 'observer') {
      this.elColorLegend.innerHTML = `
        <span class="legend-item"><i class="dot" style="background:#93c5fd"></i>藍移逼近側 (都卜勒增亮)</span>
        <span class="legend-item"><i class="dot" style="background:#f97316"></i>紅移遠離側</span>
      `;
    } else if (this.config.colorMode === 'gravity') {
      this.elColorLegend.innerHTML = `
        <span class="legend-item"><i class="dot" style="background:#38bdf8"></i>遠離重力井</span>
        <span class="legend-item"><i class="dot" style="background:#f59e0b"></i>光子球附近</span>
        <span class="legend-item"><i class="dot" style="background:#ef4444"></i>貼近事件視界</span>
      `;
    } else if (this.config.mode === 'compare') {
      this.elColorLegend.innerHTML = `
        <span class="legend-item"><i class="dot" style="background:#22d3ee"></i>順轉 (Prograde)</span>
        <span class="legend-item"><i class="dot" style="background:#f97316"></i>逆轉 (Retrograde)</span>
        <span class="legend-item"><i class="dot" style="background:#c084fc"></i>極軸 (Polar)</span>
      `;
    } else {
      this.elColorLegend.innerHTML = `
        <span class="legend-item"><i class="dot dot-escaped"></i>逃逸</span>
        <span class="legend-item"><i class="dot dot-strong"></i>強偏折 / 繞行</span>
        <span class="legend-item"><i class="dot dot-captured"></i>被視界吞噬</span>
      `;
    }

    if (this.viewMode === 'observer') {
      this.updateObserverTelemetry();
    }
  }

  updateTimeDisplay(simTime, maxTime) {
    this.elTimeScrub.max = maxTime.toFixed(1);
    this.elTimeScrub.value = simTime.toFixed(1);
    this.elTimeLabel.textContent = `t = ${simTime.toFixed(1)}M`;
  }

  updateFPS(fps) {
    if (this.elFpsBadge) {
      this.elFpsBadge.textContent = `${Math.round(fps)} FPS`;
    }
  }

  updateObserverTelemetry() {
    const a = this.config.spin;
    const m = getBlackHoleMetrics(a);
    const rIsco = computeKerrISCO(a);
    const inc = this.observer.inclinationDeg;
    const sinInc = Math.sin((inc * Math.PI) / 180);

    // Shadow asymmetry: at equator (sinInc=1), left edge ~ bCritPrograde, right edge ~ bCritRetrograde
    const shiftApprox = (m.bCritRetrograde - m.bCritPrograde) * 0.5 * sinInc;
    const viewDesc =
      inc < 20 || inc > 160
        ? '近極軸俯視（對稱環狀）'
        : inc > 75 && inc < 105
          ? '近赤道側視（強上下彎曲）'
          : '中傾角斜視（立體透鏡）';

    this.elTelemetryBody.className = 'telemetry-grid';
    this.elTelemetryBody.innerHTML = `
      <div class="metric-box">
        <div class="metric-label">觀測傾角 θ / 距離</div>
        <div class="metric-value">${Math.round(inc)}° · ${Number(this.observer.distance).toFixed(1)} M</div>
      </div>
      <div class="metric-box">
        <div class="metric-label">吸積盤內緣 r_ISCO</div>
        <div class="metric-value fate-orbiting">${rIsco.toFixed(2)} M</div>
      </div>
      <div class="metric-box">
        <div class="metric-label">順/逆側陰影半徑</div>
        <div class="metric-value">${m.bCritPrograde.toFixed(2)} / ${m.bCritRetrograde.toFixed(2)} M</div>
      </div>
      <div class="metric-box">
        <div class="metric-label">D 型陰影偏移量</div>
        <div class="metric-value ${shiftApprox > 0.35 ? 'highlight-twist' : ''}">${
          shiftApprox < 0.05 ? '0.00 M (圓形)' : `+${shiftApprox.toFixed(2)} M (D型)`
        }</div>
      </div>
      <div class="metric-box span-2">
        <div class="metric-label">目前視角成像特徵</div>
        <div class="metric-value fate-escaped" style="font-size:12px">${viewDesc}</div>
      </div>
    `;
  }

  updateTelemetry(summary) {
    this.lastRaySummary = summary;
    if (this.viewMode === 'observer') {
      this.updateObserverTelemetry();
      return;
    }

    const mode = this.config.mode;
    const fateLabel = (f) => {
      if (f === 'captured') return { text: '被事件視界吞噬', cls: 'fate-captured' };
      if (f === 'orbiting') return { text: '光子球臨界繞行', cls: 'fate-orbiting' };
      return { text: '偏折逃逸', cls: 'fate-escaped' };
    };

    if (mode === 'single' && summary.primaryRay) {
      const r = summary.primaryRay;
      const f = fateLabel(r.fate);
      const twistHighlight = r.maxOutOfPlane > 0.05 ? 'highlight-twist' : '';
      this.elTelemetryBody.className = 'telemetry-grid';
      this.elTelemetryBody.innerHTML = `
        <div class="metric-box">
          <div class="metric-label">光子命運</div>
          <div class="metric-value ${f.cls}">${f.text}</div>
        </div>
        <div class="metric-box">
          <div class="metric-label">瞄準參數 b</div>
          <div class="metric-value">${r.impactParameter.toFixed(2)} M <span style="font-size:10px;color:#64748b">(${(r.impactParameter / 2).toFixed(2)} rₛ)</span></div>
        </div>
        <div class="metric-box">
          <div class="metric-label">最近距離 rₘᵢₙ</div>
          <div class="metric-value">${r.minRadius.toFixed(2)} M</div>
        </div>
        <div class="metric-box">
          <div class="metric-label">總偏轉角 / 繞圈</div>
          <div class="metric-value">${r.totalTurnDeg.toFixed(1)}° <span style="font-size:10px;color:#94a3b8">(${r.orbits.toFixed(2)}圈)</span></div>
        </div>
        <div class="metric-box span-2">
          <div class="metric-label">3D 參考系拖曳（離原平面偏移）</div>
          <div class="metric-value ${twistHighlight}">${
            r.maxOutOfPlane < 0.005
              ? '0.00 M（純平面軌跡）'
              : `${r.maxOutOfPlane.toFixed(2)} M（3D 空間扭曲！）`
          }</div>
        </div>
      `;
    } else if (mode === 'compare' && summary.compareRays) {
      const { prograde, retrograde, polar } = summary.compareRays;
      const fmt = (ray) => {
        if (!ray) return '-';
        if (ray.fate === 'captured') return `<span style="color:#fb7185">被吞噬</span> (rₘᵢₙ=${ray.minRadius.toFixed(1)}M)`;
        return `<span style="color:#38bdf8">逃逸</span> · 偏轉 ${ray.totalTurnDeg.toFixed(1)}°`;
      };
      this.elTelemetryBody.className = 'telemetry-grid single-col';
      this.elTelemetryBody.innerHTML = `
        <div class="compare-row pro"><span>順轉 Prograde (+b)</span><span class="mono-val">${fmt(prograde)}</span></div>
        <div class="compare-row retro"><span>逆轉 Retrograde (-b)</span><span class="mono-val">${fmt(retrograde)}</span></div>
        <div class="compare-row polar"><span>極軸 Polar (+Y)</span><span class="mono-val">${fmt(polar)} · 扭曲 ${polar ? polar.maxOutOfPlane.toFixed(2) : 0}M</span></div>
      `;
    } else {
      const m = getBlackHoleMetrics(this.config.spin);
      this.elTelemetryBody.className = 'telemetry-grid';
      this.elTelemetryBody.innerHTML = `
        <div class="metric-box">
          <div class="metric-label">總發射光線</div>
          <div class="metric-value">${summary.totalRays} 道</div>
        </div>
        <div class="metric-box">
          <div class="metric-label">逃逸 / 吞噬</div>
          <div class="metric-value"><span style="color:#38bdf8">${summary.escapedCount}</span> / <span style="color:#fb7185">${summary.capturedCount}</span></div>
        </div>
        <div class="metric-box">
          <div class="metric-label">順轉臨界 bᶜ⁺</div>
          <div class="metric-value">${m.bCritPrograde.toFixed(2)} M</div>
        </div>
        <div class="metric-box">
          <div class="metric-label">逆轉臨界 bᶜ⁻</div>
          <div class="metric-value">${m.bCritRetrograde.toFixed(2)} M</div>
        </div>
      `;
    }
  }
}
