import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { warm, warmPaths } from './warm';

describe('cache warm-up', () => {
  it('asks for what the start page loads', () => {
    expect(warmPaths(2026)).toContain('/api/pitstops/2026');
    expect(warmPaths(2026)).toContain('/api/headshots/2026');
  });

  it('asks for each path in turn and passes over failures', async () => {
    const app = Fastify();
    const seen: string[] = [];
    app.get('/a', async () => {
      seen.push('a');
      throw new Error('down');
    });
    app.get('/b', async () => {
      seen.push('b');
      return {};
    });
    const log = { debug: vi.fn(), warn: vi.fn() };
    await warm(app, ['/a', '/b'], log);
    expect(seen).toEqual(['a', 'b']);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/a', status: 500 }),
      expect.any(String),
    );
    expect(log.debug).toHaveBeenCalledWith(expect.objectContaining({ url: '/b' }), 'cache warmed');
  });
});
