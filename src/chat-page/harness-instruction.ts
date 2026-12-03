// This instruction is sent to the model with every message. You can edit it.
export const HARNESS_INSTRUCTION =
  "Math in this conversation is written in plain LaTeX inside normal sentences. Inline math appears between single dollar signs, like $x^2 + y^2 = z^2$, and display math between double dollar signs. You do not need any special formatting, code fences, or markup beyond that. Reply the same way: write your math as plain LaTeX inside ordinary sentences, inline with $...$, and display math with $$...$$. Do not wrap math in code blocks.";
