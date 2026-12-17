'use client';

import React, { useEffect, useState } from 'react';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useUserAuth } from '@/context/auth-provider';
import { hasAccess } from '@/lib/permissions';
import { redirect } from 'next/navigation';
import { useLanguage } from '@/context/language-context';
import { useFirebase, useMemoFirebase } from '@/firebase';
import { useDoc } from '@/firebase/firestore/use-doc';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { CountrySelector } from '@/components/localization/country-selector';
import { CurrencyCombobox } from '@/components/ui/currency-combobox';
import { GLOBAL_LANGUAGES } from '@/lib/currencies';
import {
  getCountryProfile,
  getDefaultBusinessLocalization,
  stripUndefinedFields,
} from '@/lib/localization/country-profile-service';
import type { BusinessLocalizationSettings, Company } from '@/lib/types';
import { Loader2, Globe, Save } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function GeneralSettingsPage() {
  const { user, userProfile, isLoading } = useUserAuth();
  const { t } = useLanguage();
  const { firestore } = useFirebase();
  const { toast } = useToast();

  const companyId = userProfile?.companyId || user?.uid;
  const companyRef = useMemoFirebase(() => {
    if (!firestore || !companyId) return null;
    return doc(firestore, 'companies', companyId);
  }, [firestore, companyId]);

  const { data: companyData } = useDoc<Company>(companyRef);

  const [companyName, setCompanyName] = useState('');
  const [localization, setLocalization] = useState<BusinessLocalizationSettings>(() =>
    getDefaultBusinessLocalization('US')
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (companyData) {
      setCompanyName(companyData.name || userProfile?.companyName || '');
      if (companyData.localization) {
        setLocalization((prev) => ({ ...prev, ...companyData.localization }));
      }
    } else if (userProfile?.companyName) {
      setCompanyName(userProfile.companyName);
    }
  }, [companyData, userProfile?.companyName]);

  if (!isLoading && !hasAccess(userProfile, 'view:settings:general')) {
    redirect('/dashboard');
  }

  const activeProfile = getCountryProfile(localization.countryCode);

  const handleCountryChange = (nextCountryCode: string) => {
    const profile = getCountryProfile(nextCountryCode);
    // Keep currency, language, and saved tax registration independent (never silently overwrite!)
    setLocalization((prev) => {
      const next = {
        ...prev,
        countryCode: profile.countryCode,
        pageSize: profile.document.pageSize,
        profileVersion: profile.profileVersion,
        bilingualMode: prev.bilingualMode && profile.document.bilingualSupported,
        enabledModules: prev.enabledModules?.length
          ? prev.enabledModules
          : [...profile.complianceModules],
      };
      if (profile.document.secondaryLanguage) {
        next.secondaryLanguage = profile.document.secondaryLanguage;
      } else {
        delete next.secondaryLanguage;
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!firestore || !companyId) return;
    setIsSaving(true);
    try {
      await setDoc(
        doc(firestore, 'companies', companyId),
        {
          name: companyName.trim() || 'My Company',
          localization: stripUndefinedFields({
            ...localization,
            profileVersion: activeProfile.profileVersion,
          }),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      toast({
        title: 'Settings Saved',
        description: `Workspace localization (${activeProfile.countryName}, ${localization.pageSize}) updated.`,
      });
    } catch (err: any) {
      toast({
        title: 'Save Failed',
        description: err?.message || 'Could not save settings.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h3 className="text-lg font-semibold tracking-tight">{t('settings.general')}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Configure your workspace profile and global country localization preferences.
        </p>
      </div>
      <Separator />

      <div className="space-y-5">
        <div className="grid gap-2">
          <Label htmlFor="companyName" className="text-xs font-medium">
            {t('settings.companyName')}
          </Label>
          <Input
            id="companyName"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Your Business Name"
            className="h-9 text-xs"
          />
        </div>

        {/* Business Localization Section */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-primary" />
            <div>
              <h4 className="text-sm font-semibold">Country &amp; Localization Profile</h4>
              <p className="text-[11px] text-muted-foreground">
                Country, currency, and language stay independent — switching country never alters saved amounts.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="businessCountry" className="text-xs">
                Business Country
              </Label>
              <CountrySelector
                id="businessCountry"
                value={localization.countryCode}
                onChange={handleCountryChange}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="defaultCurrency" className="text-xs">
                Default Currency (109 ISO)
              </Label>
              <CurrencyCombobox
                id="defaultCurrency"
                value={localization.defaultCurrency}
                onChange={(code) =>
                  setLocalization((prev) => ({ ...prev, defaultCurrency: code }))
                }
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="preferredLanguage" className="text-xs">
                Preferred Document Language
              </Label>
              <Select
                value={localization.preferredLanguage}
                onValueChange={(val) =>
                  setLocalization((prev) => ({ ...prev, preferredLanguage: val }))
                }
              >
                <SelectTrigger id="preferredLanguage" className="h-9 text-xs">
                  <SelectValue placeholder="Select language" />
                </SelectTrigger>
                <SelectContent>
                  {GLOBAL_LANGUAGES.map((lang) => (
                    <SelectItem key={lang.value} value={lang.value} className="text-xs">
                      {lang.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Document Page Size</Label>
              <div className="grid grid-cols-2 rounded-lg border border-border bg-muted/40 p-0.5 h-9">
                <button
                  type="button"
                  onClick={() =>
                    setLocalization((prev) => ({ ...prev, pageSize: 'A4' }))
                  }
                  className={cn(
                    'rounded-md text-xs font-medium transition-all',
                    localization.pageSize === 'A4'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground'
                  )}
                >
                  A4 (International)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLocalization((prev) => ({ ...prev, pageSize: 'LETTER' }))
                  }
                  className={cn(
                    'rounded-md text-xs font-medium transition-all',
                    localization.pageSize === 'LETTER'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground'
                  )}
                >
                  US Letter
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="taxRegNumber" className="text-xs">
                {activeProfile.tax.taxIdLabels[0] || 'Tax Registration Number'} (Optional)
              </Label>
              <Input
                id="taxRegNumber"
                value={localization.taxRegistrationNumber || ''}
                onChange={(e) =>
                  setLocalization((prev) => ({
                    ...prev,
                    taxRegistrationType: activeProfile.tax.taxIdLabels[0] || 'Tax ID',
                    taxRegistrationNumber: e.target.value,
                  }))
                }
                placeholder={`Enter ${activeProfile.tax.taxIdLabels.join(' / ')}`}
                className="h-9 text-xs"
              />
            </div>

            {activeProfile.document.bilingualSupported && (
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3.5 py-2">
                <div>
                  <Label htmlFor="bilingualToggle" className="text-xs font-semibold">
                    Bilingual Documents
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Enable dual-language labels ({activeProfile.supportedLanguages.join(' / ').toUpperCase()})
                  </p>
                </div>
                <Switch
                  id="bilingualToggle"
                  checked={Boolean(localization.bilingualMode)}
                  onCheckedChange={(checked) =>
                    setLocalization((prev) => ({ ...prev, bilingualMode: checked }))
                  }
                />
              </div>
            )}
          </div>
        </div>

        <Button onClick={handleSave} disabled={isSaving} className="rounded-full">
          {isSaving ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="mr-1.5 h-3.5 w-3.5" />
          )}
          {isSaving ? 'Saving...' : t('settings.saveChanges')}
        </Button>
      </div>
    </div>
  );
}
