import { describe, expect, it } from 'vitest';

import { labelUserAgent } from '@/lib/db/with-audit-context';

describe('labelUserAgent (ADR-080)', () => {
  it('menambah (via Dhana) hanya dengan header x-via', () => {
    expect(labelUserAgent(new Request('http://x', { headers: { 'user-agent': 'UA', 'x-via': 'dhana' } }))).toBe('UA (via Dhana)');
    expect(labelUserAgent(new Request('http://x', { headers: { 'user-agent': 'UA' } }))).toBe('UA');
    expect(labelUserAgent(new Request('http://x', { headers: { 'user-agent': 'UA', 'x-via': 'lain' } }))).toBe('UA');
  });
});
