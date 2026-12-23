import { MENU_BUTTON_LABEL, RICH_MENU, buttonBounds, type MenuButton } from "@rm/platform/line";

const { width: W, height: H, banner: B } = RICH_MENU;

/** Lucide-style line icons on a 24px grid. */
const ICONS: Record<MenuButton, string> = {
  wallet: "M3 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3a3 3 0 0 0 0-6V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2zM14 4v3M14 11v2M14 17v3",
  rewards: "M4 12v9h16v-9M2 7h20v5H2zM12 21V7M12 7H8a2.5 2.5 0 1 1 0-5c3 0 4 5 4 5M12 7h4a2.5 2.5 0 1 0 0-5c-3 0-4 5-4 5",
  news: "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0",
  booking: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18",
};

export interface MenuLook {
  shopName: string;
  /** The level, or null on everyone's menu. */
  tierName: string | null;
  buttons: readonly MenuButton[];
  color: string;
  onColor: string;
  picture: ImageBitmap | null;
}

/** The shop's menu as LINE shows it: its picture or colour on top, three buttons under it. */
export function drawMenu(canvas: HTMLCanvasElement, look: MenuLook) {
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  const font = getComputedStyle(document.body).fontFamily;
  /** The largest size that fits the width. */
  const write = (text: string, x: number, y: number, size: number, max: number, weight = 600) => {
    c.font = `${weight} ${size}px ${font}`;
    const fit = Math.min(size, (size * max) / c.measureText(text).width);
    c.font = `${weight} ${fit}px ${font}`;
    c.fillText(text, x, y);
  };

  c.fillStyle = look.color;
  c.fillRect(0, 0, W, B);
  if (look.picture) {
    const { width, height } = look.picture;
    const scale = Math.max(W / width, B / height);
    c.save();
    c.beginPath();
    c.rect(0, 0, W, B);
    c.clip();
    c.drawImage(look.picture, (W - width * scale) / 2, (B - height * scale) / 2, width * scale, height * scale);
    c.restore();
    // The words get a plain strip of the shop's colour, so they read on any picture.
    c.fillStyle = look.color;
    c.fillRect(0, B - 260, W, 260);
  }
  c.fillStyle = look.onColor;
  c.textBaseline = "middle";
  c.textAlign = "left";
  const y = look.picture ? B - 130 : B / 2;
  write(look.shopName, 120, y, look.picture ? 110 : 170, look.tierName ? 1350 : 2260);
  if (look.tierName) {
    c.textAlign = "right";
    write(look.tierName, W - 120, y, look.picture ? 110 : 150, 780);
  }

  c.fillStyle = "#ffffff";
  c.fillRect(0, B, W, H - B);
  c.textAlign = "center";
  look.buttons.forEach((b, i) => {
    const r = buttonBounds(i);
    const middle = r.x + r.width / 2;
    if (i > 0) {
      c.fillStyle = "#e7e5e4";
      c.fillRect(r.x - 2, r.y + 120, 4, r.height - 240);
    }
    c.save();
    c.translate(middle - 130, r.y + 170);
    c.scale(260 / 24, 260 / 24);
    c.strokeStyle = look.color;
    c.lineWidth = 1.5;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.stroke(new Path2D(ICONS[b]));
    c.restore();
    c.fillStyle = "#1c1917";
    write(MENU_BUTTON_LABEL[b], middle, r.y + 590, 110, r.width - 80);
  });
}

/** As a file the upload can take. */
export const menuFile = (canvas: HTMLCanvasElement) => new Promise<File>((resolve, reject) =>
  canvas.toBlob((b) => (b ? resolve(new File([b], "menu.png", { type: "image/png" })) : reject(new Error("วาดเมนูไม่สำเร็จ"))), "image/png"));
