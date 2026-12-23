import { ApiRequestError } from "./api/client";

export const PREVIEW_MESSAGE = "นี่คือตัวอย่าง จึงไม่มีอะไรถูกส่งหรือบันทึก";

/** Stands in for every change on a customer page shown as a preview. */
export const refuseInPreview = (): Promise<never> =>
  Promise.reject(new ApiRequestError(422, { code: "rule_violation", message: PREVIEW_MESSAGE }));
