/** One part of the member page: a ruled section, not a card. */
export function MemberCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-stone-200 pt-5 first:border-t-0 [[role=tablist]+&]:border-t-0 [[role=tablist]+&]:pt-1">
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}
