import { AdditiveBlending, Color, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { PALETTE } from '../core/palette';
import { damp } from '../core/math';
import type { QualityPreset, SceneModule } from '../core/types';
import { BILLBOARD_VERTEX } from './glsl';
import type { Ignitable } from './contracts';
import { TREE } from './treeShape';

const VERTEX = /* glsl */ `
  uniform float uSize;
  varying vec2 vUv;
  ${BILLBOARD_VERTEX}
  void main() {
    vUv = uv;
    vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    gl_Position = billboard(center, uv - 0.5, uSize);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIgnite;
  uniform float uFlash;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 q = (vUv - 0.5) * 2.0;
    float r = length(q);
    float a = atan(q.y, q.x);

    // 五角星轮廓：五个瓣，尖端朝上
    float lobes = 0.5 + 0.5 * cos(a * 5.0 - 1.5708);
    float starR = 0.13 + 0.22 * pow(lobes, 2.6);
    float body = 1.0 - smoothstep(starR - 0.045, starR + 0.012, r);

    // 六道衍射光芒：水平与竖直最长，对角线较短（幅度压低：光芒只做点缀，不能盖过星体轮廓）
    vec2 qd = vec2(q.x + q.y, q.y - q.x) * 0.7071;
    float rays = pow(max(0.0, 1.0 - abs(q.x) * 1.1), 6.0)
               + pow(max(0.0, 1.0 - abs(q.y) * 1.1), 6.0)
               + 0.42 * (pow(max(0.0, 1.0 - abs(qd.x) * 2.2), 6.0) + pow(max(0.0, 1.0 - abs(qd.y) * 2.2), 6.0));
    rays *= 1.0 - smoothstep(0.15, 1.0, r);
    float shimmer = 0.72 + 0.28 * sin(uTime * 0.9 + a * 3.0);

    float core = exp(-r * 9.5);
    float halo = exp(-r * 2.6) * 0.07;

    // 终极礼物：更亮的核心与光芒，五角星轮廓依然清晰
    vec3 c = uColor * (body * 0.45 + core * 0.85 + halo) + vec3(1.0, 0.96, 0.86) * rays * 0.38 * shimmer;
    c *= 1.0 + uFlash * 1.6;
    float alpha = body * 0.72 + core * 0.55 + halo + rays * 0.45;
    // 未点燃时星体与帽子都完全透明，避免加载阶段出现黑色帽影
    c *= uIgnite;
    alpha *= uIgnite;

    // 圣诞帽：弯曲帽身 + 蓬松帽檐/绒球，轻微摆动避免贴片感
    float hatReveal = smoothstep(0.22, 0.9, uIgnite);
    float sway = 0.022 * sin(uTime * 1.1);
    vec2 hq = q - vec2(sway, 0.0);
    float t = clamp((hq.y - 0.28) / 0.34, 0.0, 1.0);
    float curve = sin(t * 3.14159265);
    float leftEdge = mix(-0.24, 0.16, t) - 0.055 * curve;
    float rightEdge = mix(0.16, 0.28, t) + 0.015 * curve;
    float cone = smoothstep(leftEdge - 0.04, leftEdge + 0.04, hq.x)
               * (1.0 - smoothstep(rightEdge - 0.04, rightEdge + 0.04, hq.x))
               * smoothstep(0.26, 0.31, hq.y)
               * (1.0 - smoothstep(0.60, 0.66, hq.y));
    vec2 brimQ = vec2((hq.x + 0.02) / 0.25, (hq.y - 0.30) / 0.085);
    float brimDist = length(brimQ);
    float brimFuzz = 0.94 + 0.06 * sin(hq.x * 55.0 + uTime * 1.6);
    float brim = 1.0 - smoothstep(0.78 * brimFuzz, 1.0 * brimFuzz, brimDist);
    vec2 pomQ = hq - vec2(0.28, 0.64);
    float pomAngle = atan(pomQ.y, pomQ.x);
    float pomRadius = 0.072 + 0.012 * sin(pomAngle * 7.0 + uTime * 0.7);
    float pom = 1.0 - smoothstep(pomRadius - 0.012, pomRadius + 0.012, length(pomQ));
    float hatMask = max(cone, max(brim, pom)) * hatReveal;
    // 不要把星体光完全扣掉，否则帽子区域会发黑；保留一部分暖光让帽子自然融进星光
    c *= 1.0 - hatMask * 0.55;
    alpha *= 1.0 - hatMask * 0.55;
    // 红色渐变 + 轻微褶皱阴影，让帽子有布料的体积感
    float shade = 0.72 + 0.28 * smoothstep(-0.22, 0.26, hq.x);
    float fold = 1.0 - 0.18 * exp(-pow((hq.x - leftEdge - 0.06) * 9.0, 2.0)) * cone;
    vec3 red = vec3(1.0, 0.05, 0.08) * shade * fold;
    vec3 white = vec3(1.0, 0.96, 0.9) * (0.86 + 0.14 * shimmer);
    vec3 hatColor = mix(red, white, max(brim, pom));
    c += hatColor * (0.8 + 0.16 * shimmer) * uIgnite;
    alpha += hatMask * 0.95 * uIgnite;

    gl_FragColor = vec4(c, alpha);
  }
`;

/**
 * 树顶星：一颗面向相机的五角星 + 六道衍射光芒，持续呼吸脉动。
 * `setIgnite(0 → 1)` 时从无到有弹出并闪光；爆发时 `pulse()` 让它亮一下。
 */
export class TreeStar implements SceneModule, Ignitable {
  readonly object3D = new Group();

  private readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly uniforms;
  private igniteTarget = 1;
  private shown = 1;
  private flash = 0;

  constructor(_quality: QualityPreset) {
    this.object3D.position.set(0, TREE.starY, 0);
    this.uniforms = {
      uTime: { value: 0 },
      uSize: { value: 2.6 },
      uIgnite: { value: 1 },
      uFlash: { value: 0 },
      uColor: { value: new Color(PALETTE.starWarm) },
    };
    const material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.mesh = new Mesh(new PlaneGeometry(1, 1), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.object3D.add(this.mesh);
  }

  setIgnite(value: number): void {
    this.igniteTarget = Math.min(1, Math.max(0, value));
  }

  pulse(strength: number): void {
    this.flash = Math.max(this.flash, strength);
  }

  update(dt: number, elapsed: number): void {
    // 熄灭不做缓动：片头 / 重播从「完整」回到「未构建」时星星要立刻消失，
    // 否则它会先在树顶悬着一团虚影，等到螺旋盘上去了才散
    this.shown = this.igniteTarget <= 0 ? 0 : damp(this.shown, this.igniteTarget, 5, dt);
    this.flash *= Math.exp(-4.5 * dt);
    // 点燃过程中先过冲再回落，像被一口气吹亮
    const overshoot = Math.sin(Math.PI * Math.min(1, this.shown)) * 0.35;
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uSize.value = 2.6 * (1 + 0.035 * Math.sin(elapsed * 1.6)) * (this.shown + overshoot);
    this.uniforms.uIgnite.value = Math.min(1, this.shown * 1.6);
    this.uniforms.uFlash.value = this.flash + 5 * this.shown * (1 - this.shown);
    this.object3D.visible = this.shown > 0.004;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
