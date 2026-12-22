/**
 * Print plain text (a kitchen ticket) on the device's default printer through
 * the browser. Run Chrome with --kiosk-printing on the POS to skip the dialog.
 * Works offline: nothing goes through the cloud.
 *
 * Network ESC/POS printers configured on a station (kitchen_stations.printer)
 * need a local print bridge; that transport can replace this one later
 * behind the same function signature.
 */
export function printText(text: string, paperWidthMm = 58): Promise<void> {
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
    </style>`;
    doc.body.appendChild(pre);

    const done = () => {
      clearTimeout(timer);
      frame.remove();
      resolve();
    };
    frame.contentWindow!.addEventListener("afterprint", done, { once: true });
    const timer = setTimeout(done, 60_000); // some browsers never fire afterprint
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
  });
}
