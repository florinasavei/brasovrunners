import { inflateRawSync } from "node:zlib";

/**
 * The files of a `.zip`, read with the platform's own `zlib` and no library (§1097): «PR Kit»'s private logo arrives as the
 * designer's archive, and this is the whole of what reading one needs — the central directory at the end, then each entry's
 * bytes, stored or deflated, the two methods every archiver writes. Anything else is refused by name rather than read wrong: an
 * encrypted entry, another method, a ZIP64 archive (none of ours comes near 4 GB), an entry larger than `maxEntryBytes`, or more
 * than `maxTotalBytes` once unpacked — so a small archive that would unpack into a huge one stops before it is inflated.
 *
 * Folders are skipped and every name keeps its path with `/` (Windows' own archiver writes `\`). Pure over its input.
 */

export type ZipEntry = { name: string; bytes: Buffer };

export class ZipError extends Error {}

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;

export function readZip(archive: Buffer, limits: { maxEntries: number; maxEntryBytes: number; maxTotalBytes: number }): ZipEntry[] {
  // The end record is the last 22 bytes, unless a comment follows it (at most 65535 bytes): look backwards for its signature.
  let end = -1;
  for (let at = archive.length - 22; at >= Math.max(0, archive.length - 22 - 0xffff); at -= 1) {
    if (archive.readUInt32LE(at) === END_OF_DIRECTORY) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new ZipError("not a zip archive");
  const count = archive.readUInt16LE(end + 10);
  const directorySize = archive.readUInt32LE(end + 12);
  const directoryStart = archive.readUInt32LE(end + 16);
  if (count === 0xffff || directoryStart === 0xffffffff) throw new ZipError("a ZIP64 archive");
  if (count > limits.maxEntries) throw new ZipError(`more than ${limits.maxEntries} entries`);
  if (directoryStart + directorySize > end) throw new ZipError("a damaged central directory");

  const entries: ZipEntry[] = [];
  let total = 0;
  let at = directoryStart;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > archive.length || archive.readUInt32LE(at) !== DIRECTORY_ENTRY) throw new ZipError("a damaged central directory");
    const flags = archive.readUInt16LE(at + 8);
    const method = archive.readUInt16LE(at + 10);
    const compressedSize = archive.readUInt32LE(at + 20);
    const size = archive.readUInt32LE(at + 24);
    const nameLength = archive.readUInt16LE(at + 28);
    const extraLength = archive.readUInt16LE(at + 30);
    const commentLength = archive.readUInt16LE(at + 32);
    const localAt = archive.readUInt32LE(at + 42);
    // Bit 11 says the name is UTF-8; an old archiver's name is ASCII in every case this reads.
    const name = archive.subarray(at + 46, at + 46 + nameLength).toString(flags & 0x0800 ? "utf8" : "latin1").replaceAll("\\", "/");
    at += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith("/")) continue;
    if (flags & 0x0001) throw new ZipError(`an encrypted entry: ${name}`);
    if (size > limits.maxEntryBytes) throw new ZipError(`an entry over ${limits.maxEntryBytes} bytes: ${name}`);
    total += size;
    if (total > limits.maxTotalBytes) throw new ZipError(`more than ${limits.maxTotalBytes} bytes unpacked`);

    if (localAt + 30 > archive.length || archive.readUInt32LE(localAt) !== LOCAL_HEADER) throw new ZipError(`a damaged entry: ${name}`);
    const dataAt = localAt + 30 + archive.readUInt16LE(localAt + 26) + archive.readUInt16LE(localAt + 28);
    if (dataAt + compressedSize > archive.length) throw new ZipError(`a damaged entry: ${name}`);
    const packed = archive.subarray(dataAt, dataAt + compressedSize);
    let bytes: Buffer;
    if (method === 0) bytes = Buffer.from(packed);
    else if (method === 8) {
      try {
        bytes = inflateRawSync(packed, { maxOutputLength: limits.maxEntryBytes });
      } catch {
        throw new ZipError(`a damaged entry: ${name}`);
      }
    } else throw new ZipError(`an entry packed with method ${method}: ${name}`);
    if (bytes.length !== size) throw new ZipError(`a damaged entry: ${name}`);
    entries.push({ name, bytes });
  }
  return entries;
}
