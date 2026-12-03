// Moteur : rendu WebGL (Three.js), scène, caméra, boucle de jeu à pas de
// simulation fixe, registre d'assets, textures, matériaux, audio.

import * as THREE from 'three';
import { AssetRegistry } from '../assets/AssetRegistry.js';
import { TextureLibrary } from '../assets/TextureLibrary.js';
import { MaterialLibrary } from '../world/Materials.js';
import { AudioSystem } from '../audio/AudioSystem.js';
import { CameraSystem } from '../camera/CameraSystem.js';
// enregistrement des modèles provisoires (effets de bord voulus)
import '../trains/ProceduralRollingStock.js';
import '../infra/InfraPlaceholders.js';
import '../env/EnvPlaceholders.js';

export class Engine {
  constructor(container, settings) {
    this.container = container;
    this.settings = settings;
    const g = settings.graphics;
    this.renderer = new THREE.WebGLRenderer({ antialias: g.antialias, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio) * g.resolution);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.camera = new THREE.PerspectiveCamera(55, container.clientWidth / container.clientHeight, 0.3, g.drawDistance * 2.5);
    this.camera.position.set(0, 200, 300);
    this.textures = new TextureLibrary({ quality: g.textures, anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
    this.materials = new MaterialLibrary(this.textures);
    this.registry = new AssetRegistry({ renderer: this.renderer, textures: this.textures });
    this.registry.context.materials = this.materials;
    this.registry.context.textures = this.textures;
    this.audio = new AudioSystem();
    this.audio.setVolume(settings.audio.volume);
    this.audio.announcements = settings.audio.announcements;
    this.clock = new THREE.Clock();
    this.simSpeed = 1;
    this.paused = false;
    this.suspended = false;
    this.world = null;
    this.cameraSystem = null;
    this.frameListeners = new Set();
    this.stats = { fps: 0, frames: 0, acc: 0, drawCalls: 0, triangles: 0 };
    window.addEventListener('resize', () => this.resize());
    this._loop = this._loop.bind(this);
  }

  async init() {
    await this.registry.init();
    // chargement des modèles réels du manifeste en arrière-plan (attendu avant un niveau)
    this.modelsReady = this.registry.preload();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applyGraphics(g) {
    this.settings.graphics = g;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio) * g.resolution);
    this.camera.far = g.drawDistance * 2.5; this.camera.updateProjectionMatrix();
    this.world?.lighting.setQuality(g.shadows);
    this.resize();
  }

  setWorld(world) {
    this.world = world;
    this.cameraSystem?.dispose();
    this.cameraSystem = new CameraSystem(this.camera, this.renderer.domElement, { heightAt: (x, z) => world.terrain.heightAt(x, z), colliders: world.colliders });
    if (world.isArcade) {
      // vue plongeante façon maquette : orbite limitée, déplacement au doigt
      const c = this.cameraSystem.controls;
      const v = world.def.view;
      // écran en portrait (téléphone) : la ligne principale est orientée verticalement
      const portrait = this.container.clientHeight > this.container.clientWidth * 1.1;
      const tg = portrait && v.portraitTarget ? v.portraitTarget : v.target;
      const off = portrait && v.portraitOffset ? v.portraitOffset : v.offset;
      c.target.set(tg[0], world.def.railHeight + tg[1], tg[2]);
      this.camera.position.copy(c.target).add(new THREE.Vector3(...off));
      c.minPolarAngle = 0.35; c.maxPolarAngle = 1.05;
      c.minDistance = 50; c.maxDistance = v.maxDistance ?? 420;
      c.screenSpacePanning = false;
      c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
      c.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
      this.camera.fov = 40; this.camera.updateProjectionMatrix();
      return;
    }
    this.camera.fov = 55; this.camera.updateProjectionMatrix();
    const tv = world.trainVisuals[0];
    this.cameraSystem.target = tv;
    world.trainVisuals.forEach((v) => v.update({}));
    const v = world.def.startView;
    if (v) {
      const eye = world._at(v.s, v.lateral), look = world._at(v.lookAt, 0);
      look.y = world._frameAt(v.lookAt).position[1] + 2;
      eye.y = Math.max(world.terrain.heightAt(eye.x, eye.z) + 3, look.y + v.height);
      this.cameraSystem.controls.target.copy(look);
      this.camera.position.copy(eye);
    } else {
      const c = this.cameraSystem._trainCenter();
      this.cameraSystem.controls.target.copy(c);
      this.camera.position.copy(c).add(new THREE.Vector3(-70, 45, 90));
    }
  }

  cameraDistanceTo(p) { return this.camera.position.distanceTo(p); }

  start() { this.clock.start(); this.renderer.setAnimationLoop(this._loop); }
  stop() { this.renderer.setAnimationLoop(null); }

  _loop() {
    const dt = Math.min(0.1, this.clock.getDelta());
    // pendant la construction d'un niveau, aucun rendu (le chargement reste fluide)
    if (this.suspended) return;
    const w = this.world;
    let simDt = 0;
    if (w && !this.paused) {
      simDt = dt * this.simSpeed;
      let remaining = simDt;
      while (remaining > 1e-6) { const h = Math.min(0.1, remaining); w.simulate(h); remaining -= h; }
    }
    if (w) {
      // ordre : visuels des trains (positions à jour) -> matrices -> caméra
      w.update(dt, simDt, this.camera);
      this.scene.updateMatrixWorld();
      const target = this.cameraSystem?.target;
      const inTunnel = target ? w._inTunnel(target.train) : false;
      this.cameraSystem?.update(dt, { inTunnel });
      this.audio.updateListener(this.camera);
    }
    this.renderer.render(this.scene, this.camera);
    const s = this.stats;
    s.frames++; s.acc += dt;
    if (s.acc >= 0.5) {
      s.fps = Math.round(s.frames / s.acc); s.frames = 0; s.acc = 0;
      s.drawCalls = this.renderer.info.render.calls; s.triangles = this.renderer.info.render.triangles;
    }
    this.frameListeners.forEach((fn) => fn(dt, simDt));
  }
}
