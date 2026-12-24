"use client";
import { Dialog, ErrorNotice, Skeleton } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useQrImage } from "@/hooks/use-qr-image";
import * as feedbackApi from "./api-client";
import { feedbackUrl } from "./constants";

/** A paid bill's rating code for the customer to scan from the counter's screen. */
export function FeedbackQrDialog({ billId, onClose }: { billId: string; onClose: () => void }) {
  const { data, error, reload } = useLiveQuery(`feedback-link:${billId}`, () => feedbackApi.feedbackLink(billId), null);
  const image = useQrImage(data?.token ? feedbackUrl(window.location.origin, data.token) : null);
  return (
    <Dialog open size="sm" title="ให้ลูกค้าสแกนเพื่อให้คะแนน" description="ให้คะแนนได้ครั้งเดียวต่อบิล ภายใน 7 วัน" onClose={onClose}>
      {error ? <ErrorNotice message={error} onRetry={reload} />
        : data && !data.token ? <p className="text-sm text-stone-700">บิลนี้ให้คะแนนไม่ได้แล้ว หรือสาขาปิดรับคะแนนอยู่</p>
        // eslint-disable-next-line @next/next/no-img-element -- drawn on this device
        : image ? <img src={image} alt="QR ให้คะแนน" className="mx-auto size-64" /> : <Skeleton className="mx-auto size-64" />}
    </Dialog>
  );
}
