/** Drop light Markdown outside LaTeX so a reply stays prose plus $...$ math. */
export function stripLightMarkdown(source: string): string {
  let prose = "";
  let out = "";
  const flush = () => {
    if (!prose) return;
    out += stripProse(prose);
    prose = "";
  };
  let index = 0;
  while (index < source.length) {
    if (source.startsWith("$$", index)) {
      const close = source.indexOf("$$", index + 2);
      if (close >= 0) {
        flush();
        out += source.slice(index, close + 2);
        index = close + 2;
        continue;
      }
    }
    if (source[index] === "$") {
      const close = source.indexOf("$", index + 1);
      const body = close > index ? source.slice(index + 1, close) : "";
      if (close > index + 1 && !body.includes("\n") && !/^\s|\s$/.test(body)) {
        flush();
        out += source.slice(index, close + 1);
        index = close + 1;
        continue;
      }
    }
    prose += source[index];
    index += 1;
  }
  flush();
  return out;
}

function stripProse(text: string): string {
  let out = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1");
  out = out.replace(/`([^`]+)`/g, "$1");
  out = out.replace(/\*\*([\s\S]*?)\*\*/g, "$1");
  out = out.replace(/__([\s\S]*?)__/g, "$1");
  out = out.replace(/\*\*|__|`/g, "");
  return out
    .split("\n")
    .map((line) => {
      const heading = line.replace(/^\s{0,3}#{1,6}\s+/, "");
      if (/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(heading)) return "";
      const bullet = heading.replace(/^\s*[-*+]\s+/, "");
      const row = bullet.match(/^\s*\|(.+)\|\s*$/);
      if (!row) return bullet;
      return row[1]
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(" ");
    })
    .join("\n");
}
