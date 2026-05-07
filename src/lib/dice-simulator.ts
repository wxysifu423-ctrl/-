import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  type DieTypeKey,
  type DieMeshData,
  DIE_CONFIGS,
  createDieMesh,
  createDieBody,
  detectDieResult,
  createTableTexture,
} from './dice-core';

// ====== Constants ======
const TABLE_WIDTH = 12;
const TABLE_DEPTH = 12;
const WALL_HEIGHT = 1.8;
const WALL_THICKNESS = 0.6;
const ROLL_HEIGHT = 10;
const SETTLE_VELOCITY = 0.1;
const SETTLE_ANGULAR_VELOCITY = 0.12;
const MIN_ROLL_TIME = 800;
const MAX_ROLL_TIME = 6000;
const PHYSICS_STEP = 1 / 60;

// ====== Simulator ======
export class DiceSimulator {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private world: CANNON.World;

  private diceMeshes: THREE.Mesh[] = [];
  private diceBodies: CANNON.Body[] = [];
  private diceData: DieMeshData[] = [];

  private dieType: DieTypeKey = 'd6';
  private diceCount = 2;
  private isRolling = false;
  private rollStartTime = 0;
  private results: number[] = [];

  private animationId = 0;
  private lastTime = 0;
  private accumulator = 0;

  private onRollStartCallback: (() => void) | null = null;
  private onRollCompleteCallback: ((results: number[]) => void) | null = null;
  private readonly canvas: HTMLCanvasElement;
  private readonly onResize: () => void;
  private readonly resizeObserver: ResizeObserver | null = null;

  private dicePhysicsMaterial: CANNON.Material;
  private groundPhysicsMaterial: CANNON.Material;
  private wallPhysicsMaterial: CANNON.Material;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const { width, height } = this.getCanvasSize();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f1923');
    this.scene.fog = new THREE.FogExp2('#0f1923', 0.025);

    const aspect = width / height;
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    this.camera.position.set(0, 18, 5);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -12, 0) });
    this.world.broadphase = new CANNON.NaiveBroadphase();
    (this.world.solver as unknown as { iterations: number }).iterations = 12;

    this.dicePhysicsMaterial = new CANNON.Material('dice');
    this.groundPhysicsMaterial = new CANNON.Material('ground');
    this.wallPhysicsMaterial = new CANNON.Material('wall');

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.dicePhysicsMaterial, this.groundPhysicsMaterial, {
        friction: 0.6, restitution: 0.18,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.dicePhysicsMaterial, this.wallPhysicsMaterial, {
        friction: 0.3, restitution: 0.5,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.dicePhysicsMaterial, this.dicePhysicsMaterial, {
        friction: 0.3, restitution: 0.35,
      })
    );

    this.createLighting();
    this.createGround();
    this.createWalls();
    this.createDice();

    this.onResize = (): void => {
      const next = this.getCanvasSize();
      this.camera.aspect = next.width / next.height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(next.width, next.height);
    };
    window.addEventListener('resize', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.canvas);
    }
    requestAnimationFrame(this.onResize);

    this.lastTime = performance.now();
    this.animate(this.lastTime);
  }

  private getCanvasSize(): { width: number; height: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      width: Math.max(320, Math.floor(rect.width || this.canvas.clientWidth || window.innerWidth)),
      height: Math.max(240, Math.floor(rect.height || this.canvas.clientHeight || window.innerHeight)),
    };
  }

  private createLighting(): void {
    this.scene.add(new THREE.AmbientLight('#c8d8e8', 0.6));

    // Main directional light with tight orthographic shadow camera
    const dirLight = new THREE.DirectionalLight('#fff5e6', 1.3);
    dirLight.position.set(3, 16, 4);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 4096;
    dirLight.shadow.mapSize.height = 4096;
    // Use orthographic shadow camera tightly fitted to the table
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 30;
    dirLight.shadow.camera.left = -8;
    dirLight.shadow.camera.right = 8;
    dirLight.shadow.camera.top = 8;
    dirLight.shadow.camera.bottom = -8;
    dirLight.shadow.bias = -0.0001;
    dirLight.shadow.normalBias = 0.02;
    dirLight.shadow.radius = 3;
    this.scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight('#a8c4e0', 0.3);
    fillLight.position.set(-4, 10, -4);
    this.scene.add(fillLight);

    const pointLight = new THREE.PointLight('#ffcc88', 0.35, 25);
    pointLight.position.set(0, 6, 0);
    this.scene.add(pointLight);
  }

  private createGround(): void {
    const tableTex = createTableTexture();
    const groundGeo = new THREE.PlaneGeometry(TABLE_WIDTH, TABLE_DEPTH);
    const groundMat = new THREE.MeshStandardMaterial({
      map: tableTex, roughness: 0.95, metalness: 0.0,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = 0.001; // slight offset to avoid z-fighting with base
    groundMesh.receiveShadow = true;
    this.scene.add(groundMesh);

    const groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane(),
      material: this.groundPhysicsMaterial,
    });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(groundBody);

    const baseGeo = new THREE.BoxGeometry(
      TABLE_WIDTH + WALL_THICKNESS * 2, 0.6, TABLE_DEPTH + WALL_THICKNESS * 2
    );
    const baseMat = new THREE.MeshStandardMaterial({ color: '#3a1f0d', roughness: 0.7, metalness: 0.1 });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.3;
    baseMesh.receiveShadow = true;
    baseMesh.castShadow = true;
    this.scene.add(baseMesh);
  }

  private createWalls(): void {
    const halfW = TABLE_WIDTH / 2;
    const halfD = TABLE_DEPTH / 2;
    const wallH = WALL_HEIGHT;
    const wallT = WALL_THICKNESS;

    const wallConfigs: { pos: [number, number, number]; size: [number, number, number] }[] = [
      { pos: [0, wallH / 2, -(halfD + wallT / 2)], size: [TABLE_WIDTH + wallT * 2, wallH, wallT] },
      { pos: [0, wallH / 2, halfD + wallT / 2], size: [TABLE_WIDTH + wallT * 2, wallH, wallT] },
      { pos: [-(halfW + wallT / 2), wallH / 2, 0], size: [wallT, wallH, TABLE_DEPTH] },
      { pos: [halfW + wallT / 2, wallH / 2, 0], size: [wallT, wallH, TABLE_DEPTH] },
    ];

    const wallVisualMat = new THREE.MeshStandardMaterial({ color: '#4a2810', roughness: 0.65, metalness: 0.08 });

    for (const config of wallConfigs) {
      const geo = new THREE.BoxGeometry(...config.size);
      const mesh = new THREE.Mesh(geo, wallVisualMat);
      mesh.position.set(...config.pos);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const body = new CANNON.Body({
        type: CANNON.Body.STATIC,
        shape: new CANNON.Box(new CANNON.Vec3(config.size[0] / 2, config.size[1] / 2, config.size[2] / 2)),
        material: this.wallPhysicsMaterial,
      });
      body.position.set(...config.pos);
      this.world.addBody(body);
    }

    const railMat = new THREE.MeshStandardMaterial({ color: '#5c3520', roughness: 0.5, metalness: 0.15 });
    const railConfigs: { pos: [number, number, number]; size: [number, number, number] }[] = [
      { pos: [0, wallH + 0.05, -halfD], size: [TABLE_WIDTH + wallT + 0.4, 0.1, wallT + 0.4] },
      { pos: [0, wallH + 0.05, halfD], size: [TABLE_WIDTH + wallT + 0.4, 0.1, wallT + 0.4] },
      { pos: [-halfW, wallH + 0.05, 0], size: [wallT + 0.4, 0.1, TABLE_DEPTH] },
      { pos: [halfW, wallH + 0.05, 0], size: [wallT + 0.4, 0.1, TABLE_DEPTH] },
    ];
    for (const config of railConfigs) {
      const geo = new THREE.BoxGeometry(...config.size);
      const mesh = new THREE.Mesh(geo, railMat);
      mesh.position.set(...config.pos);
      mesh.castShadow = true;
      this.scene.add(mesh);
    }

    const postGeo = new THREE.CylinderGeometry(0.35, 0.4, wallH + 0.3, 8);
    const postMat = new THREE.MeshStandardMaterial({ color: '#5c3520', roughness: 0.4, metalness: 0.2 });
    const corners: [number, number][] = [
      [-halfW - wallT / 2, -halfD - wallT / 2],
      [-halfW - wallT / 2, halfD + wallT / 2],
      [halfW + wallT / 2, -halfD - wallT / 2],
      [halfW + wallT / 2, halfD + wallT / 2],
    ];
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(cx, (wallH + 0.3) / 2, cz);
      post.castShadow = true;
      this.scene.add(post);
    }
  }

  private createDice(): void {
    // Remove existing
    for (const mesh of this.diceMeshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => {
          const mat = m as THREE.MeshStandardMaterial;
          if (mat.map) mat.map.dispose();
          mat.dispose();
        });
      }
    }
    for (const body of this.diceBodies) {
      this.world.removeBody(body);
    }
    this.diceMeshes = [];
    this.diceBodies = [];
    this.diceData = [];

    const config = DIE_CONFIGS[this.dieType];

    for (let i = 0; i < this.diceCount; i++) {
      const dieData = createDieMesh(config);
      const mesh = dieData.mesh;

      const angle = (i / this.diceCount) * Math.PI * 2;
      const radius = this.diceCount > 1 ? 1.8 : 0;
      mesh.position.set(Math.cos(angle) * radius, 0.6, Math.sin(angle) * radius);

      this.scene.add(mesh);
      this.diceMeshes.push(mesh);
      this.diceData.push(dieData);

      const body = createDieBody(
        this.dieType,
        new CANNON.Vec3(mesh.position.x, mesh.position.y, mesh.position.z),
        this.dicePhysicsMaterial
      );
      this.world.addBody(body);
      this.diceBodies.push(body);
    }
  }

  roll(): void {
    if (this.isRolling) return;

    this.isRolling = true;
    this.rollStartTime = performance.now();
    this.results = [];

    if (this.onRollStartCallback) this.onRollStartCallback();

    const halfW = TABLE_WIDTH / 2 - 2;
    const halfD = TABLE_DEPTH / 2 - 2;

    for (let i = 0; i < this.diceBodies.length; i++) {
      const body = this.diceBodies[i];

      const side = Math.floor(Math.random() * 3);
      let startX: number, startZ: number, velX: number, velZ: number;

      if (side === 0) {
        startX = -(halfW * 0.6 + Math.random() * halfW * 0.3);
        startZ = -halfD * 0.5 + Math.random() * halfD;
        velX = 2 + Math.random() * 3;
        velZ = (Math.random() - 0.5) * 3;
      } else if (side === 1) {
        startX = halfW * 0.6 + Math.random() * halfW * 0.3;
        startZ = -halfD * 0.5 + Math.random() * halfD;
        velX = -(2 + Math.random() * 3);
        velZ = (Math.random() - 0.5) * 3;
      } else {
        startX = -halfW * 0.6 + Math.random() * halfW * 1.2;
        startZ = -(halfD * 0.5 + Math.random() * halfD * 0.4);
        velX = (Math.random() - 0.5) * 3;
        velZ = 2 + Math.random() * 3;
      }

      body.position.set(startX, ROLL_HEIGHT + Math.random() * 2 + i * 1.5, startZ);
      body.quaternion.setFromEuler(
        Math.random() * Math.PI * 4,
        Math.random() * Math.PI * 4,
        Math.random() * Math.PI * 4
      );
      body.velocity.set(velX, -(3 + Math.random() * 4), velZ);
      body.angularVelocity.set(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20
      );
      body.wakeUp();
    }
  }

  private checkSettled(): boolean {
    const elapsed = performance.now() - this.rollStartTime;

    if (elapsed > MAX_ROLL_TIME) {
      for (const body of this.diceBodies) {
        body.velocity.set(0, 0, 0);
        body.angularVelocity.set(0, 0, 0);
        body.sleep();
      }
      return true;
    }

    if (elapsed < MIN_ROLL_TIME) return false;

    for (const body of this.diceBodies) {
      const vLen = body.velocity.length();
      const avLen = body.angularVelocity.length();
      if (vLen > SETTLE_VELOCITY || avLen > SETTLE_ANGULAR_VELOCITY) return false;
      if (body.position.y > 2) return false;
    }

    return true;
  }

  setDieType(type: DieTypeKey): void {
    if (this.isRolling) return;
    this.dieType = type;
    this.createDice();
  }

  setDiceCount(count: number): void {
    if (this.isRolling) return;
    this.diceCount = count;
    this.createDice();
  }

  getDieType(): DieTypeKey {
    return this.dieType;
  }

  getDiceCount(): number {
    return this.diceCount;
  }

  onRollStart(callback: () => void): void {
    this.onRollStartCallback = callback;
  }

  onRollComplete(callback: (results: number[]) => void): void {
    this.onRollCompleteCallback = callback;
  }

  private animate = (time: number): void => {
    this.animationId = requestAnimationFrame(this.animate);

    const dt = Math.min((time - this.lastTime) / 1000, 0.1);
    this.lastTime = time;

    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= PHYSICS_STEP && steps < 5) {
      this.world.step(PHYSICS_STEP);
      this.accumulator -= PHYSICS_STEP;
      steps++;
    }
    if (steps >= 5) this.accumulator = 0;

    for (let i = 0; i < this.diceBodies.length; i++) {
      const body = this.diceBodies[i];
      const mesh = this.diceMeshes[i];
      mesh.position.set(body.position.x, body.position.y, body.position.z);
      mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    }

    if (this.isRolling && this.checkSettled()) {
      this.isRolling = false;
      this.results = this.diceData.map(data => detectDieResult(data));
      if (this.onRollCompleteCallback) this.onRollCompleteCallback(this.results);
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.animationId);
    window.removeEventListener('resize', this.onResize);
    this.resizeObserver?.disconnect();
    this.renderer.dispose();
    for (const mesh of this.diceMeshes) {
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => {
          const mat = m as THREE.MeshStandardMaterial;
          if (mat.map) mat.map.dispose();
          mat.dispose();
        });
      }
    }
  }
}
