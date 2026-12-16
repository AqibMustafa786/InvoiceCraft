'use client';

import Link from 'next/link';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';
import { sendPasswordResetAction } from '@/app/actions';
import { Mail } from 'lucide-react';
import { AuthSplitCard } from '@/components/auth/auth-split-card';

const forgotPasswordSchema = z.object({
    email: z.string().email({ message: "Invalid email address." }),
});

type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
    const [isLoading, setIsLoading] = useState(false);
    const { toast } = useToast();

    const form = useForm<ForgotPasswordFormValues>({
        resolver: zodResolver(forgotPasswordSchema),
        defaultValues: {
            email: "",
        },
    });

    const onSubmit = async (data: ForgotPasswordFormValues) => {
        setIsLoading(true);
        try {
            const result = await sendPasswordResetAction(data.email);
            if (result.success) {
                 toast({
                    title: "Password Reset Email Sent",
                    description: "If an account exists for that email, a reset link has been sent. Please check your inbox.",
                });
            } else {
                throw new Error(result.message);
            }
           
        } catch (error: any) {
            toast({
                variant: "destructive",
                title: "Error",
                description: error.message || "Failed to send password reset email.",
            });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthSplitCard
            welcomeSide="right"
            welcomeTitle="VERIFY EMAIL!"
            welcomeSubtitle="Enter your registered email address and we'll send you a secure reset & verification link."
            formTitle="Verify Email"
        >
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <FormField
                        control={form.control}
                        name="email"
                        render={({ field }) => (
                            <FormItem>
                                <FormControl>
                                    <div className="relative flex items-center rounded-xl border border-border bg-muted/40 dark:bg-white/[0.05] transition-all focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/50 focus-within:shadow-[0_0_16px_-4px_hsl(var(--primary)/0.55)]">
                                        <Mail className="ml-3.5 h-4 w-4 text-muted-foreground shrink-0" />
                                        <Input
                                            type="email"
                                            placeholder="Email"
                                            {...field}
                                            className="border-0 bg-transparent h-11 text-sm focus-visible:ring-0 focus-visible:ring-offset-0"
                                        />
                                    </div>
                                </FormControl>
                                <FormMessage className="text-xs" />
                            </FormItem>
                        )}
                    />
                    <Button
                        type="submit"
                        className="w-full h-11 rounded-full text-sm font-bold bg-primary text-primary-foreground shadow-lg shadow-primary/35 hover:brightness-95 dark:hover:brightness-110 transition-all"
                        disabled={isLoading}
                    >
                        {isLoading ? 'Sending...' : 'Send Reset Link'}
                    </Button>
                </form>
            </Form>
            <p className="text-center text-xs text-muted-foreground mt-6">
                Remember your password?{' '}
                <Link href="/login" className="font-bold text-foreground dark:text-primary underline decoration-primary decoration-2 underline-offset-4 hover:opacity-80">
                    Login
                </Link>
            </p>
        </AuthSplitCard>
    );
}
