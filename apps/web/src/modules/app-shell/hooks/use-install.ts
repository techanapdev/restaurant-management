"use client";
import { useSyncExternalStore } from "react";
import { askToInstall, isInstalled, onInstallChange } from "../lib/install-prompt";

/** `installed` is true on the server, so nothing about installing flashes inside the app. */
export function useInstall() {
  return { installed: useSyncExternalStore(onInstallChange, isInstalled, () => true), install: askToInstall };
}
