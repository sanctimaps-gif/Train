// Ciel dynamique : diffusion atmosphérique (modèle de Preetham), étoiles,
// lune, couche nuageuse procédurale animée, brouillard de profondeur et
// carte d'environnement (éclairage indirect) régénérée quand le ciel change.

import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

const CLOUD_VS = /* glsl */`
varying vec3 vWorld;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CLOUD_FS = /* glsl */`
uniform float uTime; uniform float uCover; uniform float uDark; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uAmbient;
uniform vec2 uWind; uniform vec3 uCam; uniform float uFogFar;
varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
void main() {
  vec2 p = vWorld.xz / 2600.0 + uWind * uTime;
  float base = fbm(p);
  float detail = fbm(p * 3.1 + 5.0);
  float d = base * 0.75 + detail * 0.35;
  float c = smoothstep(1.0 - uCover, 1.0 - uCover + 0.32, d);
  if (c < 0.01) discard;
  // éclairage : face éclairée par le soleil, dessous plus sombre (épaisseur)
  float thick = smoothstep(0.0, 1.0, (d - (1.0 - uCover)) * 2.0);
  float sunUp = clamp(uSunDir.y * 3.0 + 0.2, 0.0, 1.0);
  float silver = pow(max(0.0, dot(normalize(vWorld - uCam), uSunDir)), 8.0);
  vec3 lit = mix(uAmbient * 1.2, uSunColor * 1.05 + uAmbient * 0.4, sunUp * (1.0 - thick * 0.55));
  lit += uSunColor * silver * 0.6 * (1.0 - thick);
  lit *= mix(1.0, 0.45, uDark * thick);
  float dist = length(vWorld.xz - uCam.xz);
  float fade = 1.0 - smoothstep(uFogFar * 0.55, uFogFar, dist);
  gl_FragColor = vec4(lit, c * fade * 0.96);
  #include <colorspace_fragment>
}`;

export class SkySystem {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.sky = new Sky();
    this.sky.scale.setScalar(45000);
    this.sky.name = 'sky';
    scene.add(this.sky);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 4; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;

    // étoiles (points réels sur la voûte)
    const n = 2600, pos = new Float32Array(n * 3), mag = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u1 = Math.random(), u2 = Math.random();
      const th = 2 * Math.PI * u1, ph = Math.acos(2 * u2 - 1);
      const r = 30000;
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)); pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      mag[i] = Math.pow(Math.random(), 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float aMag; varying float vM; void main(){ vM=aMag; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize = 1.2 + aMag*2.6; }',
      fragmentShader: 'uniform float uOpacity; varying float vM; void main(){ vec2 c=gl_PointCoord-0.5; float a=smoothstep(0.5,0.0,length(c)); gl_FragColor=vec4(vec3(0.85,0.9,1.0), a*uOpacity*(0.35+0.65*vM)); }',
    });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.name = 'stars';
    scene.add(this.stars);

    // lune
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 16), new THREE.MeshBasicMaterial({ color: 0xdfe6f0, fog: false }));
    this.moon.name = 'moon';
    scene.add(this.moon);

    // nuages
    this.cloudUniforms = {
      uTime: { value: 0 }, uCover: { value: 0.35 }, uDark: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) }, uAmbient: { value: new THREE.Color(0.6, 0.65, 0.75) }, uWind: { value: new THREE.Vector2(0.004, 0.0015) },
      uCam: { value: new THREE.Vector3() }, uFogFar: { value: 30000 },
    };
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(80000, 80000, 1, 1).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.cloudUniforms, vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    }));
    this.clouds.position.y = 2200;
    this.clouds.name = 'clouds';
    this.clouds.renderOrder = -1;
    scene.add(this.clouds);

    scene.fog = new THREE.FogExp2(0xb8c6d4, 0.00012);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this.lastEnvKey = '';
    this.envTimer = 0;
    this.horizonColor = new THREE.Color();
  }

  /**
   * @param {{sunDir:THREE.Vector3, moonDir:THREE.Vector3, cover:number, fogDensity:number, time:number, camera:THREE.Camera, sunColor:THREE.Color, ambient:THREE.Color, overcast:number, windDir:THREE.Vector2}} s
   */
  update(dt, s) {
    const u = this.sky.material.uniforms;
    const elev = s.sunDir.y;
    u.sunPosition.value.copy(s.sunDir);
    // ciel couvert : plus de turbidité, moins de rayleigh
    u.turbidity.value = 3 + s.overcast * 12;
    u.rayleigh.value = 1.4 + (1 - Math.min(1, Math.max(0, elev * 3))) * 1.6 - s.overcast * 0.9;
    u.mieCoefficient.value = 0.004 + s.overcast * 0.02;
    this.sky.material.uniforms.up.value.set(0, 1, 0);
    // étoiles et lune visibles la nuit, masquées par la couverture nuageuse
    const night = THREE.MathUtils.smoothstep(-elev, 0.02, 0.2);
    this.starMat.uniforms.uOpacity.value = night * (1 - s.cover);
    this.stars.position.copy(s.camera.position);
    this.moon.position.copy(s.camera.position).addScaledVector(s.moonDir, 20000);
    this.moon.visible = s.moonDir.y > -0.05;
    this.moon.material.color.setScalar(0.35 + 0.65 * night).multiply(new THREE.Color(0.9, 0.93, 1.0));
    // nuages
    const cu = this.cloudUniforms;
    cu.uTime.value += dt;
    cu.uCover.value = s.cover;
    cu.uDark.value = s.overcast;
    cu.uSunDir.value.copy(s.sunDir);
    cu.uSunColor.value.copy(s.sunColor);
    cu.uAmbient.value.copy(s.ambient);
    cu.uCam.value.copy(s.camera.position);
    cu.uWind.value.set(s.windDir.x * 0.006, s.windDir.y * 0.006);
    this.clouds.position.x = s.camera.position.x; this.clouds.position.z = s.camera.position.z;
    // brouillard : couleur de l'horizon
    const day = THREE.MathUtils.smoothstep(elev, -0.1, 0.25);
    const dusk = Math.max(0, 1 - Math.abs(elev - 0.03) * 9);
    const c = this.horizonColor;
    c.setRGB(0.62, 0.72, 0.84).lerp(new THREE.Color(0.72, 0.74, 0.76), s.overcast).multiplyScalar(0.08 + 0.92 * day);
    c.lerp(new THREE.Color(0.95, 0.6, 0.38), dusk * 0.55 * (1 - s.overcast));
    this.scene.fog.color.copy(c);
    this.scene.fog.density = s.fogDensity;
    cu.uFogFar.value = Math.min(40000, 3.0 / Math.max(1e-5, s.fogDensity));
    // la nuit, le ciel de Preetham devient noir : on assombrit via l'exposition (gérée par le moteur)

    // carte d'environnement (IBL) : régénérée si le ciel a changé
    this.envTimer -= dt;
    const key = `${Math.round(elev * 60)}|${Math.round(s.overcast * 10)}`;
    if (key !== this.lastEnvKey && this.envTimer <= 0) {
      this.lastEnvKey = key; this.envTimer = 1.5;
      const eu = this.envSky.material.uniforms;
      for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) eu[k].value = u[k].value;
      eu.sunPosition.value.copy(s.sunDir.y < -0.05 ? new THREE.Vector3(s.moonDir.x, Math.max(0.05, s.moonDir.y), s.moonDir.z) : s.sunDir);
      const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt;
      this.scene.environment = rt.texture;
      this.scene.environmentIntensity = 0.05 + 0.95 * day;
    }
    this.scene.environmentIntensity = (0.04 + 0.7 * day) * (1 - s.overcast * 0.35);
  }
}
