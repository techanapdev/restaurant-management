import type { Metadata } from "next";
import { NotFoundView } from "@/components/status-view";

export const metadata: Metadata = { title: "ไม่พบหน้านี้" };

export default function NotFound() {
  return <NotFoundView />;
}
