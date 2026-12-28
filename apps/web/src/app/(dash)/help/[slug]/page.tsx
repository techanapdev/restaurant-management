import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { HELP_ARTICLES, findHelpArticle, findHelpCategory } from "@/modules/help/articles";
import { ArticleView } from "@/modules/help/ui/article-view";

type Props = PageProps<"/help/[slug]">;

export function generateStaticParams() {
  return HELP_ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = findHelpArticle((await params).slug);
  return { title: article ? article.title : "ศูนย์ช่วยเหลือ" };
}

export default function HelpArticlePage({ params }: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <Article params={params} />
      </Suspense>
    </div>
  );
}

async function Article({ params }: Pick<Props, "params">) {
  const article = findHelpArticle((await params).slug);
  if (!article) notFound();
  const related = (article.related ?? []).map(findHelpArticle).filter((a) => a !== undefined);
  return <ArticleView article={article} category={findHelpCategory(article.category)} related={related} />;
}
