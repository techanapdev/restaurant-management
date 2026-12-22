import { describe, expect, it } from 'vitest';
import { canTransition, nextKitchenStatus } from './kitchen';
import { displayWidth, formatKitchenTicket, orderRef } from './ticket';

describe('formatKitchenTicket', () => {
  it('lays out a 32-column ticket', () => {
    const text = formatKitchenTicket(
      { station: { key: 'hot', name: 'ครัวร้อน', output: 'printer' },
        items: [{ id: '1', name: 'ผัดไทย', qty: 2, stationKey: 'hot', note: 'ไม่ใส่ถั่ว' }] },
      { orderRef: 'A1B2', where: 'T5', at: new Date('2026-12-22T05:30:00Z') },
    );
    expect(text.split('\n')).toEqual([
      ' '.repeat(13) + 'ครัวร้อน', // 6 columns wide, centred in 32
      '-'.repeat(32),
      'T5' + ' '.repeat(25) + '#A1B2',
      ' '.repeat(27) + '12:30',
      '-'.repeat(32),
      ' 2 x ผัดไทย',
      '     * ไม่ใส่ถั่ว',
      '-'.repeat(32),
    ]);
  });
  it('measures Thai without combining marks', () => {
    expect(displayWidth('ไม่ใส่ถั่ว')).toBe(6);
  });
  it('order ref is the last 4 hex chars', () => {
    expect(orderRef('0193f2a1-7c3e-7000-8000-00000000ab12')).toBe('AB12');
  });
});

describe('kitchen lifecycle', () => {
  it('bumps forward and refuses going back from served', () => {
    expect(nextKitchenStatus('sent')).toBe('preparing');
    expect(nextKitchenStatus('ready')).toBe('served');
    expect(nextKitchenStatus('served')).toBeNull();
    expect(canTransition('ready', 'preparing')).toBe(true);
    expect(canTransition('served', 'voided')).toBe(false);
  });
});
