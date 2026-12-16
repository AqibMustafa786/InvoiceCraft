
'use server';

import { z } from 'zod';
import { sendPasswordResetEmail } from 'firebase/auth';
import { getFirebase } from '@/firebase';
import { initializeAdminApp } from '@/firebase/server';
import { sendEmail } from './send-email-flow';
import {
  buildPasswordResetEmailHtml,
  buildVerifyEmailHtml,
} from '@/lib/email-templates';

const sendPasswordResetEmailSchema = z.object({
  email: z.string().email(),
});

export type PasswordResetInput = z.infer<typeof sendPasswordResetEmailSchema>;

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL || 'https://invoice-craft-alpha.vercel.app';

export async function sendPasswordReset(input: PasswordResetInput) {
  const parsed = sendPasswordResetEmailSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: 'Please enter a valid email address.',
    };
  }

  const { email } = parsed.data;

  try {
    const { auth: adminAuth } = initializeAdminApp();

    // Primary path: Firebase Admin SDK link + InvoiceCraft branded HTML via Resend
    if (adminAuth && process.env.RESEND_API_KEY) {
      const resetLink = await adminAuth.generatePasswordResetLink(email, {
        url: `${APP_BASE_URL}/login`,
      });

      const html = buildPasswordResetEmailHtml({
        userEmail: email,
        resetLink,
      });

      await sendEmail({
        to: email,
        subject: 'Reset your InvoiceCraft password',
        html,
      });

      return {
        success: true,
        message:
          'If an account with that email exists, a reset link has been sent.',
      };
    }

    // Fallback path: Standard Firebase Auth email if Admin SDK or Resend is not configured yet
    const { auth } = getFirebase();
    await sendPasswordResetEmail(auth, email);

    return {
      success: true,
      message:
        'If an account with that email exists, a reset link has been sent.',
    };
  } catch (error) {
    console.error('Password reset error:', error);

    // Security best practice: do not leak whether an email exists
    return {
      success: true,
      message:
        'If an account with that email exists, a reset link has been sent.',
    };
  }
}

export async function sendVerificationEmail(input: PasswordResetInput) {
  const parsed = sendPasswordResetEmailSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: 'Please enter a valid email address.',
    };
  }

  const { email } = parsed.data;

  try {
    const { auth: adminAuth } = initializeAdminApp();

    if (!adminAuth || !process.env.RESEND_API_KEY) {
      return {
        success: false,
        message: 'Email verification service is not configured yet.',
      };
    }

    const verifyLink = await adminAuth.generateEmailVerificationLink(email, {
      url: `${APP_BASE_URL}/dashboard`,
    });

    const html = buildVerifyEmailHtml({
      userEmail: email,
      verifyLink,
    });

    await sendEmail({
      to: email,
      subject: 'Verify your InvoiceCraft email address',
      html,
    });

    return {
      success: true,
      message: 'Verification email sent successfully.',
    };
  } catch (error) {
    console.error('Email verification error:', error);
    return {
      success: false,
      message: 'Failed to send verification email.',
    };
  }
}
