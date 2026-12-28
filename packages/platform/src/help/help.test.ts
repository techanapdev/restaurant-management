import { describe, expect, it } from "vitest";
import { checkHelpContent, helpArticleText, normalizeHelpText, searchHelp, type HelpArticle } from "./index";

const article = (over: Partial<HelpArticle>): HelpArticle => ({
  slug: "a",
  category: "c",
  title: "เปิดโต๊ะ",
  summary: "เปิดโต๊ะให้ลูกค้า",
  who: "แคชเชียร์",
  where: "สาขา › ผังโต๊ะ",
  steps: ["แตะโต๊ะว่าง"],
  keywords: [],
  ...over,
});

const ARTICLES = [
  article({ slug: "open-table", title: "เปิดโต๊ะและรับลูกค้า", keywords: ["นั่งโต๊ะ"] }),
  article({ slug: "checkout", title: "เช็กบิลและรับชำระ", summary: "ปิดบิลของโต๊ะ", keywords: ["จ่ายเงิน", "พร้อมเพย์"], steps: ["กด รับชำระ"] }),
  article({ slug: "printers", title: "ตั้งเครื่องพิมพ์", summary: "พิมพ์ใบเสร็จและใบครัว", where: "สาขา › ตั้งค่าสาขา › เครื่องพิมพ์", keywords: ["printer"] }),
];

describe("searchHelp", () => {
  it("finds Thai text inside words", () => {
    expect(searchHelp(ARTICLES, "บิล").map((h) => h.article.slug)).toContain("checkout");
  });

  it("ranks a title match above a body match", () => {
    const hits = searchHelp(ARTICLES, "โต๊ะ");
    expect(hits[0]!.article.slug).toBe("open-table");
  });

  it("needs every word", () => {
    expect(searchHelp(ARTICLES, "พร้อมเพย์ เครื่องพิมพ์")).toEqual([]);
    expect(searchHelp(ARTICLES, "ใบเสร็จ เครื่องพิมพ์").map((h) => h.article.slug)).toEqual(["printers"]);
  });

  it("ignores case, extra spaces and zero-width characters", () => {
    expect(searchHelp(ARTICLES, "  PRINTER ").map((h) => h.article.slug)).toEqual(["printers"]);
    expect(searchHelp(ARTICLES, "พร้อม\u200bเพย์").map((h) => h.article.slug)).toEqual(["checkout"]);
  });

  it("matches latin words only from their start", () => {
    const list = [article({ slug: "offline", title: "ออฟไลน์", keywords: ["offline"] }), article({ slug: "line", title: "เชื่อม LINE" })];
    expect(searchHelp(list, "line").map((h) => h.article.slug)).toEqual(["line"]);
    expect(searchHelp(list, "off").map((h) => h.article.slug)).toEqual(["offline"]);
  });

  it("treats regex characters in the query as text", () => {
    expect(searchHelp(ARTICLES, "printer(")).toEqual([]);
    expect(searchHelp(ARTICLES, "print.r")).toEqual([]);
  });

  it("returns nothing for an empty query", () => {
    expect(searchHelp(ARTICLES, "   ")).toEqual([]);
  });

  it("respects the limit", () => {
    expect(searchHelp(ARTICLES, "สาขา", 1)).toHaveLength(1);
  });
});

describe("normalizeHelpText", () => {
  it("collapses whitespace", () => {
    expect(normalizeHelpText(" A\n b ")).toBe("a b");
  });
});

describe("helpArticleText", () => {
  it("numbers the steps and lists the notes", () => {
    const text = helpArticleText(article({ steps: ["หนึ่ง", "สอง"], notes: ["ระวัง"] }));
    expect(text).toContain("1. หนึ่ง\n2. สอง");
    expect(text).toContain("- ระวัง");
  });
});

describe("checkHelpContent", () => {
  const categories = [{ id: "c", title: "หมวด", description: "" }];

  it("accepts good content", () => {
    expect(checkHelpContent(categories, ARTICLES)).toEqual([]);
  });

  it("reports duplicate slugs, bad links and unknown categories", () => {
    const problems = checkHelpContent(categories, [
      article({ slug: "x", related: ["nope"] }),
      article({ slug: "x" }),
      article({ slug: "Bad Slug", category: "z" }),
    ]);
    expect(problems).toEqual(expect.arrayContaining([
      "x: duplicate slug",
      "x: related nope not found",
      "Bad Slug: slug must be a-z 0-9 and dashes",
      "Bad Slug: unknown category z",
    ]));
  });
});
