/** One code on paper. */
export interface QrLabel {
  imageSrc: string;
  title: string;
  subtitle: string;
}

/** roll: one per 80 mm slip. a4: several on a sheet, to cut out or print on sticker paper. */
export type QrPaper = "roll" | "a4";

const CSS: Record<QrPaper, string> = {
  roll: `
    @page { size: 80mm auto; margin: 4mm; }
    main { display: block; }
    section { break-after: page; }
    section:last-child { break-after: auto; }
    h1 { font-size: 28px; }
    img { width: 60mm; height: 60mm; }`,
  a4: `
    @page { size: A4; margin: 10mm; }
    main { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
    section { break-inside: avoid; border: 1px dashed #bbb; padding: 4mm; }
    h1 { font-size: 24px; }
    img { width: 48mm; height: 48mm; }`,
};

/**
 * Print QR codes through the browser. Built with DOM APIs and textContent
 * only: labels are user data, never parsed as HTML.
 */
export async function printQrLabels(labels: QrLabel[], paper: QrPaper) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);

  const doc = frame.contentDocument!;
  const style = doc.createElement("style");
  style.textContent = `
    body { margin: 0; font-family: system-ui, sans-serif; text-align: center; }
    h1 { margin: 0 0 4px; overflow-wrap: anywhere; }
    p { font-size: 13px; margin: 4px 0; }${CSS[paper]}`;
  doc.head.appendChild(style);

  const main = doc.createElement("main");
  const images = labels.map(({ imageSrc, title, subtitle }) => {
    const section = doc.createElement("section");
    const h1 = doc.createElement("h1");
    h1.textContent = title;
    const img = doc.createElement("img");
    img.alt = "";
    img.src = imageSrc;
    const p = doc.createElement("p");
    p.textContent = subtitle;
    section.append(h1, img, p);
    main.append(section);
    return img;
  });
  doc.body.append(main);

  // Printing before every image is drawn leaves blank squares on paper.
  await Promise.all(images.map((img) => img.decode().catch(() => undefined)));
  const done = () => frame.remove();
  frame.contentWindow!.addEventListener("afterprint", done, { once: true });
  setTimeout(done, 60_000); // some browsers never fire afterprint
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
}
