"use client";
import { useSyncExternalStore } from "react";
import { connection } from "@/lib/connection";

/** Can this device reach our server right now? See `connection` for how it is known. */
export const useOnline = () => useSyncExternalStore(connection.subscribe, connection.isOnline, () => true);
