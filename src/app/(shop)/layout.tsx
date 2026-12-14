import { AdStrip } from "@/components/ads";
import { HideAtCheckout } from "@/components/hide-at-checkout";
import { Footer } from "@/components/footer";
import { Header, MobileNav } from "@/components/header";
import { SavingsPrompt } from "@/components/savings-prompt";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <Header />
      <HideAtCheckout><AdStrip /></HideAtCheckout>
      <main id="main" className="wrap min-h-[60vh] py-0.5 sm:py-3">{children}</main>
      <Footer />
      <MobileNav />
      <SavingsPrompt />
    </>
  );
}
