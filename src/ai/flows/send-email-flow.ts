
'use server';

import { getFirebase } from '@/firebase';
import { addDoc, collection } from 'firebase/firestore';
import { z } from 'zod';

const SendEmailSchema = z.object({
  to: z.string(),
  subject: z.string(),
  html: z.string(),
  attachments: z
    .array(
      z.object({
        filename: z.string(),
        content: z.string(),
        encoding: z.string(),
        contentType: z.string(),
      })
    )
    .optional(),
});

export type SendEmailInput = z.infer<typeof SendEmailSchema>;

export async function sendEmail(emailData: SendEmailInput) {
  const resendApiKey = process.env.RESEND_API_KEY;
  const fromEmail =
    process.env.RESEND_FROM_EMAIL || 'InvoiceCraft <onboarding@resend.dev>';

  // Primary delivery path: Resend API (best deliverability, zero spam)
  if (resendApiKey) {
    const payload: Record<string, unknown> = {
      from: fromEmail,
      to: [emailData.to],
      subject: emailData.subject,
      html: emailData.html,
    };

    if (emailData.attachments && emailData.attachments.length > 0) {
      payload.attachments = emailData.attachments.map((att) => ({
        filename: att.filename,
        content: att.content,
      }));
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error('Resend API error:', response.status, errorBody);
      throw new Error(`Resend email delivery failed (${response.status}): ${errorBody}`);
    }

    const data = await response.json();
    return { success: true, provider: 'resend' as const, id: data?.id };
  }

  // Fallback delivery path: Firestore Trigger Email Extension (`mail` collection)
  const { firestore } = getFirebase();
  if (!firestore) {
    throw new Error('Email service is not configured (set RESEND_API_KEY).');
  }

  const mailCollection = collection(firestore, 'mail');
  const mailDoc: any = {
    to: [emailData.to],
    message: {
      subject: emailData.subject,
      html: emailData.html,
    },
  };

  if (emailData.attachments && emailData.attachments.length > 0) {
    mailDoc.attachments = emailData.attachments;
  }

  await addDoc(mailCollection, mailDoc);
  return { success: true, provider: 'firestore-mail' as const };
}
