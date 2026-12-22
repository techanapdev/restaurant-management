/**
 * Print a table's QR sticker through the browser. Built with DOM APIs and
 * textContent only: labels are user data, never parsed as HTML.
 */
export function printQrSticker({ imageSrc, title, subtitle }: { imageSrc: string; title: string; subtitle: string }) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);

  const doc = frame.contentDocument!;
  const style = doc.createElement("style");
  style.textContent = `
    @page { size: 80mm auto; margin: 4mm; }
    body { margin: 0; font-family: system-ui, sans-serif; text-align: center; }
    h1 { font-size: 28px; margin: 0 0 4px; }
    p { font-size: 13px; margin: 4px 0; }
    img { width: 60mm; height: 60mm; }`;
  doc.head.appendChild(style);

  const h1 = doc.createElement("h1");
  h1.textContent = title;
  const img = doc.createElement("img");
  img.alt = "";
  const p = doc.createElement("p");
  p.textContent = subtitle;
  doc.body.append(h1, img, p);

  const done = () => frame.remove();
  img.onload = () => {
    frame.contentWindow!.addEventListener("afterprint", done, { once: true });
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    setTimeout(done, 60_000); // some browsers never fire afterprint
  };
  img.src = imageSrc;
}
