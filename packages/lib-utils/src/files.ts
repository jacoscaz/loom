/**
 * Sniffs the actual image format from magic bytes. The passthrough path in
 * normalizeImage returns original bytes (any format), and the recompress path
 * produces real JPEGs — the declared mimeType must match the actual bytes:
 * Anthropic's API validates base64/media_type coherence and rejects mismatches.
 * Same magic-byte rules as the telegram notifier's inbound sniffing.
 */
export const sniffImageMime = (buf: Buffer): string => {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.length >= 6) {
    const head6 = buf.subarray(0, 6).toString('ascii');
    if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'image/gif';
  }
  return 'image/jpeg';
};

/**
 * Content-type sniffing via magic bytes. Returns 'text' for UTF-8-ish text,
 * 'image' when a known image container is recognized, or null for unknown
 * binaries (which must not be silently decoded as text — their bytes would
 * contain \u0000 and invalid sequences that Postgres' jsonb rejects).
 */
export const sniffContentType = (head: Buffer): 'text' | 'image' | null => {
  if (head.length >= 12) {
    if (head[0] === 0xFF && head[1] === 0xD8) return 'image';                              // JPEG
    if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'image'; // PNG
    if (head.subarray(0, 3).toString('ascii') === 'GIF') return 'image';                   // GIF
    if (head.subarray(4, 8).toString('ascii') === 'ftyp') return 'image';                  // ISOBMFF (AVIF/TIFF/HEIF)
    if (head.subarray(0, 4).toString('ascii') === 'RIFF') {
      const sub = head.subarray(8, 12).toString('ascii');
      if (sub === 'WEBP') return 'image';
      if (sub !== 'WAVE') return 'image'; // most RIFF containers with our use-cases are media
    }
    if (head[0] === 0x1F && head[1] === 0x8B) return null;                                 // gzip → binary
    if (head.subarray(0, 2).toString('ascii') === 'PK') return null;                       // zip/office/docx → binary
    if (head.subarray(0, 4).toString('ascii') === '%PDF') return null;                     // PDF → binary
    if (head[0] === 0x7F && head[1] === 0x45 && head[2] === 0x4C && head[3] === 0x46) return null;         // ELF
    if (head.subarray(0, 5).toString('ascii') === '<?xml') return 'text';
    if (head.subarray(0, 4).toString('ascii') === '{\\rtf') return 'text';
  }

  // Heuristic fallback: sample for UTF-16 BOMs, NULs and other control noise.
  const sample = head.subarray(0, Math.min(head.length, 2048));
  let suspicious = 0;
  for (let i = 1; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0 || (b < 9)) suspicious += 2;
    else if (b > 126 && b < 160) suspicious += 1;
  }
  return suspicious < 10 ? 'text' : null;
};
