import type { Block } from "./types";

export function listMarker() {
  const counters: number[] = [];
  return (list?: Block["list"]) => {
    if (!list) {
      counters.length = 0;
      return "";
    }
    const { level, kind } = list;
    counters.length = level + 1;
    counters[level] = kind === "number" ? (counters[level] ?? 0) + 1 : 0;
    return counters[level] ? counters[level] + "." : "-";
  };
}
