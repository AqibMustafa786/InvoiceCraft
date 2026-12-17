
'use client';

import Link from 'next/link';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useFirebase } from '@/firebase';
import { createUserWithEmailAndPassword, signInWithPopup, signInWithRedirect, GoogleAuthProvider, GithubAuthProvider, FacebookAuthProvider, getRedirectResult } from 'firebase/auth';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useState, useEffect, Suspense } from 'react';
import { Eye, EyeOff, User, Mail, Lock } from 'lucide-react';
import { AuthSplitCard } from '@/components/auth/auth-split-card';
import { bootstrapUser } from '@/firebase/auth-helpers';
import { useLanguage } from '@/context/language-context';

const signupSchema = z.object({
    name: z.string().min(2, { message: "Name must be at least 2 characters." }),
    email: z.string().email({ message: "Invalid email address." }),
    password: z.string().min(6, { message: "Password must be at least 6 characters." }),
});

type SignupFormValues = z.infer<typeof signupSchema>;
export default function SignupPage() {
    return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#FDFCFB]">Loading...</div>}>
            <SignupContent />
        </Suspense>
    );
}

function SignupContent() {
    const { t } = useLanguage();
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const { auth, firestore } = useFirebase();
    const router = useRouter();
    const { toast } = useToast();

    const form = useForm<SignupFormValues>({
        resolver: zodResolver(signupSchema),
        defaultValues: {
            name: "",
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
                    bootstrapUser(result.user); // No await
                    toast({
                        title: "Sign-in Successful",
                        description: `Welcome, ${result.user.displayName}!`,
                    });
                    router.push('/dashboard');
                }
            })
            .catch((error) => {
                toast({
                    variant: "destructive",
                    title: "Sign-in Failed",
                    description: error.message || "Failed to sign in after redirect.",
                });
            })
            .finally(() => {
                setIsLoading(false);
            });
    }, [auth, router, toast]);

    const onSubmit = async (data: SignupFormValues) => {
        setIsLoading(true);
        try {
            if (!auth || !firestore) {
                throw new Error("Firebase services are not available.");
            }
            const userCredential = await createUserWithEmailAndPassword(auth, data.email, data.password);

            bootstrapUser(userCredential.user, data.name); // No await

            toast({
                title: "Account Created!",
                description: "You’re on the Free Plan. Welcome to InvoiceCraft!",
            });
            router.push('/dashboard');
        } catch (error: any) {
            toast({
                variant: "destructive",
                title: "Sign up Failed",
                description: error.message || "An unexpected error occurred.",
            });
        } finally {
            setIsLoading(false);
        }
    };

    const onSocialLogin = async (providerName: 'google' | 'github' | 'facebook') => {
        setIsLoading(true);
        if (!auth) {
            toast({ title: "Error", description: "Authentication service is not available.", variant: "destructive" });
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
            bootstrapUser(userCredential.user); // No await
            toast({
                title: "Sign-in Successful",
                description: `Welcome, ${userCredential.user.displayName}!`,
            });
            router.push('/dashboard');
        } catch (error: any) {
            if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
                try {
                    await signInWithRedirect(auth, provider);
                } catch (redirectError: any) {
                    toast({
                        variant: "destructive",
                        title: "Sign-in Failed",
                        description: redirectError.message || `Failed to sign in with ${providerName}.`,
                    });
                    setIsLoading(false);
                }
            } else {
                toast({
                    variant: "destructive",
                    title: "Sign-in Failed",
                    description: error.message || `Failed to sign in with ${providerName}.`,
                });
                setIsLoading(false);
            }
        }
    };

    return (
        <AuthSplitCard
            welcomeSide="left"
            welcomeTitle="HELLO, FRIEND!"
            welcomeSubtitle="Enter your personal details to start your journey with us."
            formTitle={t('auth.signUp')}
        >
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <FormField
                        control={form.control}
                        name="name"
                        render={({ field }) => (
                            <FormItem>
                                <FormControl>
                                    <div className="relative flex items-center rounded-xl border border-border bg-muted/40 dark:bg-white/[0.05] transition-all focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/50 focus-within:shadow-[0_0_16px_-4px_hsl(var(--primary)/0.55)]">
                                        <User className="ml-3.5 h-4 w-4 text-muted-foreground shrink-0" />
                                        <Input
                                            type="text"
                                            placeholder="Username"
                                            {...field}
                                            className="border-0 bg-transparent h-11 text-sm focus-visible:ring-0 focus-visible:ring-offset-0"
                                        />
                                    </div>
                                </FormControl>
                                <FormMessage className="text-xs" />
                            </FormItem>
                        )}
                    />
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
                        {isLoading ? 'Creating Account...' : 'Sign Up'}
                    </Button>
                </form>
            </Form>

            <p className="text-center text-xs text-muted-foreground mt-4">
                Already have an account?{' '}
                <Link href="/login" className="font-bold text-foreground dark:text-primary underline decoration-primary decoration-2 underline-offset-4 hover:opacity-80">
                    Login
                </Link>
            </p>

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
