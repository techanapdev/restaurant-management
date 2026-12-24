const PROBE_MS = 5_000;

/**
 * Can this device reach our server? The browser only knows about its own
 * network: the shop's Wi-Fi can be up while the line behind it is down. Every
 * API call reports here; after one gets no answer, the health check is asked,
 * and again every 5 s until it answers.
 */
class Connection {
  private reachable = true;
  private probing = false;
  private listeners = new Set<() => void>();

  isOnline = () => navigator.onLine && this.reachable;

  subscribe = (listener: () => void) => {
    if (this.listeners.size === 0) {
      window.addEventListener("online", this.onNetwork);
      window.addEventListener("offline", this.emit);
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size > 0) return;
      window.removeEventListener("online", this.onNetwork);
      window.removeEventListener("offline", this.emit);
    };
  };

  answered = () => this.set(true);

  /** One lost call can be a slow page: the health check decides. */
  noAnswer = () => void this.probe();

  private onNetwork = () => {
    this.emit();
    void this.probe();
  };

  private async probe() {
    if (this.probing || typeof window === "undefined") return;
    this.probing = true;
    try {
      while (!(await healthy())) {
        this.set(false);
        await new Promise((r) => setTimeout(r, PROBE_MS));
      }
      this.set(true);
    } finally {
      this.probing = false;
    }
  }

  private set(reachable: boolean) {
    if (this.reachable === reachable) return;
    this.reachable = reachable;
    this.emit();
  }

  private emit = () => {
    for (const l of this.listeners) l();
  };
}

const healthy = () =>
  fetch("/api/v1/health", { cache: "no-store", signal: AbortSignal.timeout(PROBE_MS) }).then((r) => r.ok, () => false);

export const connection = new Connection();
