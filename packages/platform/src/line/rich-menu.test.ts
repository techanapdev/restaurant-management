import { describe, expect, it } from 'vitest';
import { MENU_BUTTON_LABEL, MENU_BUTTONS, RICH_MENU, buttonBounds, menuTab, richMenuBody } from './rich-menu';

describe('rich menu', () => {
  const body = richMenuBody('1234567890-AbCdEfGh', 'Gold', ['wallet', 'rewards', 'booking']);
  it('stays inside LINE\'s limits', () => {
    expect(RICH_MENU.width / RICH_MENU.height).toBeGreaterThanOrEqual(1.45);
    expect(body.chatBarText.length).toBeLessThanOrEqual(14);
    for (const b of MENU_BUTTONS) expect(MENU_BUTTON_LABEL[b].length).toBeLessThanOrEqual(20);
  });
  it('covers the whole width under the picture', () => {
    const [a, b, c] = [0, 1, 2].map(buttonBounds) as [ReturnType<typeof buttonBounds>, ReturnType<typeof buttonBounds>, ReturnType<typeof buttonBounds>];
    expect(a.x).toBe(0);
    expect(b.x).toBe(a.width);
    expect(c.x + c.width).toBe(RICH_MENU.width);
  });
  it('opens the tab of the button', () => {
    expect(body.areas.map((x) => menuTab(new URL(x.action.uri).search))).toEqual(['wallet', 'wallet', 'rewards', 'booking']);
    expect(menuTab('?tab=admin')).toBeNull();
  });
  it('refuses a bad LIFF id', () => expect(() => richMenuBody('x/../y', 'a', [])).toThrow());
});
