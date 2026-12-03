import type { TestimonialItem } from "./testimonialTypes";
import { avatarSvg } from "./avatar";

/*
 * ✏️  EDIT ME — the hero testimonials live here.
 *
 * Everything below is PLACEHOLDER text so the design can be seen working. Please replace it with
 * real words from your learners (with their permission): change `name`, `role` and `quote`, and
 * delete `sample: true` — the small "Sample" tag in the popup disappears with it.
 * `seed` decides which avatar face is drawn (same seed = same face); change it for a new look.
 * Up to 6 are floated around the hero; any extras are still reachable with the popup's arrows.
 */
type Entry = { id: string; name: string; role: string; quote: string; seed: string; sample?: boolean };

export const TESTIMONIALS: Entry[] = [
  {
    id: "t1", name: "Aarav", role: "MERN Stack learner", seed: "aarav-un",
    quote: "I finally understood why my API worked, instead of copy-pasting it. Building along with every lesson made the difference.",
  },
  {
    id: "t2", name: "Diya", role: "Full-Stack Engineer", seed: "diya-un",
    quote: "Every lesson ends with something running. That kept me going until I shipped my first full-stack app.",
  },
  {
    id: "t3", name: "Kabir", role: "DNS & Systems learner", seed: "kabir-un",
    quote: "DNS always felt like magic. Seeing every step from the domain to the server finally made it click.",
  },
  {
    id: "t4", name: "Sneha M.", role: "Backend Developer", seed: "sneha-un",
    quote: "The production-first focus is unmatched. Docker, Redis, and Mongo explained cleanly in Hindi without fluff.",
  },
  {
    id: "t5", name: "Meera", role: "Community member", seed: "meera-un",
    quote: "I asked one question in the community and got unstuck in minutes. Now I answer other people's.",
  },
  {
    id: "t6", name: "Rohan", role: "CS Student", seed: "rohan-un",
    quote: "Hindi explanations, real projects, no theory dumps. This is how I wish I had started college.",
  },
  {
    id: "t7", name: "Ananya", role: "Frontend to Full-Stack", seed: "ananya-un",
    quote: "I stopped memorising tutorials and started building. That's the whole difference.",
  },
  {
    id: "t8", name: "Vikram", role: "Self-taught Developer", seed: "vikram-un",
    quote: "From zero backend knowledge to deploying my own SaaS on Railway with custom DNS and SSL.",
  },
  {
    id: "t9", name: "Priya S.", role: "Software Engineer", seed: "priya-un",
    quote: "The architecture breakdowns before writing any code save weeks of confusion. Pure gold.",
  },
  {
    id: "t10", name: "Kunal", role: "React Developer", seed: "kunal-un",
    quote: "Learned auth, sessions, and security properly instead of vulnerable JWT hacks.",
  },
];

/** Turns the entries above into ready-to-render items with deterministic SVG avatars. */
export function getTestimonials(): TestimonialItem[] {
  // These quotes are invented so the design can be previewed while developing. They must never
  // be shown to real visitors as if learners had said them: in production the hero shows only
  // reviews that learners submitted and an admin approved.
  if (process.env.NODE_ENV === "production") return [];
  return TESTIMONIALS.map(({ seed, ...t }) => {
    const svg = avatarSvg(seed, 80, t.name);
    return { ...t, sample: true, avatar: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
  });
}
