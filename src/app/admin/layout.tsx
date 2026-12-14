import { count, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { DashboardShell } from "@/components/dashboard";
import { db } from "@/db";
import { payouts, products, returnRequests, tickets, vendorApplications } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { getSession } from "@/lib/session";
import { CONFIRM_MINUTES, recentlyConfirmed } from "@/lib/step-up";

export const metadata = { title: "Admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const unlocked = recentlyConfirmed((await getSession())?.session.confirmedAt);
  const [[apps], [pending], [open], [returns], [pay]] = await Promise.all([
    db.select({ n: count() }).from(vendorApplications).where(eq(vendorApplications.status, "pending")),
    db.select({ n: count() }).from(products).where(eq(products.status, "pending")),
    db.select({ n: count() }).from(tickets).where(eq(tickets.status, "open")),
    db.select({ n: count() }).from(returnRequests).where(inArray(returnRequests.status, ["requested", "approved"])),
    db.select({ n: count() }).from(payouts).where(eq(payouts.status, "requested")),
  ]);
  return (
    <DashboardShell title="Marketly CRM" who={`${user.name} · ${user.role}`} links={[
      { href: "/admin", label: "Dashboard" }, { href: "/admin/orders", label: "Orders" },
      { href: "/admin/returns", label: "Returns", count: returns.n }, { href: "/admin/products", label: "Products", count: pending.n },
      { href: "/admin/categories", label: "Categories" }, { href: "/admin/applications", label: "Seller applications", count: apps.n },
      { href: "/admin/vendors", label: "Sellers" }, { href: "/admin/customers", label: "Customers" },
      { href: "/admin/support", label: "Support", count: open.n }, { href: "/admin/marketing", label: "Marketing" }, { href: "/admin/ads", label: "Ads" }, { href: "/admin/black-friday", label: "Black Friday" },
      { href: "/admin/leads", label: "Leads" }, { href: "/admin/campaigns", label: "Email campaigns" }, { href: "/admin/affiliates", label: "Affiliates" },
      { href: "/admin/reviews", label: "Reviews" },
      ...(user.role === "admin" ? [
        { href: "/admin/payouts", label: "Payouts", count: pay.n }, { href: "/admin/settings", label: "Settings" },
        { href: "/admin/staff", label: "Staff" }, { href: "/admin/privacy", label: "Privacy requests" }, { href: "/admin/audit", label: "Audit log" },
      ] : []),
    ]}>
      {!unlocked && (
        <p className="mb-4 flex flex-wrap items-center justify-between gap-2 border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
          <span>Viewing only. Making a change needs a fresh code, which lasts {CONFIRM_MINUTES} minutes.</span>
          <Link href="/two-factor?confirm=1&next=/admin" prefetch={false} className="btn-dark btn-sm">Unlock changes</Link>
        </p>
      )}
      {children}
    </DashboardShell>
  );
}
