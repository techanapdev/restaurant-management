/**
 * Help centre articles: how to do each thing in the app, written for shop staff.
 * The content lives in the app (`apps/web/src/modules/help/content.ts`); these are the shape and
 * the search, kept pure so a search box, the AI assistant or an export can use them alike.
 */

export interface HelpCategory {
  id: string;
  title: string;
  description: string;
}

export interface HelpArticle {
  /** URL part, a-z 0-9 and dashes. */
  slug: string;
  category: string;
  title: string;
  /** One sentence: what this lets you do. */
  summary: string;
  /** Who can do it, in plain words (roles, plan). */
  who: string;
  /** Where it is in the menus, e.g. "สาขา › ตั้งค่าสาขา › เครื่องพิมพ์". */
  where: string;
  steps: string[];
  /** Rules, limits and things that can't be undone. */
  notes?: string[];
  /** Other words people may search with. */
  keywords: string[];
  related?: string[];
}

export interface HelpHit {
  article: HelpArticle;
  score: number;
}

/** Lower case, one space between words, no zero-width characters (Thai keyboards add them). */
export function normalizeHelpText(text: string): string {
  return text.toLowerCase().replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim();
}

// Where a word is found says how well the article fits.
const WEIGHT = { title: 8, keywords: 5, summary: 3, where: 2, body: 1 } as const;

/**
 * Articles that contain every word of the query, best first.
 * Thai is written without spaces, so each word is matched as part of the text, not as a whole word.
 */
export function searchHelp(articles: readonly HelpArticle[], query: string, limit = 20): HelpHit[] {
  const terms = normalizeHelpText(query).split(" ").filter(Boolean).slice(0, 8);
  if (terms.length === 0) return [];
  const hits: HelpHit[] = [];
  for (const article of articles) {
    const fields = {
      title: normalizeHelpText(article.title),
      keywords: normalizeHelpText(article.keywords.join(" ")),
      summary: normalizeHelpText(article.summary),
      where: normalizeHelpText(article.where),
      body: normalizeHelpText([article.who, ...article.steps, ...(article.notes ?? [])].join(" ")),
    };
    let score = 0;
    let all = true;
    for (const term of terms) {
      const found = matcher(term);
      let best = 0;
      for (const [field, text] of Object.entries(fields) as [keyof typeof WEIGHT, string][]) {
        if (found(text)) best = Math.max(best, WEIGHT[field]);
      }
      if (best === 0) { all = false; break; }
      score += best;
    }
    if (!all) continue;
    // A title that starts with the query reads as the answer.
    if (fields.title.startsWith(terms.join(" "))) score += 4;
    hits.push({ article, score });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title, "th"))
    .slice(0, limit);
}

/**
 * Thai has no spaces between words, so a Thai word may sit anywhere in the text.
 * A latin word must start a word: "line" should not find "offline", nor "vat" "avatar".
 */
function matcher(term: string): (text: string) => boolean {
  if (!/^[a-z0-9]/.test(term)) return (text) => text.includes(term);
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = new RegExp(`(^|[^a-z0-9])${escaped}`);
  return (text) => start.test(text);
}

/** One article as plain text, for an AI assistant to read or for an export. */
export function helpArticleText(article: HelpArticle): string {
  return [
    `# ${article.title}`,
    article.summary,
    `ใครทำได้: ${article.who}`,
    `อยู่ที่: ${article.where}`,
    "ขั้นตอน:",
    ...article.steps.map((s, i) => `${i + 1}. ${s}`),
    ...(article.notes?.length ? ["ข้อควรรู้:", ...article.notes.map((n) => `- ${n}`)] : []),
  ].join("\n");
}

/** Problems that would break links or search; empty when the content is fine. */
export function checkHelpContent(categories: readonly HelpCategory[], articles: readonly HelpArticle[]): string[] {
  const problems: string[] = [];
  const categoryIds = new Set(categories.map((c) => c.id));
  const slugs = new Set<string>();
  for (const a of articles) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug)) problems.push(`${a.slug}: slug must be a-z 0-9 and dashes`);
    if (slugs.has(a.slug)) problems.push(`${a.slug}: duplicate slug`);
    slugs.add(a.slug);
    if (!categoryIds.has(a.category)) problems.push(`${a.slug}: unknown category ${a.category}`);
    if (a.steps.length === 0) problems.push(`${a.slug}: no steps`);
    for (const field of ["title", "summary", "who", "where"] as const) {
      if (!a[field].trim()) problems.push(`${a.slug}: empty ${field}`);
    }
  }
  for (const a of articles) {
    for (const r of a.related ?? []) if (!slugs.has(r)) problems.push(`${a.slug}: related ${r} not found`);
  }
  for (const c of categories) {
    if (!articles.some((a) => a.category === c.id)) problems.push(`category ${c.id} has no articles`);
  }
  return problems;
}
