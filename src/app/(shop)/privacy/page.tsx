import Link from "next/link";
import { Legal } from "@/components/legal";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Privacy policy" };

export default async function Privacy() {
  const s = await getSettings();
  return (
    <Legal title="Privacy policy" updated="8 December 2026" sections={[
      { id: "who", heading: "Who is responsible", body: (
        <p>{s.legalCompany}{s.legalAddress ? `, ${s.legalAddress}` : ""} controls the personal data used on {s.storeName}. Contact: <a className="link" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>.</p>
      ) },
      { id: "collect", heading: "What we collect", body: (
        <ul>
          <li>Account: name, email, phone, and a scrambled (hashed) password.</li>
          <li>Orders: delivery address, items, amounts and payment reference. Card numbers go to the payment company, not to us.</li>
          <li>Activity: wishlist, reviews, support messages, items recently viewed, and which affiliate or email link brought you.</li>
          <li>Savings quiz: your email and answers.</li>
          <li>Sellers: business details, bank details and identity documents (stored encrypted).</li>
          <li>Security: IP address and browser type for sign-ins, rate limits and audit records.</li>
        </ul>
      ) },
      { id: "why", heading: "Why we use it", body: (
        <ul>
          <li>To deliver orders and run your account (our contract with you).</li>
          <li>To prevent fraud and keep the site secure (our legitimate interest).</li>
          <li>To keep accounting and tax records (legal duty).</li>
          <li>To send deals, only if you asked for them (your consent, withdraw any time).</li>
        </ul>
      ) },
      { id: "share", heading: "Who sees it", body: (
        <>
          <p>Sellers see what they need to ship your order. Our service providers process data for us: payment (Paystack), email delivery (Resend), file storage (Cloudflare) and hosting. These may be outside your country. We may disclose data when the law requires it. We do not sell your data.</p>
          <p>Affiliates see counts and amounts, never who bought.</p>
        </>
      ) },
      { id: "cookies", heading: "Cookies", body: (
        <>
          <ul>
            <li>Sign-in session and shopping cart.</li>
            <li>Access to a guest order, for 30 days.</li>
            <li>Recently viewed items.</li>
            <li>Affiliate or email campaign link you followed, for 30 days.</li>
          </ul>
          <p>Your browser also remembers that you closed the savings questions. We use no third-party advertising trackers.</p>
        </>
      ) },
      { id: "keep", heading: "How long we keep it", body: (
        <p>Account data until you delete the account. Quiz answers from unconfirmed emails for 30 days. Order and payment records as long as tax law requires, without your personal details once you ask for deletion.</p>
      ) },
      { id: "rights", heading: "Your choices and rights", body: (
        <ul>
          <li>See and correct your data in your account, or download it in <Link href="/account/privacy" className="link">Privacy and data</Link>.</li>
          <li>Delete your account or request deletion: <Link href="/data-deletion" className="link">Delete your data</Link>.</li>
          <li>Stop promotional email: <Link href="/unsubscribe" className="link">Unsubscribe</Link>.</li>
          <li>Object to a use of your data, or complain to your data protection authority.</li>
        </ul>
      ) },
      { id: "security", heading: "Security", body: (
        <p>We encrypt sensitive records, limit staff access, require two-step sign-in for staff and keep an audit trail. No system is perfectly secure; if a breach affects you we will tell you as the law requires.</p>
      ) },
    ]} />
  );
}
