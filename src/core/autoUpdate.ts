/**
 * 静默版本更新：后台轮询构建时生成的 version.json，发现新版本后先预热新入口，
 * 等用户空闲且没有摄像头 / 照片 / 纯享等交互时自动刷新，全程不弹提示、不打断操作。
 *
 * 开发模式没有版本清单（meta[name=app-version] 为空），整个模块自动禁用。
 */

const DEFAULT_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_IDLE_MS = 15 * 1000;

interface VersionManifest {
  version?: unknown;
  builtAt?: unknown;
}

export interface AutoUpdateHandle {
  /** 立即检测一次，返回是否发现新版本 */
  check(): Promise<boolean>;
  /** 停止检测与事件监听 */
  dispose(): void;
}

export interface AutoUpdateOptions {
  /** 当前页面版本；空字符串表示开发模式，直接禁用 */
  currentVersion: string;
  /** 轮询间隔，默认 5 分钟 */
  checkIntervalMs?: number;
  /** 用户空闲多久后才允许自动刷新，默认 15 秒 */
  idleMs?: number;
  /** 当前是否处于不适合刷新的交互中（摄像头、照片展示、纯享、片头等） */
  canApply: () => boolean;
  /** 执行更新，默认整页刷新 */
  apply?: () => void;
}

/** 当前页面构建时注入的版本号 */
export function readAppVersion(): string {
  return document.querySelector('meta[name="app-version"]')?.getAttribute('content')?.trim() ?? '';
}

/** 远端清单是否代表一个不同于当前页面的新版本 */
export function isUpdateAvailable(currentVersion: string, manifest: unknown): boolean {
  if (!currentVersion || !manifest || typeof manifest !== 'object') return false;
  const version = (manifest as VersionManifest).version;
  return typeof version === 'string' && version.length > 0 && version !== currentVersion;
}

export function startAutoUpdate(options: AutoUpdateOptions): AutoUpdateHandle {
  const {
    currentVersion,
    checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS,
    idleMs = DEFAULT_IDLE_MS,
    canApply,
    apply = () => location.reload(),
  } = options;

  const disabled = (): AutoUpdateHandle => ({ check: async () => false, dispose: () => {} });
  if (!currentVersion || typeof document === 'undefined') return disabled();

  // 相对路径解析：产物用 ./ 部署在任意子目录下，清单与入口都跟着页面走
  const manifestUrl = new URL('version.json', document.baseURI);
  const entryUrl = new URL('index.html', document.baseURI);

  let disposed = false;
  let pending = false;
  let lastActiveAt = Date.now();
  let pollTimer = 0;
  let idleTimer = 0;
  let initialTimer = 0;

  const markActive = (): void => {
    lastActiveAt = Date.now();
  };

  const disarmIdle = (): void => {
    if (!idleTimer) return;
    window.clearInterval(idleTimer);
    idleTimer = 0;
  };

  const armIdle = (): void => {
    if (idleTimer) return;
    idleTimer = window.setInterval(() => {
      if (disposed || !pending) return;
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastActiveAt < idleMs) return;
      if (!canApply()) return;
      pending = false;
      disarmIdle();
      apply();
    }, 1000);
  };

  /** 预热新入口（不改 URL，用 reload 强制刷新缓存），让真正重载时少等一拍 */
  const warmEntry = async (): Promise<void> => {
    try {
      await fetch(entryUrl.href, { cache: 'reload' });
    } catch {
      // 静默失败，下一次轮询还会再试
    }
  };

  const check = async (): Promise<boolean> => {
    if (disposed) return false;
    try {
      const response = await fetch(`${manifestUrl.href}?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) return false;
      const available = isUpdateAvailable(currentVersion, await response.json());
      if (available && !pending) {
        pending = true;
        void warmEntry();
        armIdle();
      } else if (!available && pending) {
        // 远端回滚到当前版本：撤销等待，避免误刷新
        pending = false;
        disarmIdle();
      }
      return available;
    } catch {
      // 网络抖动 / 离线一律静默忽略，下次轮询继续
      return false;
    }
  };

  const onVisibility = (): void => {
    if (document.visibilityState !== 'visible') return;
    // 切回页面算一次活动，避免用户刚回来就立刻被刷新
    markActive();
    void check();
  };

  window.addEventListener('pointerdown', markActive, { passive: true });
  window.addEventListener('keydown', markActive);
  window.addEventListener('touchstart', markActive, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void check();
  }, checkIntervalMs);
  // 首屏加载后稍等再检测，避免与三维场景初始化抢带宽
  initialTimer = window.setTimeout(() => void check(), 3000);

  return {
    check,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      pending = false;
      disarmIdle();
      window.clearInterval(pollTimer);
      window.clearTimeout(initialTimer);
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('touchstart', markActive);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
