import { CLOUD_ASSET_BASE, cloudAssetUrl } from '../core/assets';

/**
 * 照片库：云端 `user-photos/` 已上传，清单与图片统一从云端加载；
 * 本地目录仍保留一份，供开发/离线备用。
 *
 * 这个模块里的纯函数同时给前端和 Vite 插件用，保证两边对文件名的判断一致。
 */

/** 目录名（相对项目根）。用户把想展示的图片直接放进这个文件夹即可。 */
export const PHOTO_LIBRARY_DIR_NAME = 'user-photos';

/** 接口前缀（服务端路由，见 scripts/vite-photo-library.ts） */
export const PHOTO_API_BASE = '/api/photos';

/** 图片访问前缀（服务端路由用，需以 / 开头） */
export const PHOTO_FILE_BASE = `/${PHOTO_LIBRARY_DIR_NAME}`;

/** 前端访问前缀：用相对路径，兼容 base: './' 部署到子目录的场景 */
const PHOTO_FILE_REL_BASE = `./${PHOTO_LIBRARY_DIR_NAME}`;

/** 单张图片大小上限：20 MB */
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;

/** 允许的图片扩展名 */
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']);

/** 文件名主体最长保留的字符数 */
const MAX_BASENAME_LENGTH = 80;

export interface LibraryPhoto {
  /** 磁盘上的文件名（已经过清理） */
  name: string;
  /** 前端可直接加载的相对 URL */
  url: string;
  /** 文件字节数 */
  size: number;
  /** 最后修改时间（毫秒时间戳） */
  mtime: number;
}

/** 由文件名得到可访问的相对 URL（文件名可能含中文、空格） */
export function photoUrl(name: string): string {
  return `${PHOTO_FILE_REL_BASE}/${encodeURIComponent(name)}`;
}

/** 云端照片目录地址（清单和图片都在这里） */
export const REMOTE_PHOTO_BASE = `${CLOUD_ASSET_BASE}user-photos/`;

/** 由文件名得到云端图片 URL */
export function remotePhotoUrl(name: string): string {
  return cloudAssetUrl('user-photos', name);
}

/**
 * 把任意输入文件名清理成安全的图片文件名；不是图片或清理后为空时返回空字符串。
 * 只取最后一段路径，杜绝 `../`；统一小写扩展名；去掉控制字符。
 */
export function sanitizePhotoName(input: string): string {
  const base = String(input ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/^[\s.]+|[\s.]+$/g, '') ?? '';
  if (!base) return '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return '';
  const stem = base.slice(0, dot).slice(0, MAX_BASENAME_LENGTH).trim();
  const ext = base.slice(dot).toLowerCase();
  if (!stem || !IMAGE_EXTENSIONS.has(ext)) return '';
  return `${stem}${ext}`;
}

/** 判断文件是否是可识别的图片（按扩展名） */
export function isPhotoName(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot > 0 && IMAGE_EXTENSIONS.has(name.slice(dot).toLowerCase());
}

/** 目录里已有同名文件时，追加 -2、-3…… 而不是覆盖 */
export function uniquePhotoName(taken: ReadonlySet<string>, desired: string): string {
  if (!taken.has(desired)) return desired;
  const dot = desired.lastIndexOf('.');
  const stem = dot > 0 ? desired.slice(0, dot) : desired;
  const ext = dot > 0 ? desired.slice(dot) : '';
  for (let i = 2; i < 10000; i++) {
    const candidate = `${stem}-${i}${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${stem}-${Date.now()}${ext}`;
}

/** 从文件名生成卡片标题（去掉扩展名和常见噪声前缀） */
export function captionFromPhotoName(name: string): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return stem.replace(/^[\s._-]+|[\s._-]+$/g, '').slice(0, 40) || 'A Memory';
}

/**
 * 静态照片清单：云端 `user-photos/manifest.json`（本地 `public/user-photos/` 留作备份）。
 * 云端换图只需更新清单，前端按清单里的顺序加载云端图片。
 */
export async function listStaticPhotos(): Promise<LibraryPhoto[]> {
  try {
    const response = await fetch(`${REMOTE_PHOTO_BASE}manifest.json`);
    if (!response.ok) return [];
    const data: unknown = await response.json();
    if (!Array.isArray(data)) return [];
    return data
      .filter((name): name is string => typeof name === 'string' && Boolean(sanitizePhotoName(name)))
      .map((name) => ({ name, url: remotePhotoUrl(name), size: 0, mtime: 0 }));
  } catch {
    return [];
  }
}

/**
 * 接口获取暂未启用，保留签名以便后续恢复；当前返回空数组。
 * 原实现：GET `${PHOTO_API_BASE}/list`。
 */
export async function listLibraryPhotos(): Promise<LibraryPhoto[]> {
  return [];
}

/**
 * 接口上传暂未启用，保留签名以便后续恢复；当前返回空数组。
 * 原实现：POST FormData 到 `${PHOTO_API_BASE}/upload`。
 */
export async function uploadLibraryPhotos(_files: File[]): Promise<LibraryPhoto[]> {
  return [];
}
