import { fitText, LIMITS } from '@moonbase/commander-protocol';

type Brands = { userAgentData?: { brands: { brand: string }[]; platform: string } };

/** How the device lists this Studio: which browser on which system, because each one is paired by itself. */
export function browserName(browser = navigator as unknown as Brands): string {
  const data = browser.userAgentData;
  const brand = data?.brands
    .find((item) => /Chrome|Edge|Opera/.test(item.brand))
    ?.brand.replace(/^(Google|Microsoft) /, '');
  const place = [brand, data?.platform].filter(Boolean).join(', ');
  return fitText(place ? `Studio (${place})` : 'Studio', LIMITS.hostName);
}
