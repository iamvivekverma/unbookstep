export interface LessonInput {
  id: string;
  order: number;
  title: string;
  description: string | null;
  notes: string | null;
}

export interface Chunk {
  lessonId: string;
  order: number;
  lessonTitle: string;
  heading: string;
  text: string;
}

export interface Hit extends Chunk {
  score: number;
}

const stopwords = new Set(
  ("a an and are as at be been but by can could did do does for from had has have how i if in into is it its just me my no not of on or our please so than that the their them then there these they this those to up us was we were what when where which who why will with would you your tell give show explain about kya hai hain ho hota hoti hote ko ka ki ke se me mein par aur ya ye yeh wo woh kaise kyun kyu kab kaun nahi nhi haan bhi kar karo kare karna mujhe mera meri hum tum aap ek isko iska uska toh to").split(" ")
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [])
    .filter((word) => word.length >= 2 && !stopwords.has(word))
    .map((word) => {
      if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
      if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
      if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
      if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
      if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
      return word;
    });
}

export function chunkLessons(lessons: LessonInput[]): Chunk[] {
  const chunks: Chunk[] = [];
  for (const lesson of lessons) {
    const base = { lessonId: lesson.id, order: lesson.order, lessonTitle: lesson.title };
    const summary = [lesson.title, lesson.description].filter(Boolean).join(". ").trim();
    if (summary) chunks.push({ ...base, heading: "Overview", text: summary });
    let heading = "Notes";
    let buffer: string[] = [];
    let size = 0;
    let inCodeFence = false;
    const flush = () => {
      const text = buffer.join("\n").trim();
      if (text) chunks.push({ ...base, heading, text });
      buffer = [];
      size = 0;
    };
    for (const line of (lesson.notes ?? "").replace(/\r/g, "").split("\n")) {
      if (line.trim().startsWith("```")) inCodeFence = !inCodeFence;
      if (!inCodeFence && /^#{1,4}\s+/.test(line)) {
        flush();
        heading = line.replace(/^#{1,4}\s+/, "").trim() || heading;
        continue;
      }
      if (!inCodeFence && !line.trim() && size >= 480) flush();
      buffer.push(line);
      size += line.length + 1;
      if (!inCodeFence && size >= 800) flush();
    }
    flush();
  }
  return chunks;
}

export function search(chunks: Chunk[], query: string, currentOrder: number, take = 4): Hit[] {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !chunks.length) return [];
  const index = chunks.map((chunk) => {
    const counts = new Map<string, number>();
    for (const token of [...tokenize(chunk.heading), ...tokenize(chunk.heading), ...tokenize(chunk.lessonTitle), ...tokenize(chunk.text)]) {
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
    return counts;
  });
  const documentFrequency = new Map<string, number>();
  for (const counts of index) for (const token of counts.keys()) documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
  const averageLength = index.reduce((sum, counts) => sum + [...counts.values()].reduce((a, b) => a + b, 0), 0) / index.length || 1;
  const scored = chunks.map((chunk, position) => {
    const counts = index[position];
    const length = [...counts.values()].reduce((sum, count) => sum + count, 0);
    let score = 0;
    for (const term of terms) {
      const frequency = counts.get(term);
      if (!frequency) continue;
      const df = documentFrequency.get(term) ?? 0;
      const idf = Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5));
      score += idf * ((frequency * 2.4) / (frequency + 1.4 * (1 - 0.75 + (0.75 * length) / averageLength)));
    }
    return { ...chunk, score: chunk.order === currentOrder ? score * 1.4 : score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score < 1.2) return [];
  return scored.filter((item) => item.score >= scored[0].score * 0.4).slice(0, take);
}

export function sourceList(hits: Hit[]) {
  const seen = new Set<number>();
  return hits.flatMap((hit) => {
    if (seen.has(hit.order)) return [];
    seen.add(hit.order);
    return [{ order: hit.order, title: hit.lessonTitle, heading: hit.heading }];
  });
}
