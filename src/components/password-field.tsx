"use client";
import { Check, Eye, EyeOff } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

/** Password input with show/hide. With `isNew` it ticks off the rules the server enforces. */
export function PasswordField({ label, name = "password", isNew = false }: { label: string; name?: string; isNew?: boolean }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [show, setShow] = useState(false);
  const [value, setValue] = useState("");
  const rules = [
    ["At least 10 characters", value.length >= 10],
    ["Letters and numbers or symbols", /[a-z]/i.test(value) && /[^a-z]/i.test(value)],
  ] as const;

  useEffect(() => {
    const form = input.current?.form;
    const clear = () => setValue("");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="relative block">
        <input ref={input} id={id} name={name} type={show ? "text" : "password"} required maxLength={128} minLength={isNew ? 10 : undefined}
          autoComplete={isNew ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false}
          onChange={(e) => setValue(e.target.value)} className="input pr-11" />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
          className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-muted">
          {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        </button>
      </span>
      {isNew && (
        <ul className="grid gap-0.5 text-xs font-normal">
          {rules.map(([text, ok]) => (
            <li key={text} className={`flex items-center gap-1 ${ok ? "text-green-700" : "text-muted"}`}>
              <Check className={`size-3.5 ${ok ? "" : "opacity-30"}`} aria-hidden />{text}<span className="sr-only">{ok ? " met" : " not met"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
