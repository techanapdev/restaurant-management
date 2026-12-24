"use client";
import { useMemo, useState } from "react";
import { baht, foodCostPercent, recipeCost, toBaht } from "@rm/restaurant";
import { Badge, Button, Card, Dialog, EmptyState, Icon, Input, Tabs } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import { num, thb } from "@/lib/format";
import * as stockApi from "./api-client";
import type { Dish, Ingredient, IngredientBook } from "./schema";
import { IngredientForm } from "./ui/ingredient-form";
import { RecipeForm } from "./ui/recipe-form";

type Editing = { kind: "ingredient"; ingredient: Ingredient | null } | { kind: "recipe"; dish: Dish };

/** The brand's ingredients, and what each dish uses. */
export function IngredientsScreen({ tenantId, book }: { tenantId: string; book: IngredientBook }) {
  const { save, busy, error, clear } = useSave();
  const [tab, setTab] = useState<"recipes" | "ingredients">(book.ingredients.length === 0 ? "ingredients" : "recipes");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const costs = useMemo(() => new Map(book.ingredients.map((i) => [i.id, i.unitCost])), [book]);
  const find = search.trim().toLowerCase();
  const has = (name: string) => name.toLowerCase().includes(find);
  const ingredients = book.ingredients.filter((i) => has(i.name));
  const dishes = book.dishes.filter((d) => has(d.name));
  const withRecipe = book.dishes.filter((d) => d.recipe.length > 0).length;
  const close = () => { if (!busy) { clear(); setEditing(null); } };
  const done = (ok: boolean) => { if (ok) setEditing(null); };

  return (
    <div className="space-y-4">
      <Tabs label="วัตถุดิบและสูตร" value={tab} onChange={setTab}
        options={[{ value: "recipes", label: `สูตร (${num(withRecipe)}/${num(book.dishes.length)} เมนู)` }, { value: "ingredients", label: `วัตถุดิบ (${num(book.ingredients.length)})` }]} />
      <div className="flex flex-wrap items-center gap-3">
        <Input type="search" aria-label="ค้นหา" placeholder={tab === "recipes" ? "ค้นหาเมนู" : "ค้นหาวัตถุดิบ"} className="min-w-0 flex-1 basis-56"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button onClick={() => setEditing({ kind: "ingredient", ingredient: null })}><Icon name="plus" size={18} />เพิ่มวัตถุดิบ</Button>
      </div>

      {tab === "ingredients" ? (
        ingredients.length === 0 ? (
          <Card><EmptyState icon="utensils" title={find ? "ไม่พบวัตถุดิบ" : "ยังไม่มีวัตถุดิบ"}>
            {!find && "เริ่มจากของที่หมดแล้วขายไม่ได้ เช่น เนื้อสัตว์ ไข่ เส้น ไม่ต้องใส่ครบทุกอย่างในครัว"}
          </EmptyState></Card>
        ) : (
          <Card><ul className="divide-y divide-stone-100">
            {ingredients.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900">{i.name}{!i.active && <Badge className="ml-2">เลิกใช้</Badge>}</p>
                  <p className="text-sm text-stone-600">
                    {i.unitCost === null ? "ยังไม่มีราคา" : `${thb(i.unitCost)} ต่อ${i.unit}`} · {i.dishes > 0 ? `ใช้ใน ${num(i.dishes)} เมนู` : "ยังไม่อยู่ในสูตรไหน"}
                  </p>
                </div>
                <Button size="sm" variant="secondary" aria-label={`แก้ไข ${i.name}`} onClick={() => setEditing({ kind: "ingredient", ingredient: i })}>แก้ไข</Button>
              </li>
            ))}
          </ul></Card>
        )
      ) : dishes.length === 0 ? (
        <Card><EmptyState icon="utensils" title={find ? "ไม่พบเมนู" : "ยังไม่มีเมนู"} /></Card>
      ) : (
        <Card><ul className="divide-y divide-stone-100">
          {dishes.map((d) => {
            const cost = recipeCost(d.recipe.map((l) => ({ qty: l.qty, unitCost: costs.get(l.ingredientId) ?? null })));
            const percent = cost === null ? null : foodCostPercent(cost, baht(d.price));
            return (
              <li key={d.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900">{d.name}</p>
                  <p className="text-sm text-stone-600">
                    {d.recipe.length === 0 ? "ยังไม่มีสูตร ขายแล้วไม่ตัดสต็อก" : `${num(d.recipe.length)} วัตถุดิบ`}
                    {cost !== null && ` · ต้นทุน ${thb(toBaht(cost))}${percent === null ? "" : ` (${percent}%)`}`}
                  </p>
                </div>
                <Button size="sm" variant="secondary" aria-label={`สูตรของ ${d.name}`} disabled={book.ingredients.length === 0}
                  onClick={() => setEditing({ kind: "recipe", dish: d })}>{d.recipe.length === 0 ? "ใส่สูตร" : "แก้สูตร"}</Button>
              </li>
            );
          })}
        </ul></Card>
      )}

      {editing?.kind === "ingredient" && (
        <Dialog open title={editing.ingredient ? editing.ingredient.name : "เพิ่มวัตถุดิบ"} onClose={close} size="sm">
          <IngredientForm initial={editing.ingredient} busy={busy} error={error}
            onSave={(body) => void save("บันทึกแล้ว", () => (editing.ingredient
              ? stockApi.updateIngredient(tenantId, editing.ingredient.id, body) : stockApi.createIngredient(tenantId, body))).then(done)} />
        </Dialog>
      )}
      {editing?.kind === "recipe" && (
        <Dialog open title={editing.dish.name} description={`ใช้อะไรบ้างต่อ 1 จาน ขายที่ ${thb(editing.dish.price)}`} onClose={close}>
          <RecipeForm dish={editing.dish} ingredients={book.ingredients} busy={busy} error={error}
            onSave={(body) => void save("บันทึกสูตรแล้ว", () => stockApi.saveRecipe(editing.dish.id, body)).then(done)} />
        </Dialog>
      )}
    </div>
  );
}
