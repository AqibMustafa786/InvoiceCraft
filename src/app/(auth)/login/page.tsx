
'use client';

import Link from 'next/link';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useFirebase } from '@/firebase';
import { signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, GoogleAuthProvider, GithubAuthProvider, FacebookAuthProvider, getRedirectResult } from 'firebase/auth';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useState, useEffect, Suspense } from 'react';
import { Eye, EyeOff, Mail, Lock } from 'lucide-react';
import { AuthSplitCard } from '@/components/auth/auth-split-card';
import { bootstrapUser } from '@/firebase/auth-helpers';
import { Alert, AlertDescription } from "@/components/ui/alert";
import { motion, AnimatePresence } from "framer-motion";
import { logAuditAction } from '@/services/audit-service';
import { useLanguage } from '@/context/language-context';

const loginSchema = z.object({
    email: z.string().email({ message: "Invalid email address." }),
    password: z.string().min(6, { message: "Password must be at least 6 characters." }),
});

type LoginFormValues = z.infer<typeof loginSchema>;
export default function LoginPage() {
    return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#FDFCFB]">Loading...</div>}>
            <LoginContent />
        </Suspense>
    );
}

function LoginContent() {
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { auth } = useFirebase();
    const router = useRouter();
    const { toast } = useToast();
    const { t } = useLanguage();

    // Custom validation logic is handled in onSubmit/onError
    const form = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),
        defaultValues: {
            email: "",
            password: "",
        },
    });

    const searchParams = useSearchParams();

    useEffect(() => {
        const companyId = searchParams.get('companyId');
        if (companyId) {
            sessionStorage.setItem('companyIdHint', companyId);
        }
    }, [searchParams]);

    useEffect(() => {
        if (!auth) return;
        getRedirectResult(auth)
            .then(async (result) => {
                if (result) {
                    setIsLoading(true);
                    bootstrapUser(result.user);
                    toast({
                        title: "Login Successful",
                        description: `Welcome, ${result.user.displayName}!`,
                    });

                    await logAuditAction({
                        action: 'User Login',
                        status: 'Success',
                        user: {
                            uid: result.user.uid,
                            name: result.user.displayName || 'User',
                            email: result.user.email || 'unknown',
                        },
                        details: { method: 'Redirect' }
                    });

                    router.push('/dashboard');
                }
            })
            .catch((error) => {
                setError(error.message || "Failed to sign in after redirect.");
            })
            .finally(() => {
                setIsLoading(false);
            });
    }, [auth, router, toast]);

    const onSubmit = async (data: LoginFormValues) => {
        setIsLoading(true);
        setError(null);
        try {
            if (!auth) {
                throw new Error("Authentication service is not available.");
            }
            const userCredential = await signInWithEmailAndPassword(auth, data.email, data.password);
            toast({
                title: "Login Successful",
                description: "Welcome back!",
            });

            await logAuditAction({
                action: 'User Login',
                status: 'Success',
                user: {
                    uid: userCredential.user.uid,
                    name: userCredential.user.displayName || 'User',
                    email: userCredential.user.email || data.email,
                },
                details: { method: 'Email/Password' }
            });

            router.push('/dashboard');
        } catch (error: any) {
            console.error("Login error:", error.code, error.message);
            let errorMessage = "An unexpected error occurred.";

            // Map Firebase errors to user-friendly messages
            switch (error.code) {
                case 'auth/invalid-credential':
                    errorMessage = "Invalid email or password. Please try again.";
                    break;
                case 'auth/user-not-found':
                    errorMessage = "Account not found. Please create an account.";
                    break;
                case 'auth/wrong-password':
                    errorMessage = "Incorrect password. Please try again.";
                    break;
                case 'auth/too-many-requests':
                    errorMessage = "Too many failed attempts. Please try again later.";
                    break;
                case 'auth/user-disabled':
                    errorMessage = "This account has been disabled.";
                    break;
                default:
                    errorMessage = error.message;
            }
            setError(errorMessage);
        } finally {
            setIsLoading(false);
        }
    };

    const onInvalid = (errors: any) => {
        // Handle specific validation messages requested by user
        if (errors.email && errors.password) {
            setError("Please enter both email and password.");
        } else if (errors.email) {
            setError("Please enter your email address.");
        } else if (errors.password) {
            setError("Please enter your password.");
        }
    };

    const onSocialLogin = async (providerName: 'google' | 'github' | 'facebook') => {
        setIsLoading(true);
        setError(null);
        if (!auth) {
            setError("Authentication service is not available.");
            setIsLoading(false);
            return;
        }

        let provider;
        if (providerName === 'google') {
            provider = new GoogleAuthProvider();
        } else if (providerName === 'github') {
            provider = new GithubAuthProvider();
        } else {
            provider = new FacebookAuthProvider();
        }

        try {
            const userCredential = await signInWithPopup(auth, provider);
            bootstrapUser(userCredential.user);
            toast({
                title: "Login Successful",
                description: `Welcome, ${userCredential.user.displayName}!`,
            });

            await logAuditAction({
                action: 'User Login',
                status: 'Success',
                user: {
                    uid: userCredential.user.uid,
                    name: userCredential.user.displayName || 'User',
                    email: userCredential.user.email || 'unknown',
                },
                details: { method: 'Popup', provider: providerName }
            });

            router.push('/dashboard');
        } catch (error: any) {
            if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
                try {
                    await signInWithRedirect(auth, provider);
                } catch (redirectError: any) {
                    setError(redirectError.message || `Failed to sign in with ${providerName}.`);
                    setIsLoading(false);
                }
            } else {
                setError(error.message || `Failed to sign in with ${providerName}.`);
                setIsLoading(false);
            }
        }
    };

    return (
        <AuthSplitCard
            welcomeSide="right"
            welcomeTitle="WELCOME BACK!"
            welcomeSubtitle="To keep connected with us please login with your personal info."
            formTitle="Login"
        >
            <AnimatePresence mode="wait">
                {error && (
                    <motion.div
                        initial={{ opacity: 0, y: -12, height: 0 }}
                        animate={{ opacity: 1, y: 0, height: 'auto' }}
                        exit={{ opacity: 0, y: -12, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="mb-4 overflow-hidden"
                    >
                        <Alert variant="destructive" className="border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-400 py-2.5 text-xs">
                            <div className="flex items-center gap-2">
                                <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" /></svg>
                                <span>{error}</span>
                            </div>
                        </Alert>
                    </motion.div>
                )}
            </AnimatePresence>

            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4">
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
                                            onChange={(e) => {
                                                field.onChange(e);
                                                if (error) setError(null);
                                            }}
                                        />
                                    </div>
                                </FormControl>
                                <FormMessage className="text-xs" />
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="password"
                        render={({ field }) => (
                            <FormItem>
                                <FormControl>
                                    <div className="relative flex items-center rounded-xl border border-border bg-muted/40 dark:bg-white/[0.05] transition-all focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/50 focus-within:shadow-[0_0_16px_-4px_hsl(var(--primary)/0.55)]">
                                        <Lock className="ml-3.5 h-4 w-4 text-muted-foreground shrink-0" />
                                        <Input
                                            type={showPassword ? "text" : "password"}
                                            placeholder="Password"
                                            {...field}
                                            className="border-0 bg-transparent h-11 text-sm pr-10 focus-visible:ring-0 focus-visible:ring-offset-0"
                                            onChange={(e) => {
                                                field.onChange(e);
                                                if (error) setError(null);
                                            }}
                                        />
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 text-muted-foreground hover:bg-transparent hover:text-foreground"
                                            onClick={() => setShowPassword((prev) => !prev)}
                                        >
                                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </Button>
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
                        {isLoading ? 'Signing in...' : 'Login'}
                    </Button>
                </form>
            </Form>

            <div className="mt-4 text-center space-y-1.5 text-xs text-muted-foreground">
                <p>
                    {t('auth.noAccount')}{' '}
                    <Link href="/signup" className="font-bold text-foreground dark:text-primary underline decoration-primary decoration-2 underline-offset-4 hover:opacity-80">
                        {t('auth.signUp')}
                    </Link>
                </p>
                <p>
                    <Link href="/forgot-password" className="font-semibold text-foreground/80 dark:text-primary/90 hover:text-foreground hover:underline underline-offset-4">
                        {t('auth.forgotPassword')}
                    </Link>
                </p>
            </div>

            <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                    <span className="bg-card dark:bg-zinc-950 px-2.5 text-muted-foreground">
                        Or continue with
                    </span>
                </div>
            </div>

            <Button
                type="button"
                variant="outline"
                className="w-full h-10 rounded-xl border-border bg-muted/30 hover:bg-muted/60 text-xs font-medium flex items-center justify-center gap-2"
                onClick={() => onSocialLogin('google')}
                disabled={isLoading}
            >
                <svg className="h-4 w-4" viewBox="0 0 24 24"><path fill="currentColor" d="M21.35,11.1H12.18V13.83H18.69C18.36,17.64 15.19,19.27 12.19,19.27C8.36,19.27 5,16.25 5,12C5,7.75 8.36,4.73 12.19,4.73C15.28,4.73 17.04,6.84 17.04,6.84L19,4.88C19,4.88 16.7,3 12.19,3C6.42,3 2,7.42 2,12C2,16.58 6.42,21 12.19,21C18.1,21 22,16.25 22,11.53C22,11.31 21.68,11.1 21.35,11.1V11.1Z" /></svg>
                <span>{t('auth.continueWithGoogle')}</span>
            </Button>
        </AuthSplitCard>
    );
}
