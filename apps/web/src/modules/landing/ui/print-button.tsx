"use client";
import { Button } from "@/components/ui";

export function PrintButton() {
  return <Button variant="secondary" onClick={() => window.print()}>พิมพ์เช็กลิสต์</Button>;
}
