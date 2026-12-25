/**
 * 手势识别依赖的 wasm 运行时与模型文件约 23MB（module 版 wasm 14.9MB + 模型 7.8MB）。
 *
 * 如果等到用户点「启动摄像头」才现下载，弱网 / GitHub Pages 国际线路下很容易在 15s 内
 * 下不完：GPU 初始化超时 → 回退 CPU 又超时 → Worker 超时后回退主线程再超时，
 * 最终手势识别彻底起不来。
 *
 * 解决办法是在应用启动、用户还在看开场动画时就用 fetch 把这些文件预热进浏览器 HTTP 缓存，
 * 等真正初始化 HandLandmarker 时直接命中缓存、秒级就绪。fetch 与 MediaPipe 内部请求同一个
 * URL，浏览器缓存按 URL 命中；必须把响应体读完整才会写入缓存，因此这里 await arrayBuffer()。
 */
import { gestureMediaUrl } from '../core/assets';

/** 关键路径：Worker（默认后端）用 module 版 wasm + 模型，优先预热 */
const CRITICAL_ASSETS = [
  'models/hand_landmarker.task',
  'mediapipe/wasm/vision_wasm_module_internal.js',
  'mediapipe/wasm/vision_wasm_module_internal.wasm',
];

/** 回退路径：主线程推理用经典版 wasm，低优先级预热（Worker 不可用时才需要） */
const FALLBACK_ASSETS = [
  'mediapipe/wasm/vision_wasm_internal.js',
  'mediapipe/wasm/vision_wasm_internal.wasm',
];

let criticalPromise: Promise<void> | null = null;

async function fetchIntoCache(path: string): Promise<void> {
  try {
    const response = await fetch(gestureMediaUrl(path));
    if (!response.ok) return;
    await response.arrayBuffer();
  } catch {
    // 预热失败不阻断：真正初始化时仍会正常请求这些文件
  }
}

/** 启动即调用，后台预热关键文件；返回 Promise 供开摄像头时等待 */
export function prewarmGestureAssets(): Promise<void> {
  if (!criticalPromise) {
    criticalPromise = (async () => {
      // 并发预热，避免串行下载把等待时间累加（3 个文件并行由最慢的那个决定）
      await Promise.all(CRITICAL_ASSETS.map(fetchIntoCache));
      // 回退文件放后台，不占关键路径时间
      void Promise.all(FALLBACK_ASSETS.map(fetchIntoCache));
    })();
  }
  return criticalPromise;
}

/** 等预热完成，但最多等 maxWaitMs，避免慢网下把「启动摄像头」按钮卡死 */
export async function waitForGesturePrewarm(maxWaitMs = 20000): Promise<void> {
  const prewarm = prewarmGestureAssets();
  if (maxWaitMs <= 0) return;
  await Promise.race([prewarm, new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs))]);
}
