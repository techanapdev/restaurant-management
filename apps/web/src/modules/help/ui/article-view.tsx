import Link from "next/link";
import type { HelpArticle, HelpCategory } from "@rm/platform/help";
import { Card, Icon } from "@/components/ui";
import { helpHref } from "../articles";

/** One help article: who, where, the steps and what to watch out for. */
export function ArticleView({ article, category, related }: {
  article: HelpArticle;
  category?: HelpCategory;
  related: HelpArticle[];
}) {
  return (
    <article className="max-w-3xl space-y-6">
      <nav aria-label="ตำแหน่ง" className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
        <Link href="/help" className="hover:text-stone-900 hover:underline">ศูนย์ช่วยเหลือ</Link>
        {category && (
          <>
            <Icon name="chevron-right" size={14} />
            <span>{category.title}</span>
          </>
        )}
      </nav>

      <header>
        <h1 className="text-2xl font-semibold text-stone-900">{article.title}</h1>
        <p className="mt-1 text-stone-600">{article.summary}</p>
      </header>

      <dl className="grid gap-3 sm:grid-cols-2">
        <Card className="px-4 py-3">
          <dt className="text-xs font-medium text-stone-500">ใครทำได้</dt>
          <dd className="mt-0.5 text-sm text-stone-900">{article.who}</dd>
        </Card>
        <Card className="px-4 py-3">
          <dt className="text-xs font-medium text-stone-500">อยู่ที่ไหน</dt>
          <dd className="mt-0.5 text-sm text-stone-900">{article.where}</dd>
        </Card>
      </dl>

      <section aria-labelledby="steps">
        <h2 id="steps" className="mb-3 font-semibold text-stone-900">ทำอย่างไร</h2>
        <ol className="space-y-3">
          {article.steps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">{i + 1}</span>
              <span className="pt-0.5 text-stone-800">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      {article.notes && article.notes.length > 0 && (
        <section aria-labelledby="notes" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <h2 id="notes" className="mb-2 flex items-center gap-2 font-semibold text-amber-900">
            <Icon name="info" size={18} className="text-amber-600" />
            ข้อควรรู้
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-950">
            {article.notes.map((note, i) => <li key={i}>{note}</li>)}
          </ul>
        </section>
      )}

      {related.length > 0 && (
        <section aria-labelledby="related">
          <h2 id="related" className="mb-2 font-semibold text-stone-900">เรื่องที่เกี่ยวข้อง</h2>
          <ul className="space-y-1">
            {related.map((r) => (
              <li key={r.slug}>
                <Link href={helpHref(r.slug)} className="inline-flex min-h-9 items-center text-sm text-brand-700 hover:underline pointer-coarse:min-h-11">{r.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
