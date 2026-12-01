// Visionneuse 3D d'un emplacement d'asset (modèle réel ou provisoire),
// avec éclairage PBR, sol recevant les ombres et animation des pièces
// mobiles (roues, portes, pantographe) pour vérifier un modèle importé.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AnimationRig } from '../assets/AnimationRig.js';
import { inspectModel } from '../assets/AssetLoader.js';

export class AssetViewer {
  constructor(container, registry) {
    this.container = container;
    this.registry = registry;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1d232b);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(20, 30, 15); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 100 });
    sun.shadow.bias = -0.0003;
    this.scene.add(sun);
    this.sun = sun;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.9 }));
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.t = 0;
    this.running = true;
    this.animate = true;
    const loop = () => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      this._resize();
      this.t += 1 / 60;
      if (this.rig && this.animate) {
        this.rig.setWheelAngle(this.t * 3, 0.45);
        const door = (Math.sin(this.t * 0.8) + 1) / 2;
        this.rig.setDoors(THREE.MathUtils.smoothstep(door, 0.2, 0.8));
        this.rig.setPantograph(THREE.MathUtils.smoothstep(Math.sin(this.t * 0.5), -0.5, 0.5));
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  _resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (this._w === w && this._h === h) return;
    this._w = w; this._h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix();
  }

  show(slotId, params = {}) {
    this.holder.clear();
    const { object, source } = this.registry.create(slotId, params);
    this.holder.add(object);
    this.rig = new AnimationRig(object);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(new THREE.Vector3(r * 0.9, r * 0.5, r * 1.1));
    this.camera.near = r / 200; this.camera.far = r * 30; this.camera.updateProjectionMatrix();
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: r * 6 });
    this.sun.position.copy(c).add(new THREE.Vector3(r, r * 1.5, r * 0.8));
    this.sun.target.position.copy(c);
    this.sun.shadow.camera.updateProjectionMatrix();
    return { source, info: inspectModel(object), rig: this.rig.summary(), size };
  }

  dispose() { this.running = false; this.controls.dispose(); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
