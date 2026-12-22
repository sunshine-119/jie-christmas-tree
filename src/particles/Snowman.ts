import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Points, PointsMaterial, Vector3 } from 'three';
import { clamp01, easeOutCubic, TAU } from '../core/math';
import type { QualityPreset, SceneModule } from '../core/types';
import { BURST_TIMELINE, BURST_TOTAL, burstLocal, burstPhase } from './burstTimeline';

type PointFactory = (out: [number, number, number], rng: () => number) => void;

interface SnowCloud {
  geometry: BufferGeometry;
  target: Float32Array;
  scatter: Float32Array;
  order: Float32Array;
  /** 构建起点（粒子所属父节点局部坐标下的雪人中心） */
  origin: [number, number, number];
}

const SNOW = new Color(0x9fc9e8);
const SHADOW = new Color(0x4f86b8);
const HAT_RED = new Color(0xc6283d);
const HAT_WHITE = new Color(0xe8f2f8);
const SCARF = new Color(0x1f8f63);
const NOSE = new Color(0xf08a35);
const COAL = new Color(0x101b30);

const SNOWMAN_CENTER: [number, number, number] = [0, 1.45, 0];
/** 构建排序用的最大半径：离中心越远的粒子越晚被点亮 */
const BUILD_RADIUS = 2.1;

/** 树右侧的粒子雪人：帽 / 围巾 / 鼻子 / 胳膊齐全，右臂持续摆动。 */
export class Snowman implements SceneModule {
  readonly object3D = new Group();

  private readonly clouds: SnowCloud[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: PointsMaterial[] = [];
  private readonly waveArm: Group;
  private readonly dotTexture: CanvasTexture;
  private readonly tier: QualityPreset['tier'];
  private readonly burstDirection = new Vector3();
  private build = 0;
  private buildTarget = 0;
  private morph = 0;
  private morphTarget = 0;
  private burstTime = -1;

  constructor(quality: QualityPreset) {
    this.tier = quality.tier;
    this.dotTexture = createDotTexture();
    this.object3D.position.set(5.2, 0.6, 0.6);
    this.object3D.scale.setScalar(1.25);

    // 身体与头
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.78), SNOW, 1300, [0, 0.82, 0]);
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.52), SNOW, 900, [0, 1.82, 0]);
    // 身体阴影层，让球体有体积感
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.74, 0.62), SHADOW, 620, [-0.08, 0.78, -0.12]);
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.48, 0.68), SHADOW, 300, [-0.06, 1.8, -0.1]);

    // 圣诞帽：帽檐 + 短锥 + 绒球，紧跟头顶
    this.addCloud((out, rng) => disc(out, rng, 0.5, 0.06), HAT_WHITE, 300, [0, 2.26, 0]);
    this.addCloud((out, rng) => coneVolume(out, rng, 0.42, 0.52), HAT_RED, 1600, [-0.02, 2.34, 0]);
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.12), HAT_WHITE, 160, [-0.02, 2.92, 0]);

    // 围巾：环形 + 垂下的尾边
    this.addCloud((out, rng) => disc(out, rng, 0.54, 0.17), SCARF, 420, [0, 1.42, 0]);
    this.addCloud(
      (out, rng) => {
        out[0] = 0.42 + (rng() - 0.5) * 0.16;
        out[1] = 1.36 - rng() * 0.62;
        out[2] = 0.24 + (rng() - 0.5) * 0.12;
      },
      SCARF,
      160,
      [0, 0, 0],
    );

    // 眼睛、纽扣、鼻子
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.055), COAL, 90, [-0.17, 1.94, 0.47]);
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.055), COAL, 90, [0.17, 1.94, 0.47]);
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.055), COAL, 90, [0, 1.15, 0.76]);
    this.addCloud((out, rng) => sphereSurface(out, rng, 0.055), COAL, 90, [0, 0.82, 0.77]);
    this.addCloud(
      (out, rng) => coneVolume(out, rng, 0.1, 0.34),
      NOSE,
      180,
      [0, 1.78, 0.44],
      this.object3D,
      (p) => {
        // 圆锥默认沿 +Y，转成朝镜头前方（+Z），鼻尖不再朝上
        const y = p[1];
        p[1] = p[2];
        p[2] = y;
      },
    );

    // 胳膊：从肩膀出发；左臂静态、右臂单独摆动
    const leftArm = new Group();
    leftArm.position.set(-0.5, 1.3, 0);
    this.addArm(-1, leftArm);
    this.object3D.add(leftArm);

    this.waveArm = new Group();
    this.waveArm.position.set(0.5, 1.3, 0);
    this.addArm(1, this.waveArm);
    this.object3D.add(this.waveArm);
  }

  private addCloud(
    factory: PointFactory,
    color: Color,
    count: number,
    offset: [number, number, number],
    parent: Group = this.object3D,
    transform?: (point: [number, number, number]) => void,
    orderOffset: [number, number, number] = [0, 0, 0],
  ): void {
    const factor = { low: 0.75, medium: 0.9, high: 1 }[this.qualityTier()] ?? 1;
    const total = Math.max(40, Math.floor(count * factor));
    const positions = new Float32Array(total * 3);
    const target = new Float32Array(total * 3);
    const scatter = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const order = new Float32Array(total);
    // 手臂挂在独立的 Group 上，中心点要换算到它的局部坐标
    const origin: [number, number, number] = [
      SNOWMAN_CENTER[0] - orderOffset[0],
      SNOWMAN_CENTER[1] - orderOffset[1],
      SNOWMAN_CENTER[2] - orderOffset[2],
    ];
    const rng = seededRandom(count);
    const point: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < total; i++) {
      factory(point, rng);
      if (transform) transform(point);
      target[i * 3] = point[0] + offset[0];
      target[i * 3 + 1] = point[1] + offset[1];
      target[i * 3 + 2] = point[2] + offset[2];
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
      // 开场从胸口向四周铺开：离中心越近越先点亮，并保留少量抖动避免同心圆痕迹
      const dx = target[i * 3] + orderOffset[0] - SNOWMAN_CENTER[0];
      const dy = target[i * 3 + 1] + orderOffset[1] - SNOWMAN_CENTER[1];
      const dz = target[i * 3 + 2] + orderOffset[2] - SNOWMAN_CENTER[2];
      order[i] = clamp01((Math.hypot(dx, dy, dz) / BUILD_RADIUS) * 0.82 + (rng() - 0.5) * 0.16);
      const sx = rng() * 2 - 1;
      const sy = rng() * 2 - 1;
      const sz = rng() * 2 - 1;
      const len = Math.hypot(sx, sy, sz) || 1;
      const radius = 3.2 + rng() * 3.6;
      scatter[i * 3] = (sx / len) * radius;
      scatter[i * 3 + 1] = (sy / len) * radius * 0.65;
      scatter[i * 3 + 2] = (sz / len) * radius;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const material = new PointsMaterial({
      size: 0.085,
      sizeAttenuation: true,
      vertexColors: true,
      map: this.dotTexture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    parent.add(points);
    this.clouds.push({ geometry, target, scatter, order, origin });
    this.geometries.push(geometry);
    this.materials.push(material);
  }

  private qualityTier(): QualityPreset['tier'] {
    // 构造阶段只拿一次档位；模块本身不随画质热切换重建
    return this.tier;
  }

  private addArm(side: number, parent: Group = this.object3D): void {
    this.addCloud(
      (out, rng) => {
        const t = rng();
        out[0] = side * t * 0.92;
        out[1] = t * 0.26 + Math.sin(t * Math.PI) * 0.11 + (rng() - 0.5) * 0.05;
        out[2] = (rng() - 0.5) * 0.07;
      },
      SHADOW,
      260,
      [0, 0, 0],
      parent,
      undefined,
      [side * 0.5, 1.3, 0],
    );
    this.addCloud(
      (out, rng) => sphereSurface(out, rng, 0.1),
      SNOW,
      120,
      [side * 0.92, 0.26, 0],
      parent,
      undefined,
      [side * 0.5, 1.3, 0],
    );
  }

  setReveal(value: number): void {
    this.buildTarget = clamp01(value);
  }

  /** 张开散成星河 / 握拳聚合时，雪人同步散开或重组。 */
  setMorph(value: number): void {
    this.morphTarget = clamp01(value);
  }

  burst(direction: Vector3): void {
    this.burstDirection.copy(direction).normalize();
    this.burstTime = 0;
  }

  update(dt: number, elapsed: number): void {
    this.build = this.buildTarget;
    // 树体传入的 morph 已经平滑过，雪人不再二次阻尼，保持完全同步
    this.morph = this.morphTarget;
    if (this.burstTime >= 0) {
      this.burstTime += Math.max(0, dt);
      if (this.burstTime >= BURST_TOTAL) this.burstTime = -1;
    }
    const phase = burstPhase(this.burstTime);
    const local = phase === 'idle' ? 0 : burstLocal(this.burstTime);
    const [cx, cy, cz] = SNOWMAN_CENTER;

    for (const cloud of this.clouds) {
      const positions = cloud.geometry.getAttribute('position') as Float32BufferAttribute;
      for (let i = 0; i < cloud.order.length; i++) {
        // 与树体 shader 相同的「彗星扫过」节奏：0.1 的短窗口内完成点亮
        const built = easeOutCubic(clamp01((this.build - cloud.order[i]) / 0.1));
        // 从雪人中心向外延伸，而不是从地面整体缩放出现
        const bx = cloud.origin[0] + (cloud.target[i * 3] - cloud.origin[0]) * built;
        const by = cloud.origin[1] + (cloud.target[i * 3 + 1] - cloud.origin[1]) * built;
        const bz = cloud.origin[2] + (cloud.target[i * 3 + 2] - cloud.origin[2]) * built;

        let px = bx;
        let py = by;
        let pz = bz;
        if (phase !== 'idle') {
          const scatterX = cloud.scatter[i * 3];
          const scatterY = cloud.scatter[i * 3 + 1];
          const scatterZ = cloud.scatter[i * 3 + 2];
          const scatterLen = Math.hypot(scatterX, scatterY, scatterZ) || 1;
          const distance = scatterLen;
          const dx = this.burstDirection.x * 0.7 + (scatterX / scatterLen) * 0.7;
          const dy = this.burstDirection.y * 0.7 + (scatterY / scatterLen) * 0.7;
          const dz = this.burstDirection.z * 0.7 + (scatterZ / scatterLen) * 0.7;
          const dirLen = Math.hypot(dx, dy, dz) || 1;
          const sx = cx + (dx / dirLen) * distance;
          const sy = cy + (dy / dirLen) * distance;
          const sz = cz + (dz / dirLen) * distance;

          if (phase === 'charge') {
            // 与树体一致：easeIn 的立方，收拢集中在最后
            const e = local * local * local;
            const pull = e * e * e;
            px = bx + (cx - bx) * pull;
            py = by + (cy - by) * pull;
            pz = bz + (cz - bz) * pull;
          } else if (phase === 'hold') {
            px = cx;
            py = cy;
            pz = cz;
          } else if (phase === 'flight') {
            // 与树体一致：先快后慢的指数扩散
            const tau = local * BURST_TIMELINE.flight;
            const e = 1 - Math.exp(-1.4 * tau);
            px = cx + (sx - cx) * e;
            py = cy + (sy - cy) * e;
            pz = cz + (sz - cz) * e;
          } else {
            // 与树体一致：smoothstep 重聚
            const e = local * local * (3 - 2 * local);
            px = sx + (bx - sx) * e;
            py = sy + (by - sy) * e;
            pz = sz + (bz - sz) * e;
          }
        }
        if (this.morph > 0.001) {
          // 星河形态：雪人粒子沿各自方向散开，与树体一起退场 / 回归
          const push = this.morph * 0.55;
          px += cloud.scatter[i * 3] * push;
          py += cloud.scatter[i * 3 + 1] * push * 0.6;
          pz += cloud.scatter[i * 3 + 2] * push;
        }
        positions.setXYZ(i, px, py, pz);
      }
      positions.needsUpdate = true;
    }
    const opacity = 0.92 * (1 - this.morph * 0.75);
    for (const material of this.materials) material.opacity = opacity;

    const armBurst = phase === 'idle' ? 0 : Math.sin(Math.PI * local) * this.burstDirection.x * 0.5;
    this.waveArm.rotation.z = -0.25 + Math.sin(elapsed * 2.1) * 0.38 + armBurst;
  }

  dispose(): void {
    this.dotTexture.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
  }
}

function createDotTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.45, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sphereSurface(out: [number, number, number], rng: () => number, radius: number, inner = 1): void {
  const u = rng();
  const v = rng();
  const theta = Math.acos(2 * v - 1);
  const phi = TAU * u;
  const r = radius * (inner === 1 ? 1 : inner + (1 - inner) * rng());
  out[0] = r * Math.sin(theta) * Math.cos(phi);
  out[1] = r * Math.cos(theta);
  out[2] = r * Math.sin(theta) * Math.sin(phi);
}

function disc(out: [number, number, number], rng: () => number, radius: number, thickness = 0.04): void {
  const angle = TAU * rng();
  const r = radius * Math.sqrt(rng());
  out[0] = Math.cos(angle) * r;
  out[1] = (rng() - 0.5) * thickness;
  out[2] = Math.sin(angle) * r;
}

function coneVolume(out: [number, number, number], rng: () => number, radius: number, height: number): void {
  const angle = TAU * rng();
  const t = Math.cbrt(rng());
  const r = radius * (1 - t) * Math.sqrt(rng());
  out[0] = Math.cos(angle) * r;
  out[1] = t * height;
  out[2] = Math.sin(angle) * r;
}
