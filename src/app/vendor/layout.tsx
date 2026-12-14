import { DashboardShell } from "@/components/dashboard";
import { requireVendor } from "@/lib/auth";

export const metadata = { title: "Seller centre", robots: { index: false } };

export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const { vendor } = await requireVendor();
  return (
    <DashboardShell title="Seller centre" who={vendor.name} links={[
      { href: "/vendor", label: "Overview" }, { href: "/vendor/products", label: "Products" }, { href: "/vendor/orders", label: "Orders" },
      { href: "/vendor/payouts", label: "Earnings" }, { href: "/vendor/verification", label: "Verification" },
      { href: "/vendor/settings", label: "Store settings" }, { href: "/account/security", label: "Security" },
    ]}>
      {vendor.status === "suspended" && <p role="alert" className="mb-4 rounded-xl bg-red-100 p-3 text-sm text-red-900">Your store is suspended and hidden from shoppers.</p>}
      {(vendor.kycStatus === "required" || vendor.kycStatus === "rejected") && (
        <p role="alert" className="mb-4 rounded-xl bg-amber-100 p-3 text-sm text-amber-900">ID verification is needed before your products can go live. <a className="link" href="/vendor/verification">Upload documents</a></p>
      )}
      {children}
    </DashboardShell>
  );
}
