/** Finds the dish each photo is of from its file name ("กะเพราหมูกรอบ (2).jpg"), so many can be added at once. */
const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\s_\-.,()[\]/'"]+/g, '');
const fileTitle = (name: string) => norm(name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\s_-]*(?:\(\d+\)|copy|สำเนา)\s*$/i, ''));

/** One dish id or null per file, never the same dish twice. */
export function matchPhotos(files: readonly string[], dishes: ReadonlyArray<{ id: string; name: string }>): (string | null)[] {
  const names = dishes.map((d) => ({ id: d.id, name: norm(d.name) })).filter((d) => d.name !== '');
  const used = new Set<string>();
  const out: (string | null)[] = files.map(() => null);
  const take = (find: (title: string) => string | null) => files.forEach((f, i) => {
    if (out[i] !== null) return;
    const id = find(fileTitle(f));
    if (id !== null && !used.has(id)) { used.add(id); out[i] = id; }
  });
  const only = (found: { id: string }[]) => (found.length === 1 ? found[0]!.id : null);
  take((t) => only(names.filter((d) => d.name === t)));
  // The longest dish name inside the file name: "menu01-ข้าวผัดกุ้ง" is not just ข้าวผัด.
  take((t) => {
    const inside = names.filter((d) => d.name.length >= 3 && t.includes(d.name));
    const longest = Math.max(0, ...inside.map((d) => d.name.length));
    return only(inside.filter((d) => d.name.length === longest));
  });
  // Or a file name that is part of one dish's name only.
  take((t) => (t.length >= 4 ? only(names.filter((d) => d.name.includes(t))) : null));
  return out;
}
