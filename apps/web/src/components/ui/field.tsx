import { cloneElement, isValidElement, useId } from "react";
import { cn } from "@/lib/cn";

const CONTROL = "block h-11 w-full rounded-lg border px-3 text-[0.95rem]";

/** Label + control + hint/error, with the ids wired for screen readers. */
export function Field({ label, hint, error, className, children }: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | null;
  className?: string;
  /** One input, select or textarea; it gets the id and aria attributes. */
  children: React.ReactElement<React.InputHTMLAttributes<HTMLInputElement>>;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const control = isValidElement(children)
    ? cloneElement(children, {
        id: children.props.id ?? id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error || hint ? hintId : undefined,
      })
    : children;
  return (
    <div className={className}>
      <label htmlFor={children.props.id ?? id} className="mb-1.5 block text-sm font-medium text-stone-700">{label}</label>
      {control}
      {(error || hint) && (
        <p id={hintId} className={cn("mt-1.5 text-xs", error ? "text-red-700" : "text-stone-500")}>{error ?? hint}</p>
      )}
    </div>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(CONTROL, className)} {...props} />;
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("block w-full rounded-lg border px-3 py-2.5 text-[0.95rem]", className)} {...props} />;
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

/**
 * A native select (the platform picker is the best one on iPad and phones), styled to match.
 * Options as data, or as children for <optgroup>s.
 */
export function Select<T extends string>({ options, className, children, ...props }: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
  options?: ReadonlyArray<SelectOption<T>>;
  children?: React.ReactNode;
}) {
  return (
    <select className={cn(CONTROL, "cursor-pointer", className)} {...props}>
      {options?.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
      {children}
    </select>
  );
}
