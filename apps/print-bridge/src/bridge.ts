import { escposDocument } from "./escpos";
import { isPrivateIPv4, jobStyle, jobText, type PrintJob } from "./jobs";

export interface BridgeDeps {
  /** Ask the server for waiting jobs (marks them as printing). */
  claim: () => Promise<PrintJob[]>;
  /** Report a job's result. */
  finish: (jobId: string, ok: boolean, error?: string) => Promise<void>;
  /** Send bytes to a printer. */
  send: (host: string, port: number, data: Uint8Array) => Promise<void>;
  codePage: number;
  allowAnyHost?: boolean;
  log?: (msg: string) => void;
}

/**
 * One round: claim waiting jobs, print each, report back. Jobs for the same
 * printer go in order; a failed one is reported and retried by the server
 * (up to 8 attempts, spaced out) without holding up the others.
 */
export async function printWaitingJobs(deps: BridgeDeps): Promise<number> {
  const jobs = await deps.claim();
  for (const job of jobs) {
    const where = `${job.target.name} (${job.target.host}:${job.target.port})`;
    try {
      if (!deps.allowAnyHost && !isPrivateIPv4(job.target.host)) {
        throw new Error(`${job.target.host} ไม่ใช่ IP ในร้าน (ต้องเป็น 192.168.x.x, 10.x.x.x หรือ 172.16-31.x.x)`);
      }
      await deps.send(job.target.host, job.target.port, escposDocument(jobText(job), { codePage: deps.codePage, ...jobStyle(job) }));
      await deps.finish(job.id, true);
      deps.log?.(`printed ${job.kind} on ${where}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      deps.log?.(`failed ${job.kind} on ${where}: ${message}`);
      await deps.finish(job.id, false, message).catch(() => undefined);
    }
  }
  return jobs.length;
}
