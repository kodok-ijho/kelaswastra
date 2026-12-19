import { describe, it, expect } from 'vitest';
import {
  accessActive,
  coursePricing,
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
  it('computes percentage and fixed-price discounts strictly within the active period', () => {
    const start = '2026-12-20T00:00:00+07:00';
    const end = '2026-12-27T23:59:59+07:00';
    const inside = Date.parse('2026-12-22T10:00:00+07:00');
    const before = Date.parse('2026-12-19T23:00:00+07:00');
    const after = Date.parse('2026-12-28T00:00:00+07:00');

    const pctCourse = {
      price: 200000,
      discount_type: 'percent' as const,
      discount_value: 25,
      discount_starts_at: start,
      discount_ends_at: end,
    };
    expect(coursePricing(pctCourse, inside)).toMatchObject({
      basePrice: 200000,
      finalPrice: 150000,
      hasActiveDiscount: true,
      discountState: 'active',
      discountPercent: 25,
      savedAmount: 50000,
    });
    expect(coursePricing(pctCourse, before)).toMatchObject({
      finalPrice: 200000,
      hasActiveDiscount: false,
      discountState: 'scheduled',
    });
    expect(coursePricing(pctCourse, after)).toMatchObject({
      finalPrice: 200000,
      hasActiveDiscount: false,
      discountState: 'expired',
    });

    const fixedCourse = {
      price: 250000,
      discount_type: 'fixed_price' as const,
      discount_value: 150000,
      discount_starts_at: start,
      discount_ends_at: end,
    };
    expect(coursePricing(fixedCourse, inside)).toMatchObject({
      basePrice: 250000,
      finalPrice: 150000,
      hasActiveDiscount: true,
      discountPercent: 40,
      savedAmount: 100000,
    });
  });
});
