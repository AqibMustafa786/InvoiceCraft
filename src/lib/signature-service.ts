import crypto from 'crypto';
import { v2 as cloudinary } from 'cloudinary';
import type { SignatureMethod } from '@/lib/types';

export const SIGNATURE_CONSENT_VERSION = 'v1.0';
export const SIGNATURE_CONSENT_TEXT =
  'I agree to sign this document electronically. I understand that my electronic signature represents my approval of this document.';

export const MAX_SIGNATURE_PNG_BYTES = 512 * 1024; // 512 KB strict ceiling
const PNG_MAGIC_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface SignatureSubmissionInput {
  method: SignatureMethod;
  clientLegalName: string;
  consentConfirmed: boolean;
  pngDataUrl?: string;
  typedText?: string;
}

export interface ValidatedSignaturePayload {
  valid: true;
  method: SignatureMethod;
  clientLegalName: string;
  pngBuffer?: Buffer;
  typedText?: string;
  assetHash: string;
}

export interface InvalidSignaturePayload {
  valid: false;
  code:
    | 'MISSING_NAME'
    | 'MISSING_CONSENT'
    | 'INVALID_METHOD'
    | 'INVALID_PNG_FORMAT'
    | 'OVERSIZED_IMAGE'
    | 'EMPTY_TYPED_SIGNATURE';
  error: string;
}

/**
 * Computes SHA-256 hex digest for signature asset integrity verification.
 */
export function computeSignatureAssetHash(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Hashes client IP for privacy-preserving immutable audit metadata.
 */
export function hashClientIp(ip?: string | null): string | null {
  if (!ip || ip === 'unknown') return null;
  return crypto.createHash('sha256').update(`invoicecraft-ip:${ip}`).digest('hex').slice(0, 32);
}

/**
 * Strict server-side validation for drawn and typed electronic signatures.
 */
export function validateSignaturePayload(
  input: Partial<SignatureSubmissionInput> | null | undefined
): ValidatedSignaturePayload | InvalidSignaturePayload {
  if (!input || typeof input !== 'object') {
    return {
      valid: false,
      code: 'INVALID_METHOD',
      error: 'Signature details are required to approve this document.',
    };
  }

  const legalName = (input.clientLegalName || '').trim();
  if (legalName.length < 2 || legalName.length > 120) {
    return {
      valid: false,
      code: 'MISSING_NAME',
      error: 'Please enter your full legal name (2–120 characters).',
    };
  }

  if (input.consentConfirmed !== true) {
    return {
      valid: false,
      code: 'MISSING_CONSENT',
      error: 'You must explicitly confirm electronic signature consent before signing.',
    };
  }

  if (input.method !== 'drawn' && input.method !== 'typed') {
    return {
      valid: false,
      code: 'INVALID_METHOD',
      error: 'Signature method must be either drawn or typed.',
    };
  }

  if (input.method === 'drawn') {
    const raw = (input.pngDataUrl || '').trim();
    const prefix = 'data:image/png;base64,';
    if (!raw.startsWith(prefix)) {
      return {
        valid: false,
        code: 'INVALID_PNG_FORMAT',
        error: 'Drawn signature must be a valid PNG image.',
      };
    }

    const base64Body = raw.slice(prefix.length);
    if (!base64Body || !/^[A-Za-z0-9+/=]+$/.test(base64Body)) {
      return {
        valid: false,
        code: 'INVALID_PNG_FORMAT',
        error: 'Drawn signature image payload is malformed.',
      };
    }

    const pngBuffer = Buffer.from(base64Body, 'base64');
    if (pngBuffer.length < 32) {
      return {
        valid: false,
        code: 'INVALID_PNG_FORMAT',
        error: 'Drawn signature image is empty or corrupted.',
      };
    }

    if (pngBuffer.length > MAX_SIGNATURE_PNG_BYTES) {
      return {
        valid: false,
        code: 'OVERSIZED_IMAGE',
        error: `Signature image exceeds the maximum allowed size (${Math.round(MAX_SIGNATURE_PNG_BYTES / 1024)} KB).`,
      };
    }

    // Verify authentic PNG magic signature header bytes
    if (!pngBuffer.subarray(0, 8).equals(PNG_MAGIC_BYTES)) {
      return {
        valid: false,
        code: 'INVALID_PNG_FORMAT',
        error: 'Uploaded signature is not a valid PNG file.',
      };
    }

    return {
      valid: true,
      method: 'drawn',
      clientLegalName: legalName,
      pngBuffer,
      assetHash: computeSignatureAssetHash(pngBuffer),
    };
  }

  // Typed signature
  const typedText = (input.typedText || '').trim();
  if (typedText.length < 2 || typedText.length > 120) {
    return {
      valid: false,
      code: 'EMPTY_TYPED_SIGNATURE',
      error: 'Please enter your typed signature (2–120 characters).',
    };
  }

  return {
    valid: true,
    method: 'typed',
    clientLegalName: legalName,
    typedText,
    assetHash: computeSignatureAssetHash(`typed:${typedText}|legal:${legalName}`),
  };
}

function ensureCloudinaryConfigured(): boolean {
  if (
    !process.env.CLOUDINARY_CLOUD_NAME ||
    !process.env.CLOUDINARY_API_KEY ||
    !process.env.CLOUDINARY_API_SECRET
  ) {
    return false;
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  return true;
}

/**
 * Uploads drawn signature PNG to Cloudinary as a PRIVATE ('authenticated') asset.
 * Never exposes public unauthenticated URLs or admin credentials.
 */
export async function uploadPrivateSignatureAsset(params: {
  pngBuffer: Buffer;
  companyId: string;
  signatureId: string;
}): Promise<{ assetRef: string }> {
  if (!ensureCloudinaryConfigured()) {
    throw new Error('Secure signature storage is not configured on the server.');
  }

  const safeCompany = params.companyId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'workspace';
  const publicId = `invoicecraft_signatures/${safeCompany}/${params.signatureId}`;

  const result: any = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        public_id: publicId,
        resource_type: 'image',
        format: 'png',
        type: 'authenticated',
        overwrite: false,
      },
      (err, uploadRes) => {
        if (err) reject(err);
        else resolve(uploadRes);
      }
    );
    stream.end(params.pngBuffer);
  });

  return { assetRef: result.public_id };
}

/**
 * Generates a short-lived signed Cloudinary delivery URL for displaying a private signature
 * inside authorized/verified approval views or PDF exports. Never sent in emails.
 */
export function getSignedSignatureDeliveryUrl(
  assetRef?: string | null,
  ttlSeconds = 600
): string | undefined {
  if (!assetRef || !ensureCloudinaryConfigured()) return undefined;
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  return cloudinary.url(assetRef, {
    resource_type: 'image',
    type: 'authenticated',
    format: 'png',
    sign_url: true,
    secure: true,
    expires_at: expiresAt,
  });
}
