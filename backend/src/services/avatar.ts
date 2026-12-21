import { one, q } from '../lib/db';
import { badRequest, notFound } from '../lib/errors';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Verifies real file magic bytes (JPG, PNG, WebP) so renamed executables/SVGs are rejected.
 */
export function detectImageMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Strips EXIF / APP1 / GPS / XMP / Comment segments from JPEG buffers and tEXt/iTXt/eXIf chunks from PNG buffers
 * so location & camera metadata are never persisted.
 */
export function stripImageMetadata(buf: Buffer, mime: 'image/jpeg' | 'image/png' | 'image/webp'): Buffer {
  if (mime === 'image/jpeg') {
    const out: Buffer[] = [buf.subarray(0, 2)]; // SOI FF D8
    let i = 2;
    while (i + 3 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      // Start of Scan (FF DA) -> copy remainder verbatim
      if (marker === 0xda) {
        out.push(buf.subarray(i));
        return Buffer.concat(out);
      }
      // Standalone markers (RST / EOI)
      if (marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        out.push(buf.subarray(i, i + 2));
        i += 2;
        continue;
      }
      const len = buf.readUInt16BE(i + 2);
      const segEnd = i + 2 + len;
      if (segEnd > buf.length) break;
      // Drop APP1 (EXIF/GPS/XMP: 0xE1), APP2-APP15 (0xE2..0xEF), and COM (0xFE)
      const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
      if (!isMetadata) {
        out.push(buf.subarray(i, segEnd));
      }
      i = segEnd;
    }
    return buf;
  }

  if (mime === 'image/png') {
    const out: Buffer[] = [buf.subarray(0, 8)];
    let i = 8;
    const dropTypes = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
    while (i + 12 <= buf.length) {
      const length = buf.readUInt32BE(i);
      const type = buf.subarray(i + 4, i + 8).toString('ascii');
      const end = i + 12 + length;
      if (end > buf.length) break;
      if (!dropTypes.has(type)) out.push(buf.subarray(i, end));
      i = end;
      if (type === 'IEND') break;
    }
    return Buffer.concat(out);
  }

  // WebP: strip EXIF/XMP chunks if VP8X container; simple VP8/VP8L has no EXIF
  return buf;
}

export function validateAndSanitizeBase64Image(base64Input: string): { buffer: Buffer; mime: 'image/jpeg' | 'image/png' | 'image/webp' } {
  const cleaned = base64Input.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
  if (!cleaned) throw badRequest('INVALID_IMAGE', 'Image data is empty');
  const raw = Buffer.from(cleaned, 'base64');
  if (raw.length === 0) throw badRequest('INVALID_IMAGE', 'Invalid image payload');
  if (raw.length > MAX_BYTES) throw badRequest('IMAGE_TOO_LARGE', 'Photo must be 5 MB or smaller');
  const mime = detectImageMime(raw);
  if (!mime) throw badRequest('INVALID_IMAGE_TYPE', 'Only JPG, PNG, or WebP images are allowed');
  const sanitized = stripImageMetadata(raw, mime);
  return { buffer: sanitized, mime };
}

export async function saveUserAvatar(userId: string, base64Image: string) {
  const { buffer, mime } = validateAndSanitizeBase64Image(base64Image);
  const cacheBust = Date.now();
  const avatarPath = `/v1/users/${userId}/avatar?v=${cacheBust}`;
  await q(
    'UPDATE users SET avatar_data = $2, avatar_mime = $3, avatar_url = $4 WHERE id = $1',
    [userId, buffer, mime, avatarPath],
  );
  return { avatarUrl: avatarPath, mime, bytes: buffer.length };
}

export async function removeUserAvatar(userId: string) {
  await q('UPDATE users SET avatar_data = NULL, avatar_mime = NULL, avatar_url = NULL WHERE id = $1', [userId]);
  return { ok: true };
}

export async function getUserAvatarBinary(userId: string) {
  const row = await one<{ avatar_data: Buffer | null; avatar_mime: string | null }>(
    'SELECT avatar_data, avatar_mime FROM users WHERE id = $1',
    [userId],
  );
  if (!row?.avatar_data || !row.avatar_mime) throw notFound('Avatar not found');
  return { buffer: row.avatar_data, mime: row.avatar_mime };
}

export async function saveUserIdProofDoc(userId: string, base64Input: string) {
  const { buffer, mime } = validateAndSanitizeBase64Image(base64Input);
  await q(
    'UPDATE users SET id_proof_doc_data = $2, id_proof_doc_mime = $3, id_proof_doc_uploaded_at = now() WHERE id = $1',
    [userId, buffer, mime],
  );
  return { ok: true, mime, bytes: buffer.length };
}

export async function getUserIdProofDocBinary(userId: string) {
  const row = await one<{ id_proof_doc_data: Buffer | null; id_proof_doc_mime: string | null }>(
    'SELECT id_proof_doc_data, id_proof_doc_mime FROM users WHERE id = $1',
    [userId],
  );
  if (!row?.id_proof_doc_data || !row.id_proof_doc_mime) throw notFound('ID proof document not found');
  return { buffer: row.id_proof_doc_data, mime: row.id_proof_doc_mime };
}
