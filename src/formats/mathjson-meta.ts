export const mathjsonSpec = {
  id: "mathjson",
  mime: "application/json",
  extension: ".mathjson",
  mathOnly: true,
  constructs: [
    "arithmetic",
    "fractions",
    "powers",
    "variables",
    "Greek",
    "standard functions",
    "integrals",
    "sums",
    "matrix lists",
  ],
  limitations: [
    "Semantic expression subset, not a native document envelope. Generated notation may normalize. No evaluation or mathematical equivalence claims. Only allowlisted inert heads; no assignments/code.",
  ],
};
