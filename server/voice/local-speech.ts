/**
 * Mise en mots des nombres avant la synthèse vocale du cerveau local.
 *
 * Les voix locales (LFM3, Piper…) lisent mal « 21,5 °C », « 14h30 » ou « 1er » : elles épellent
 * les chiffres, lisent les symboles à l’anglaise ou les sautent. Le texte affiché garde ses
 * chiffres ; seule la phrase envoyée à la voix est réécrite.
 */

const UNITS = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
];
const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
/** Au-delà, un nombre est lu chiffre par chiffre (numéro, code…). */
const MAX_CARDINAL = 999_999_999_999;

function below100(n: number): string {
  if (n <= 16) return UNITS[n]!;
  if (n < 20) return 'dix-' + UNITS[n - 10]!;
  const tens = Math.floor(n / 10);
  const unit = n % 10;
  if (tens === 7) return n === 71 ? 'soixante et onze' : 'soixante-' + below100(n - 60);
  if (tens === 8) return unit ? 'quatre-vingt-' + UNITS[unit]! : 'quatre-vingts';
  if (tens === 9) return 'quatre-vingt-' + below100(n - 80);
  if (!unit) return TENS[tens]!;
  return TENS[tens]! + (unit === 1 ? ' et un' : '-' + UNITS[unit]!);
}

function below1000(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (!hundreds) return below100(rest);
  const head = hundreds === 1 ? 'cent' : UNITS[hundreds]! + ' cent';
  if (!rest) return hundreds === 1 ? head : head + 's';
  return head + ' ' + below100(rest);
}

/** Nombre entier en toutes lettres : 21 → « vingt et un », 2026 → « deux mille vingt-six ». */
export function cardinal(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) return String(n);
  if (n > MAX_CARDINAL) return digits(String(n));
  if (n < 1000) return below1000(n);
  const parts: string[] = [];
  let rest = n;
  for (const [value, name] of [
    [1_000_000_000, 'milliard'],
    [1_000_000, 'million'],
  ] as const) {
    const count = Math.floor(rest / value);
    if (count) parts.push(below1000(count) + ' ' + name + (count > 1 ? 's' : ''));
    rest %= value;
  }
  const thousands = Math.floor(rest / 1000);
  // « mille » est invariable et retire le s de « cents » et « quatre-vingts » qui le précèdent.
  if (thousands)
    parts.push(
      thousands === 1 ? 'mille' : below1000(thousands).replace(/(cent|vingt)s$/, '$1') + ' mille',
    );
  rest %= 1000;
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

function digits(text: string): string {
  return [...text].map((digit) => UNITS[Number(digit)]!).join(' ');
}

/** « un » devient « une » devant un nom féminin : une heure, vingt et une minutes. */
function feminine(words: string): string {
  return words.replace(/\bun$/, 'une');
}

/** Nombre ordinal : 1 → « premier », 2 → « deuxième », 21 → « vingt et unième ». */
export function ordinal(n: number, feminineForm = false): string {
  if (n === 1) return feminineForm ? 'première' : 'premier';
  const words = cardinal(n).replace(/(cent|vingt)s$/, '$1');
  if (words.endsWith('cinq')) return words + 'uième';
  if (words.endsWith('neuf')) return words.slice(0, -1) + 'vième';
  if (words.endsWith('e')) return words.slice(0, -1) + 'ième';
  return words + 'ième';
}

/** « 21,5 » ou « 21.5 » → « vingt et un virgule cinq » ; « 0,05 » → « zéro virgule zéro cinq ». */
function decimal(text: string): string {
  const [whole, fraction] = text.split(/[.,]/);
  // Un zéro en tête (« 0612… », « 007 ») annonce un numéro : il se lit chiffre par chiffre.
  const head =
    whole!.length > 12 || (whole!.length > 1 && whole!.startsWith('0'))
      ? digits(whole!)
      : cardinal(Number(whole));
  if (fraction === undefined) return head;
  const zeros = fraction.match(/^0*/)![0];
  const tail =
    fraction.length > 3 || zeros.length === fraction.length
      ? digits(fraction)
      : [...zeros]
          .map(() => 'zéro')
          .concat(cardinal(Number(fraction)))
          .join(' ');
  return head + ' virgule ' + tail;
}

function value(text: string): number {
  return Math.abs(Number(text.replace(',', '.')));
}

/** Accord d’une unité : singulier sous 2 (« 1,5 degré »), pluriel au-delà. */
function unit(text: string, singular: string, plural: string): string {
  return value(text) < 2 ? singular : plural;
}

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
/** Pas de nombre collé à une lettre ou à un chiffre (« Qwen3 », « mp3 » restent tels quels). */
const BEFORE = String.raw`(?<![\p{L}\d.,])`;
const AFTER = String.raw`(?![\p{L}\d])`;

const UNIT_WORDS: [RegExp, string, string][] = [
  [/km\s?\/\s?h/u, 'kilomètre heure', 'kilomètres heure'],
  [/km/u, 'kilomètre', 'kilomètres'],
  [/cm/u, 'centimètre', 'centimètres'],
  [/mm/u, 'millimètre', 'millimètres'],
  [/kg/u, 'kilo', 'kilos'],
  [/hPa/u, 'hectopascal', 'hectopascals'],
  [/min/u, 'minute', 'minutes'],
];

/** « 12,99 € » → « douze euros quatre-vingt-dix-neuf » ; « 1 € » → « un euro ». */
function euros(whole: string, cents = ''): string {
  const amount = cardinal(Number(whole)) + (Number(whole) < 2 ? ' euro' : ' euros');
  const c = Number(cents.padEnd(2, '0'));
  return c ? amount + ' ' + cardinal(c) : amount;
}

function hour(hours: string, minutes = ''): string {
  const h = Number(hours);
  const m = minutes ? Number(minutes) : 0;
  let words = feminine(cardinal(h)) + (h < 2 ? ' heure' : ' heures');
  if (m) words += ' ' + feminine(cardinal(m));
  return words;
}

/** Réécrit en toutes lettres les nombres, heures, températures et unités d’une phrase. */
export function spokenFrench(text: string): string {
  let out = text
    // Séparateur de milliers : « 1 200 » (espace, insécable ou fine) → « 1200 ».
    .replace(/(?<![\d.,])\d{1,3}(?:[   ]\d{3})+(?![\d.,]?\d)/gu, (match) =>
      match.replace(/\D/g, ''),
    )
    // Heures : « 14:30 », « 14h30 », « 14 h », « 8h05 ».
    .replace(new RegExp(BEFORE + String.raw`([01]?\d|2[0-4]):([0-5]\d)` + AFTER, 'gu'), (_, h, m) =>
      hour(h, m),
    )
    .replace(
      new RegExp(BEFORE + String.raw`([01]?\d|2[0-4])\s?h\s?([0-5]\d)?` + AFTER, 'gu'),
      (_, h, m) => hour(h, m),
    )
    // Températures : « 21,5 °C », « -3° », « 70 °F ».
    .replace(
      new RegExp(BEFORE + String.raw`([-−]?)(${NUMBER})\s?°\s?([CF])?` + AFTER, 'gu'),
      (_, sign, n, scale) =>
        (sign ? 'moins ' : '') +
        decimal(n) +
        ' ' +
        unit(n, 'degré', 'degrés') +
        (scale === 'F' ? ' Fahrenheit' : ''),
    )
    .replace(
      new RegExp(BEFORE + String.raw`(${NUMBER})\s?%`, 'gu'),
      (_, n) => decimal(n) + ' pour cent',
    )
    .replace(
      new RegExp(BEFORE + String.raw`(\d+)(?:[.,](\d{1,2}))?\s?€`, 'gu'),
      (_, whole, cents) => euros(whole, cents),
    )
    // Fourchette : « 10-12 ans », « 3–5 jours » → « 10 à 12 ». Les dates ISO (4 chiffres) restent.
    .replace(new RegExp(BEFORE + String.raw`(\d{1,3})\s?[-–]\s?(\d{1,3})` + AFTER, 'gu'), '$1 à $2')
    .replace(/\b(entre) (\d+) à (\d+)/giu, '$1 $2 et $3');
  for (const [symbol, singular, plural] of UNIT_WORDS) {
    out = out.replace(
      new RegExp(BEFORE + String.raw`(${NUMBER})\s?(?:${symbol.source})` + AFTER, 'gu'),
      (_, n) => decimal(n) + ' ' + unit(n, singular, plural),
    );
  }
  return (
    out
      // Ordinaux : « 1er », « 1re », « 2e », « 3ème ».
      .replace(
        new RegExp(BEFORE + String.raw`(\d+)(er|re|ère|e|ème|eme)` + AFTER, 'gu'),
        (_, n, end) => ordinal(Number(n), end === 're' || end === 'ère'),
      )
      // Nombre négatif : « -3 » en début de phrase ou après une espace.
      .replace(new RegExp(String.raw`(^|[\s(])[-−](?=\d)`, 'gu'), '$1moins ')
      .replace(new RegExp(BEFORE + NUMBER + AFTER, 'gu'), (n) => decimal(n))
  );
}
