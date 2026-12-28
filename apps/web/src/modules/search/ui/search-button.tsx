import { Icon } from "@/components/ui";

/** Opens the search box: a search field on wide screens, an icon on phones. */
export function SearchButton({ shortcutLabel, onClick }: { shortcutLabel: string | null; onClick: () => void }) {
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-keyshortcuts={shortcutLabel?.startsWith("⌘") ? "Meta+K" : "Control+K"}
        className="hidden h-9 w-64 items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 text-sm text-stone-500 hover:border-stone-300 hover:bg-white md:flex lg:w-80"
      >
        <Icon name="search" size={16} />
        <span className="flex-1 truncate text-left">ค้นหาหน้า หน้าจอ หรือเมนู</span>
        {shortcutLabel && <kbd className="rounded border border-stone-200 bg-white px-1.5 font-sans text-xs text-stone-500">{shortcutLabel}</kbd>}
      </button>
      <button
        type="button"
        onClick={onClick}
        aria-label="ค้นหา"
        className="grid size-9 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 pointer-coarse:size-11 md:hidden"
      >
        <Icon name="search" size={19} />
      </button>
    </>
  );
}
