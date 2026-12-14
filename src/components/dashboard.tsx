import Link from "next/link";
import { logout } from "@/actions/auth";

export function DashboardShell({ title, who, links, children }: {
  title: string; who: string; links: { href: string; label: string; count?: number }[]; children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[230px_1fr]">
      <aside className="bg-ink text-neutral-300 lg:min-h-screen">
        <div className="flex items-center justify-between gap-3 p-4 lg:block">
          <p className="text-lg font-black text-white">{title}</p>
          <p className="truncate text-xs text-neutral-400">{who}</p>
        </div>
        <nav aria-label={title} className="flex gap-1 overflow-x-auto px-2 pb-3 lg:grid">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap hover:bg-white/10 hover:text-white">
              {l.label}
              {!!l.count && <span className="rounded-full bg-brand px-1.5 text-xs font-bold text-white">{l.count}</span>}
            </Link>
          ))}
          <Link href="/" className="rounded-lg px-3 py-2 text-sm whitespace-nowrap text-neutral-400 hover:bg-white/10">View store</Link>
          <form action={logout}><button className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap text-neutral-400 hover:bg-white/10">Sign out</button></form>
        </nav>
      </aside>
      <main className="min-w-0 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
