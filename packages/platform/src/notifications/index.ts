// Channel-agnostic notifications. Implementations: LINE (via ../line), email, in-app.

export interface Notification {
  tenantId: string;
  recipient: { kind: 'staff'; userId: string } | { kind: 'customer'; customerRef: string };
  template: string;
  data: Record<string, unknown>;
}

export interface Notifier {
  send(n: Notification): Promise<{ delivered: boolean; channel: string }>;
}
