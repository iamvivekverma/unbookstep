export type TestimonialItem = {
  id: string;
  name: string;
  role: string;
  quote: string;
  /** DiceBear avatar as a data URI (generated on the server). */
  avatar: string;
  /** true = placeholder text, shown with a small "Sample" tag until you replace it. */
  sample?: boolean;
};
