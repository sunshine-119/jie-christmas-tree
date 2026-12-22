import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { clamp01, damp, easeOutBack } from '../core/math';
import type { QualityPreset, SceneModule } from '../core/types';
import { TREE } from './treeShape';

interface GiftDef {
  angle: number;
  size: number;
  color: number;
  ribbon: number;
}

interface GiftBox {
  group: Group;
  lid: Group;
  lidBaseY: number;
  ribbons: Mesh[];
  glow: Mesh<SphereGeometry, MeshBasicMaterial>;
  size: number;
  baseY: number;
  baseRotation: number;
  order: number;
  openTarget: number;
  open: number;
}

/** 树根周围 5 个礼物盒：点击 / 捏合可打开，内部内容暂留空。 */
const DEFS: readonly GiftDef[] = [
  { angle: 0.35, size: 0.72, color: 0xe8455d, ribbon: 0xffd36b },
  { angle: 1.5, size: 0.6, color: 0x2f8f83, ribbon: 0xf7e3a1 },
  { angle: 2.65, size: 0.68, color: 0x3f6fd8, ribbon: 0xffd36b },
  { angle: 3.85, size: 0.56, color: 0xc4477a, ribbon: 0xf6e07d },
  { angle: 5.1, size: 0.64, color: 0x8c5ad6, ribbon: 0xffd36b },
];

export class Gifts implements SceneModule {
  readonly object3D = new Group();

  private readonly camera: PerspectiveCamera;
  private readonly boxes: GiftBox[] = [];
  private readonly pickables: Mesh[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private revealTarget = 0;
  private presence = 1;
  private presenceTarget = 1;
  private openedIndex: number | null = null;

  constructor(camera: PerspectiveCamera, _quality: QualityPreset) {
    this.camera = camera;
    const radius = TREE.baseRadius * 0.82;

    DEFS.forEach((def, index) => {
      const group = new Group();
      const t = def.size * 0.08;

      const paper = new MeshPhysicalMaterial({
        color: def.color,
        metalness: 0.1,
        roughness: 0.38,
        clearcoat: 0.7,
        clearcoatRoughness: 0.22,
      });
      const lidPaper = new MeshPhysicalMaterial({
        color: def.color,
        metalness: 0.14,
        roughness: 0.3,
        clearcoat: 0.9,
        clearcoatRoughness: 0.16,
      });
      const ribbonMaterial = new MeshPhysicalMaterial({
        color: def.ribbon,
        metalness: 0.62,
        roughness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      });
      const innerMaterial = new MeshStandardMaterial({ color: 0x070b18, roughness: 0.92, metalness: 0.05 });
      const shadowMaterial = new MeshBasicMaterial({
        color: 0x02040c,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      const glowMaterial = new MeshBasicMaterial({
        color: 0x8ddcff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.materials.push(paper, lidPaper, ribbonMaterial, innerMaterial, shadowMaterial, glowMaterial);

      const wallFront = new BoxGeometry(def.size, def.size, t);
      const wallSide = new BoxGeometry(t, def.size, def.size - t * 2);
      const bottom = new BoxGeometry(def.size, t, def.size);
      const innerGeometry = new BoxGeometry(def.size * 0.86, def.size * 0.86, def.size * 0.86);
      const ribbonBand = new BoxGeometry(def.size * 0.16, def.size * 1.01, t * 1.35);
      const ribbonSide = new BoxGeometry(t * 1.35, def.size * 1.01, def.size * 0.16);
      const lidGeometry = new BoxGeometry(def.size * 1.04, t * 1.6, def.size * 1.04);
      const lidRibbonA = new BoxGeometry(def.size * 0.16, t * 1.8, def.size * 1.05);
      const lidRibbonB = new BoxGeometry(def.size * 1.05, t * 1.8, def.size * 0.16);
      const bowGeometry = new TorusGeometry(def.size * 0.16, def.size * 0.042, 10, 20);
      const knotGeometry = new SphereGeometry(def.size * 0.07, 12, 8);
      const shadowGeometry = new CircleGeometry(def.size * 0.82, 28);
      const glowGeometry = new SphereGeometry(def.size * 0.14, 14, 10);
      this.geometries.push(
        wallFront,
        wallSide,
        bottom,
        innerGeometry,
        ribbonBand,
        ribbonSide,
        lidGeometry,
        lidRibbonA,
        lidRibbonB,
        bowGeometry,
        knotGeometry,
        shadowGeometry,
        glowGeometry,
      );

      const registerPickable = (mesh: Mesh): Mesh => {
        mesh.userData.giftIndex = index;
        this.pickables.push(mesh);
        return mesh;
      };

      const walls: Array<[BufferGeometry, number, number, number]> = [
        [wallFront, 0, 0, def.size / 2 - t / 2],
        [wallFront, 0, 0, -def.size / 2 + t / 2],
        [wallSide, -def.size / 2 + t / 2, 0, 0],
        [wallSide, def.size / 2 - t / 2, 0, 0],
        [bottom, 0, -def.size / 2 + t / 2, 0],
      ];
      for (const [geometry, x, y, z] of walls) {
        const wall = registerPickable(new Mesh(geometry, paper));
        wall.position.set(x, y, z);
        group.add(wall);
      }

      const inner = new Mesh(innerGeometry, innerMaterial);
      group.add(inner);

      const ribbons: Mesh[] = [];
      for (const z of [def.size / 2 + t * 0.12, -def.size / 2 - t * 0.12]) {
        const band = registerPickable(new Mesh(ribbonBand, ribbonMaterial));
        band.position.z = z;
        group.add(band);
        ribbons.push(band);
      }
      for (const x of [def.size / 2 + t * 0.12, -def.size / 2 - t * 0.12]) {
        const band = registerPickable(new Mesh(ribbonSide, ribbonMaterial));
        band.position.x = x;
        group.add(band);
        ribbons.push(band);
      }

      const lid = new Group();
      const lidBaseY = def.size / 2 + t * 0.8;
      const lidMesh = registerPickable(new Mesh(lidGeometry, lidPaper));
      lid.add(lidMesh);
      lid.add(new Mesh(lidRibbonA, ribbonMaterial), new Mesh(lidRibbonB, ribbonMaterial));
      for (const side of [-1, 1]) {
        const loop = registerPickable(new Mesh(bowGeometry, ribbonMaterial));
        loop.rotation.x = Math.PI / 2;
        loop.position.set(side * def.size * 0.11, t * 1.4, 0);
        lid.add(loop);
      }
      const knot = registerPickable(new Mesh(knotGeometry, ribbonMaterial));
      knot.position.y = t * 1.5;
      lid.add(knot);
      lid.position.y = lidBaseY;
      group.add(lid);

      const shadow = new Mesh(shadowGeometry, shadowMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = -def.size / 2 + 0.006;
      group.add(shadow);

      const glow = new Mesh(glowGeometry, glowMaterial);
      glow.position.y = -def.size * 0.08;
      group.add(glow);

      group.position.set(Math.cos(def.angle) * radius, def.size / 2 + 0.04, Math.sin(def.angle) * radius);
      group.rotation.y = -def.angle;
      group.scale.setScalar(0.0001);
      this.object3D.add(group);

      this.boxes.push({
        group,
        lid,
        lidBaseY,
        ribbons,
        glow,
        size: def.size,
        baseY: group.position.y,
        baseRotation: group.rotation.y,
        order: index / 6,
        openTarget: 0,
        open: 0,
      });
    });

    // 第 6 份礼物：树顶星。用不可见球体做拾取，视觉仍由 TreeStar 负责。
    const starGeometry = new SphereGeometry(0.9, 16, 12);
    const starMaterial = new MeshBasicMaterial({ visible: false });
    this.geometries.push(starGeometry);
    this.materials.push(starMaterial);
    const starHit = new Mesh(starGeometry, starMaterial);
    starHit.position.set(0, TREE.starY, 0);
    starHit.userData.giftIndex = 5;
    this.pickables.push(starHit);
    this.object3D.add(starHit);
  }

  /** 屏幕 NDC 坐标拾取礼物，返回索引；未命中返回 null。 */
  pick(ndcX: number, ndcY: number): number | null {
    this.object3D.updateMatrixWorld(true);
    this.camera.updateMatrixWorld();
    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    if (!hit) return null;
    const index = hit.object.userData.giftIndex as number | undefined;
    return index === undefined ? null : index;
  }

  /** 只打开一个礼物；传 null 全部合上。 */
  setOpen(index: number | null): void {
    this.openedIndex = index;
    this.boxes.forEach((gift, i) => {
      gift.openTarget = i === index ? 1 : 0;
    });
  }

  get opened(): number | null {
    return this.openedIndex;
  }

  setReveal(value: number): void {
    this.revealTarget = clamp01(value);
  }

  setPresence(value: number): void {
    this.presenceTarget = clamp01(value);
  }

  update(dt: number, elapsed: number): void {
    this.presence += (this.presenceTarget - this.presence) * (1 - Math.exp(-9 * dt));
    for (const gift of this.boxes) {
      const local = clamp01((this.revealTarget - gift.order * 0.5) / 0.5);
      const appear = Math.max(0.0001, easeOutBack(local) * this.presence);
      gift.group.scale.setScalar(appear);
      gift.group.position.y = gift.baseY + Math.sin(elapsed * 1.3 + gift.order * 6) * 0.02 * this.presence;
      gift.group.rotation.y = gift.baseRotation + elapsed * 0.12 * this.presence;

      gift.open = damp(gift.open, gift.openTarget, 9, dt);
      gift.lid.position.y = gift.lidBaseY + gift.open * gift.size * 1.15;
      gift.lid.rotation.z = gift.open * 0.5;
      gift.lid.rotation.x = gift.open * 0.18;
      for (const ribbon of gift.ribbons) ribbon.scale.y = 1 - gift.open * 0.88;
      gift.glow.material.opacity = gift.open * 0.55;
    }
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
  }
}
