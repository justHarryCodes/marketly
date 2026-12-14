import Link from "next/link";
import { Legal } from "@/components/legal";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Terms of use" };

export default async function Terms() {
  const s = await getSettings();
  const us = s.legalCompany;
  return (
    <Legal title="Terms of use" updated="8 December 2026" sections={[
      { id: "who", heading: "Who we are", body: (
        <p>{s.storeName} is a marketplace run by {us}{s.legalAddress ? `, ${s.legalAddress}` : ""}. Independent sellers list products; we run the site and take payment for them. Contact: <a className="link" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>. By using the site you accept these terms.</p>
      ) },
      { id: "accounts", heading: "Accounts", body: (
        <p>You may buy as a guest or with an account. You must be old enough to make a binding purchase where you live. Keep your password private, give true details, and tell us if someone else has used your account. We may suspend accounts used for fraud or abuse.</p>
      ) },
      { id: "orders", heading: "Orders and payment", body: (
        <>
          <p>All payments are made to the marketplace. Prices and availability can change until you pay. An unpaid order holds stock for 30 minutes and is then cancelled. If a price is plainly wrong we may cancel the order and refund you.</p>
          <p>The seller ships the goods. Delivery times are estimates.</p>
        </>
      ) },
      { id: "returns", heading: "Returns and refunds", body: (
        <p>Account holders can request a return within 15 days of delivery from the order page; guests can <Link href="/help" className="link">contact us</Link>. Approved returns are refunded to the original payment method, less any share of a discount. These terms do not limit rights the law gives you.</p>
      ) },
      { id: "vouchers", heading: "Vouchers and sales", body: (
        <p>A voucher may have a minimum spend, an expiry date, a usage limit or be tied to one email address. It has no cash value. Savings-quiz vouchers are limited to one per email address. Sale prices apply only while the sale is running.</p>
      ) },
      { id: "sellers", heading: "Sellers", body: (
        <p>Selling needs an approved application, and we may ask for identity documents. Sellers are responsible for their listings, stock, shipping and the legality of their goods. We deduct a commission and pay the rest after delivery. We may remove listings or suspend a seller.</p>
      ) },
      { id: "affiliates", heading: "Affiliate programme", body: (
        <ul>
          <li>Joining needs an approved application and a confirmed email address.</li>
          <li>Commission is earned when an order placed within 30 days of a click on your link is paid and fully delivered. If another affiliate link is clicked later, that one counts.</li>
          <li>Your own orders earn nothing. Refunded or returned goods earn nothing, and commission already credited is taken back.</li>
          <li>The rate shown is a maximum; it may be lower where the marketplace margin on an order is lower.</li>
          <li>You must clearly say your links earn you money. No spam, paid search on our name, misleading claims or fake discounts.</li>
          <li>We may suspend an account that breaks these rules and withhold commission gained that way.</li>
        </ul>
      ) },
      { id: "content", heading: "Your content", body: (
        <p>Reviews, messages and listings must be truthful, lawful and your own. You let us display them on the marketplace. We may remove them.</p>
      ) },
      { id: "use", heading: "Acceptable use", body: (
        <p>Do not break the law, try to get into accounts or systems that are not yours, upload malware, scrape the site or interfere with its operation.</p>
      ) },
      { id: "liability", heading: "Liability and changes", body: (
        <p>We provide the site with reasonable care but cannot promise it is always available. To the extent the law allows, we are not liable for indirect losses. {s.legalCountry ? `The law of ${s.legalCountry} applies. ` : ""}We may update these terms; the date above shows the latest version.</p>
      ) },
    ]} />
  );
}
