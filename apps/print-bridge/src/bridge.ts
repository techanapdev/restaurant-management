import { escposDocument } from "./escpos";
import { isPrivateIPv4, jobContent, jobStyle, type PrintJob } from "./jobs";

export interface BridgeDeps {
  /** Ask the server for waiting jobs (marks them as printing). */
  claim: () => Promise<PrintJob[]>;
  /** Report a job's result. */
  finish: (jobId: string, ok: boolean, error?: string) => Promise<void>;
  /** Send bytes to a printer. */
  send: (host: string, port: number, data: Uint8Array) => Promise<void>;
  codePage: number;
  /** The app's address, for links printed as QR codes. */
  serverUrl: string;
  allowAnyHost?: boolean;
  log?: (msg: string) => void;
  /** Wait between tries to report a printed job (tests pass a no-op). */
  wait?: (ms: number) => Promise<void>;
}

/** The server hands a job to another bridge 2 minutes after the claim: stop starting prints well before. */
const PRINT_WITHIN_MS = 90_000;

/**
 * One round: claim waiting jobs, print each, report back. Printers work side
 * by side, so one that is off does not hold up the others; jobs for the same
 * printer go in order, and once it fails the rest of its jobs are reported
 * failed without waiting on it again. The server retries them (up to 8
 * attempts, spaced out) or moves them to the backup printer.
 */
export async function printWaitingJobs(deps: BridgeDeps): Promise<number> {
  const startedAt = Date.now();
  const jobs = await deps.claim();
  const byPrinter = new Map<string, PrintJob[]>();
  for (const job of jobs) {
    const key = `${job.target.host}:${job.target.port}`;
    byPrinter.set(key, [...(byPrinter.get(key) ?? []), job]);
  }
  await Promise.all([...byPrinter.values()].map((own) => printInOrder(own, deps, startedAt)));
  return jobs.length;
}

async function printInOrder(jobs: PrintJob[], deps: BridgeDeps, startedAt: number) {
  let failure: string | null = null;
  for (const job of jobs) {
    const where = `${job.target.name} (${job.target.host}:${job.target.port})`;
    if (!failure && Date.now() - startedAt > PRINT_WITHIN_MS) failure = "พิมพ์ไม่ทันเวลา จะลองใหม่";
    if (!failure) {
      try {
        if (!deps.allowAnyHost && !isPrivateIPv4(job.target.host)) {
          throw new Error(`${job.target.host} ไม่ใช่ IP ในร้าน (ต้องเป็น 192.168.x.x, 10.x.x.x หรือ 172.16-31.x.x)`);
        }
        await deps.send(job.target.host, job.target.port, escposDocument(jobContent(job, deps.serverUrl), { codePage: deps.codePage, ...jobStyle(job) }));
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
      }
    }
    if (failure) {
      deps.log?.(`failed ${job.kind} on ${where}: ${failure}`);
      await deps.finish(job.id, false, failure).catch(() => undefined);
    } else {
      deps.log?.(`printed ${job.kind} on ${where}`);
      await reportPrinted(job, deps);
    }
  }
}

/** The slip is on paper: never report it as failed, or it would be printed again. */
async function reportPrinted(job: PrintJob, deps: BridgeDeps) {
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await deps.finish(job.id, true);
    } catch (err) {
      deps.log?.(`could not report ${job.kind} as printed: ${err instanceof Error ? err.message : String(err)}`);
      if (attempt < 3) await wait(1000 * attempt);
    }
  }
}
