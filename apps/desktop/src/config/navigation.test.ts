import { describe, expect, it } from 'vitest';
import { navigationSections } from './navigation';

describe('navigation sections', () => {
  it('uses unique ids and paths that start with a slash', () => {
    const ids = navigationSections.map((section) => section.id);
    const paths = navigationSections.map((section) => section.path);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.every((path) => path.startsWith('/'))).toBe(true);
  });

  it('marks only Home as available', () => {
    expect(
      navigationSections
        .filter((section) => section.status === 'available')
        .map((section) => section.id),
    ).toEqual(['home']);
  });
});
