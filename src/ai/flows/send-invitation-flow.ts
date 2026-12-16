'use server';

import { z } from 'zod';
import { sendEmail } from '@/ai/flows/send-email-flow';
import { buildInvitationEmailHtml } from '@/lib/email-templates';

const InvitationSchema = z.object({
  email: z.string().email(),
  name: z.string(),
  companyName: z.string(),
  senderName: z.string(),
  companyId: z.string(),
  portalSlug: z.string().optional(),
});

export async function sendInvitationAction(input: InvitationSchemaType) {
  const { email, name, companyName, senderName, companyId, portalSlug } = input;
  try {
    const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const inviteLink = portalSlug
      ? `${origin}/c/${portalSlug}/login?email=${encodeURIComponent(email)}&companyId=${encodeURIComponent(companyId)}`
      : `${origin}/signup?email=${encodeURIComponent(email)}&companyId=${encodeURIComponent(companyId)}`;

    await sendEmail({
      to: email,
      subject: `You've been invited to join ${companyName} on InvoiceCraft`,
      html: buildInvitationEmailHtml({
        name,
        senderName,
        companyName,
        inviteLink,
      }),
    });

    return { success: true, message: 'Invitation email sent successfully.' };
  } catch (error: any) {
    console.error('Failed to send invitation email:', error);
    return { success: false, message: error.message || 'An unknown error occurred.' };
  }
}

export type InvitationSchemaType = z.infer<typeof InvitationSchema>;
