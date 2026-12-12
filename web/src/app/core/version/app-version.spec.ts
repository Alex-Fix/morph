import { describe, expect, it } from 'vitest';
import { APP_VERSION_VALUE } from './app-version';

describe('app version', () => {
  it('is a semver the stats server accepts', () => {
    expect(APP_VERSION_VALUE).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_VERSION_VALUE).toMatch(/^[A-Za-z0-9._+-]{1,32}$/);
  });
});
