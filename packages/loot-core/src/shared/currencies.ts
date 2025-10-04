import { type NumberFormats } from './util';

export type Currency = {
  code: string;
  symbol: string;
  name: string;
  decimalPlaces: number;
  numberFormat: NumberFormats;
  symbolFirst: boolean;
  isCrypto?: boolean;
};

// When adding a new currency with a higher decimal precision, make sure to update
// the MAX_SAFE_NUMBER in util.ts.
// When adding a currency, also update the translation map in
// packages/desktop-client/src/components/settings/Currency.tsx.
// Number formats and symbol placement based on CLDR/LDML locale conventions and
// Intl.NumberFormat standards
// prettier-ignore
export const currencies: Currency[] = [
  { code: '', name: 'None', symbol: '', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // United Arab Emirates (ar-AE): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ.‏', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Afghanistan (ps-AF): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'AFN', name: 'Afghan Afghani', symbol: '؋', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // Albania (sq-AL): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'ALL', name: 'Albanian Lek', symbol: 'Lekë', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Armenia (hy-AM): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'AMD', name: 'Armenian Dram', symbol: '֏', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // Netherlands Antilles (nl-AN): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'ANG', name: 'Netherlands Antillean Guilder', symbol: 'NAf.', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Angola (pt-AO): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'AOA', name: 'Angolan Kwanza', symbol: 'Kz', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Argentina (es-AR): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'ARS', name: 'Argentine Peso', symbol: '$', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Australia (en-AU): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'AUD', name: 'Australian Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Aruba (nl-AW): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'AWG', name: 'Aruban Florin', symbol: 'Afl.', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Azerbaijan (az-AZ): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'AZN', name: 'Azerbaijani Manat', symbol: '₼', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Bosnia and Herzegovina (bs-BA): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'BAM', name: 'Bosnia-Herzegovina Convertible Mark', symbol: 'КМ', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: false },
  // Barbados (en-BB): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BBD', name: 'Barbadian Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Bangladesh (bn-BD): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Bulgaria (bg-BG): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв.', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Bahrain (ar-BH): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'د.ب.‏', decimalPlaces: 3, numberFormat: 'comma-dot', symbolFirst: true },
  // Burundi (fr-BI): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'BIF', name: 'Burundian Franc', symbol: 'FBu', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Bermuda (en-BM): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BMD', name: 'Bermudan Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Brunei (ms-BN): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'BND', name: 'Brunei Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Bolivia (es-BO): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'BOB', name: 'Bolivian Boliviano', symbol: 'Bs', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Brazil (pt-BR): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Bahamas (en-BS): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BSD', name: 'Bahamian Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Bhutan (dz-BT): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BTN', name: 'Bhutanese Ngultrum', symbol: 'Nu.', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Botswana (en-BW): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BWP', name: 'Botswanan Pula', symbol: 'P', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Belarus (be-BY): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'BYN', name: 'Belarusian Ruble', symbol: 'Br', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Belize (en-BZ): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BZD', name: 'Belize Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Canada (en-CA, fr-CA): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Congo (fr-CD): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'CDF', name: 'Congolese Franc', symbol: 'FC', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Switzerland (de-CH, fr-CH): Uses apostrophe/space for thousands, dot for decimals, symbol before amount
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', decimalPlaces: 2, numberFormat: 'apostrophe-dot', symbolFirst: true },
  // Chile (es-CL): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'CLP', name: 'Chilean Peso', symbol: '$', decimalPlaces: 0, numberFormat: 'dot-comma', symbolFirst: true },
  // China (zh-CN): Offshore yuan traded outside mainland China
  { code: 'CNH', name: 'Chinese Yuan (Offshore)', symbol: 'CNH', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // China (zh-CN): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'CNY', name: 'Yuan Renminbi', symbol: '¥', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Colombia (es-CO): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'COP', name: 'Colombian Peso', symbol: '$', decimalPlaces: 0, numberFormat: 'dot-comma', symbolFirst: true },
  // Costa Rica (es-CR): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'CRC', name: 'Costa Rican Colón', symbol: '₡', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Cuba (es-CU): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'CUP', name: 'Cuban Peso', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Cape Verde (pt-CV): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'CVE', name: 'Cape Verdean Escudo', symbol: '​', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Czech Republic (cs-CZ): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'CZK', name: 'Czech Republic Koruna', symbol: 'Kč', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Djibouti (fr-DJ): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'DJF', name: 'Djiboutian Franc', symbol: 'Fdj', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // Denmark (da-DK): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr.', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: false },
  // Dominican Republic (es-DO): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'DOP', name: 'Dominican Peso', symbol: 'RD$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Algeria (ar-DZ): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'DZD', name: 'Algerian Dinar', symbol: 'د.ج.‏', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: false },
  // Egypt (ar-EG): Uses comma for thousands, dot for decimals, symbol before amount in English contexts
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'ج.م.‏', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Eritrea (ti-ER): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'ERN', name: 'Eritrean Nakfa', symbol: 'Nfk', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Ethiopia (am-ET): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'ETB', name: 'Ethiopian Birr', symbol: 'ብር', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Eurozone: Varies by locale - Germany uses dot-comma, France uses space-comma, symbol after amount
  { code: 'EUR', name: 'Euro', symbol: '€', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: false },
  // Fiji (en-FJ): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'FJD', name: 'Fijian Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Falkland Islands (en-FK): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'FKP', name: 'Falkland Islands Pound', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // United Kingdom (en-GB): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'GBP', name: 'Pound Sterling', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Georgia (ka-GE): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'GEL', name: 'Georgian Lari', symbol: '₾', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Guernsey (en-GG): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'GGP', name: 'Guernsey Pound', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Ghana (en-GH): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: 'GH₵', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Gibraltar (en-GI): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'GIP', name: 'Gibraltar Pound', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Gambia (en-GM): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'GMD', name: 'Gambian Dalasi', symbol: 'D', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Guinea (fr-GN): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'GNF', name: 'Guinean Franc', symbol: 'FG', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Guatemala (es-GT): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'GTQ', name: 'Guatemalan Quetzal', symbol: 'Q', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Guyana (en-GY): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'GYD', name: 'Guyanaese Dollar', symbol: '$', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Hong Kong (en-HK, zh-HK): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Honduras (es-HN): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'HNL', name: 'Honduran Lempira', symbol: 'L', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Haiti (fr-HT): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'HTG', name: 'Haitian Gourde', symbol: 'G', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Hungary (hu-HU): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Indonesia (id-ID): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', decimalPlaces: 0, numberFormat: 'dot-comma', symbolFirst: true },
  // Israel (he-IL): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'ILS', name: 'Israeli New Sheqel', symbol: '₪', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Isle of Man (en-IM): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'IMP', name: 'Manx Pound', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // India (en-IN): Uses Indian numbering system with lakh/crore grouping, symbol before amount
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimalPlaces: 2, numberFormat: 'comma-dot-in', symbolFirst: true },
  // Iraq (ar-IQ): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'IQD', name: 'Iraqi Dinar', symbol: 'د.ع.‏', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // Iran (fa-IR): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'IRR', name: 'Iranian Rial', symbol: 'IRR', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // Iceland (is-IS): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'ISK', name: 'Icelandic Króna', symbol: 'ISK', decimalPlaces: 0, numberFormat: 'dot-comma', symbolFirst: false },
  // Jamaica (en-JM): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'JMD', name: 'Jamaican Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Jersey (en-JE): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'JEP', name: 'Jersey Pound', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Jordan (ar-JO): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'JOD', name: 'Jordanian Dinar', symbol: 'د.أ.‏', decimalPlaces: 3, numberFormat: 'comma-dot', symbolFirst: false },
  // Japan (ja-JP): Uses comma for thousands, no decimals typically, symbol before amount
  { code: 'JPY', name: 'Japanese Yen', symbol: '￥', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Kenya (en-KE): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'Ksh', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Kyrgyzstan (ky-KG): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'KGS', name: 'Kyrgystani Som', symbol: 'сом', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Cambodia (km-KH): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'KHR', name: 'Cambodian Riel', symbol: '៛', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Comoros (fr-KM): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'KMF', name: 'Comorian Franc', symbol: 'CF', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // North Korea (ko-KP): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'KPW', name: 'North Korean Won', symbol: 'KPW', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // South Korea (ko-KR): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Kuwait (ar-KW): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'د.ك.‏', decimalPlaces: 3, numberFormat: 'comma-dot', symbolFirst: false },
  // Cayman Islands (en-KY): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'KYD', name: 'Cayman Islands Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Kazakhstan (kk-KZ): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'KZT', name: 'Kazakhstani Tenge', symbol: '₸', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Sri Lanka (si-LK): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'රු.', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Laos (lo-LA): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'LAK', name: 'Laotian Kip', symbol: '₭', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Lebanon (ar-LB): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'LBP', name: 'Lebanese Pound', symbol: 'ل.ل.‏', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // Liberia (en-LR): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'LRD', name: 'Liberian Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Lesotho (en-LS): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'LSL', name: 'Lesotho Loti', symbol: 'LSL', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Libya (ar-LY): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'LYD', name: 'Libyan Dinar', symbol: 'د.ل.‏', decimalPlaces: 3, numberFormat: 'comma-dot', symbolFirst: false },
  // Morocco (ar-MA): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'د.م.‏', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: false },
  // Moldova (ro-MD): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'MDL', name: 'Moldovan Leu', symbol: 'L', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: false },
  // Madagascar (fr-MG): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'MGA', name: 'Malagasy Ariary', symbol: 'Ar', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // North Macedonia (mk-MK): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'MKD', name: 'Macedonian Denar', symbol: 'ден', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: false },
  // Myanmar (my-MM): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'MMK', name: 'Myanma Kyat', symbol: 'K', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Mongolia (mn-MN): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'MNT', name: 'Mongolian Tugrik', symbol: '₮', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Macau (zh-MO): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'MOP', name: 'Macanese Pataca', symbol: 'MOP$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Mauritania (ar-MR): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'MRU', name: 'Mauritanian Ouguiya', symbol: 'UM', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: false },
  // Mauritius (en-MU): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'MUR', name: 'Mauritian Rupee', symbol: 'Rs', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Maldives (dv-MV): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'MVR', name: 'Maldivian Rufiyaa', symbol: 'ރ.', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: false },
  // Malawi (en-MW): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'MWK', name: 'Malawian Kwacha', symbol: 'MK', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Mexico (es-MX): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'MXN', name: 'Mexican Peso', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Malaysia (ms-MY): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Mozambique (pt-MZ): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'MZN', name: 'Mozambican Metical', symbol: 'MTn', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Namibia (en-NA): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'NAD', name: 'Namibian Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Nigeria (en-NG): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Nicaragua (es-NI): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'NIO', name: 'Nicaraguan Córdoba', symbol: 'C$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Norway (nb-NO): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Nepal (ne-NP): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'नेरू', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // New Zealand (en-NZ): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'NZD', name: 'New Zealand Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Oman (ar-OM): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'OMR', name: 'Omani Rial', symbol: 'ر.ع.‏', decimalPlaces: 3, numberFormat: 'comma-dot', symbolFirst: false },
  // Panama (es-PA): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'PAB', name: 'Panamanian Balboa', symbol: 'B/.', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Peru (es-PE): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'PEN', name: 'Peruvian Nuevo Sol', symbol: 'S/', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Papua New Guinea (en-PG): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'PGK', name: 'Papua New Guinean Kina', symbol: 'K', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Philippines (en-PH): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Pakistan (ur-PK): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Poland (pl-PL): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'PLN', name: 'Polish Złoty', symbol: 'zł', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Paraguay (es-PY): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'PYG', name: 'Paraguayan Guarani', symbol: 'Gs.', decimalPlaces: 0, numberFormat: 'dot-comma', symbolFirst: true },
  // Qatar (ar-QA): Uses comma for thousands, dot for decimals, symbol before amount in English contexts
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'ر.ق.‏', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Romania (ro-RO): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'RON', name: 'Romanian Leu', symbol: 'RON', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: false },
  // Serbia (sr-RS): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'RSD', name: 'Serbian Dinar', symbol: 'RSD', decimalPlaces: 0, numberFormat: 'dot-comma', symbolFirst: false },
  // Russia (ru-RU): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'RUB', name: 'Russian Ruble', symbol: '₽', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Rwanda (rw-RW): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'RWF', name: 'Rwandan Franc', symbol: 'RF', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Saudi Arabia (ar-SA): Uses comma for thousands, dot for decimals, symbol before amount in English contexts
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'ر.س.‏', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Solomon Islands (en-SB): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SBD', name: 'Solomon Islands Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Seychelles (en-SC): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SCR', name: 'Seychellois Rupee', symbol: 'SR', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Sudan (ar-SD): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'SDG', name: 'Sudanese Pound', symbol: 'ج.س.', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: false },
  // Sweden (sv-SE): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Singapore (en-SG): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SGD', name: 'Singapore Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Saint Helena (en-SH): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SHP', name: 'Saint Helena Pound', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Sierra Leone (en-SL): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SLE', name: 'Sierra Leonean Leone', symbol: 'Le', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Somalia (so-SO): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SOS', name: 'Somali Shilling', symbol: 'S', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Suriname (nl-SR): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'SRD', name: 'Surinamese Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // South Sudan (en-SS): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SSP', name: 'South Sudanese Pound', symbol: '£', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // São Tomé and Príncipe (pt-ST): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'STN', name: 'São Tomé and Príncipe Dobra', symbol: 'STN', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // El Salvador (es-SV): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SVC', name: 'Salvadoran Colón', symbol: '₡', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Syria (ar-SY): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'SYP', name: 'Syrian Pound', symbol: 'ل.س.‏', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // Eswatini (en-SZ): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'SZL', name: 'Swazi Lilangeni', symbol: 'E', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Thailand (th-TH): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'THB', name: 'Thai Baht', symbol: 'THB', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Tajikistan (tg-TJ): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'TJS', name: 'Tajikistani Somoni', symbol: 'сом.', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Turkmenistan (tk-TM): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'TMT', name: 'Turkmenistani Manat', symbol: 'm', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Tunisia (ar-TN): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'TND', name: 'Tunisian Dinar', symbol: 'د.ت.‏', decimalPlaces: 3, numberFormat: 'comma-dot', symbolFirst: false },
  // Tonga (to-TO): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'TOP', name: 'Tongan Paʻanga', symbol: 'T$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Turkey (tr-TR): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Trinidad and Tobago (en-TT): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'TTD', name: 'Trinidad and Tobago Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Taiwan (zh-TW): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'TWD', name: 'New Taiwan Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Tanzania (sw-TZ): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'TZS', name: 'Tanzanian Shilling', symbol: 'TSh', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Ukraine (uk-UA): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: false },
  // Uganda (en-UG): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'UGX', name: 'Ugandan Shilling', symbol: 'USh', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // United States (en-US): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'USD', name: 'US Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Uruguay (es-UY): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'UYU', name: 'Uruguayan Peso', symbol: '$', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Uzbekistan (uz-UZ): Uses space for thousands, comma for decimals, symbol after amount
  { code: 'UZS', name: 'Uzbekistan Som', symbol: 'сўм', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Venezuela (es-VE): Uses dot for thousands, comma for decimals, symbol before amount
  { code: 'VES', name: 'Venezuelan Bolívar Soberano', symbol: 'Bs.S', decimalPlaces: 2, numberFormat: 'dot-comma', symbolFirst: true },
  // Vietnam (vi-VN): Uses dot for thousands, comma for decimals, symbol after amount
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', decimalPlaces: 0, numberFormat: 'dot-comma', symbolFirst: false },
  // Vanuatu (en-VU): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'VUV', name: 'Vanuatu Vatu', symbol: 'VT', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: true },
  // Samoa (en-WS): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'WST', name: 'Samoan Tala', symbol: 'WS$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Central African CFA franc BEAC - XAF is a special currency code for regional currencies in Central Africa
  { code: 'XAF', name: 'CFA Franc BEAC', symbol: 'FCFA', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Silver (precious metal) - XAG is used for trading and tracking silver holdings
  { code: 'XAG', name: 'Silver Ounce', symbol: 'oz t', decimalPlaces: 4, numberFormat: 'comma-dot', symbolFirst: false },
  // Gold (precious metal) - XAU is used for trading and tracking gold holdings
  { code: 'XAU', name: 'Gold Ounce', symbol: 'oz t', decimalPlaces: 4, numberFormat: 'comma-dot', symbolFirst: false },
  // East Caribbean Dollar - XCD is a special currency code for regional currency in Caribbean
  { code: 'XCD', name: 'East Caribbean Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // West African CFA franc BCEAO - XOF is a special currency code for regional currencies in West Africa
  { code: 'XOF', name: 'CFA Franc BCEAO', symbol: 'CFA', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Palladium (precious metal) - XPD is used for trading and tracking palladium holdings
  { code: 'XPD', name: 'Palladium Ounce', symbol: 'oz t', decimalPlaces: 4, numberFormat: 'comma-dot', symbolFirst: false },
  // CFP franc - XPF is a special currency code for French territories in Pacific
  { code: 'XPF', name: 'CFP Franc', symbol: 'FCFP', decimalPlaces: 0, numberFormat: 'space-comma', symbolFirst: false },
  // Platinum (precious metal) - XPT is used for trading and tracking platinum holdings
  { code: 'XPT', name: 'Platinum Ounce', symbol: 'oz t', decimalPlaces: 4, numberFormat: 'comma-dot', symbolFirst: false },
  // Yemen (ar-YE): Uses comma for thousands, dot for decimals, symbol after amount
  { code: 'YER', name: 'Yemeni Rial', symbol: 'ر.ي.‏', decimalPlaces: 0, numberFormat: 'comma-dot', symbolFirst: false },
  // South Africa (en-ZA): Uses space for thousands, comma for decimals, symbol before amount
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', decimalPlaces: 2, numberFormat: 'space-comma', symbolFirst: true },
  // Zambia (en-ZM): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'ZMW', name: 'Zambian Kwacha', symbol: 'K', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Zimbabwe (en-ZW): Uses comma for thousands, dot for decimals, symbol before amount - ZiG (Zimbabwe Gold)
  { code: 'ZWG', name: 'Zimbabwean ZiG', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Zimbabwe (en-ZW): Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'ZWL', name: 'Zimbabwean Dollar', symbol: '$', decimalPlaces: 2, numberFormat: 'comma-dot', symbolFirst: true },
  // Internet-native: Uses comma for thousands, dot for decimals, symbol before amount
  { code: 'BTC', name: 'Bitcoin', symbol: '₿', decimalPlaces: 8, numberFormat: 'sat-comma-dot', symbolFirst: false, isCrypto: true },
];

export function getCurrency(code: string): Currency {
  return currencies.find(c => c.code === code) || currencies[0];
}


export function getCurrencyList(
  listType?: 'iso4217' | 'crypto' | null,
): Record<string, Currency> {
  let filteredCurrencies: Currency[];

  switch (listType) {
    case 'iso4217':
      filteredCurrencies = currencies.filter(c => !c.isCrypto);
      break;
    case 'crypto':
      filteredCurrencies = currencies.filter(c => c.isCrypto);
      break;
    default:
      filteredCurrencies = currencies;
      break;
  }

  const result: Record<string, Currency> = {};
  filteredCurrencies.forEach(currency => {
    result[currency.code] = currency;
  });

  return result;
}
