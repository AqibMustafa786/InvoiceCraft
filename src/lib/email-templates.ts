/**
 * Unified, modern transactional HTML email template system for InvoiceCraft.
 * Built with table-based inline styles for 100% compatibility across Gmail,
 * Apple Mail, Outlook, and mobile email clients.
 */

export interface EmailMetaRow {
  label: string;
  value: string;
}

export interface BaseEmailOptions {
  preheader?: string;
  badgeText?: string;
  title: string;
  greeting?: string;
  bodyParagraphs: string[];
  metaRows?: EmailMetaRow[];
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryNote?: string;
  brandName?: string;
  footerNote?: string;
}

const BRAND_ACCENT = '#7C3AED'; // InvoiceCraft Purple
const BRAND_ACCENT_LIGHT = '#F3E8FF';
const TEXT_DARK = '#111827';
const TEXT_MUTED = '#6B7280';
const BORDER_COLOR = '#E5E7EB';
const BG_OUTER = '#F5F3FF';

export function renderInvoiceCraftEmail(options: BaseEmailOptions): string {
  const {
    preheader = 'Notification from InvoiceCraft',
    badgeText,
    title,
    greeting,
    bodyParagraphs,
    metaRows = [],
    ctaLabel,
    ctaUrl,
    secondaryNote,
    brandName = 'InvoiceCraft',
    footerNote = 'Professional Invoicing, Estimates & Client Billing',
  } = options;

  const year = new Date().getFullYear();

  const metaTableHtml =
    metaRows.length > 0
      ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 24px 0; background-color: #FAFAFB; border: 1px solid ${BORDER_COLOR}; border-radius: 14px; overflow: hidden;">
        ${metaRows
          .map(
            (row, idx) => `
          <tr>
            <td style="padding: 12px 18px; font-size: 13px; color: ${TEXT_MUTED}; ${idx < metaRows.length - 1 ? `border-bottom: 1px solid ${BORDER_COLOR};` : ''}">
              ${row.label}
            </td>
            <td align="right" style="padding: 12px 18px; font-size: 13px; font-weight: 600; color: ${TEXT_DARK}; ${idx < metaRows.length - 1 ? `border-bottom: 1px solid ${BORDER_COLOR};` : ''}">
              ${row.value}
            </td>
          </tr>
        `
          )
          .join('')}
      </table>
    `
      : '';

  const ctaHtml =
    ctaLabel && ctaUrl
      ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 28px 0 20px;">
        <tr>
          <td align="center">
            <a href="${ctaUrl}" target="_blank" style="display: inline-block; background-color: ${BRAND_ACCENT}; color: #FFFFFF; font-size: 14px; font-weight: 600; text-decoration: none; padding: 13px 30px; border-radius: 9999px; box-shadow: 0 6px 18px rgba(124, 58, 237, 0.28);">
              ${ctaLabel}
            </a>
          </td>
        </tr>
      </table>
      <p style="margin: 0 0 8px; font-size: 12px; color: ${TEXT_MUTED}; text-align: center;">
        If the button doesn&apos;t work, copy and paste this link into your browser:
      </p>
      <p style="margin: 0 0 18px; font-size: 12px; color: ${BRAND_ACCENT}; word-break: break-all; text-align: center;">
        <a href="${ctaUrl}" target="_blank" style="color: ${BRAND_ACCENT}; text-decoration: underline;">${ctaUrl}</a>
      </p>
    `
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: ${BG_OUTER}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: ${TEXT_DARK}; -webkit-font-smoothing: antialiased;">
  <!-- Hidden Preheader -->
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${preheader}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: ${BG_OUTER}; padding: 36px 16px;">
    <tr>
      <td align="center">
        <!-- Main Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 580px; background-color: #FFFFFF; border: 1px solid ${BORDER_COLOR}; border-radius: 20px; overflow: hidden; box-shadow: 0 12px 32px rgba(17, 24, 39, 0.06);">
          <!-- Top Brand Accent Strip -->
          <tr>
            <td style="height: 5px; background: linear-gradient(90deg, #7C3AED 0%, #A855F7 50%, #F4A29E 100%); font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <!-- Header -->
          <tr>
            <td style="padding: 26px 32px 18px; border-bottom: 1px solid #F3F4F6;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="width: 34px; height: 34px; background-color: ${BRAND_ACCENT}; color: #FFFFFF; border-radius: 10px; text-align: center; font-weight: 700; font-size: 13px; vertical-align: middle;">
                          IC
                        </td>
                        <td style="padding-left: 10px; font-size: 17px; font-weight: 700; color: ${TEXT_DARK}; letter-spacing: -0.3px;">
                          ${brandName}
                        </td>
                      </tr>
                    </table>
                  </td>
                  ${
                    badgeText
                      ? `<td align="right"><span style="display: inline-block; background-color: ${BRAND_ACCENT_LIGHT}; color: ${BRAND_ACCENT}; font-size: 11px; font-weight: 600; padding: 5px 12px; border-radius: 9999px;">${badgeText}</span></td>`
                      : ''
                  }
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content Body -->
          <tr>
            <td style="padding: 30px 32px 24px;">
              <h1 style="margin: 0 0 12px; font-size: 22px; font-weight: 700; color: ${TEXT_DARK}; letter-spacing: -0.4px; line-height: 1.3;">
                ${title}
              </h1>

              ${greeting ? `<p style="margin: 0 0 14px; font-size: 14px; line-height: 1.65; color: ${TEXT_DARK};">${greeting}</p>` : ''}

              ${bodyParagraphs
                .map(
                  (p) =>
                    `<p style="margin: 0 0 14px; font-size: 14px; line-height: 1.65; color: #374151;">${p}</p>`
                )
                .join('')}

              ${metaTableHtml}
              ${ctaHtml}

              ${
                secondaryNote
                  ? `<p style="margin: 16px 0 0; padding: 12px 14px; background-color: #F9FAFB; border-radius: 10px; font-size: 12px; line-height: 1.5; color: ${TEXT_MUTED};">${secondaryNote}</p>`
                  : ''
              }
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 32px; background-color: #FAFAFB; border-top: 1px solid #F3F4F6; text-align: center;">
              <p style="margin: 0 0 4px; font-size: 12px; font-weight: 600; color: ${TEXT_DARK};">
                ${brandName}
              </p>
              <p style="margin: 0; font-size: 11px; color: #9CA3AF;">
                ${footerNote} &bull; &copy; ${year} InvoiceCraft
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildDocumentEmailHtml(params: {
  clientName: string;
  businessName: string;
  docTypeTitle: string;
  docNumber: string;
  amountFormatted?: string;
  viewUrl: string;
}): string {
  const { clientName, businessName, docTypeTitle, docNumber, amountFormatted, viewUrl } = params;
  const metaRows: EmailMetaRow[] = [
    { label: 'Document Type', value: docTypeTitle },
    { label: 'Document Number', value: `#${docNumber}` },
    { label: 'From', value: businessName },
  ];
  if (amountFormatted) {
    metaRows.push({ label: 'Total Amount', value: amountFormatted });
  }

  return renderInvoiceCraftEmail({
    preheader: `${docTypeTitle} #${docNumber} from ${businessName}`,
    badgeText: docTypeTitle,
    title: `Your ${docTypeTitle} is Ready`,
    greeting: `Hello <strong>${clientName || 'Valued Client'}</strong>,`,
    bodyParagraphs: [
      `<strong>${businessName}</strong> has sent you a ${docTypeTitle.toLowerCase()}. A PDF copy is attached to this email for your records, and you can also review it online anytime.`,
    ],
    metaRows,
    ctaLabel: `View ${docTypeTitle} Online`,
    ctaUrl: viewUrl,
    secondaryNote: `Have a question about this ${docTypeTitle.toLowerCase()}? Simply reply directly to ${businessName}.`,
    brandName: businessName || 'InvoiceCraft',
  });
}

export function buildInvitationEmailHtml(params: {
  name: string;
  senderName: string;
  companyName: string;
  inviteLink: string;
}): string {
  const { name, senderName, companyName, inviteLink } = params;

  return renderInvoiceCraftEmail({
    preheader: `${senderName} invited you to join ${companyName} on InvoiceCraft`,
    badgeText: 'Team Invite',
    title: `Join ${companyName} on InvoiceCraft`,
    greeting: `Hello <strong>${name}</strong>,`,
    bodyParagraphs: [
      `<strong>${senderName}</strong> has invited you to collaborate with the <strong>${companyName}</strong> workspace on InvoiceCraft.`,
      `Create invoices, manage clients, track analytics, and collaborate seamlessly with your team in one modern workspace.`,
    ],
    metaRows: [
      { label: 'Workspace', value: companyName },
      { label: 'Invited By', value: senderName },
    ],
    ctaLabel: 'Accept Invitation & Join Team',
    ctaUrl: inviteLink,
    secondaryNote: 'If you were not expecting this invitation, you can safely ignore this email.',
  });
}

export function buildPasswordResetEmailHtml(params: {
  userEmail: string;
  resetLink: string;
}): string {
  return renderInvoiceCraftEmail({
    preheader: 'Reset your InvoiceCraft password',
    badgeText: 'Security',
    title: 'Reset Your Password',
    greeting: `Hello,`,
    bodyParagraphs: [
      `We received a request to reset the password for your InvoiceCraft account (<strong>${params.userEmail}</strong>).`,
      `Click the button below to choose a new password. This link expires shortly for your security.`,
    ],
    ctaLabel: 'Reset Password',
    ctaUrl: params.resetLink,
    secondaryNote: 'If you did not request a password reset, you can safely ignore this email — your account remains secure.',
  });
}

export function buildVerifyEmailHtml(params: {
  userEmail: string;
  verifyLink: string;
}): string {
  return renderInvoiceCraftEmail({
    preheader: 'Verify your email address for InvoiceCraft',
    badgeText: 'Verification',
    title: 'Verify Your Email Address',
    greeting: `Welcome to InvoiceCraft!`,
    bodyParagraphs: [
      `Please confirm your email address (<strong>${params.userEmail}</strong>) to activate your InvoiceCraft workspace and keep your account secure.`,
    ],
    ctaLabel: 'Verify Email Address',
    ctaUrl: params.verifyLink,
    secondaryNote: 'If you did not create an InvoiceCraft account, no action is required.',
  });
}

export function buildApprovalRequestEmailHtml(params: {
  businessName: string;
  clientName: string;
  docType: 'estimate' | 'quote';
  docNumber: string;
  amountFormatted: string;
  approvalUrl: string;
  expiresAtFormatted: string;
}): string {
  const docLabel = params.docType === 'quote' ? 'Quote' : 'Estimate';

  return renderInvoiceCraftEmail({
    preheader: `${params.businessName} sent ${docLabel} #${params.docNumber} (${params.amountFormatted}) for your approval`,
    badgeText: `${docLabel} Approval`,
    title: `Review & Approve ${docLabel} #${params.docNumber}`,
    greeting: `Hello <strong>${params.clientName || 'Valued Client'}</strong>,`,
    bodyParagraphs: [
      `<strong>${params.businessName}</strong> has prepared a ${docLabel.toLowerCase()} for your review. No account is required — simply open the secure link below to review the full details, download the PDF, and approve, reject, or request changes.`,
    ],
    metaRows: [
      { label: `${docLabel} Number`, value: `#${params.docNumber}` },
      { label: 'Total Amount', value: params.amountFormatted },
      { label: 'From', value: params.businessName },
      { label: 'Link Expires', value: params.expiresAtFormatted },
    ],
    ctaLabel: `Review & Approve ${docLabel}`,
    ctaUrl: params.approvalUrl,
    secondaryNote: `For your security, this private approval link expires on ${params.expiresAtFormatted} and automatically invalidates if the document is revised.`,
    brandName: params.businessName || 'InvoiceCraft',
  });
}

export function buildApprovalResponseNotificationHtml(params: {
  businessName: string;
  clientName: string;
  docType: 'estimate' | 'quote';
  docNumber: string;
  action: 'approved' | 'rejected' | 'revision_requested';
  amountFormatted: string;
  comment?: string | null;
  revisionCategories?: string[] | null;
  revisionComments?: Array<{ category: string; message: string }> | null;
  signedAtUtc?: string | null;
  signatureMethod?: 'drawn' | 'typed' | null;
  documentVersion?: number | null;
  dashboardUrl: string;
}): string {
  const docLabel = params.docType === 'quote' ? 'Quote' : 'Estimate';
  const actionTitle =
    params.action === 'approved'
      ? `${docLabel} Electronically Signed & Approved`
      : params.action === 'rejected'
        ? `${docLabel} Declined`
        : `Revision Requested on ${docLabel}`;
  const badgeText =
    params.action === 'approved'
      ? 'Signed & Approved'
      : params.action === 'rejected'
        ? 'Declined'
        : 'Revision Requested';

  const paragraphs = [
    `<strong>${params.clientName || 'Your client'}</strong> has responded to ${docLabel} <strong>#${params.docNumber}</strong> (${params.amountFormatted}).`,
  ];
  if (params.revisionComments && params.revisionComments.length > 0) {
    paragraphs.push(
      params.revisionComments
        .map((c) => `<strong>[${c.category}]</strong> ${c.message}`)
        .join('<br/>')
    );
  } else if (params.comment) {
    paragraphs.push(`<strong>Client Note:</strong> "${params.comment}"`);
  }

  const metaRows: Array<{ label: string; value: string }> = [
    { label: `${docLabel} Number`, value: `#${params.docNumber}` },
    { label: 'Client Name', value: params.clientName || 'Client' },
    { label: 'Total Amount', value: params.amountFormatted },
    { label: 'Status', value: badgeText },
  ];

  if (params.documentVersion) {
    metaRows.push({ label: 'Document Version', value: `v${params.documentVersion}` });
  }
  if (params.revisionCategories && params.revisionCategories.length > 0) {
    metaRows.push({
      label: 'Revision Categories',
      value: params.revisionCategories.join(', '),
    });
  }
  if (params.signatureMethod) {
    metaRows.push({
      label: 'Signature Method',
      value: params.signatureMethod === 'drawn' ? 'Drawn Electronic Signature' : 'Typed Electronic Signature',
    });
  }
  if (params.signedAtUtc) {
    metaRows.push({ label: 'Signed At (UTC)', value: params.signedAtUtc });
  }

  return renderInvoiceCraftEmail({
    preheader: `${actionTitle}: #${params.docNumber} (${params.amountFormatted})`,
    badgeText,
    title: `${actionTitle} — #${params.docNumber}`,
    greeting: `Hello <strong>${params.businessName}</strong>,`,
    bodyParagraphs: paragraphs,
    metaRows,
    ctaLabel:
      params.action === 'revision_requested'
        ? `Review & Revise ${docLabel}`
        : 'View Signed Document in InvoiceCraft',
    ctaUrl: params.dashboardUrl,
    secondaryNote: 'All client approvals, signatures, and revision requests are recorded immutably in your InvoiceCraft workspace.',
  });
}
