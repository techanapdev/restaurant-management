"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { searchHelp } from "@rm/platform/help";
import { Card, EmptyState, Icon, Input } from "@/components/ui";
import { HELP_ARTICLES, HELP_CATEGORIES, articlesIn, helpHref } from "../articles";

/** Search box over every article; without a query, the articles grouped by topic. */
export function HelpCenter() {
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const deferred = useDeferredValue(query);
  const hits = deferred.trim() ? searchHelp(HELP_ARTICLES, deferred) : null;

  const change = (value: string) => {
    setQuery(value);
    // Keep the search in the address so it can be shared or reopened.
    const url = new URL(window.location.href);
    if (value.trim()) url.searchParams.set("q", value);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="space-y-6">
      <div className="relative max-w-xl">
        <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
        <Input
          type="search"
          value={query}
          onChange={(e) => change(e.target.value)}
          placeholder="อยากทำอะไร เช่น แยกบิล เพิ่มพนักงาน ปิดรอบ"
          aria-label="ค้นหาวิธีใช้"
          maxLength={100}
          className="pl-10"
          autoFocus
        />
      </div>

      {hits ? (
        hits.length > 0 ? (
          <section aria-label="ผลการค้นหา" className="space-y-2">
            <p className="text-sm text-stone-600" aria-live="polite">พบ {hits.length} เรื่อง</p>
            <ul className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white">
              {hits.map(({ article }) => (
                <li key={article.slug}>
                  <Link href={helpHref(article.slug)} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-stone-900">{article.title}</span>
                      <span className="block truncate text-sm text-stone-600">{article.summary}</span>
                    </span>
                    <Icon name="chevron-right" size={16} className="shrink-0 text-stone-400" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <Card>
            <EmptyState title="ยังไม่มีเรื่องที่ตรงกับคำนี้" icon="search">
              ลองใช้คำที่สั้นลง หรือคำที่เห็นบนปุ่มในหน้าจอ เช่น “เช็กบิล” หรือ “เครื่องพิมพ์”
            </EmptyState>
          </Card>
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {HELP_CATEGORIES.map((c) => (
            <Card key={c.id} className="p-5">
              <h2 className="font-semibold text-stone-900">{c.title}</h2>
              <p className="mt-0.5 text-sm text-stone-600">{c.description}</p>
              <ul className="mt-3 space-y-1">
                {articlesIn(c.id).map((a) => (
                  <li key={a.slug}>
                    <Link href={helpHref(a.slug)} className="inline-flex min-h-9 items-center text-sm text-brand-700 hover:underline pointer-coarse:min-h-11">
                      {a.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
