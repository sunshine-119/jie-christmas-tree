import { describe, expect, it } from 'vitest';
import { isUpdateAvailable } from '../../src/core/autoUpdate';

describe('静默更新 · 版本比对', () => {
  const CURRENT = 'abc123';

  it('开发模式（当前版本为空）不检测更新', () => {
    expect(isUpdateAvailable('', { version: 'new-version' })).toBe(false);
  });

  it('清单无效或缺少合法 version 时不更新', () => {
    expect(isUpdateAvailable(CURRENT, null)).toBe(false);
    expect(isUpdateAvailable(CURRENT, 'new-version')).toBe(false);
    expect(isUpdateAvailable(CURRENT, {})).toBe(false);
    expect(isUpdateAvailable(CURRENT, { version: 42 })).toBe(false);
    expect(isUpdateAvailable(CURRENT, { version: '' })).toBe(false);
  });

  it('版本一致不更新', () => {
    expect(isUpdateAvailable(CURRENT, { version: CURRENT, builtAt: '2026-12-22T00:00:00.000Z' })).toBe(false);
  });

  it('版本不同才判定为有更新', () => {
    expect(isUpdateAvailable(CURRENT, { version: 'new-version' })).toBe(true);
  });
});
