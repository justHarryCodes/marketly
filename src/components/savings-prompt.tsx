import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { categories, leadQuestions } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { QuizPopup } from "./quiz";

export async function quizData() {
  const [cats, questions] = await Promise.all([
    db.select({ slug: categories.slug, name: categories.name }).from(categories)
      .where(and(eq(categories.active, true), isNull(categories.parentId))).orderBy(asc(categories.sortOrder)).limit(10),
    db.select({ id: leadQuestions.id, prompt: leadQuestions.prompt, options: leadQuestions.options }).from(leadQuestions)
      .where(eq(leadQuestions.active, true)).orderBy(asc(leadQuestions.sortOrder)),
  ]);
  return { categories: cats, questions };
}

/** Shown to visitors who are not signed in, unless an admin has switched it off. */
export async function SavingsPrompt() {
  if (!(await getSettings()).leadPopup || (await currentUser())) return null;
  return <QuizPopup {...await quizData()} />;
}
