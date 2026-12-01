// Lumière directionnelle du soleil (ou de la lune la nuit) avec ombres
// dynamiques : la caméra d'ombre suit la zone observée et est calée sur la
// grille des texels pour éviter le scintillement ; lumière hémisphérique
// pour le ciel/sol ; éclairages artificiels (gares, trains) gérés ailleurs.

import * as THREE from 'three';

export const SHADOW_PRESETS = {
  off: { enabled: false, size: 0, extent: 0 },
  low: { enabled: true, size: 1024, extent: 140 },
  medium: { enabled: true, size: 2048, extent: 220 },
  high: { enabled: true, size: 4096, extent: 300 },
};

export class LightingSystem {
  constructor(scene, renderer, quality = 'medium') {
    this.scene = scene;
    this.renderer = renderer;
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.name = 'sun';
    this.sun.castShadow = true;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbdd3ff, 0x6a6048, 0.5);
    scene.add(this.hemi);
    this.focus = new THREE.Vector3();
    this.sunColor = new THREE.Color();
    this.ambientColor = new THREE.Color();
    this.setQuality(quality);
    this.night = 0;
  }

  setQuality(q) {
    const p = SHADOW_PRESETS[q] ?? SHADOW_PRESETS.medium;
    this.preset = p;
    this.renderer.shadowMap.enabled = p.enabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sun.castShadow = p.enabled;
    if (p.enabled) {
      this.sun.shadow.mapSize.set(p.size, p.size);
      this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
      const cam = this.sun.shadow.camera;
      cam.left = -p.extent; cam.right = p.extent; cam.top = p.extent; cam.bottom = -p.extent;
      cam.near = 10; cam.far = 3000;
      cam.updateProjectionMatrix();
      // biais adaptés à la taille des texels (pas d'ombres flottantes ni d'acné)
      const texel = (2 * p.extent) / p.size;
      this.sun.shadow.bias = -0.00015;
      this.sun.shadow.normalBias = texel * 0.9;
      this.sun.shadow.radius = 2;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * @param {THREE.Vector3} sunDir direction vers le soleil
   * @param {THREE.Vector3} moonDir
   * @param {{overcast:number, fog:number, lightning:number}} weather
   * @param {THREE.Vector3} focus point d'intérêt (centre de la zone ombrée)
   */
  update(sunDir, moonDir, weather, focus) {
    const elev = sunDir.y;
    const day = THREE.MathUtils.smoothstep(elev, -0.06, 0.12);
    const useMoon = elev < -0.04;
    const dir = useMoon ? moonDir : sunDir;
    // couleur : rougeoyante au ras de l'horizon, blanche à midi
    const low = 1 - THREE.MathUtils.smoothstep(elev, 0.0, 0.35);
    this.sunColor.setRGB(1, 0.96 - low * 0.38, 0.9 - low * 0.62);
    let intensity = 2.6 * day * (1 - weather.overcast * 0.78) * (1 - weather.fog * 0.5);
    if (useMoon) {
      const moonUp = THREE.MathUtils.smoothstep(moonDir.y, 0, 0.2);
      this.sunColor.setRGB(0.62, 0.72, 1.0);
      intensity = 0.16 * moonUp * (1 - weather.overcast * 0.85);
    }
    intensity += weather.lightning * 6;
    if (weather.lightning > 0) this.sunColor.lerp(new THREE.Color(0.85, 0.9, 1), weather.lightning);
    this.sun.color.copy(this.sunColor);
    this.sun.intensity = intensity;
    // ombre : centrée sur le point d'intérêt, calée sur la grille de texels
    const ext = this.preset.extent || 200;
    const size = this.preset.size || 1024;
    const texel = (2 * ext) / size;
    const d = new THREE.Vector3(dir.x, Math.max(0.08, dir.y), dir.z).normalize();
    // repère de la lumière pour le calage
    const lightMat = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), d.clone().negate(), new THREE.Vector3(0, 1, 0));
    const inv = lightMat.clone().invert();
    const f = focus.clone().applyMatrix4(inv);
    f.x = Math.round(f.x / texel) * texel; f.y = Math.round(f.y / texel) * texel;
    f.applyMatrix4(lightMat);
    this.sun.target.position.copy(f);
    this.sun.position.copy(f).addScaledVector(d, 1200);
    this.sun.target.updateMatrixWorld();
    // ciel / sol
    const skyDay = new THREE.Color(0xbcd4ff), skyNight = new THREE.Color(0x1a2338);
    this.hemi.color.copy(skyNight).lerp(skyDay, day).lerp(new THREE.Color(0x9aa2ab), weather.overcast * 0.6 * day);
    this.hemi.groundColor.setRGB(0.32, 0.29, 0.22).multiplyScalar(0.15 + 0.85 * day);
    this.hemi.intensity = 0.12 + 0.75 * day + weather.lightning * 2;
    this.ambientColor.copy(this.hemi.color).multiplyScalar(0.6);
    this.night = 1 - THREE.MathUtils.smoothstep(elev, -0.08, 0.06);
    this.day = day;
  }
}
