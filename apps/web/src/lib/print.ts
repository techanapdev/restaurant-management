/**
 * Print plain text (a kitchen ticket) on the device's default printer through
 * the browser. Run Chrome with --kiosk-printing on the POS to skip the dialog.
 * Works offline: nothing goes through the cloud.
 *
 * Network ESC/POS printers configured on a station (kitchen_stations.printer)
 * need a local print bridge; that transport can replace this one later
 * behind the same function signature.
 * `footer`: a picture (a QR code) under the text.
 */
export function printText(text: string, paperWidthMm = 58, footer?: { caption: string; imageSrc: string }): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(frame);

    const doc = frame.contentDocument!;
    const pre = doc.createElement("pre");
    pre.textContent = text; // textContent, never innerHTML: menu names are user data
    doc.head.innerHTML = `<style>
      @page { size: ${paperWidthMm}mm auto; margin: 2mm; }
      body { margin: 0; }
      pre { font: 13px/1.35 ui-monospace, monospace; white-space: pre-wrap; margin: 0; }
      figure { margin: 4mm 0 0; text-align: center; font: 13px/1.35 system-ui, sans-serif; }
      img { display: block; width: 26mm; height: 26mm; margin: 1mm auto 0; }
    </style>`;
    doc.body.appendChild(pre);
    let drawn = Promise.resolve();
    if (footer) {
      const figure = doc.createElement("figure");
      const img = doc.createElement("img");
      img.alt = "";
      img.src = footer.imageSrc;
      figure.append(footer.caption, img);
      doc.body.appendChild(figure);
      drawn = img.decode().catch(() => undefined); // printing before it is drawn leaves a blank square
    }

    const done = () => {
      clearTimeout(timer);
      frame.remove();
      resolve();
    };
    frame.contentWindow!.addEventListener("afterprint", done, { once: true });
    const timer = setTimeout(done, 60_000); // some browsers never fire afterprint
    void drawn.then(() => {
      frame.contentWindow!.focus();
      frame.contentWindow!.print();
    });
  });
}
