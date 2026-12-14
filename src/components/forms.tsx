"use client";
import { startTransition, useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/forms";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function ActionForm({ action, children, className = "grid gap-3", id }: { action: Action; children: React.ReactNode; className?: string; id?: string }) {
  const [state, submit, pending] = useActionState(action, undefined);
  return (
    <form
      id={id}
      className={className}
      aria-busy={pending}
      // Submitting manually keeps what the user typed when validation fails.
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(e.currentTarget, submitter);
        startTransition(() => submit(data));
      }}
      action={submit}
    >
      <fieldset disabled={pending} className="contents">{children}</fieldset>
      {state?.error && <p role="alert" className="col-span-full rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      {state?.ok && <p role="status" className="col-span-full rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">{state.ok}</p>}
      {state?.link && <input readOnly value={state.link} aria-label="Invitation link" className="input col-span-full font-mono text-xs" onFocus={(e) => e.target.select()} />}
    </form>
  );
}

export function SubmitButton({ children, className = "btn-primary", name, value, confirm }: {
  children: React.ReactNode; className?: string; name?: string; value?: string; confirm?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit" name={name} value={value} className={className} disabled={pending}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
    >
      {children}
    </button>
  );
}

export function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.floor((until - (now ?? until)) / 1000));
  const parts = [["Hrs", Math.floor(left / 3600)], ["Min", Math.floor((left % 3600) / 60)], ["Sec", left % 60]] as const;
  return (
    <div className="flex gap-2" aria-label="Time left on today's deals">
      {parts.map(([name, v]) => (
        <span key={name} className="min-w-14 rounded-xl bg-white px-2 py-1.5 text-center text-ink">
          <b className="block text-lg tabular-nums">{now === null ? "--" : String(v).padStart(2, "0")}</b>
          <span className="text-[10px] text-muted">{name}</span>
        </span>
      ))}
    </div>
  );
}
