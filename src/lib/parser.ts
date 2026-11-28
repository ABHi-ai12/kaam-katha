import { computePendingAmount, getTodayIST } from "./money";
import type {
  ParseVoiceResponse,
  ParsedInvoiceRequestDraft,
  ParsedWorkLogDraft,
} from "./types";

export const UNCLEAR_VOICE_MESSAGE =
  "Awaaz ya text saaf samajh nahi aaya. Kripya dobara boliye ya details type karein.";

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

const DEVANAGARI_WORD_MAP: Record<string, string> = {
  आज: "aaj",
  कल: "kal",
  परसों: "parso",
  परसो: "parso",
  और: "aur",
  के: "ke",
  का: "ka",
  की: "ki",
  को: "ko",
  में: "mein",
  पर: "par",
  पे: "pe",
  से: "se",
  लिए: "liye",
  नहीं: "nahi",
  नही: "nahi",
  बल्कि: "balki",
  सॉरी: "sorry",
  है: "hai",
  हैं: "hain",
  था: "tha",
  थे: "the",
  थी: "thi",
  मैंने: "maine",
  हमने: "humne",
  जी: "ji",
  किया: "kiya",
  किये: "kiye",
  हुआ: "hua",
  हुई: "hui",
  हुए: "hue",
  बने: "bante",
  बनते: "bante",
  तय: "tay",
  मिला: "mila",
  मिले: "mile",
  मिली: "mili",
  लिया: "liya",
  ली: "li",
  दिया: "diya",
  खरीदा: "liya",
  लगाया: "lagaya",
  खींची: "kheenchi",
  खींचा: "kheencha",
  धोया: "dhoya",
  बनाया: "banaya",
  भेजना: "bhejna",
  भेजो: "bhejo",
  भेज: "bhej",
  घंटे: "ghante",
  घन्टे: "ghante",
  घंटा: "ghanta",
  रुपये: "rupaye",
  रुपए: "rupaye",
  रुपया: "rupaye",
  रुपैया: "rupaye",
  एडवांस: "advance",
  अग्रिम: "advance",
  पेमेंट: "payment",
  मजदूरी: "majdoori",
  मज़दूरी: "majdoori",
  दिहाड़ी: "dihadi",
  बाकी: "baki",
  बकाया: "bakaya",
  खर्च: "kharch",
  खर्चा: "kharcha",
  सामान: "saman",
  मटेरियल: "material",
  बिल: "bill",
  इनवॉइस: "invoice",
  रिमाइंडर: "reminder",
  याद: "yaad",
  दिलाना: "dilana",
  दिलाओ: "dilao",
  ठेकेदार: "thekedar",
  कॉन्ट्रैक्टर: "contractor",
  बिल्डर्स: "builders",
  साइट: "site",
  फ्लैट: "flat",
  कमरे: "kamre",
  कमरा: "room",
  घर: "ghar",
  दीवार: "wall",
  छत: "ceiling",
  पुट्टी: "putty",
  प्राइमर: "primer",
  पेंट: "paint",
  पेंटिंग: "painting",
  वायरिंग: "wiring",
  रोलर: "roller",
  ब्रश: "brush",
  सैंडपेपर: "sandpaper",
  टेप: "tape",
  पेट्रोल: "petrol",
  सीमेंट: "cement",
  एक: "ek",
  दो: "do",
  तीन: "teen",
  चार: "char",
  पांच: "paanch",
  पाँच: "paanch",
  छह: "chhe",
  छे: "chhe",
  सात: "saat",
  आठ: "aath",
  नौ: "nau",
  दस: "das",
  ग्यारह: "gyarah",
  बारह: "barah",
  तेरह: "terah",
  चौदह: "chaudah",
  पंद्रह: "pandrah",
  पन्द्रह: "pandrah",
  सोलह: "solah",
  सत्रह: "satrah",
  अठारह: "atharah",
  उन्नीस: "unnis",
  बीस: "bees",
  पच्चीस: "pachis",
  तीस: "tees",
  चालीस: "chalis",
  पचास: "pachas",
  साठ: "saath",
  सत्तर: "sattar",
  अस्सी: "assi",
  नब्बे: "nabbe",
  सौ: "sau",
  हजार: "hazaar",
  हज़ार: "hazaar",
  लाख: "lakh",
  डेढ़: "dedh",
  ढाई: "dhai",
  सवा: "sava",
  साढ़े: "sadhe",
  साढे: "sadhe",
  आधा: "aadha",
};

const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: "a",
  आ: "a",
  इ: "i",
  ई: "i",
  उ: "u",
  ऊ: "u",
  ऋ: "ri",
  ए: "e",
  ऐ: "ai",
  ओ: "o",
  औ: "au",
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  "ा": "a",
  "ि": "i",
  "ी": "ee",
  "ु": "u",
  "ू": "oo",
  "ृ": "ri",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॉ": "o",
  "ॅ": "e",
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  ङ: "n",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ञ: "n",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  ण: "n",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  प: "p",
  फ: "ph",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
  क़: "q",
  ख़: "kh",
  ग़: "g",
  ज़: "z",
  फ़: "f",
  ड़: "d",
  ढ़: "dh",
};

function transliterateDevanagariWord(word: string): string {
  const mapped = DEVANAGARI_WORD_MAP[word];
  if (mapped) return mapped;

  const chars = Array.from(word);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    if (ch === "्") continue;
    if (ch === "ं" || ch === "ँ") {
      out += "n";
      continue;
    }
    if (ch === "ः") {
      out += "h";
      continue;
    }
    if (ch === "़") continue;

    // Combine base consonant + nukta when adjacent
    let combined = ch;
    if (chars[i + 1] === "़" && DEVANAGARI_CONSONANTS[`${ch}़`]) {
      combined = `${ch}़`;
      i++;
    }

    const vowel = DEVANAGARI_VOWELS[combined];
    if (vowel !== undefined) {
      out += vowel;
      continue;
    }

    const cons = DEVANAGARI_CONSONANTS[combined];
    if (cons !== undefined) {
      const next = chars[i + 1];
      if (next === "्") {
        out += cons;
        i++;
      } else if (next && DEVANAGARI_MATRAS[next] !== undefined) {
        out += cons + DEVANAGARI_MATRAS[next]!;
        i++;
      } else {
        // Omit trailing schwa at word end so रमेश -> ramesh, अनिल -> anil.
        const isLast = i === chars.length - 1;
        out += isLast && out.length > 0 ? cons : `${cons}a`;
      }
    }
  }
  return out;
}

export function normalizeDevanagariToHinglish(text: string): string {
  if (!DEVANAGARI_RE.test(text)) return text;

  return text
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d)
    .replace(/[।॥]/g, ". ")
    .replace(/[\u0900-\u097F]+/g, (word) => transliterateDevanagariWord(word));
}

const HINDI_UNITS: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  che: 6,
  chhah: 6,
  chha: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  gyara: 11,
  barah: 12,
  bara: 12,
  terah: 13,
  chaudah: 14,
  chauda: 14,
  pandrah: 15,
  pandra: 15,
  solah: 16,
  sola: 16,
  satrah: 17,
  satra: 17,
  atharah: 18,
  athara: 18,
  unnis: 19,
  bees: 20,
  bis: 20,
  ikkis: 21,
  bais: 22,
  teis: 23,
  chaubis: 24,
  pachis: 25,
  pachchis: 25,
  chhabbis: 26,
  sattais: 27,
  atthais: 28,
  untis: 29,
  tees: 30,
  paitis: 35,
  paintis: 35,
  chalis: 40,
  chaalis: 40,
  pachas: 50,
  pachaas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  nauve: 90,
};

const MULTIPLIERS: Record<string, number> = {
  sau: 100,
  sow: 100,
  hazaar: 1000,
  hazar: 1000,
  hajar: 1000,
  lakh: 100000,
  lac: 100000,
};

const FRACTION_WORDS = new Set(["sava", "sawa", "sadhe", "saadhe", "dedh", "derh", "dhai", "adhai", "adhaai", "aadha", "adha"]);

const HINDI_NUMBER_TOKEN_SET = new Set([
  ...Object.keys(HINDI_UNITS),
  ...Object.keys(MULTIPLIERS),
  ...FRACTION_WORDS,
]);

const HINDI_WORD_ALTERNATION = Array.from(HINDI_NUMBER_TOKEN_SET)
  .sort((a, b) => b.length - a.length)
  .join("|");

const SINGLE_NUMBER_PATTERN = `(?:(?:₹|rs\\.?|inr)\\s*)?(?:\\d[\\d,]*(?:\\.\\d+)?(?:\\s*k\\b)?|(?:${HINDI_WORD_ALTERNATION})(?:\\s+(?:\\d[\\d,]*(?:\\.\\d+)?|${HINDI_WORD_ALTERNATION}))*)`;

export function parseHindiNumber(phrase: string): number | null {
  const cleaned = normalizeDevanagariToHinglish(phrase)
    .toLowerCase()
    .replace(/₹|rs\.?|inr/gi, " ")
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/[-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  const kMatch = cleaned.match(/^(\d+(?:\.\d+)?)\s*k$/i);
  if (kMatch) {
    const val = Number.parseFloat(kMatch[1]);
    return Number.isFinite(val) ? val * 1000 : null;
  }

  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const val = Number.parseFloat(cleaned);
    return Number.isFinite(val) ? val : null;
  }

  const tokens = cleaned.split(" ").filter(Boolean);
  let total = 0;
  let current = 0;
  let fractionPending: "sava" | "sadhe" | null = null;
  let consumedAny = false;

  for (const tok of tokens) {
    if (tok === "sava" || tok === "sawa") {
      if (current > 0) {
        total += current;
        current = 0;
      }
      fractionPending = "sava";
      consumedAny = true;
      continue;
    }

    if (tok === "sadhe" || tok === "saadhe") {
      if (current > 0) {
        total += current;
        current = 0;
      }
      fractionPending = "sadhe";
      consumedAny = true;
      continue;
    }

    if (tok === "dedh" || tok === "derh") {
      if (current > 0) {
        total += current;
      }
      current = 1.5;
      fractionPending = null;
      consumedAny = true;
      continue;
    }

    if (tok === "dhai" || tok === "adhai" || tok === "adhaai") {
      if (current > 0) {
        total += current;
      }
      current = 2.5;
      fractionPending = null;
      consumedAny = true;
      continue;
    }

    if (tok === "aadha" || tok === "adha") {
      current += 0.5;
      fractionPending = null;
      consumedAny = true;
      continue;
    }

    const mult = MULTIPLIERS[tok];
    if (mult) {
      if (fractionPending === "sava") {
        current = 1.25;
        fractionPending = null;
      } else if (fractionPending === "sadhe") {
        current = 1.5;
        fractionPending = null;
      } else if (current === 0) {
        current = 1;
      }
      total += current * mult;
      current = 0;
      consumedAny = true;
      continue;
    }

    let numVal: number | undefined = HINDI_UNITS[tok];
    if (numVal === undefined && /^\d+(?:\.\d+)?k?$/.test(tok)) {
      if (tok.endsWith("k")) {
        numVal = Number.parseFloat(tok.slice(0, -1)) * 1000;
      } else {
        numVal = Number.parseFloat(tok);
      }
    }

    if (numVal !== undefined && Number.isFinite(numVal)) {
      if (fractionPending === "sava") {
        current = numVal + 0.25;
        fractionPending = null;
      } else if (fractionPending === "sadhe") {
        current = numVal + 0.5;
        fractionPending = null;
      } else {
        current += numVal;
      }
      consumedAny = true;
      continue;
    }

    return null;
  }

  if (!consumedAny) return null;

  if (fractionPending === "sava") {
    current = 1.25;
  } else if (fractionPending === "sadhe") {
    current = 1.5;
  }

  return total + current;
}

const CORRECTION_RE = new RegExp(
  `(?<!\\w)(?<num1>${SINGLE_NUMBER_PATTERN})\\s*(?<unit1>rupaye|rupee|rupees|rs\\.?|inr|ghante|ghanta|hours?|hrs?|hr)?(?:\\s*[.,…-]+\\s*|\\s+)nahi(?:\\s*(?:,|balki|sorry|matlab|actually|arre))?[\\s,.-]+(?<num2>${SINGLE_NUMBER_PATTERN})\\s*(?<unit2>rupaye|rupee|rupees|rs\\.?|inr|ghante|ghanta|hours?|hrs?|hr)?(?!\\w)`,
  "gi",
);

export function resolveMidSentenceCorrections(text: string): string {
  let result = normalizeDevanagariToHinglish(text);
  for (let i = 0; i < 5; i++) {
    let changed = false;
    const next = result.replace(CORRECTION_RE, (full, ...args) => {
      const groups = args[args.length - 1] as {
        num1?: string;
        unit1?: string;
        num2?: string;
        unit2?: string;
      };
      if (!groups?.num1 || !groups?.num2) return full;
      const v1 = parseHindiNumber(groups.num1);
      const v2 = parseHindiNumber(groups.num2);
      if (v1 === null || v2 === null) return full;
      changed = true;
      const unit = groups.unit2 || groups.unit1 || "";
      return unit ? `${groups.num2.trim()} ${unit.trim()}` : groups.num2.trim();
    });
    result = next;
    if (!changed) break;
  }
  return result;
}

interface NumberSpan {
  raw: string;
  value: number;
  start: number;
  end: number;
  hasCurrencyPrefix: boolean;
  consumed: boolean;
}

function extractNumberSpans(text: string): NumberSpan[] {
  const spans: NumberSpan[] = [];
  const tokenRegex = new RegExp(
    `(?:(?:₹|rs\\.?|inr)\\s*)?\\d[\\d,]*(?:\\.\\d+)?(?:\\s*k\\b)?|\\b(?:${HINDI_WORD_ALTERNATION})\\b`,
    "gi",
  );

  const rawTokens: Array<{
    text: string;
    lower: string;
    start: number;
    end: number;
    isDigit: boolean;
    hasCurrencyPrefix: boolean;
  }> = [];

  for (const match of text.matchAll(tokenRegex)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    const lower = raw.toLowerCase().trim();
    const before = text.slice(Math.max(0, start - 16), start).toLowerCase();
    const after = text.slice(end, Math.min(text.length, end + 20)).toLowerCase();

    // Disambiguate Hindi words that double as common non-number words.
    if (lower === "saath" && /\bke\s+$/.test(before)) continue;
    if (
      lower === "do" &&
      !/\b(sava|sawa|sadhe|saadhe)\s+$/.test(before) &&
      (/\b(kar|de|bhej|bana|likh|bata|rakh|samjha)\s+$/.test(before) ||
        !/^\s+(sau|sow|hazaar|hazar|hajar|lakh|lac|rupaye|rs|ghante|ghanta|kamre|room|coat|din|hours?|hrs?)\b/.test(
          after,
        ))
    ) {
      continue;
    }

    const hasCurrencyPrefix = /^(?:₹|rs\.?|inr)/i.test(raw);
    const isDigit = /\d/.test(raw);
    rawTokens.push({ text: raw, lower, start, end, isDigit, hasCurrencyPrefix });
  }

  let i = 0;
  while (i < rawTokens.length) {
    const first = rawTokens[i];
    if (first.isDigit) {
      let groupEnd = first.end;
      let groupText = first.text;
      let j = i + 1;

      while (j < rawTokens.length) {
        const prev = rawTokens[j - 1];
        const curr = rawTokens[j];
        const gap = text.slice(prev.end, curr.start);
        if (!/^\s+$/.test(gap)) break;
        const currIsMult = MULTIPLIERS[curr.lower] !== undefined;
        const prevIsMult = MULTIPLIERS[prev.lower] !== undefined;
        if (curr.isDigit && !prevIsMult) break;
        if (!curr.isDigit && !currIsMult && !prevIsMult) break;
        groupText = text.slice(first.start, curr.end);
        groupEnd = curr.end;
        j++;
      }

      const val = parseHindiNumber(groupText);
      if (val !== null) {
        spans.push({
          raw: groupText,
          value: val,
          start: first.start,
          end: groupEnd,
          hasCurrencyPrefix: first.hasCurrencyPrefix,
          consumed: false,
        });
      }
      i = j;
      continue;
    }

    // Hindi word phrase: group adjacent compatible Hindi/number tokens.
    let j = i + 1;
    let sawMultiplier = MULTIPLIERS[first.lower] !== undefined;
    while (j < rawTokens.length) {
      const prev = rawTokens[j - 1];
      const curr = rawTokens[j];
      const gap = text.slice(prev.end, curr.start);
      if (!/^\s+$/.test(gap)) break;
      const currIsMult = MULTIPLIERS[curr.lower] !== undefined;
      const currIsFrac = FRACTION_WORDS.has(curr.lower);
      if (currIsFrac) break;
      if (curr.isDigit && !FRACTION_WORDS.has(prev.lower) && !MULTIPLIERS[prev.lower]) break;
      if (!currIsMult && !sawMultiplier && !FRACTION_WORDS.has(prev.lower)) break;
      if (currIsMult) sawMultiplier = true;
      j++;
    }

    const groupText = text.slice(first.start, rawTokens[j - 1].end);
    const val = parseHindiNumber(groupText);
    if (val !== null) {
      spans.push({
        raw: groupText,
        value: val,
        start: first.start,
        end: rawTokens[j - 1].end,
        hasCurrencyPrefix: false,
        consumed: false,
      });
    }
    i = j;
  }

  return spans;
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + deltaDays);
  return new Date(utc).toISOString().slice(0, 10);
}

const PAST_TENSE_RE =
  /\b(kiya|kiye|karke|tha|the|thi|mila|mile|mili|liya|liye|hua|hue|hui|gaya|gaye|gayi|diya|diye|bana|bane|bante\s+the|lagaya|lagaye|kheenchi|kheencha|dhoya|karaya|banaya)\b/i;

function resolveWorkDate(
  text: string,
  todayIST: string,
): { workDate: string | null; missingFields: string[]; ambiguities: string[] } {
  const missingFields: string[] = [];
  const ambiguities: string[] = [];

  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    return { workDate: isoMatch[1], missingFields, ambiguities };
  }

  const dmyMatch = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, "0");
    const mm = dmyMatch[2].padStart(2, "0");
    const yyyy = dmyMatch[3];
    return { workDate: `${yyyy}-${mm}-${dd}`, missingFields, ambiguities };
  }

  const hasKal = /\bkal\b/i.test(text);
  const hasParso = /\bparso[n]?\b/i.test(text);
  const hasAaj = /\baaj\b/i.test(text);
  const hasPastVerb = PAST_TENSE_RE.test(text);

  if (hasAaj && !hasKal && !hasParso) {
    return { workDate: todayIST, missingFields, ambiguities };
  }

  if (hasKal) {
    if (hasPastVerb) {
      return { workDate: shiftYmd(todayIST, -1), missingFields, ambiguities };
    }
    missingFields.push("workDate");
    ambiguities.push(
      "Tarikh 'kal' saaf nahi hai (pichla din ya aane wala?). Kripya date confirm karein.",
    );
    return { workDate: null, missingFields, ambiguities };
  }

  if (hasParso) {
    if (hasPastVerb) {
      return { workDate: shiftYmd(todayIST, -2), missingFields, ambiguities };
    }
    missingFields.push("workDate");
    ambiguities.push(
      "Tarikh 'parso' saaf nahi hai (2 din pehle ya aane wala?). Kripya date confirm karein.",
    );
    return { workDate: null, missingFields, ambiguities };
  }

  if (hasAaj) {
    return { workDate: todayIST, missingFields, ambiguities };
  }

  missingFields.push("workDate");
  ambiguities.push("Tarikh boli nahi gayi; kripya date confirm karein.");
  return { workDate: null, missingFields, ambiguities };
}

const SIGNAL_RE =
  /\b(putty|primer|paint|painting|wiring|wire|mcb|earthing|inverter|switch|switchboard|light|led|fan|conduit|cement|concrete|brick|eent|masala|mortar|plaster|slab|scaffolding|curing|unloading|delivery|parcel|drops|scooty|shift|order|crate|kaam|dihadi|site|ghar|flat|room|kamre|wall|ceiling|balcony|railing|sanding|scraping|fitting|repair|plumbing|pipe|tile|tiles|carpenter|welding|cleaning|kiya|kiye|lagaya|kheenchi|dhoya|banaya|majdoori|mazdoori|ghante|ghanta|hours?|hrs?|rupaye|rupee|rupees|rs|bante|bane|tay|advance|mila|mile|mili|baki|baaki|pending|payout|rate|hisaab|kharch|kharcha|roller|brush|petrol|material|saman|saaman|sandpaper|tape|thinner|bill|invoice|bhejna|bhejo|bhej|yaad|reminder|bakaya|thekedar|contractor|builders|sau|hazaar|hazar|hajar|dedh|sava|sawa|dhai|adhai|sadhe|saadhe)\b|₹/i;

const WORK_ACTIVITY_RE =
  /\b(putty|primer|paint|painting|wiring|mcb|earthing|inverter|switch|light|fan|conduit|cement|concrete|brick|eent|masala|plaster|slab|scaffolding|curing|unloading|delivery|parcel|drops|scooty|shift|crate|dihadi|ghante|ghanta|hours?|hrs?|kiya|kiye|lagaya|kheenchi|dhoya|banaya|majdoori|mazdoori|advance|bante|tay|roller|brush|petrol)\b/i;

function detectIntent(text: string): "work_log" | "invoice_request" {
  const hasExplicitInvoice = /\b(invoice|yaad\s*dila\w*|reminder|bakaya\s*bhej\w*)\b/i.test(text);
  const hasSendBill =
    /\bbill\b/i.test(text) &&
    (/\b(bhej\w*|send|bana\w*|generate|create|dila\w*|bakaya|baaki)\b/i.test(text) ||
      /\bko\b.*\bbill\b/i.test(text) ||
      !WORK_ACTIVITY_RE.test(text));

  if (hasSendBill || (hasExplicitInvoice && !/\bmaterial\s+invoice\b/i.test(text))) {
    return "invoice_request";
  }
  return "work_log";
}

function toTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (/^(?:[A-Z0-9]{2,}|4B|MCB|LED|COD|PVC)$/i.test(word) && word.toUpperCase() === word) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

const NON_EMPLOYER_WORDS = new Set([
  "putty",
  "primer",
  "paint",
  "painting",
  "wiring",
  "plaster",
  "cement",
  "concrete",
  "brick",
  "eent",
  "masala",
  "scaffolding",
  "curing",
  "unloading",
  "delivery",
  "parcel",
  "kaam",
  "dihadi",
  "majdoori",
  "mazdoori",
  "ghante",
  "ghanta",
  "hours",
  "rupaye",
  "advance",
  "material",
  "saman",
  "saaman",
  "roller",
  "brush",
  "petrol",
  "aaj",
  "kal",
  "parso",
  "maine",
  "humne",
  "subah",
  "shaam",
  "bill",
  "invoice",
]);

function extractEmployerAndLocation(text: string): {
  employerName: string;
  location: string;
} {
  const stripped = text
    .replace(/^\s*(?:aaj|kal|parso[n]?|today|yesterday)\s+/i, "")
    .replace(/^\s*(?:maine|main|humne|hamne|subah|shaam)\s+/i, "")
    .trim();

  let employerName = "";
  let location = "";

  // Pattern 1: "<Employer> ke <Location> site/ghar/flat pe/mein"
  const empLocMatch = stripped.match(
    /^([a-zA-Z][a-zA-Z0-9\s.'-]{1,40}?)\s+(?:ke|ki)\s+([a-zA-Z0-9\s.'-]{2,36}?)\s+(?:site|ghar|flat|plot|tower|office|store|dukaan|shop|building)\s+(?:pe|par|mein|me|se)\b/i,
  );
  if (empLocMatch) {
    const candidate = empLocMatch[1].trim();
    const locCand = empLocMatch[2].trim();
    const firstWord = candidate.toLowerCase().split(/\s+/)[0] ?? "";
    if (!NON_EMPLOYER_WORDS.has(firstWord)) {
      employerName = toTitleCase(candidate);
      if (!/^(?:site|ghar|flat|unke|iske|mere)$/i.test(locCand)) {
        location = toTitleCase(locCand);
      }
    }
  }

  // Pattern 2: "<Employer> ke site/yahan/ghar/flat <opt loc> pe/mein"
  if (!employerName) {
    const empMatch = stripped.match(
      /^([a-zA-Z][a-zA-Z0-9\s.'-]{1,42}?)\s+(?:ke\s+(?:yahan|yahaan|site|ghar|flat(?:\s+[a-zA-Z0-9-]+)?|plot(?:\s+[a-zA-Z0-9-]+)?|office|dukaan|shop|liye)|ki\s+(?:site|dukaan|shop)|mein|me|se)\b/i,
    );
    if (empMatch) {
      const candidate = empMatch[1].trim();
      const firstWord = candidate.toLowerCase().split(/\s+/)[0] ?? "";
      const words = candidate.toLowerCase().split(/\s+/);
      const allNonEmployer = words.every((w) => NON_EMPLOYER_WORDS.has(w));
      if (!NON_EMPLOYER_WORDS.has(firstWord) && !allNonEmployer && !/^\d/.test(candidate)) {
        employerName = toTitleCase(candidate);
      }
    }
  }

  // Pattern 3: "<Name> site pe ..." (e.g., "Deshmukh site pe")
  if (!employerName) {
    const siteNameMatch = stripped.match(
      /^([a-zA-Z][a-zA-Z0-9.'-]{1,30}\s+site)\s+(?:pe|par|mein|me)\b/i,
    );
    if (siteNameMatch) {
      const candidate = siteNameMatch[1].trim();
      const firstWord = candidate.toLowerCase().split(/\s+/)[0] ?? "";
      if (!NON_EMPLOYER_WORDS.has(firstWord)) {
        employerName = toTitleCase(candidate);
      }
    }
  }

  // Pattern 4: Employer named mid-sentence ("... Ramesh thekedar ke site pe ...")
  if (!employerName) {
    const midMatch = text.match(
      /\b([a-zA-Z][a-zA-Z0-9.'-]{1,24}(?:\s+(?:thekedar|contractor|builders|ji|site|hub|express|sir|seth|bhai)))\s+(?:ke|ki|pe|par|mein|me|se)\b/i,
    );
    if (midMatch) {
      const candidate = midMatch[1].trim();
      const firstWord = candidate.toLowerCase().split(/\s+/)[0] ?? "";
      if (!NON_EMPLOYER_WORDS.has(firstWord)) {
        employerName = toTitleCase(candidate);
      }
    }
  }

  // Location extraction fallback (flat 4B, sector 11, Vaishali Nagar, etc.)
  if (!location) {
    const locMatch = text.match(
      /\b((?:flat|plot|sector|block|tower|phase)\s+[a-zA-Z0-9-]+|[A-Z][a-z]+\s+Nagar(?:\s+Site\s+[A-Z0-9]+)?)\b/,
    );
    if (locMatch) {
      location = locMatch[1].trim();
    }
  }

  return { employerName, location };
}

const SKILL_RULES: Array<{ pattern: RegExp; skill: string; category?: string }> = [
  { pattern: /\bputty\b/i, skill: "Putty", category: "Interior Painting" },
  { pattern: /\bprimer\b/i, skill: "Primer", category: "Interior Painting" },
  { pattern: /\bemulsion\b/i, skill: "Emulsion Paint", category: "Interior Painting" },
  { pattern: /\benamel\b/i, skill: "Enamel Paint" },
  { pattern: /\b(paint|painting|rangai|distemper)\b/i, skill: "Interior Painting" },
  { pattern: /\bsanding|ghisai\b/i, skill: "Sanding", category: "Interior Painting" },
  { pattern: /\bscraping|khurach\w*\b/i, skill: "Wall Scraping", category: "Interior Painting" },
  { pattern: /\bconcealed\b.*\bwiring\b/i, skill: "Concealed Wiring" },
  { pattern: /\b(wiring|wire|taar)\b/i, skill: "Wiring" },
  { pattern: /\bconduit\b/i, skill: "Conduit" },
  { pattern: /\bmcb\b/i, skill: "MCB Box" },
  { pattern: /\bearthing\b/i, skill: "Earthing" },
  { pattern: /\binverter\b/i, skill: "Inverter Wiring" },
  { pattern: /\bswitch(?:board)?\b/i, skill: "Switchboard" },
  { pattern: /\b(led|light|lighting|bulb|tube)\b/i, skill: "Lighting" },
  { pattern: /\b(fan|pankha|regulator)\b/i, skill: "Fan Fitting" },
  { pattern: /\b(concrete|slab|dhulai)\b/i, skill: "Concrete Mixing" },
  { pattern: /\bcuring|tarai\b/i, skill: "Curing" },
  { pattern: /\b(brick|eent)\b/i, skill: "Brick Shifting" },
  { pattern: /\b(mortar|masala)\b/i, skill: "Mortar Mixing" },
  { pattern: /\bscaffolding|balli\b/i, skill: "Scaffolding" },
  { pattern: /\bplaster\b/i, skill: "Plaster Helper" },
  { pattern: /\bunloading|loading\b/i, skill: "Material Unloading" },
  { pattern: /\bdihadi\b/i, skill: "Site Dihadi" },
  { pattern: /\bscooty\b/i, skill: "Scooty Delivery" },
  { pattern: /\bparcel\b/i, skill: "Parcel Drops" },
  { pattern: /\bcrate\b/i, skill: "Crate Drops" },
  { pattern: /\b(delivery|deliver|drops|order)\b/i, skill: "Scooty Delivery" },
  { pattern: /\bcod\b/i, skill: "COD Settlement" },
  { pattern: /\b(plumbing|pipe|nal|tap)\b/i, skill: "Plumbing" },
  { pattern: /\b(tile|tiles|marble|granite)\b/i, skill: "Tiling" },
  { pattern: /\b(carpenter|carpentry|lakdi|wood|door)\b/i, skill: "Carpentry" },
  { pattern: /\b(welding|grill|gate)\b/i, skill: "Welding" },
];

function extractSkills(text: string): string[] {
  const seen = new Set<string>();
  const categories = new Set<string>();
  for (const rule of SKILL_RULES) {
    if (rule.pattern.test(text)) {
      seen.add(rule.skill);
      if (rule.category) categories.add(rule.category);
    }
  }
  for (const cat of categories) {
    seen.add(cat);
  }
  return Array.from(seen);
}

function extractTaskSummary(
  text: string,
  employerName: string,
  skills: string[],
): string {
  // Split at first comma or before financial clauses to isolate the activity phrase.
  const firstPart = text
    .split(/,|(?=\b\d[\d,]*\s*(?:rupaye|rs|bante|tay|advance|mile|mila|ka\s))/i)[0] ?? text;

  let cleaned = firstPart
    .replace(/\b(aaj|kal|parso[n]?|today|yesterday|maine|humne|main|hamne)\b/gi, " ")
    .replace(/\b(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d+)?\s*(?:ghante|ghanta|hours?|hrs?|hr)\b/gi, " ")
    .replace(/\b(?:sava|sawa|sadhe|saadhe|dedh|dhai|adhai|ek|do|teen|char|paanch|chhe|saat|aath|nau|das)\s+(?:ghante|ghanta|hours?|hrs?)\b/gi, " ")
    .replace(/\b(?:ke\s+(?:yahan|yahaan|site|ghar|flat(?:\s+[a-zA-Z0-9-]+)?|plot(?:\s+[a-zA-Z0-9-]+)?|office|dukaan|shop)|ki\s+(?:site|dukaan)|mein|me|pe|par|se)\b/gi, " ");

  if (employerName) {
    for (const token of employerName.split(/\s+/)) {
      if (token.length >= 2) {
        cleaned = cleaned.replace(new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), " ");
      }
    }
  }

  cleaned = cleaned
    .replace(/\b(kiya|kiye|karke|lagaya|lagaye|dhoya|banaya|tha|the|thi|hua|hue|hui|hain|hai)\b/gi, " ")
    .replace(/\b(?:dedh|sava|sawa|sadhe|saadhe|dhai|adhai|paanch|do|teen|ek)\s+(?:hazaar|hazar|hajar|sau)\s*(?:mein|me)?\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Normalize "putty aur primer" -> "Putty and primer" cleanly when simple.
  cleaned = cleaned.replace(/\s+aur\s+/gi, " and ").replace(/^[,\s.-]+|[,\s.-]+$/g, "");

  if (cleaned.length >= 3 && !/^\d+$/.test(cleaned)) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  if (skills.length > 0) {
    return skills.slice(0, 2).join(" and ");
  }

  return "Site work";
}

function getClauseAround(text: string, start: number, end: number): {
  clause: string;
  before: string;
  after: string;
} {
  const prevBreak = Math.max(
    text.lastIndexOf(",", start),
    text.lastIndexOf(".", start),
    text.lastIndexOf(";", start),
    text.lastIndexOf("\n", start),
  );
  let nextBreak = text.length;
  for (const sep of [",", ".", ";", "\n"]) {
    const idx = text.indexOf(sep, end);
    if (idx !== -1 && idx < nextBreak) nextBreak = idx;
  }
  return {
    clause: text.slice(prevBreak + 1, nextBreak).trim(),
    before: text.slice(prevBreak + 1, start).trim(),
    after: text.slice(end, nextBreak).trim(),
  };
}

const NEGATED_PAYMENT_RE =
  /\b(?:nahi|na|no|zero)\s+(?:mila|mile|mili|liya|liye|diya|diye|hua|hue|hui|aaya|aaye|hai|hain)\b|\b(?:nahi|na)\s+(?:advance|payment|paisa|paise)\b/i;

const NON_MONEY_COUNT_AFTER_RE =
  /^(?:-?\s*(?:way|inch|ft|feet|mtr|meter|kg|ltr|liter)|(?:\s+(?:kamre|kamra|rooms?|parcel|parcels|orders?|crates?|coats?|flats?|plots?|sectors?|phases?|log|workers?|din|days?|baje)))\b/i;

const NON_MATERIAL_NOUN_RE =
  /^(?:kaam|dihadi|majdoori|mazdoori|bill|invoice|advance|peshgi|payment|hisaab|hisab|payout|bakaya|baaki|total|rate|kamre|room|flat|sector|plot|site|ghante|ghanta|din|days?|rupaye|rupee|rupees|rs)\b/i;

const MATERIAL_HINT_RE =
  /\b(material|saman|saaman|kharid\w*|kharch\w*|petrol|diesel|roller|brush|tape|sandpaper|thinner|spare|parts|parchi|gloves|bhatta|chai|pipe|wire|switch|screw|nail|keel|fevicol|glue|tools?|auzar|kiraya|bhada)\b/i;

function parseWorkLogDraft(
  normalizedText: string,
  todayIST: string,
): {
  workLog: ParsedWorkLogDraft;
  missingFields: string[];
  ambiguities: string[];
} {
  const dateInfo = resolveWorkDate(normalizedText, todayIST);
  const missingFields = [...dateInfo.missingFields];
  const ambiguities = [...dateInfo.ambiguities];

  const { employerName, location } = extractEmployerAndLocation(normalizedText);
  if (!employerName) {
    missingFields.push("employerName");
  }

  const spans = extractNumberSpans(normalizedText);

  let hoursWorked: number | null = null;
  let wageAgreed: number | null = null;
  let amountReceived = 0;
  let advanceAmount = 0;
  let materialCost = 0;
  const materialNotes: string[] = [];

  // Pass 1: Non-money counts & hours
  for (const span of spans) {
    const { after } = getClauseAround(normalizedText, span.start, span.end);
    if (/^(?:ghante|ghanta|hours?|hrs?|hr)\b/i.test(after)) {
      if (hoursWorked === null && span.value >= 0 && span.value <= 24) {
        hoursWorked = span.value;
      }
      span.consumed = true;
      continue;
    }
    if (!span.hasCurrencyPrefix && NON_MONEY_COUNT_AFTER_RE.test(after)) {
      span.consumed = true;
    }
  }

  // Pass 2: Advance
  for (const span of spans) {
    if (span.consumed) continue;
    const { clause, before, after } = getClauseAround(normalizedText, span.start, span.end);
    const nearAdvance =
      /^(?:rupaye|rupees?|rs\.?|inr)?\s*(?:ka\s+)?(?:advance|peshgi|adv)\b/i.test(after) ||
      /\b(?:advance|peshgi|adv)\s*(?:mein|me|pe|rs\.?|₹|:)?$/i.test(before) ||
      (/\b(advance|peshgi|adv)\b/i.test(clause) &&
        !/\b(bante|bane|tay|tai|majdoori|mazdoori|dihadi|payout)\b/i.test(after));

    if (nearAdvance) {
      if (NEGATED_PAYMENT_RE.test(clause)) {
        advanceAmount = 0;
      } else {
        advanceAmount += Math.round(span.value);
      }
      span.consumed = true;
    }
  }

  // Pass 3: Material cost ("150 ka roller liya", "220 ka petrol", "180 petrol kharch")
  for (const span of spans) {
    if (span.consumed) continue;
    const { clause, before, after } = getClauseAround(normalizedText, span.start, span.end);

    const kaItemMatch = after.match(
      /^(?:rupaye|rupees?|rs\.?|inr)?\s*(?:ka|ke|ki)\s+([a-zA-Z0-9\s\-+&]+?)(?=\s*(?:liya|liye|kharida|kharide|kharch|laga|lage|lagaya|hua|tha|aur\s+\d|$))/i,
    );
    const trailingItemMatch = after.match(
      /^(?:rupaye|rupees?|rs\.?|inr)?\s*(?:ka|ke|ki)\s+([a-zA-Z0-9\s\-+&]+)$/i,
    );
    const itemMatch = kaItemMatch || trailingItemMatch;

    if (itemMatch) {
      const candidateNote = itemMatch[1].trim();
      const firstWord = candidateNote.toLowerCase().split(/\s+/)[0] ?? "";
      if (!NON_MATERIAL_NOUN_RE.test(firstWord) && candidateNote.length >= 2) {
        if (!NEGATED_PAYMENT_RE.test(clause)) {
          materialCost += Math.round(span.value);
          materialNotes.push(toTitleCase(candidateNote));
        }
        span.consumed = true;
        continue;
      }
    }

    if (
      MATERIAL_HINT_RE.test(clause) &&
      !/\b(bante|bane|tay|tai|majdoori|mazdoori|dihadi|payout|mile|mila|mili)\b/i.test(after)
    ) {
      if (!NEGATED_PAYMENT_RE.test(clause)) {
        materialCost += Math.round(span.value);
        const hintMatch = (after || before).match(MATERIAL_HINT_RE);
        if (hintMatch) {
          materialNotes.push(toTitleCase(hintMatch[0]));
        }
      }
      span.consumed = true;
    }
  }

  // Pass 4: Amount received (excluding advance, excluding negative phrases)
  for (const span of spans) {
    if (span.consumed) continue;
    const { clause, before, after } = getClauseAround(normalizedText, span.start, span.end);
    const nearReceived =
      /^(?:rupaye|rupees?|rs\.?|inr)?\s*(?:mile|mila|mili|diye|diya|receive|received|paid|aaye|aaya|de\s+diye|de\s+diya|cash|upi|haath\s*mein)\b/i.test(
        after,
      ) ||
      /\b(?:received|mile|mila|mili|paid|diya|diye|cash|upi)\s*(?:rs\.?|₹|:)?$/i.test(before);

    if (nearReceived && !/\b(advance|peshgi|adv)\b/i.test(clause)) {
      if (!NEGATED_PAYMENT_RE.test(clause)) {
        amountReceived += Math.round(span.value);
      }
      span.consumed = true;
    }
  }

  // Pass 5: Wage agreed (explicit wage cues first, then remaining currency/money candidates)
  for (const span of spans) {
    if (span.consumed) continue;
    const { before, after } = getClauseAround(normalizedText, span.start, span.end);
    const hasWageCue =
      /^(?:rupaye|rupees?|rs\.?|inr)?\s*(?:bante|bane|banta|tay|tai|hue|hua|hui|majdoori|mazdoori|dihadi|rate|payout|hisab|hisaab|kaam|mein|me)\b/i.test(
        after,
      ) ||
      /\b(?:majdoori|mazdoori|dihadi|wage|payout|rate|total|agreed|tay)\s*(?:rs\.?|₹|:)?$/i.test(
        before,
      );

    if (hasWageCue) {
      wageAgreed = Math.round(span.value);
      span.consumed = true;
      break;
    }
  }

  if (wageAgreed === null) {
    for (const span of spans) {
      if (span.consumed) continue;
      const { clause, after } = getClauseAround(normalizedText, span.start, span.end);
      if (NEGATED_PAYMENT_RE.test(clause)) {
        span.consumed = true;
        continue;
      }
      if (
        span.hasCurrencyPrefix ||
        /^(?:rupaye|rupees?|rs\.?|inr)\b/i.test(after) ||
        span.value >= 50
      ) {
        wageAgreed = Math.round(span.value);
        span.consumed = true;
        break;
      }
    }
  }

  if (wageAgreed === null) {
    missingFields.push("wageAgreed");
    ambiguities.push("Majdoori / kul rashi (wage) boli nahi gayi; kripya amount daalein.");
  }

  if (hoursWorked === null) {
    missingFields.push("hoursWorked");
  }

  if (wageAgreed !== null && amountReceived + advanceAmount > wageAgreed) {
    ambiguities.push(
      "Prapt rashi aur advance kul majdoori se zyada lag rahi hai; kripya amounts check karein.",
    );
  }

  const deductMaterialRequested =
    /\b(?:material\s*(?:kaat|kat|minus|ghata)|(?:kaat|kat)\s*lena|majdoori\s*(?:se|me|mein)\s*(?:kaat|kat|minus)|deduct\s*material)\b/i.test(
      normalizedText,
    );

  const skills = extractSkills(normalizedText);
  const taskSummary = extractTaskSummary(normalizedText, employerName, skills);
  const materialsNote = Array.from(new Set(materialNotes)).join(", ");

  const pendingAmount = computePendingAmount({
    wageAgreed: wageAgreed ?? 0,
    amountReceived,
    advanceAmount,
    materialCost,
    deductMaterial: deductMaterialRequested,
  });

  return {
    workLog: {
      workDate: dateInfo.workDate,
      suggestedDate: todayIST,
      employerName,
      taskSummary,
      skills,
      hoursWorked,
      wageAgreed,
      amountReceived,
      advanceAmount,
      materialCost,
      materialsNote,
      location,
      deductMaterialRequested,
      pendingAmount,
    },
    missingFields: Array.from(new Set(missingFields)),
    ambiguities,
  };
}

function parseInvoiceRequestDraft(normalizedText: string): {
  draft: ParsedInvoiceRequestDraft;
  missingFields: string[];
  ambiguities: string[];
} {
  const missingFields: string[] = [];
  const ambiguities: string[] = [];

  const spans = extractNumberSpans(normalizedText);
  let requestedAmount: number | null = null;
  for (const span of spans) {
    if (span.hasCurrencyPrefix || span.value >= 10) {
      requestedAmount = Math.round(span.value);
      break;
    }
  }

  let employerQuery = "";
  const cleaned = normalizedText
    .replace(/^\s*(?:aaj|please|pls|zara|bhai|mujhe|mera)\s+/gi, "")
    .trim();

  const beforePrep = cleaned.match(
    /^([a-zA-Z][a-zA-Z0-9\s.'-]{1,40}?)\s+(?:ko|ka|ke|ki|se|for|to)\b/i,
  );
  if (beforePrep) {
    const cand = beforePrep[1].trim();
    if (!/^(?:bill|invoice|reminder|payment|bakaya|baaki)$/i.test(cand)) {
      employerQuery = toTitleCase(cand);
    }
  }

  if (!employerQuery) {
    const afterBillPrep = cleaned.match(
      /\b(?:bill|invoice|reminder|yaad\s*dila\w*)\s+(?:for|to|of)?\s*([a-zA-Z][a-zA-Z0-9\s.'-]{1,40}?)(?:\s+(?:ko|ka|ke)\b|$)/i,
    );
    if (afterBillPrep) {
      const cand = afterBillPrep[1]
        .replace(/\b(?:bhej\w*|send|bana\w*|hai|hain|karo|do)\b/gi, "")
        .trim();
      if (cand.length >= 2) {
        employerQuery = toTitleCase(cand);
      }
    }
  }

  if (!employerQuery) {
    missingFields.push("employerQuery");
    ambiguities.push("Client ka naam saaf nahi hua; kripya client select karein.");
  }

  return {
    draft: {
      employerQuery,
      requestedAmount,
      matchedEmployer: null,
      unbilledLogs: [],
      unbilledTotal: 0,
      amountMismatchNote: null,
    },
    missingFields,
    ambiguities,
  };
}

export function matchEmployerByQuery<T extends { name: string }>(
  employers: T[],
  query: string,
): T | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const stripHonorifics = (s: string) =>
    s
      .toLowerCase()
      .replace(/\b(ji|sir|bhai|seth)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const qNorm = stripHonorifics(q);
  const qTokens = qNorm.split(" ").filter((t) => t.length >= 2);

  let best: { item: T; score: number } | null = null;

  for (const emp of employers) {
    const nameLower = emp.name.toLowerCase();
    const nameNorm = stripHonorifics(nameLower);
    const nameTokens = nameNorm.split(" ").filter((t) => t.length >= 2);

    let score = 0;
    if (nameLower === q) score = 100;
    else if (nameNorm && nameNorm === qNorm) score = 95;
    else if (nameLower.startsWith(q)) score = 85;
    else if (nameLower.includes(q) || q.includes(nameLower)) score = 75;
    else if (qNorm && (nameNorm.includes(qNorm) || qNorm.includes(nameNorm))) score = 70;
    else if (qTokens.length > 0) {
      const overlap = qTokens.filter((qt) =>
        nameTokens.some((nt) => nt === qt || nt.startsWith(qt) || qt.startsWith(nt)),
      );
      if (overlap.length > 0) {
        score = 50 + overlap.length * 10;
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { item: emp, score };
    }
  }

  return best?.item ?? null;
}

export function parseVoiceText(
  transcript: string,
  todayIST: string = getTodayIST(),
): ParseVoiceResponse {
  const rawTranscript = transcript.trim();
  const scriptNormalized = normalizeDevanagariToHinglish(rawTranscript);

  if (rawTranscript.length < 3 || !SIGNAL_RE.test(scriptNormalized)) {
    return {
      unclear: true,
      message: UNCLEAR_VOICE_MESSAGE,
      intent: "work_log",
      source: "deterministic",
      rawTranscript,
      missingFields: [],
      ambiguities: [],
    };
  }

  const normalized = resolveMidSentenceCorrections(scriptNormalized);
  const intent = detectIntent(normalized);

  if (intent === "invoice_request") {
    const { draft, missingFields, ambiguities } = parseInvoiceRequestDraft(normalized);
    return {
      unclear: false,
      intent: "invoice_request",
      source: "deterministic",
      rawTranscript,
      missingFields,
      ambiguities,
      invoiceRequest: draft,
    };
  }

  const { workLog, missingFields, ambiguities } = parseWorkLogDraft(normalized, todayIST);
  return {
    unclear: false,
    intent: "work_log",
    source: "deterministic",
    rawTranscript,
    missingFields,
    ambiguities,
    workLog,
  };
}
