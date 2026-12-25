/**
 * 把 public/ 下的资源解析成相对「当前页面」的绝对地址。
 *
 * 构建产物的资源标签已经使用相对路径（vite.config.ts 的 base: './'），但 public 下的
 * wasm 与模型是在运行时由代码拼出来的：如果用相对字符串，后台 Worker 会按 worker 脚本
 * 所在的 assets/ 目录去解析，静态服务器把 dist/ 放在子目录时也会解析到错误位置。
 * 以 document.baseURI 为基准可以兼容站点根目录、/dist/ 这类子目录以及 Vite 开发服务器。
 */
export function publicAssetUrl(path: string): string {
  return new URL(path, document.baseURI).href;
}

/** 云端素材根地址：user-photos/ 与 shopping/ 均已上传到这里。 */
export const CLOUD_ASSET_BASE = 'https://file.v2.restarea.hzxsykj.cn/wxmp/xcx_images/xiaoting_img/';

/** 拼接云端素材 URL；文件名可能含中文，按路径段编码。 */
export function cloudAssetUrl(dir: string, name: string): string {
  return `${CLOUD_ASSET_BASE}${dir}/${encodeURIComponent(name)}`;
}

/**
 * 手势识别的大文件（wasm 14.9MB + 模型 7.8MB）加载地址。
 * 已上传至国内云端 `CLOUD_ASSET_BASE + 'cloud-gesture-assets/'`，默认从那里加载，
 * 避免 GitHub Pages 国际线路慢导致手机 15s 超时。
 * 本地调试可加 `?mediacdn=0` 回退到同源 public/。
 */
export function gestureMediaUrl(path: string): string {
  const useLocal = new URLSearchParams(window.location.search).get('mediacdn') === '0';
  return useLocal ? publicAssetUrl(path) : `${CLOUD_ASSET_BASE}cloud-gesture-assets/${path}`;
}
