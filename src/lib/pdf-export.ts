'use client';

import React from 'react';
import type { Invoice, Estimate, Quote } from '@/lib/types';
import {
  printDocumentAsHtml,
  shouldUseBrowserRtlPdfRenderer,
} from '@/lib/pdf/html-document-renderer';

export async function downloadDocumentPDF(
  documentData: Invoice | Estimate | Quote,
  fileName: string,
  language: string = 'en',
  plan: string = 'free'
): Promise<boolean> {
  if (shouldUseBrowserRtlPdfRenderer(documentData, language)) {
    return printDocumentAsHtml(documentData, language, plan);
  }

  try {
    const [{ pdf }, { PDFDocument }] = await Promise.all([
      import('@react-pdf/renderer'),
      import('@/components/pdf/document-pdf'),
    ]);

    const blob = await pdf(
      React.createElement(PDFDocument, {
        data: documentData,
        language,
        plan,
      }) as any
    ).toBlob();

    const safeFileName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = safeFileName;
    window.document.body.appendChild(link);
    link.click();
    window.document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch (error) {
    console.error('Direct PDF generation failed, falling back to browser HTML-to-PDF print:', error);
    return printDocumentAsHtml(documentData, language, plan);
  }
}

export function buildPdfFileName(docNumber: string | undefined, clientName: string | undefined, fallbackPrefix: string): string {
  const cleanNumber = (docNumber || fallbackPrefix).replace(/[^a-zA-Z0-9-_]/g, '-');
  const cleanClient = (clientName || '').trim().replace(/[^a-zA-Z0-9-_]/g, '-').replace(/-+/g, '-');
  return cleanClient ? `${cleanNumber}_${cleanClient}.pdf` : `${cleanNumber}.pdf`;
}
