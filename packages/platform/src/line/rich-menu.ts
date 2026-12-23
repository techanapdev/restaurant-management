import { cut, isLiffId } from './messages';

/*
 * The menu under a shop's LINE chat: a picture on top and three buttons, each opening a tab of the
 * member page. LINE's limits: 800-2500 px wide, at least 1.45 times as wide as high, JPEG or PNG up to 1 MB.
 */
export const RICH_MENU = { width: 2500, height: 1686, banner: 843, maxBytes: 1024 * 1024 } as const;

export const MENU_BUTTONS = ['wallet', 'rewards', 'news', 'booking'] as const;
export type MenuButton = (typeof MENU_BUTTONS)[number];
export const MENU_BUTTON_LABEL: Record<MenuButton, string> = { wallet: 'แต้มและคูปอง', rewards: 'แลกแต้ม', news: 'ข่าวและโปร', booking: 'จองโต๊ะ' };

/** Where each of the three buttons sits, left to right without gaps. */
export function buttonBounds(i: number) {
  const x = Math.round((RICH_MENU.width / 3) * i);
  return { x, y: RICH_MENU.banner, width: Math.round((RICH_MENU.width / 3) * (i + 1)) - x, height: RICH_MENU.height - RICH_MENU.banner };
}

/** The body for LINE's "create rich menu". */
export function richMenuBody(liffId: string, name: string, buttons: readonly MenuButton[]) {
  if (!isLiffId(liffId)) throw new Error('invalid LIFF id');
  const open = (tab: MenuButton) => ({ type: 'uri', label: MENU_BUTTON_LABEL[tab], uri: `https://liff.line.me/${liffId}?tab=${tab}` });
  return {
    size: { width: RICH_MENU.width, height: RICH_MENU.height },
    selected: true,
    name: cut(name, 100),
    chatBarText: 'เมนูสมาชิก',
    areas: [
      { bounds: { x: 0, y: 0, width: RICH_MENU.width, height: RICH_MENU.banner }, action: open('wallet') },
      ...buttons.map((b, i) => ({ bounds: buttonBounds(i), action: open(b) })),
    ],
  };
}

/** The tab a menu button opened, if any. */
export const menuTab = (search: string): MenuButton | null => {
  const tab = new URLSearchParams(search).get('tab');
  return MENU_BUTTONS.find((b) => b === tab) ?? null;
};
