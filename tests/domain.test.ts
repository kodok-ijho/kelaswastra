import { describe, it, expect } from 'vitest';
import {
  accessActive,
  safeNext,
  mergeSegments,
  parseDokuAmount,
  mapDokuStatus,
} from '../src/lib/domain/rules';
describe('learning and access rules', () => {
  it('expires at the exact boundary and respects revocation', () => {
    const now = Date.parse('2026-12-03T12:00:00Z');
    expect(accessActive({ expires_at: '2026-12-03T12:00:00Z', revoked_at: null }, now)).toBe(false);
    expect(accessActive({ expires_at: null, revoked_at: null }, now)).toBe(true);
    expect(accessActive({ expires_at: null, revoked_at: '2026-12-02' }, now)).toBe(false);
  });
  it('never redirects OAuth into an external origin', () => {
    for (const value of ['https://evil.test', '//evil.test', '/\\evil.test', '/\r\nevil'])
      expect(safeNext(value)).toBe('/dashboard');
    expect(safeNext('/belajar/abc?x=1')).toBe('/belajar/abc?x=1');
  });
  it('merges overlapping playback without awarding repeated seconds or a seek gap', () => {
    const first = mergeSegments(
      [
        [0, 20],
        [40, 60],
      ],
      [10, 30],
      100,
    );
    expect(first.watched).toBe(50);
    expect(first.segments).toEqual([
      [0, 30],
      [40, 60],
    ]);
    expect(mergeSegments(first.segments, [0, 20], 100).watched).toBe(50);
    expect(mergeSegments([[0, 95]], [90, 120], 100).watched).toBe(100);
  });
  it('rejects invalid or fractional gateway amounts', () => {
    expect(parseDokuAmount('200000.00')).toBe(200000);
    expect(parseDokuAmount(200000)).toBe(200000);
    expect(parseDokuAmount('200000')).toBe(200000);
    for (const value of ['200000.01', '2e5.00', '-1.00', 200000.01, 'NaN', 100000001, null])
      expect(() => parseDokuAmount(value)).toThrow();
  });
  it('does not interpret unknown gateway states as success', () => {
    expect(mapDokuStatus('00')).toBe('paid');
    expect(mapDokuStatus('03')).toBe('pending');
    expect(() => mapDokuStatus('99')).toThrow();
    expect(() => mapDokuStatus('07')).toThrow();
  });
});
