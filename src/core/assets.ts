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
