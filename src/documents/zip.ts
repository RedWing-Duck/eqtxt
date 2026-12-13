import { Inflate, zipSync, strToU8 } from "fflate";
import { reject } from "../formats/common";
export const ZIP_LIMITS = {
  compressed: 4_000_000,
  expanded: 8_000_000,
  entries: 128,
  ratio: 200,
};
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export const crc32 = (data: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of data) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
export function safeName(name: string) {
  if (
    !name ||
    name.length > 240 ||
    !/^[A-Za-z0-9_./\[\] -]+$/.test(name) ||
    name.startsWith("/") ||
    name.split("/").some((p) => !p || p === "." || p === "..")
  )
    reject("ZIP_PATH", "Unsafe ZIP part path.");
  return name;
}
/** Preflight central/local records, then stream raw DEFLATE in bounded 256-byte inputs. */
export function readZip(input: Uint8Array): Map<string, Uint8Array> {
  if (
    !(input instanceof Uint8Array) ||
    input.length < 22 ||
    input.length > ZIP_LIMITS.compressed
  )
    reject("ZIP_LIMIT", "DOCX must be a ZIP between 22 bytes and 4 MB.");
  const v = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const u16 = (p: number) => {
    if (p < 0 || p + 2 > input.length)
      reject("MALFORMED_ZIP", "Truncated ZIP.");
    return v.getUint16(p, true);
  };
  const u32 = (p: number) => {
    if (p < 0 || p + 4 > input.length)
      reject("MALFORMED_ZIP", "Truncated ZIP.");
    return v.getUint32(p, true);
  };
  let end = -1;
  for (let i = input.length - 22; i >= Math.max(0, input.length - 65557); i--)
    if (u32(i) === 0x06054b50 && i + 22 + u16(i + 20) === input.length) {
      end = i;
      break;
    }
  if (end < 0 || u16(end + 4) !== 0 || u16(end + 6) !== 0)
    reject("MALFORMED_ZIP", "Missing single-disk ZIP directory.");
  const count = u16(end + 10),
    start = u32(end + 16),
    size = u32(end + 12);
  if (!count || count > 128 || u16(end + 8) !== count || start + size !== end)
    reject(
      "ZIP_LIMIT",
      "Invalid/oversized ZIP directory; ZIP64 and multipart archives are unsupported.",
    );
  const extras = (from: number, length: number) => {
    let p = from;
    const end = from + length;
    while (p < end) {
      const kind = u16(p),
        n = u16(p + 2);
      if (p + 4 + n > end) reject("MALFORMED_ZIP", "Invalid ZIP extra field.");
      if ([1, 0x9901, 0x7075].includes(kind))
        reject(
          "UNSUPPORTED_ZIP",
          "ZIP64, encrypted and alternate-name extra fields are unsupported.",
        );
      p += 4 + n;
    }
    if (p !== end) reject("MALFORMED_ZIP", "Truncated extra field.");
  };
  const records: {
    name: string;
    offset: number;
    compressed: number;
    expanded: number;
    crc: number;
    method: number;
    flags: number;
    data: number;
  }[] = [];
  const names = new Set<string>();
  let pos = start,
    declared = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (let i = 0; i < count; i++) {
    if (u32(pos) !== 0x02014b50)
      reject("MALFORMED_ZIP", "Invalid central entry.");
    const flags = u16(pos + 8),
      method = u16(pos + 10),
      compressed = u32(pos + 20),
      expanded = u32(pos + 24),
      nl = u16(pos + 28),
      ex = u16(pos + 30),
      co = u16(pos + 32),
      offset = u32(pos + 42);
    if (
      pos + 46 + nl + ex + co > end ||
      ![0, 8].includes(method) ||
      (flags & ~0x80e) !== 0 ||
      u16(pos + 34) !== 0
    )
      reject(
        "UNSUPPORTED_ZIP",
        "Unsupported compression, encryption, flags or multipart entry.",
      );
    extras(pos + 46 + nl, ex);
    if (((u32(pos + 38) >>> 16) & 0xf000) === 0xa000)
      reject("ZIP_PATH", "ZIP symlinks are unsupported.");
    const name = safeName(
      decoder.decode(input.subarray(pos + 46, pos + 46 + nl)),
    );
    if (names.has(name.toLowerCase()))
      reject("MALFORMED_ZIP", "Duplicate ZIP entry.");
    names.add(name.toLowerCase());
    declared += expanded;
    if (
      expanded > ZIP_LIMITS.expanded ||
      declared > ZIP_LIMITS.expanded ||
      expanded > Math.max(1, compressed) * ZIP_LIMITS.ratio
    )
      reject("ZIP_BOMB", "ZIP expansion size/ratio exceeds limits.");
    if (
      u32(offset) !== 0x04034b50 ||
      u16(offset + 6) !== flags ||
      u16(offset + 8) !== method
    )
      reject("MALFORMED_ZIP", "Central/local ZIP headers disagree.");
    const localName = u16(offset + 26),
      localExtra = u16(offset + 28),
      data = offset + 30 + localName + localExtra;
    extras(offset + 30 + localName, localExtra);
    if (
      decoder.decode(input.subarray(offset + 30, offset + 30 + localName)) !==
        name ||
      data + compressed > start
    )
      reject("MALFORMED_ZIP", "Invalid local name or data range.");
    if (
      !(flags & 8) &&
      (u32(offset + 18) !== compressed ||
        u32(offset + 22) !== expanded ||
        u32(offset + 14) !== u32(pos + 16))
    )
      reject("MALFORMED_ZIP", "ZIP declared sizes/CRC disagree.");
    records.push({
      name,
      offset,
      compressed,
      expanded,
      crc: u32(pos + 16),
      method,
      flags,
      data,
    });
    pos += 46 + nl + ex + co;
  }
  if (pos !== end) reject("MALFORMED_ZIP", "Unexpected directory data.");
  const sorted = [...records].sort((a, b) => a.offset - b.offset);
  if (sorted[0]?.offset !== 0)
    reject("MALFORMED_ZIP", "ZIP preambles are unsupported.");
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    let finish = r.data + r.compressed;
    if (r.flags & 8) {
      if (u32(finish) === 0x08074b50) finish += 4;
      if (
        u32(finish) !== r.crc ||
        u32(finish + 4) !== r.compressed ||
        u32(finish + 8) !== r.expanded
      )
        reject("MALFORMED_ZIP", "Invalid data descriptor.");
      finish += 12;
    }
    if (finish > (sorted[i + 1]?.offset ?? start))
      reject("MALFORMED_ZIP", "Overlapping ZIP records.");
  }
  let total = 0;
  const result = new Map<string, Uint8Array>();
  for (const r of records) {
    const chunks: Uint8Array[] = [];
    let actual = 0;
    const receive = (chunk: Uint8Array) => {
      actual += chunk.length;
      total += chunk.length;
      if (actual > r.expanded || total > ZIP_LIMITS.expanded)
        reject(
          "ZIP_BOMB",
          "Actual expansion exceeds declared/resource limits.",
        );
      chunks.push(chunk.slice());
    };
    const compressed = input.subarray(r.data, r.data + r.compressed);
    if (r.method === 0) receive(compressed);
    else {
      const inflate = new Inflate(receive);
      for (let n = 0; n < compressed.length; n += 256)
        inflate.push(
          compressed.subarray(n, n + 256),
          n + 256 >= compressed.length,
        );
    }
    if (actual !== r.expanded)
      reject("MALFORMED_ZIP", "Expanded size mismatch.");
    const data = new Uint8Array(actual);
    let p = 0;
    for (const c of chunks) {
      data.set(c, p);
      p += c.length;
    }
    if (crc32(data) !== r.crc)
      reject("MALFORMED_ZIP", "ZIP checksum mismatch.");
    result.set(r.name, data);
  }
  return result;
}
export function writeZip(parts: Record<string, string>): Uint8Array {
  const input: Record<string, Uint8Array> = Object.create(null);
  for (const [name, text] of Object.entries(parts))
    input[safeName(name)] = strToU8(text);
  // Moderate level avoids both heavy compression and gratuitously high expansion ratios.
  return zipSync(input, { level: 3, mtime: new Date(2000, 0, 1) });
}
