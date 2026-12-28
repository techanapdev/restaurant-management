"use client";
import { useCallback, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { SearchEntry } from "./schema";
import { useSearch } from "./hooks/use-search";
import { useSearchShortcut } from "./hooks/use-search-shortcut";
import { CommandPalette } from "./ui/command-palette";
import { SearchButton } from "./ui/search-button";

/**
 * The search in the top bar. Inside a shop it finds that shop's screens, pages and dishes; anywhere
 * it finds the user's shops and own pages. `homeTenantId` is the shop to search outside any shop's
 * pages (when the user has only one).
 */
export function SearchBox({ everywhere, homeTenantId }: { everywhere: SearchEntry[]; homeTenantId: string | null }) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  const shortcut = useSearchShortcut(toggle);

  const inShop = path.match(/^\/t\/([^/]+)(?:\/b\/([^/]+))?/);
  const tenantId = inShop?.[1] ?? homeTenantId;
  const { query, setQuery, reset, retry, results, loading, error } = useSearch({
    tenantId,
    branchId: inShop?.[2] ?? null,
    everywhere,
    open,
  });

  const close = () => {
    setOpen(false);
    reset();
  };
  const pick = (entry: SearchEntry) => {
    close();
    router.push(entry.href);
  };

  return (
    <>
      <SearchButton shortcutLabel={shortcut?.label ?? null} onClick={() => setOpen(true)} />
      <CommandPalette
        open={open}
        query={query}
        onQuery={setQuery}
        results={results}
        loading={loading}
        error={error}
        onRetry={retry}
        shortcutLabel={shortcut?.label ?? null}
        onPick={pick}
        onClose={close}
      />
    </>
  );
}
