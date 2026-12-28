import type { HelpArticle, HelpCategory } from "@rm/platform/help";
import { HELP_ARTICLES, HELP_CATEGORIES } from "./content";

export { HELP_ARTICLES, HELP_CATEGORIES };

/** Where an article lives; other features (search, tour tips) can link here too. */
export const helpHref = (slug: string) => `/help/${slug}`;

export function findHelpArticle(slug: string): HelpArticle | undefined {
  return HELP_ARTICLES.find((a) => a.slug === slug);
}

export function findHelpCategory(id: string): HelpCategory | undefined {
  return HELP_CATEGORIES.find((c) => c.id === id);
}

export function articlesIn(categoryId: string): HelpArticle[] {
  return HELP_ARTICLES.filter((a) => a.category === categoryId);
}
