import { format } from 'date-fns';
import type { Estimate, Invoice, Quote } from '@/lib/types';
import type { Language } from '@/lib/i18n/dictionaries';
import { toDateSafe } from '@/lib/utils';
import { formatCurrencyAmount } from '@/lib/currencies';
import { getEffectiveDirection } from '@/lib/localization/bidi-utils';
import { getPdfTranslationBundle } from '@/lib/localization/translation-service';

const escapeHtml = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const safeDate = (date: unknown, fmtStr: string): string => {
  const d = toDateSafe(date);
  return d ? format(d, fmtStr) : 'N/A';
};

const bdi = (val: unknown): string => `<bdi dir="ltr">${escapeHtml(val)}</bdi>`;

const sanitizeImageUrl = (url: unknown): string | null => {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return null;
};

export function shouldUseBrowserRtlPdfRenderer(
  data: Invoice | Estimate | Quote,
  language: string = 'en'
): boolean {
  const loc = (data as any).localization;
  const effectiveLang = (loc?.language || language || (data as any).language || 'en') as Language;
  const direction = getEffectiveDirection(effectiveLang, loc?.direction);
  return (
    direction === 'rtl' ||
    effectiveLang === 'ur' ||
    effectiveLang === 'ar' ||
    effectiveLang === 'he'
  );
}

export function renderDocumentToPrintableHtml(
  data: Invoice | Estimate | Quote,
  language: string = 'en',
  plan: string = 'free',
  options?: { fontBaseUrl?: string }
): string {
  const locSnapshot = (data as any).localization;
  const lang = ((data as any).language || locSnapshot?.language || language || 'en') as Language;
  const direction = getEffectiveDirection(lang, locSnapshot?.direction);
  const rtl = direction === 'rtl';
  const currencyCode = (data as any).currency || 'USD';
  const pageSize = locSnapshot?.pageSize === 'LETTER' ? 'Letter' : 'A4';

  const accent = (data as any).accentColor || (data as any).primaryColor || '#3F51B5';
  const background = (data as any).backgroundColor || '#FFFFFF';
  const textColor = (data as any).textColor || '#1F2937';

  const t = getPdfTranslationBundle({
    primaryLanguage: lang,
    secondaryLanguage: locSnapshot?.secondaryLanguage,
    bilingual: Boolean(locSnapshot?.bilingual),
  });

  const isInvoice = data.documentType === 'invoice';
  const docTitle = isInvoice ? t.invoice : data.documentType === 'estimate' ? t.estimate : t.quote;
  const docNumber = isInvoice ? (data as Invoice).invoiceNumber : (data as Estimate).estimateNumber;
  const docDate = isInvoice ? (data as Invoice).invoiceDate : (data as Estimate).estimateDate;
  const expiryDate = isInvoice ? (data as Invoice).dueDate : (data as Estimate).validUntilDate;
  const poNumber = isInvoice ? (data as Invoice).poNumber : (data as Estimate).referenceNumber;

  const {
    business = {} as any,
    client = {} as any,
    lineItems = [],
    summary = { subtotal: 0, taxAmount: 0, discount: 0, shippingCost: 0, grandTotal: 0, taxPercentage: 0 },
  } = data as any;

  const amountPaid = (data as any).amountPaid || 0;
  const balanceDue = (summary?.grandTotal || 0) - amountPaid;
  const fmt = (val: number) => bdi(formatCurrencyAmount(val || 0, currencyCode));

  const ownerSignature = business.ownerSignature;
  const clientSignature = (data as any).clientSignature;
  const paymentSchedule = (data as any).paymentSchedule;
  const termsAndConditions = (data as any).termsAndConditions;
  const paymentInstructions = (data as any).paymentInstructions;
  const notes = (data as any).notes;

  const fontStack =
    lang === 'ur'
      ? "'Noto Sans Arabic', 'Noto Nastaliq Urdu', 'Segoe UI', Tahoma, sans-serif"
      : lang === 'ar'
      ? "'Noto Sans Arabic', 'Segoe UI', Tahoma, sans-serif"
      : lang === 'he'
      ? "'Noto Sans Hebrew', 'Segoe UI', Tahoma, sans-serif"
      : "'Inter', 'Segoe UI', Arial, sans-serif";

  const lineItemsRows = lineItems
    .map(
      (item: any, idx: number) => `
      <tr class="${idx % 2 === 1 ? 'alt-row' : ''}">
        <td class="col-item">
          <div class="item-name">${escapeHtml(item.name)}</div>
          ${item.description ? `<div class="item-desc">${escapeHtml(item.description)}</div>` : ''}
        </td>
        <td class="col-num">${bdi(item.quantity ?? 1)}</td>
        <td class="col-num">${fmt(item.unitPrice ?? 0)}</td>
        <td class="col-num col-bold">${fmt((item.quantity ?? 1) * (item.unitPrice ?? 0))}</td>
      </tr>`
    )
    .join('');

  const scheduleRows =
    paymentSchedule?.enabled && Array.isArray(paymentSchedule.milestones) && paymentSchedule.milestones.length > 0
      ? `
      <section class="section avoid-break">
        <div class="section-label">${escapeHtml(t.paymentSchedule || 'Payment Schedule')}</div>
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t.item)}</th>
              <th class="col-num">${escapeHtml(t.dueDate)}</th>
              <th class="col-num">${escapeHtml(t.total)}</th>
              <th class="col-num">${escapeHtml(t.status || 'Status')}</th>
            </tr>
          </thead>
          <tbody>
            ${paymentSchedule.milestones
              .map(
                (ms: any) => `
              <tr>
                <td>
                  <div class="item-name">${escapeHtml(ms.title)}${ms.percentage !== undefined ? ` (${bdi(ms.percentage)}%)` : ''}</div>
                  ${ms.description ? `<div class="item-desc">${escapeHtml(ms.description)}</div>` : ''}
                </td>
                <td class="col-num">${bdi(ms.dueDate || '—')}</td>
                <td class="col-num col-bold">${fmt(ms.amount || 0)}</td>
                <td class="col-num">${escapeHtml((ms.status || 'pending').toUpperCase())}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
        <div class="schedule-summary">
          <span>${escapeHtml(t.subtotal)}: <strong>${fmt(paymentSchedule.scheduledAmount || 0)}</strong></span>
          <span>${escapeHtml(t.balanceDue)}: <strong>${fmt(paymentSchedule.remainingAmount ?? paymentSchedule.scheduledAmount ?? 0)}</strong></span>
        </div>
      </section>`
      : '';

  const safeLogoUrl = sanitizeImageUrl(business.logoUrl);
  const safeOwnerSigUrl = sanitizeImageUrl(ownerSignature?.image);
  const safeClientSigUrl = sanitizeImageUrl(clientSignature?.image);

  const signaturesBlock =
    safeOwnerSigUrl || safeClientSigUrl || clientSignature?.typedName
      ? `
      <section class="signatures-grid avoid-break">
        <div class="signature-box">
          ${
            safeOwnerSigUrl
              ? `<img src="${escapeHtml(safeOwnerSigUrl)}" alt="Authorized Signature" class="sig-img" />`
              : ''
          }
          <div class="sig-line">
            <div class="sig-label">${escapeHtml(t.authorizedSignature)}</div>
            ${ownerSignature?.signedAt ? `<div class="sig-meta">${bdi(safeDate(ownerSignature.signedAt, 'MMM dd, yyyy'))}</div>` : ''}
          </div>
        </div>
        <div class="signature-box">
          ${
            safeClientSigUrl
              ? `<img src="${escapeHtml(safeClientSigUrl)}" alt="Client Signature" class="sig-img" />`
              : clientSignature?.typedName
              ? `<div class="typed-sig">${escapeHtml(clientSignature.typedName)}</div>`
              : ''
          }
          <div class="sig-line">
            <div class="sig-label">${escapeHtml(t.clientSignature)}</div>
            ${
              clientSignature?.signedAt
                ? `<div class="sig-meta">${escapeHtml(clientSignature.signerName || clientSignature.typedName || '')} · ${bdi(
                    safeDate(clientSignature.signedAt, 'MMM dd, yyyy HH:mm')
                  )}</div>`
                : ''
            }
          </div>
        </div>
      </section>`
      : '';

  const fontRoot =
    options?.fontBaseUrl !== undefined
      ? options.fontBaseUrl.replace(/\/$/, '')
      : typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}" dir="${direction}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(docTitle)} ${escapeHtml(docNumber || '')}</title>
  <style>
    @font-face {
      font-family: 'Inter';
      src: url('${fontRoot}/fonts/Inter-Regular.woff2') format('woff2');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Inter';
      src: url('${fontRoot}/fonts/Inter-Bold.woff2') format('woff2');
      font-weight: 700;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Noto Sans Arabic';
      src: url('${fontRoot}/fonts/NotoSansArabic-Regular.ttf') format('truetype');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Noto Sans Arabic';
      src: url('${fontRoot}/fonts/NotoSansArabic-Bold.ttf') format('truetype');
      font-weight: 700;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Noto Nastaliq Urdu';
      src: url('${fontRoot}/fonts/NotoNastaliqUrdu-Regular.ttf') format('truetype');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Noto Sans Hebrew';
      src: url('${fontRoot}/fonts/NotoSansHebrew-Regular.ttf') format('truetype');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @page {
      size: ${pageSize};
      margin: 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: ${fontStack};
      font-size: 13px;
      line-height: 1.55;
      color: ${escapeHtml(textColor)};
      background: ${escapeHtml(background)};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .doc-shell {
      max-width: 820px;
      margin: 0 auto;
      position: relative;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      border-bottom: 2px solid ${escapeHtml(accent)};
      padding-bottom: 18px;
      margin-bottom: 22px;
    }
    .logo {
      max-width: 150px;
      max-height: 54px;
      object-fit: contain;
      margin-bottom: 8px;
      display: block;
    }
    .company-name {
      font-size: 20px;
      font-weight: 700;
      color: ${escapeHtml(accent)};
      margin-bottom: 4px;
    }
    .meta-muted {
      font-size: 11.5px;
      color: #6B7280;
    }
    .doc-title-wrap {
      text-align: end;
    }
    .doc-title {
      font-size: 26px;
      font-weight: 700;
      color: ${escapeHtml(accent)};
      text-transform: uppercase;
      line-height: 1.2;
    }
    .doc-number {
      font-size: 14px;
      font-weight: 700;
      color: #374151;
      margin-top: 4px;
    }
    .details-grid {
      display: flex;
      justify-content: space-between;
      gap: 24px;
      margin-bottom: 24px;
    }
    .details-col {
      flex: 1;
    }
    .details-meta {
      min-width: 220px;
    }
    .section-label {
      font-size: 11px;
      font-weight: 700;
      color: #6B7280;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 6px;
    }
    .client-name {
      font-size: 15px;
      font-weight: 700;
      margin-bottom: 3px;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 4px;
      font-size: 12px;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
    }
    .data-table thead tr {
      background: ${escapeHtml(accent)};
      color: #FFFFFF;
    }
    .data-table th {
      padding: 9px 10px;
      font-size: 11.5px;
      font-weight: 700;
      text-align: start;
    }
    .data-table td {
      padding: 9px 10px;
      border-bottom: 1px solid #E5E7EB;
      vertical-align: top;
      text-align: start;
    }
    .data-table tr.alt-row {
      background: #F9FAFB;
    }
    .data-table th.col-num,
    .data-table td.col-num {
      text-align: end;
      white-space: nowrap;
    }
    .col-bold { font-weight: 700; }
    .item-name { font-weight: 600; }
    .item-desc { font-size: 11.5px; color: #6B7280; margin-top: 2px; }
    .totals-wrap {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 22px;
    }
    .totals-box {
      width: 290px;
    }
    .total-row {
      display: flex;
      justify-content: space-between;
      padding: 4px 0;
      font-size: 12.5px;
    }
    .grand-total {
      display: flex;
      justify-content: space-between;
      border-top: 2px solid ${escapeHtml(accent)};
      margin-top: 8px;
      padding-top: 8px;
      font-size: 15px;
      font-weight: 700;
      color: ${escapeHtml(accent)};
    }
    .section { margin-bottom: 20px; }
    .schedule-summary {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: #4B5563;
      padding-top: 4px;
    }
    .notes-box {
      border-top: 1px solid #E5E7EB;
      padding-top: 12px;
      margin-top: 16px;
      font-size: 11.5px;
      color: #4B5563;
    }
    .signatures-grid {
      display: flex;
      justify-content: space-between;
      gap: 32px;
      margin-top: 28px;
    }
    .signature-box {
      flex: 1;
      max-width: 260px;
    }
    .sig-img {
      max-width: 150px;
      max-height: 55px;
      object-fit: contain;
      margin-bottom: 6px;
      display: block;
    }
    .typed-sig {
      font-family: Georgia, serif;
      font-style: italic;
      font-size: 20px;
      margin-bottom: 6px;
    }
    .sig-line {
      border-top: 1px solid #9CA3AF;
      padding-top: 6px;
    }
    .sig-label {
      font-size: 11px;
      font-weight: 700;
      color: #6B7280;
      text-transform: uppercase;
    }
    .sig-meta {
      font-size: 10.5px;
      color: #6B7280;
      margin-top: 2px;
    }
    .watermark {
      text-align: center;
      font-size: 10px;
      color: #9CA3AF;
      margin-top: 28px;
    }
    .avoid-break { break-inside: avoid; page-break-inside: avoid; }
    @media print {
      body { padding: 0; }
      tr { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <main class="doc-shell">
    <header class="header">
      <div>
        ${safeLogoUrl ? `<img src="${escapeHtml(safeLogoUrl)}" alt="Logo" class="logo" />` : ''}
        <div class="company-name">${escapeHtml(business.name || 'Company Name')}</div>
        ${business.address ? `<div class="meta-muted">${escapeHtml(business.address)}</div>` : ''}
        ${business.phone ? `<div class="meta-muted">${escapeHtml(t.phone)}: ${bdi(business.phone)}</div>` : ''}
        ${business.email ? `<div class="meta-muted">${escapeHtml(t.email)}: ${bdi(business.email)}</div>` : ''}
        ${business.website ? `<div class="meta-muted">${escapeHtml(t.website)}: ${bdi(business.website)}</div>` : ''}
        ${business.taxId ? `<div class="meta-muted">${escapeHtml(t.taxId)}: ${bdi(business.taxId)}</div>` : ''}
      </div>
      <div class="doc-title-wrap">
        <div class="doc-title">${escapeHtml(docTitle)}</div>
        <div class="doc-number">${bdi(`#${docNumber || '0000'}`)}</div>
      </div>
    </header>

    <section class="details-grid">
      <div class="details-col">
        <div class="section-label">${escapeHtml(t.billTo)}</div>
        <div class="client-name">${escapeHtml(client.name || 'Client Name')}</div>
        ${client.companyName ? `<div>${escapeHtml(client.companyName)}</div>` : ''}
        ${client.address ? `<div class="meta-muted">${escapeHtml(client.address)}</div>` : ''}
        ${client.email ? `<div class="meta-muted">${bdi(client.email)}</div>` : ''}
        ${client.phone ? `<div class="meta-muted">${bdi(client.phone)}</div>` : ''}
        ${client.taxId ? `<div class="meta-muted">${escapeHtml(t.taxId)}: ${bdi(client.taxId)}</div>` : ''}
      </div>
      <div class="details-meta">
        <div class="meta-row">
          <span class="meta-muted">${escapeHtml(t.issuedDate)}:</span>
          <strong>${bdi(safeDate(docDate, 'MMM dd, yyyy'))}</strong>
        </div>
        ${
          expiryDate
            ? `<div class="meta-row">
                <span class="meta-muted">${escapeHtml(isInvoice ? t.dueDate : t.validUntil)}:</span>
                <strong>${bdi(safeDate(expiryDate, 'MMM dd, yyyy'))}</strong>
              </div>`
            : ''
        }
        ${
          poNumber
            ? `<div class="meta-row">
                <span class="meta-muted">${escapeHtml(t.poNumber)}:</span>
                <strong>${bdi(poNumber)}</strong>
              </div>`
            : ''
        }
      </div>
    </section>

    <table class="data-table">
      <thead>
        <tr>
          <th>${escapeHtml(t.description)}</th>
          <th class="col-num">${escapeHtml(t.qty)}</th>
          <th class="col-num">${escapeHtml(t.price)}</th>
          <th class="col-num">${escapeHtml(t.total)}</th>
        </tr>
      </thead>
      <tbody>
        ${lineItemsRows}
      </tbody>
    </table>

    <section class="totals-wrap avoid-break">
      <div class="totals-box">
        <div class="total-row">
          <span>${escapeHtml(t.subtotal)}</span>
          <span>${fmt(summary?.subtotal || 0)}</span>
        </div>
        ${
          summary?.discount > 0
            ? `<div class="total-row">
                <span>${escapeHtml(t.discount)}</span>
                <span>-${fmt(summary.discount)}</span>
              </div>`
            : ''
        }
        ${
          summary?.taxAmount > 0
            ? `<div class="total-row">
                <span>${escapeHtml(t.tax)}</span>
                <span>${fmt(summary.taxAmount)}</span>
              </div>`
            : ''
        }
        ${
          summary?.shippingCost > 0
            ? `<div class="total-row">
                <span>${escapeHtml(t.shipping)}</span>
                <span>${fmt(summary.shippingCost)}</span>
              </div>`
            : ''
        }
        <div class="grand-total">
          <span>${escapeHtml(t.total)}</span>
          <span>${fmt(summary?.grandTotal || 0)}</span>
        </div>
        ${
          isInvoice && amountPaid > 0
            ? `<div class="total-row">
                <span>${escapeHtml(t.amountPaid)}</span>
                <span>-${fmt(amountPaid)}</span>
              </div>
              <div class="total-row col-bold">
                <span>${escapeHtml(t.balanceDue)}</span>
                <span>${fmt(balanceDue)}</span>
              </div>`
            : ''
        }
      </div>
    </section>

    ${scheduleRows}
    ${signaturesBlock}

    ${
      termsAndConditions || paymentInstructions || notes
        ? `<section class="notes-box avoid-break">
            ${termsAndConditions ? `<div><strong>${escapeHtml(t.terms)}:</strong> ${escapeHtml(termsAndConditions)}</div>` : ''}
            ${paymentInstructions ? `<div style="margin-top:6px;"><strong>${escapeHtml(t.paymentInstructions)}:</strong> ${escapeHtml(paymentInstructions)}</div>` : ''}
            ${notes ? `<div style="margin-top:6px;"><strong>${escapeHtml(t.notes)}:</strong> ${escapeHtml(notes)}</div>` : ''}
          </section>`
        : ''
    }

    ${plan === 'free' ? `<div class="watermark">Powered by InvoiceCraft</div>` : ''}
  </main>
</body>
</html>`;
}

export async function printDocumentAsHtml(
  data: Invoice | Estimate | Quote,
  language: string = 'en',
  plan: string = 'free'
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const html = renderDocumentToPrintableHtml(data, language, plan);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '210mm';
  iframe.style.height = '297mm';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    return false;
  }

  doc.open();
  doc.write(html);
  doc.close();

  return await new Promise<boolean>((resolve) => {
    const win = iframe.contentWindow!;
    const finish = async () => {
      try {
        if ((doc as any).fonts?.ready) {
          await Promise.race([(doc as any).fonts.ready, new Promise((r) => setTimeout(r, 3500))]);
        }
        const imgs = Array.from(doc.images || []);
        await Promise.race([
          Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((r) => {
                    img.addEventListener('load', () => r(), { once: true });
                    img.addEventListener('error', () => r(), { once: true });
                  })
            )
          ),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
        win.focus();
        win.print();
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          resolve(true);
        }, 500);
      } catch (err) {
        console.error('Browser HTML print failed or was blocked:', err);
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        resolve(false);
      }
    };
    if (doc.readyState === 'complete') {
      void finish();
    } else {
      win.addEventListener('load', () => void finish(), { once: true });
    }
  });
}
