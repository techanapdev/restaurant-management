import { z } from "zod";

/** What an error boundary may send. Everything is scrubbed again on the server. */
export const ClientErrorBody = z.object({
  name: z.string().max(80).optional(),
  message: z.string().max(1000),
  stack: z.string().max(4000).optional(),
  digest: z.string().max(64).optional(),
  path: z.string().max(300),
});
export type ClientErrorBody = z.infer<typeof ClientErrorBody>;
