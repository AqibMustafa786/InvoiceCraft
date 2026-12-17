'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { dictionaries, Language, Dictionary, languages } from '@/lib/i18n/dictionaries';
import { translateKey } from '@/lib/localization/translation-service';
import { getEffectiveDirection } from '@/lib/localization/bidi-utils';

interface LanguageContextType {
    language: Language;
    direction: 'ltr' | 'rtl';
    setLanguage: (lang: Language) => void;
    t: (key: string, vars?: Record<string, string | number>) => string;
    languages: { code: Language; name: string }[];
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
    const [language, setLanguageState] = useState<Language>('en');
    const [isLoaded, setIsLoaded] = useState(false);

    useEffect(() => {
        // Load persisted language from local storage on mount
        const savedLimit = localStorage.getItem('app-language') as Language;
        if (savedLimit && dictionaries[savedLimit]) {
            setLanguageState(savedLimit);
        }
        setIsLoaded(true);
    }, []);

    const setLanguage = (lang: Language) => {
        setLanguageState(lang);
        localStorage.setItem('app-language', lang);
    };

    const direction = getEffectiveDirection(language);

    // Translation function: t('sidebar.dashboard') or t('builder.billTo')
    const t = (key: string, vars?: Record<string, string | number>): string => {
        return translateKey(language, key, vars);
    };

    return (
        <LanguageContext.Provider value={{ language, direction, setLanguage, t, languages }}>
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage() {
    const context = useContext(LanguageContext);
    if (context === undefined) {
        throw new Error('useLanguage must be used within a LanguageProvider');
    }
    return context;
}
