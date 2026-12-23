/** Top of every customer page: the shop's cover (when it has one), logo and name. */
export function ShopBanner({ name, note, logoUrl, coverUrl, children }: {
  name: string;
  /** Under the name: branch, table. */
  note?: React.ReactNode;
  logoUrl: string | null;
  coverUrl: string | null;
  /** Right of the name. */
  children?: React.ReactNode;
}) {
  return (
    <div>
      {/* eslint-disable-next-line @next/next/no-img-element -- public picture from Storage, already resized */}
      {coverUrl && <img src={coverUrl} alt="" className="aspect-[5/2] w-full bg-stone-100 object-cover" />}
      <div className="flex items-center gap-3 px-4 pt-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- small public logo from Storage */}
        {logoUrl && <img src={logoUrl} alt="" width={48} height={48} className="size-12 shrink-0 rounded-[var(--brand-radius,0.5rem)] bg-white object-cover" />}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold">{name}</h1>
          {note && <p className="text-sm opacity-70">{note}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}
