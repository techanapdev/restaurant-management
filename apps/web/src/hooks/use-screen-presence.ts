"use client";
import { useEffect } from "react";
import { api } from "@/lib/api/client";
import { deviceId } from "@/lib/device-id";

const EVERY_MS = 60_000;
export type WorkScreen = "pos" | "floor" | "kitchen";

/**
 * Says this screen is open and connected, so the branch's status page lists it
 * and guests are told when nobody in the shop can see their order.
 */
export function useScreenPresence(branchId: string, screen: WorkScreen) {
  useEffect(() => {
    const say = () => void api(`/branches/${branchId}/screens`, { method: "POST", body: { screen, deviceId: deviceId() } }).catch(() => {});
    say();
    const timer = setInterval(say, EVERY_MS);
    return () => clearInterval(timer);
  }, [branchId, screen]);
}
