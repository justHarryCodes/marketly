import { MoreToShop } from "@/components/more";
import { Quiz } from "@/components/quiz";
import { quizData } from "@/components/savings-prompt";

export const metadata = { title: "Pay less on your order" };

export default async function Save() {
  const data = await quizData();
  return (
    <>
      <section className="mx-auto max-w-md bg-white">
        <header className="bg-brand p-4 text-white">
          <h1>Let&apos;s get your price down</h1>
          <p className="text-sm text-red-100">A few quick questions, then a voucher on us. One per email address.</p>
        </header>
        <div className="p-4"><Quiz {...data} /></div>
      </section>
      <MoreToShop />
    </>
  );
}
