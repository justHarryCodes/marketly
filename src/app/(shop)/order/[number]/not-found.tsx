import Link from "next/link";

/**
 * Shown for an unknown order and for one this browser may not open (the two look the same on purpose).
 * People who paid from the mobile app land here, so it tells them where their order is.
 */
export default function OrderNotShown() {
  return (
    <section className="card mx-auto max-w-md text-center">
      <h1 className="text-xl font-bold">Paid from the Marketly app?</h1>
      <p className="mt-2 text-sm text-muted">Close this page and go back to the app. Your order and its payment status are shown there.</p>
      <p className="mt-3 text-sm text-muted">Otherwise, find your order with its number and the email you used.</p>
      <div className="mt-4 flex justify-center gap-2">
        <Link href="/track" className="btn-primary">Track an order</Link>
        <Link href="/" className="btn-outline">Back to the store</Link>
      </div>
    </section>
  );
}
