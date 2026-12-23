import { PIN_LENGTH } from "@rm/platform/staff";

/** A new PIN: digits only, never more than six, with the number keypad on tablets. */
export function PinInput({ value, onChange, className, ...props }: Omit<React.ComponentProps<"input">, "value" | "onChange"> & {
  value: string;
  onChange: (pin: string) => void;
}) {
  return (
    <input required inputMode="numeric" autoComplete="off" pattern={`[0-9]{${PIN_LENGTH}}`} title={`ตัวเลข ${PIN_LENGTH} หลัก`}
      value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))} className={className} {...props} />
  );
}
