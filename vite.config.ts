/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
// 照片接口暂未启用：图片改为 public/user-photos/ 静态清单加载
// import { photoLibrary } from './scripts/vite-photo-library.ts';

/**
 * 页面里不带 src 的内联脚本（启动说明：直接双击打开时告诉用户该怎么办）按内容哈希放行。
 * 只放行构建时页面里实际存在的那几段；其余任何内联脚本仍然被内容安全策略拒绝。
 * 浏览器按「标签之间的原文」计算哈希，所以这里必须对构建产物的最终文本计算。
 */
function inlineScriptHashes(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)].map(
    (match) => `'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`,
  );
}

/**
 * 生产构建注入内容安全策略：页面只允许加载同源资源、只允许向同源发请求。
 * 这是「识别全程不出网」的第二道防线（第一道是 src/camera/NetworkGuard.ts）——
 * 即便依赖库内置了向第三方域名上报的逻辑，在这里也会被浏览器直接拒绝。
 * 开发模式下 Vite 的热更新需要内联脚本，所以只在构建时注入。
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'aurora:content-security-policy',
    apply: 'build',
    // 必须等 legacy 插件注入完内联脚本再计算哈希（它的 transformIndexHtml 是 post 阶段）
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const policy = [
          "default-src 'self'",
          [
            "script-src 'self' 'wasm-unsafe-eval' data: https://file.v2.restarea.hzxsykj.cn",
            ...inlineScriptHashes(html),
          ].join(' '),
          "worker-src 'self' blob:",
          "style-src 'self' 'unsafe-inline'",
          "font-src 'self' data:",
          "img-src 'self' data: blob: https://file.v2.restarea.hzxsykj.cn",
          "media-src 'self' blob:",
          "connect-src 'self' https://file.v2.restarea.hzxsykj.cn",
          "object-src 'none'",
          "base-uri 'self'",
        ].join('; ');
        return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

/**
 * 构建产物版本清单：版本号取所有产物的内容哈希，内容不变就不会误报更新。
 * 写一份 version.json 供前端轮询，同时把当前版本注入 index.html，
 * 这样页面只需比对一个字符串，不用解析 bundle 文件名。
 */
function versionManifest(): Plugin {
  return {
    name: 'aurora:version-manifest',
    apply: 'build',
    writeBundle(options, bundle) {
      const outDir = options.dir ? resolve(options.dir) : resolve('dist');
      const hash = createHash('sha256');
      for (const [fileName, output] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        hash.update(fileName);
        const source = output.type === 'chunk' ? output.code : output.source;
        hash.update(typeof source === 'string' ? source : Buffer.from(source));
      }
      const version = hash.digest('hex').slice(0, 16);
      writeFileSync(join(outDir, 'version.json'), JSON.stringify({ version, builtAt: new Date().toISOString() }));

      const indexPath = join(outDir, 'index.html');
      if (existsSync(indexPath)) {
        const html = readFileSync(indexPath, 'utf8');
        if (!html.includes('name="app-version"')) {
          writeFileSync(indexPath, html.replace('<head>', `<head>\n    <meta name="app-version" content="${version}" />`));
        }
      }
    },
  };
}

/**
 * 照片、商品图、手势识别的 wasm 与模型均已迁到云端，public 下对应的四个目录只留作本地备份 / 调试。
 * Vite 会在 renderStart 阶段把整个 public/ 原样拷进产物，这里在写入完成后把它们从产物里删掉，
 * 避免白拷进 dist 增大部署体积（约 40MB）；本地 public/ 文件不受影响。
 */
function excludeBackupAssets(): Plugin {
  return {
    name: 'aurora:exclude-backup-assets',
    apply: 'build',
    writeBundle: {
      order: 'post',
      handler(options) {
        const outDir = options.dir ? resolve(options.dir) : resolve('dist');
        for (const name of ['user-photos', 'shopping', 'mediapipe', 'models']) {
          rmSync(join(outDir, name), { recursive: true, force: true });
        }
      },
    },
  };
}

export default defineConfig(async ({ command }) => {
  const plugins: Plugin[] = [];
  if (command === 'build') {
    // 只在构建时加载：开发服务器不需要 browserslist，
    // 这样即使 @vitejs/plugin-legacy 的依赖暂时不完整，npm run dev 也能正常启动。
    const { default: legacy } = await import('@vitejs/plugin-legacy');
    // 微信内置浏览器（尤其 Android X5）可能不支持 ES Module，生成 nomodule 经典脚本兜底。
    // 必须放在 CSP 插件前面，让 CSP 能算到它注入的内联脚本哈希。
    plugins.push(...legacy({ targets: ['defaults', 'not IE 11'] }));
  }
  plugins.push(contentSecurityPolicy());
  plugins.push(versionManifest());
  plugins.push(excludeBackupAssets());

  return {
    plugins,
    // 产物使用相对路径：dist 可以直接作为站点根目录，也可以整体放进任意子目录
    // （例如本地静态服务器访问 /dist/index.html）而无需重新构建
    base: './',
    // 多个开发服务器并行时各用独立的依赖预构建缓存，避免互相覆盖
    cacheDir: process.env.VITE_CACHE_DIR || 'node_modules/.vite',
    build: {
      target: 'es2022',
      // three 与 mediapipe 体积较大，属于正常体积，不按 500k 的默认阈值告警
      chunkSizeWarningLimit: 1600,
      rollupOptions: {
        // 主应用与手势验收页都进生产构建（dev/ 下的调试页不进），受同一份 CSP 保护
        input: { main: 'index.html', acceptance: 'acceptance.html' },
      },
    },
    server: {
      host: '0.0.0.0', // 监听全部 IPv4 网卡，局域网手机可访问
      port: 5173,
      strictPort: false,
      open: true,
      // 多个开发预览页（dev/*.html）与并行调试时需要访问子路径
      fs: { strict: false },
    },
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
    },
  };
});
