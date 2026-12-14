import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <h1>Page not found</h1>
        <p className="mt-2 text-muted">It may have moved or sold out.</p>
        <Link href="/" className="btn-primary mt-6">Back to the store</Link>
      </div>
    </main>
  );
}
