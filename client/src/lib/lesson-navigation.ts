export type LessonRef = { id: string; order: number; title: string };

export function parseLessonParam(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 10_000 ? parsed : null;
}

export function pickNextLesson<T extends LessonRef>(lessons: T[], completed: Record<string, boolean> | Set<string>) {
  if (!lessons.length) return null;
  const isComplete = (id: string) => completed instanceof Set ? completed.has(id) : completed[id] === true;
  const lesson = lessons.find((item) => !isComplete(item.id));
  return lesson ? { state: "next" as const, lesson } : { state: "finished" as const, lesson: lessons[lessons.length - 1] };
}
