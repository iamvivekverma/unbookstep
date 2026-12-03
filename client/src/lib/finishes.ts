/*
 * Course cards share one finish: black. A catalog of cards in ten colours read as ten different products,
 * so every course gets the same card and the page stays black and white around it.
 * The signature (finishFor takes a slug) is kept so a per-course finish can come back without touching the card.
 */
export const FINISH = { name: "black", bg: "#000000", fg: "#F5F5F7", tone: "dark" } as const;

export function finishFor(_slug?: string) {
  return FINISH;
}
