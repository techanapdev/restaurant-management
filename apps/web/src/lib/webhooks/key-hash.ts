import "server-only";
import { createHash } from "node:crypto";

/** Keys are 32 random bytes, so a plain hash is enough: there is nothing to guess. */
export const keyHash = (key: string) => createHash("sha256").update(key).digest("hex");
