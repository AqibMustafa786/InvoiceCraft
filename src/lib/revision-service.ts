import crypto from 'crypto';
import type { RevisionCategory, RevisionCommentItem } from '@/lib/types';

export const REVISION_CATEGORIES: readonly RevisionCategory[] = [
  'Pricing',
  'Quantity',
  'Description',
  'Scope of Work',
  'Terms & Conditions',
  'Client Information',
  'Other',
] as const;

const CATEGORY_SET = new Set<string>(REVISION_CATEGORIES);

export interface RevisionSubmissionInput {
  revisionComments?: Array<{ category?: string; message?: string }>;
  comment?: string;
}

export interface ValidatedRevisionPayload {
  valid: true;
  categories: RevisionCategory[];
  revisionComments: RevisionCommentItem[];
  summaryText: string;
}

export interface InvalidRevisionPayload {
  valid: false;
  code: 'EMPTY_COMMENTS' | 'TOO_MANY_COMMENTS' | 'INVALID_CATEGORY' | 'COMMENT_TOO_LONG';
  error: string;
}

/**
 * Strict server-side validator for structured client revision requests.
 * Supports multiple categorized comments per request or a single fallback comment.
 */
export function validateRevisionPayload(
  input: RevisionSubmissionInput | null | undefined
): ValidatedRevisionPayload | InvalidRevisionPayload {
  if (!input || typeof input !== 'object') {
    return {
      valid: false,
      code: 'EMPTY_COMMENTS',
      error: 'Please provide at least one revision comment.',
    };
  }

  let rawItems = Array.isArray(input.revisionComments) ? input.revisionComments : [];

  // Backward-compatible fallback if client only sent a single plain `comment` string
  if (rawItems.length === 0 && typeof input.comment === 'string' && input.comment.trim()) {
    rawItems = [{ category: 'Other', message: input.comment.trim() }];
  }

  if (rawItems.length === 0) {
    return {
      valid: false,
      code: 'EMPTY_COMMENTS',
      error: 'Please enter at least one meaningful change request.',
    };
  }

  if (rawItems.length > 10) {
    return {
      valid: false,
      code: 'TOO_MANY_COMMENTS',
      error: 'You can include up to 10 revision comments per request.',
    };
  }

  const normalized: RevisionCommentItem[] = [];
  const categoriesSet = new Set<RevisionCategory>();

  for (const item of rawItems) {
    const cat = (item?.category || 'Other').trim();
    if (!CATEGORY_SET.has(cat)) {
      return {
        valid: false,
        code: 'INVALID_CATEGORY',
        error: `Unsupported revision category: "${cat}".`,
      };
    }

    const msg = (item?.message || '').trim();
    if (msg.length < 3) {
      return {
        valid: false,
        code: 'EMPTY_COMMENTS',
        error: 'Each revision comment must be at least 3 characters long.',
      };
    }
    if (msg.length > 1000) {
      return {
        valid: false,
        code: 'COMMENT_TOO_LONG',
        error: 'Each revision comment must be 1,000 characters or fewer.',
      };
    }

    const typedCategory = cat as RevisionCategory;
    categoriesSet.add(typedCategory);
    normalized.push({
      id: crypto.randomUUID(),
      category: typedCategory,
      message: msg,
    });
  }

  const categories = Array.from(categoriesSet);
  const summaryText = normalized
    .map((c) => `[${c.category}] ${c.message}`)
    .join(' | ')
    .slice(0, 400);

  return {
    valid: true,
    categories,
    revisionComments: normalized,
    summaryText,
  };
}
