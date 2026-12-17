'use client';

import * as React from 'react';
import { Check, ChevronsUpDown, Globe } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  getAllCountryProfiles,
  getCountryProfile,
} from '@/lib/localization/country-profile-service';

interface CountrySelectorProps {
  value?: string | null;
  onChange: (countryCode: string) => void;
  className?: string;
  id?: string;
}

/**
 * Searchable Country / Region Profile Selector.
 * Switching country updates layout/localization profile without silently converting monetary values.
 */
export function CountrySelector({
  value,
  onChange,
  className,
  id,
}: CountrySelectorProps) {
  const [open, setOpen] = React.useState(false);
  const profiles = React.useMemo(() => getAllCountryProfiles(), []);
  const selected = getCountryProfile(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn('w-full justify-between font-normal', className)}
        >
          <span className="truncate flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="font-semibold">{selected.countryName}</span>
            <span className="text-muted-foreground text-[11px]">
              ({selected.document.pageSize})
            </span>
          </span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search country (Saudi, UAE, USA, Pakistan, India)..." />
          <CommandList>
            <CommandEmpty>No country profile found.</CommandEmpty>
            <CommandGroup>
              {profiles.map((profile) => (
                <CommandItem
                  key={profile.countryCode}
                  value={`${profile.countryName} ${profile.countryCode} ${profile.defaultCurrency}`}
                  onSelect={() => {
                    onChange(profile.countryCode);
                    setOpen(false);
                  }}
                  className="text-xs py-2"
                >
                  <Check
                    className={cn(
                      'mr-2 h-3.5 w-3.5 shrink-0 text-primary',
                      selected.countryCode === profile.countryCode ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  <div className="flex flex-col min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{profile.countryName}</span>
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                        {profile.defaultCurrency} · {profile.document.pageSize}
                      </span>
                    </div>
                    <span className="text-[10px] text-muted-foreground truncate">
                      {profile.tax.defaultLabels.join(' / ')}
                      {profile.document.bilingualSupported ? ' · Bilingual' : ''}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
