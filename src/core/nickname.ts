export const DEFAULT_NICKNAME = '婕宝';

type NicknameWindow = Window & { __NICKNAME__?: string };

/** 统一读取 URL 中的 nickname，默认「婕宝」。 */
export function getNickname(): string {
  const globalValue = (window as NicknameWindow).__NICKNAME__;
  const raw = globalValue ?? new URLSearchParams(window.location.search).get('nickname');
  const value = typeof raw === 'string' ? raw.trim() : '';
  return value || DEFAULT_NICKNAME;
}

export const NICKNAME = getNickname();

/** 用于 innerHTML 插入时的转义，避免 URL 参数带来脚本注入。 */
export const NICKNAME_HTML = NICKNAME.replace(/[&<>"']/g, (char) => {
  const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return map[char] ?? char;
});
