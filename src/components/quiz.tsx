"use client";
import { Gift, Truck, Tag, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { finishQuiz, startQuiz } from "@/actions/growth";

export type QuizData = {
  categories: { slug: string; name: string }[];
  questions: { id: string; prompt: string; options: string[] }[];
};

const choice = "w-full cursor-pointer border border-line bg-white p-3 text-left text-sm font-semibold hover:border-brand hover:bg-brand-soft";

/** Short questions, then an emailed code, then a real single-use voucher. */
export function Quiz({ categories, questions, onDone }: QuizData & { onDone?: () => void }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [email, setEmail] = useState("");
  const [stage, setStage] = useState<"ask" | "code" | "won">("ask");
  const [error, setError] = useState("");
  const [voucher, setVoucher] = useState({ code: "", summary: "" });
  const [busy, start] = useTransition();
  const total = 2 + questions.length + 1;

  const pick = (key: string, value: string) => {
    setAnswers((a) => ({ ...a, [key]: value }));
    setStep((s) => s + 1);
  };

  const send = (form: FormData) => start(async () => {
    setError("");
    if (stage === "ask") {
      const typed = String(form.get("email"));
      const data = new FormData();
      data.set("email", typed);
      for (const [k, v] of Object.entries(answers)) data.set(k, v);
      const result = await startQuiz(undefined, data);
      if (result?.error) return setError(result.error);
      setEmail(typed);
      setStage("code");
    } else {
      form.set("email", email);
      const result = await finishQuiz(undefined, form);
      if (result?.error) return setError(result.error);
      setVoucher({ code: result?.link ?? "", summary: result?.ok ?? "" });
      setStage("won");
      onDone?.();
    }
  });
  const submit = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); send(new FormData(e.currentTarget)); };

  if (stage === "won") {
    return (
      <div className="grid gap-2 text-center">
        <Gift className="mx-auto size-10 text-brand" aria-hidden />
        <h2>{voucher.summary}</h2>
        <code className="border-2 border-dashed border-brand p-3 text-2xl font-black tracking-widest text-brand select-all">{voucher.code}</code>
        <p className="text-xs text-muted">Also sent to your email. Use that email address at checkout.</p>
        <Link href="/deals" onClick={onDone} className="btn-primary">Shop now</Link>
      </div>
    );
  }

  const progress = stage === "code" ? total : step + 1;
  const question = questions[step - 2];
  return (
    <div className="grid gap-3">
      <div className="h-1 bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={progress}>
        <div className="h-1 bg-brand transition-all" style={{ width: `${(progress / total) * 100}%` }} />
      </div>

      {stage === "ask" && step === 0 && (
        <>
          <h2>What would you rather pay less for?</h2>
          <button type="button" className={`${choice} flex items-center gap-3`} onClick={() => pick("perk", "delivery")}><Truck className="size-6 text-brand" aria-hidden /> Delivery</button>
          <button type="button" className={`${choice} flex items-center gap-3`} onClick={() => pick("perk", "discount")}><Tag className="size-6 text-brand" aria-hidden /> The product itself</button>
        </>
      )}
      {stage === "ask" && step === 1 && (
        <>
          <h2>What are you shopping for?</h2>
          <div className="grid grid-cols-2 gap-1">
            {categories.map((c) => <button type="button" key={c.slug} className={choice} onClick={() => pick("interest", c.slug)}>{c.name}</button>)}
          </div>
        </>
      )}
      {stage === "ask" && question && (
        <>
          <h2>{question.prompt}</h2>
          {question.options.map((o) => <button type="button" key={o} className={choice} onClick={() => pick(`q_${question.id}`, o)}>{o}</button>)}
        </>
      )}
      {stage === "ask" && step === total - 1 && (
        <form onSubmit={submit} className="grid gap-2">
          <h2>Where should we send your voucher?</h2>
          <input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="Email address" aria-label="Email address" className="input" />
          <button className="btn-primary" disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button>
          <p className="text-xs text-muted">We keep your answers to suggest offers. <Link href="/privacy" className="link">Privacy policy</Link></p>
        </form>
      )}
      {stage === "code" && (
        <form onSubmit={submit} className="grid gap-2">
          <h2>Enter your code</h2>
          <p className="text-sm text-muted">Sent to {email}.</p>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required aria-label="6-digit code" className="input text-center text-xl tracking-[0.5em]" />
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" className="mt-0.5 size-4 accent-brand" /> Also email me deals. I can unsubscribe any time.</label>
          <button className="btn-primary" disabled={busy}>{busy ? "Checking…" : "Unlock my voucher"}</button>
        </form>
      )}

      {error && <p role="alert" className="bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {stage === "ask" && step > 0 && <button type="button" className="link w-fit cursor-pointer text-xs" onClick={() => setStep(step - 1)}>Back</button>}
    </div>
  );
}

const QUIET = ["/checkout", "/pay", "/login", "/register", "/two-factor", "/welcome", "/save", "/terms", "/privacy", "/data-deletion", "/unsubscribe", "/forgot-password", "/reset-password", "/sell"];
const KEY = "mk_quiz";

/** Opens once for a new visitor; after closing it waits a week, leaving a small tab to reopen. */
export function QuizPopup(data: QuizData) {
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<"waiting" | "closed" | "done">("waiting");
  const quiet = QUIET.some((p) => path === p || path.startsWith(`${p}/`));

  const remember = (days: number) => {
    try { localStorage.setItem(KEY, String(Date.now() + days * 86_400_000)); } catch { /* storage blocked */ }
  };
  const open = () => { if (!dialog.current?.open) dialog.current?.showModal(); };

  useEffect(() => {
    if (quiet) return;
    let until = 0;
    try { until = Number(localStorage.getItem(KEY)); } catch { /* storage blocked */ }
    if (until > Date.now()) { setState("closed"); return; }
    const timer = setTimeout(open, 4000);
    return () => clearTimeout(timer);
  }, [quiet]);

  if (quiet) return null;
  return (
    <>
      {state === "closed" && (
        <button type="button" onClick={open} className="fixed bottom-20 left-0 z-30 flex cursor-pointer items-center gap-1 bg-ink py-2 pr-3 pl-2 text-xs font-bold text-white shadow-lg sm:bottom-4">
          <Gift className="size-4 text-amber-300" aria-hidden /> Pay less
        </button>
      )}
      <dialog
        ref={dialog}
        aria-label="Pay less on your order"
        onClose={() => { if (state !== "done") { setState("closed"); remember(7); } }}
        className="m-auto mb-0 max-h-[85dvh] w-full max-w-full overflow-y-auto p-0 text-ink backdrop:bg-black/60 sm:mb-auto sm:max-w-md"
      >
        <div className="flex items-start justify-between gap-3 bg-brand p-4 text-white">
          <div>
            <p className="text-lg font-black">Let&apos;s get your price down</p>
            <p className="text-sm text-red-100">A few quick questions, then a voucher on us.</p>
          </div>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="cursor-pointer p-1"><X className="size-5" /></button>
        </div>
        <div className="p-4"><Quiz {...data} onDone={() => { setState("done"); remember(365); }} /></div>
      </dialog>
    </>
  );
}
