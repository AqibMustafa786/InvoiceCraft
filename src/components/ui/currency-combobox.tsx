'use client';

import * as React from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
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
import { ISO_CURRENCIES, getCurrencyInfo } from '@/lib/currencies';

interface CurrencyComboboxProps {
  value: string;
  onChange: (currencyCode: string) => void;
  className?: string;
  id?: string;
}

/**
 * Searchable 100+ ISO 4217 currency selector.
 * Only changes the currency code — never silently converts monetary values.
 */
export function CurrencyCombobox({
  value,
  onChange,
  className,
  id,
}: CurrencyComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const selected = getCurrencyInfo(value);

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
          <span className="truncate">
            <span className="font-semibold">{selected.code}</span>{' '}
            <span className="text-muted-foreground">({selected.symbol})</span>
          </span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search currency (USD, AED, PKR, EUR)..." />
          <CommandList>
            <CommandEmpty>No currency found.</CommandEmpty>
            <CommandGroup>
              {ISO_CURRENCIES.map((currency) => (
                <CommandItem
                  key={currency.code}
                  value={`${currency.code} ${currency.name} ${currency.symbol}`}
                  onSelect={() => {
                    onChange(currency.code);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      'mr-2 h-3.5 w-3.5',
                      selected.code === currency.code ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  <span className="font-semibold w-10 shrink-0">{currency.code}</span>
                  <span className="text-muted-foreground w-10 shrink-0 truncate">
                    {currency.symbol}
                  </span>
                  <span className="text-xs text-muted-foreground truncate">
                    {currency.name}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
