import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

interface VaultSecretsFile {
  version: number;
  sessionSecret: string;
  dataEncryptionMasterHex: string;
  createdAt: string;
}

function resolveVaultDataDir(): string {
  if (process.env.ACADEMIC_DB_PATH && process.env.ACADEMIC_DB_PATH.trim()) {
    return path.dirname(path.resolve(process.env.ACADEMIC_DB_PATH.trim()));
  }
  if (process.env.ACADEMIC_STATE_PATH && process.env.ACADEMIC_STATE_PATH.trim()) {
    return path.dirname(path.resolve(process.env.ACADEMIC_STATE_PATH.trim()));
  }
  return path.resolve(process.cwd(), 'data');
}

const VAULT_DATA_DIR = resolveVaultDataDir();
const VAULT_FILE_PATH = path.join(VAULT_DATA_DIR, '.vault-secrets.json');

function loadOrCreateVaultSecrets(): { sessionSecret: string; dataEncryptionKey: Buffer } {
  const envSession = process.env.SESSION_SECRET?.trim() || '';
  const envDataKey = process.env.DATA_ENCRYPTION_KEY?.trim() || '';

  let fileSecrets: Partial<VaultSecretsFile> = {};
  const needsVaultFile = envSession.length < 16 || envDataKey.length === 0;

  if (needsVaultFile) {
    fs.mkdirSync(VAULT_DATA_DIR, { recursive: true });
    if (fs.existsSync(VAULT_FILE_PATH)) {
      try {
        fileSecrets = JSON.parse(fs.readFileSync(VAULT_FILE_PATH, 'utf8')) as Partial<VaultSecretsFile>;
      } catch {
        fileSecrets = {};
      }
    }

    let mutated = false;
    if (!fileSecrets.sessionSecret || fileSecrets.sessionSecret.length < 32) {
      fileSecrets.sessionSecret = crypto.randomBytes(32).toString('hex');
      mutated = true;
    }
    if (!fileSecrets.dataEncryptionMasterHex || fileSecrets.dataEncryptionMasterHex.length < 32) {
      fileSecrets.dataEncryptionMasterHex = crypto.randomBytes(32).toString('hex');
      mutated = true;
    }

    if (mutated || !fs.existsSync(VAULT_FILE_PATH)) {
      const payload: VaultSecretsFile = {
        version: 1,
        sessionSecret: fileSecrets.sessionSecret,
        dataEncryptionMasterHex: fileSecrets.dataEncryptionMasterHex,
        createdAt: fileSecrets.createdAt || new Date().toISOString(),
      };
      const tmp = `${VAULT_FILE_PATH}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.chmodSync(tmp, 0o600);
      fs.renameSync(tmp, VAULT_FILE_PATH);
    } else {
      try {
        fs.chmodSync(VAULT_FILE_PATH, 0o600);
      } catch {
        // Ignore chmod unsupported filesystems
      }
    }
  }

  const sessionSecret = envSession.length >= 16 ? envSession : fileSecrets.sessionSecret!;
  const rawKeyMaterial =
    envDataKey.length > 0
      ? Buffer.from(envDataKey, 'utf8')
      : Buffer.from(fileSecrets.dataEncryptionMasterHex!, 'hex');

  const derivedKey = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      rawKeyMaterial,
      Buffer.from('conceptlens-vault-salt-v1', 'utf8'),
      Buffer.from('conceptlens-pii-aes-256-gcm-v1', 'utf8'),
      32
    )
  );

  return {
    sessionSecret,
    dataEncryptionKey: derivedKey,
  };
}

const VAULT = loadOrCreateVaultSecrets();

export function getVaultDataDir(): string {
  return VAULT_DATA_DIR;
}

export function getSessionSecret(): string {
  return VAULT.sessionSecret;
}

const ENC_PREFIX = 'enc:v1:';

/**
 * Encrypts sensitive PII strings at rest using AES-256-GCM (`enc:v1:<iv>:<tag>:<ciphertext>`).
 */
export function encryptPii(plaintext: string | undefined | null): string | null {
  if (plaintext === undefined || plaintext === null || plaintext === '') {
    return null;
  }
  if (plaintext.startsWith(ENC_PREFIX)) {
    return plaintext;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT.dataEncryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

/**
 * Decrypts AES-256-GCM PII strings. Transparently passes through legacy plaintext values
 * (`!val.startsWith('enc:v1:')`) so legacy state migrations never break.
 */
export function decryptPii(ciphertext: string | undefined | null): string | undefined {
  if (ciphertext === undefined || ciphertext === null || ciphertext === '') {
    return undefined;
  }
  if (!ciphertext.startsWith(ENC_PREFIX)) {
    return ciphertext;
  }
  const parts = ciphertext.split(':');
  if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') {
    throw new Error('Malformed encrypted PII payload.');
  }
  const iv = Buffer.from(parts[2], 'base64url');
  const authTag = Buffer.from(parts[3], 'base64url');
  const data = Buffer.from(parts[4], 'base64url');
  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error('Invalid AES-256-GCM IV or authentication tag length.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', VAULT.dataEncryptionKey, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Prevents CSV / Excel Formula Injection (DDE / `=CMD|...`) by prefixing dangerous leading
 * formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`) with `'`, while preserving plain numbers
 * and negative numeric strings like `"-5"` or `"-12.5"`.
 */
export function sanitizeSpreadsheetCell<T>(val: T): T | string {
  if (typeof val !== 'string' || val.length === 0) {
    return val;
  }
  if (/^-\d+(?:\.\d+)?$/.test(val.trim())) {
    return val;
  }
  if (/^[=+\-@\t\r]/.test(val)) {
    return `'${val}`;
  }
  return val;
}

export function sanitizeSpreadsheetRow(row: unknown[]): unknown[] {
  return row.map((cell) => sanitizeSpreadsheetCell(cell));
}

export function sanitizeSpreadsheetAoA(rows: unknown[][]): unknown[][] {
  return rows.map((row) => sanitizeSpreadsheetRow(row));
}

export function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const safe = String(sanitizeSpreadsheetCell(String(val)));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export class ArchiveSafetyError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ArchiveSafetyError';
  }
}

/**
 * Inspects ZIP container headers (`PK\x03\x04` and EOCD central directory) on `.xlsx` and `.docx`
 * uploads BEFORE passing buffers to `XLSX.read` or `mammoth`, preventing ZIP decompression bombs,
 * ZIP64 overflow attacks, and ZipSlip path traversal.
 */
export function validateZipArchiveSafety(
  buffer: Buffer,
  maxUncompressedBytes = 25 * 1024 * 1024,
  maxEntries = 250
): void {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return;
  }
  // Only inspect buffers with ZIP magic signatures (PK\x03\x04, PK\x05\x06, PK\x07\x08).
  // Plain CSV / TXT / PDF files do not start with PK container signatures.
  const isZipMagic =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  if (!isZipMagic) {
    return;
  }

  if (buffer.length < 22) {
    throw new ArchiveSafetyError('Uploaded archive is truncated or corrupt.');
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50 within last 22 + 65535 bytes
  const minSearchOffset = Math.max(0, buffer.length - 22 - 0xffff);
  let eocdOffset = -1;
  for (let pos = buffer.length - 22; pos >= minSearchOffset; pos--) {
    if (buffer.readUInt32LE(pos) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new ArchiveSafetyError('Uploaded Office/ZIP archive is malformed (missing central directory).');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new ArchiveSafetyError('ZIP64 archives exceed server decompression safety limits.');
  }
  if (buffer[2] === 0x03 && totalEntries === 0) {
    throw new ArchiveSafetyError('Malformed ZIP central directory (zero entries reported for non-empty archive).');
  }
  if (totalEntries > maxEntries) {
    throw new ArchiveSafetyError(
      `Uploaded archive contains ${totalEntries} internal files (maximum allowed is ${maxEntries}).`
    );
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new ArchiveSafetyError('Malformed ZIP central directory bounds.');
  }

  let totalUncompressed = 0;
  let pos = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > eocdOffset || buffer.readUInt32LE(pos) !== 0x02014b50) {
      throw new ArchiveSafetyError('Corrupt central directory entry in uploaded archive.');
    }

    const compSize = buffer.readUInt32LE(pos + 20);
    const uncompSize = buffer.readUInt32LE(pos + 24);
    const fnLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localHeaderOffset = buffer.readUInt32LE(pos + 42);

    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new ArchiveSafetyError('ZIP64 entry exceeds decompression safety limits.');
    }

    if (pos + 46 + fnLen + extraLen + commentLen > eocdOffset) {
      throw new ArchiveSafetyError('Truncated central directory entry in uploaded archive.');
    }

    const entryName = buffer.subarray(pos + 46, pos + 46 + fnLen).toString('utf8');
    if (entryName.includes('\0') || /(^|[\\/])\.\.([\\/]|$)/.test(entryName)) {
      throw new ArchiveSafetyError('Unsafe path traversal entry detected in uploaded archive.');
    }
    if (entryName.toLowerCase().endsWith('.zip')) {
      throw new ArchiveSafetyError('Nested ZIP archives are not permitted.');
    }

    // Cross-check Local File Header (0x04034b50) so mismatched CD vs LFH uncompressed sizes cannot bypass limits
    if (localHeaderOffset + 30 > cdOffset || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new ArchiveSafetyError('Corrupt local file header in uploaded archive.');
    }
    const lfhUncompSize = buffer.readUInt32LE(localHeaderOffset + 22);
    if (lfhUncompSize === 0xffffffff) {
      throw new ArchiveSafetyError('ZIP64 local header exceeds decompression safety limits.');
    }

    const effectiveUncompressed = Math.max(uncompSize, lfhUncompSize);
    totalUncompressed += effectiveUncompressed;

    if (totalUncompressed > maxUncompressedBytes) {
      throw new ArchiveSafetyError(
        `Archive uncompressed size exceeds safety limit (${Math.round(maxUncompressedBytes / (1024 * 1024))} MB).`
      );
    }

    if (compSize > 0 && effectiveUncompressed > 1024 * 1024 && effectiveUncompressed / compSize > 150) {
      throw new ArchiveSafetyError(
        'Archive rejected due to extreme compression ratio (potential ZIP decompression bomb).'
      );
    }

    pos += 46 + fnLen + extraLen + commentLen;
  }
}
