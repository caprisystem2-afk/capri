// Rule-based, READ-ONLY chatbot for Capri (trading & stock).
// No external AI API, no key, no cost. Answers come ONLY from the
// snapshot passed in (live figures computed from source records).
// It never invents numbers, products or parties, and it REFUSES any
// create / edit / delete / void request — no action is ever taken
// through the chatbot. Mirrors the proven Smart View pattern
// (tt-travel-finance/lib/chatbot.ts): pure answerQuestion(question,
// snapshot) -> {answer, refused}; Roman Urdu detection via hint
// words; mutation verbs refused FIRST; keyword-set intents; answers
// in the question's language.

import { formatRs } from "./money";

export interface ChatStockItem {
  name: string;
  code: string;
  unit: string;
  qty: number;
  /** qty x purchase rate, in paisa. */
  value: number;
  /** True when qty is at or below the product's low-stock level. */
  low: boolean;
  /** Purchase rate in paisa. */
  purchaseRate: number;
  /** Sale rate in paisa. */
  saleRate: number;
}

export interface ChatPartyBalance {
  name: string;
  /** opening + bills - payments; negative means advance paid. */
  balance: number;
  totalBills: number;
  paymentsReceived: number;
}

export interface ChatBill {
  invoiceNo: string;
  /** YYYY-MM-DD */
  date: string;
  partyName: string;
  /** Bill total in paisa. */
  total: number;
}

export interface ChatExpenseByCategory {
  category: string;
  total: number;
}

export interface ChatProfitLoss {
  sales: number;
  cogs: number;
  gross: number;
  expenses: number;
  net: number;
  paymentsReceived: number;
}

/** Plain data only — no DB calls inside this file. Built per request
 *  by app/api/chat/route.ts from lib/db + lib/calc. */
export interface ChatSnapshot {
  /** Today's date, YYYY-MM-DD. */
  today: string;
  businessName: string;
  stockItems: ChatStockItem[];
  totalStockValue: number;
  totalStockQty: number;
  lowStock: ChatStockItem[];
  outOfStock: ChatStockItem[];
  parties: ChatPartyBalance[];
  /** Sum of positive party balances (what parties owe us). */
  totalPending: number;
  /** Sum of advance payments (absolute value of negative balances). */
  totalAdvance: number;
  /** Parties who owe us, highest balance first (top 5). */
  topDebtors: ChatPartyBalance[];
  salesToday: number;
  salesTodayCount: number;
  salesTotal: number;
  salesTotalCount: number;
  recentBills: ChatBill[];
  biggestBill: ChatBill | null;
  paymentsToday: number;
  paymentsTotal: number;
  expensesToday: number;
  expensesTotal: number;
  expensesByCategory: ChatExpenseByCategory[];
  profitToday: ChatProfitLoss;
  profitMonth: ChatProfitLoss;
  profitAllTime: ChatProfitLoss;
}

export interface ChatAnswer {
  answer: string;
  refused: boolean;
}

// Word-boundary hints: matched as whole words, so English words that
// merely contain them ("time" has no "me" token, "daily" has no "ali"
// token) never trigger a Roman Urdu reply.
const ROMAN_URDU_HINTS = new Set([
  "kitni", "kitne", "kitna", "hai", "hain", "aaj", "batao", "bata",
  "kya", "mera", "mere", "meri", "mujhe", "chahiye", "baki", "baqi",
  "kharcha", "kharchay", "munafa", "faida", "wasool", "udhaar", "ka",
  "ki", "ke", "kis", "kab", "kahan", "bacha", "bachi", "bache",
  "khatam", "mahina", "maheena", "mahine", "maheene", "zyada", "kam",
  "sab", "aur", "yeh", "ye", "woh", "mein", "par", "se", "bataein",
  "batayen", "dikhao", "lena", "dena", "liye", "diye", "hua", "hui",
  "hue", "aayi", "aaye", "mili", "mile", "kon", "kaun", "kaisa",
  "kaise", "madad", "karo", "dein", "zara", "hamara", "hamari",
]);

const GREETING_TOKENS = new Set([
  "hello", "hi", "salam", "salaam", "assalam", "alaikum", "aoa", "wa",
  "o", "adaab", "adab", "good", "morning", "afternoon", "evening",
]);

/** Verbs that are a mutation on their own, whatever follows them. */
const MUTATION_STRONG = new Set([
  "delete", "remove", "void", "cancel", "refund", "hatao", "mitao",
  "banao", "banado", "daalo", "likho", "badlo",
]);

/** Verbs that are a mutation only with a business noun after them
 *  ("add a new product", "record a payment"). "update"/"change" are
 *  kept separate below: "update the stock" is a read question about
 *  current stock, "update this payment" is a mutation. */
const MUTATION_VERBS = new Set([
  "create", "add", "insert", "edit", "correct", "record", "enter",
  "make", "issue", "new", "naya", "nayi", "nayee", "nayaa",
]);
const MUTATION_UPDATE_VERBS = new Set(["update", "change"]);
const MUTATION_NOUNS = new Set([
  "payment", "record", "expense", "customer", "party", "product",
  "stock", "bill", "invoice", "sale", "item", "entry", "kharcha",
  "udhaar", "data", "order", "khata",
]);
const MUTATION_STRONG_NOUNS = new Set([
  "payment", "record", "expense", "customer", "party", "product",
  "bill", "invoice", "entry", "kharcha",
]);

/** Generic business suffixes — never the distinctive part of a name. */
const NAME_STOPWORDS = new Set([
  "general", "trading", "traders", "store", "company", "brothers",
  "brother", "sons", "son", "shop", "centre", "center", "mart",
  "enterprises", "enterprise", "and", "the", "co", "ltd", "limited",
  // Generic nouns, not names: without these, "Item Z" would match
  // every "Item *" product through the shared token "item".
  "item", "items", "product", "products",
]);

/** Everything that is NOT a name, for pulling a named product/party
 *  out of a question that matched nothing ("XYZ ka balance kitna
 *  hai?" -> candidate "xyz"). */
const ENTITY_STOPWORDS = new Set([
  "total", "all", "time", "aaj", "kal", "today", "yesterday", "month",
  "mahina", "maheena", "mahine", "maheene", "saal", "year", "week",
  "hafta", "per", "day", "date", "kitna", "kitni", "kitne", "hai",
  "hain", "kya", "ka", "ki", "ke", "ko", "se", "ne", "mein", "me",
  "par", "aur", "ye", "yeh", "woh", "wo", "us", "uska", "uski",
  "unka", "unki", "mera", "mere", "meri", "mujhe", "batao", "bata",
  "bataein", "batayen", "dikhao", "show", "list", "tell", "please",
  "zara", "check", "karo", "kar", "do", "dein", "stock", "value",
  "balance", "pending", "udhaar", "baqi", "baki", "sale", "sales",
  "profit", "loss", "munafa", "faida", "nuqsan", "payment", "payments",
  "received", "receive", "wasool", "expense", "expenses", "kharcha",
  "kharchay", "bill", "bills", "invoice", "biggest", "bara", "bari",
  "bada", "recent", "aakhri", "pichli", "pichla", "last", "low", "out",
  "left", "bacha", "bachi", "bache", "khatam", "available", "qty",
  "quantity", "rate", "price", "how", "much", "many", "what", "is",
  "the", "of", "for", "who", "sab", "zyada", "kam", "top", "debtors",
  "debtor", "owe", "owes", "most", "advance", "diya", "diye", "dia",
  "lena", "dena", "liye", "hua", "hui", "hue", "aayi", "aaye", "mili",
  "mile", "kis", "kaun", "kon", "kaunsa", "kaunsi", "kaunse", "konsa",
  "konsi", "konse", "kaisa", "kaise", "kab", "kahan",
  "which", "products", "product", "items", "item", "parties", "party",
  "customers", "customer", "record", "records", "data", "business",
  "kul", "sara", "sari", "in", "on", "at", "to", "from", "by", "our",
  "hamara", "hamari", "aap", "aapka", "ab", "bhi", "hi", "tou", "ya",
  "phir", "fir", "tha", "thi", "ho", "gaya", "gayi", "gaye", "hoga",
  "hogi", "karein", "karain", "lein", "chahiye", "madad", "help",
  "sakte", "sakta", "sakti", "hoon", "hun", "general", "trading",
  "traders", "store", "company", "brothers", "sons", "shop", "mart",
  "enterprises", "enterprise", "centre", "center", "co", "ltd",
  "limited", "khata", "hisab", "hisaab", "detail", "details",
]);

function tokens(text: string): string[] {
  return text.split(/[^a-z0-9]+/).filter(Boolean);
}

/** Whole-word match for single words, substring match for phrases. */
function has(q: string, qTokens: Set<string>, words: string[]): boolean {
  return words.some((w) =>
    w.includes(" ") ? q.includes(w) : qTokens.has(w),
  );
}

function isRomanUrdu(qTokens: string[]): boolean {
  return qTokens.some((t) => ROMAN_URDU_HINTS.has(t));
}

function formatQty(qty: number): string {
  if (Number.isInteger(qty)) return String(qty);
  return qty.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function isMutationRequest(q: string, qTokens: string[]): boolean {
  if (q.includes("khatam karo") || q.includes("khatam kar do")) return true;
  if (qTokens.some((t) => MUTATION_STRONG.has(t))) return true;
  const hasVerb = qTokens.some((t) => MUTATION_VERBS.has(t));
  const hasUpdateVerb = qTokens.some((t) => MUTATION_UPDATE_VERBS.has(t));
  const hasNoun = qTokens.some((t) => MUTATION_NOUNS.has(t));
  const hasStrongNoun = qTokens.some((t) => MUTATION_STRONG_NOUNS.has(t));
  return (hasVerb && hasNoun) || (hasUpdateVerb && hasStrongNoun);
}

interface NameLike {
  name: string;
  code?: string;
}

function includesName(q: string, nameLower: string): boolean {
  const escaped = nameLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`).test(q);
}

/** Match by name (case-insensitive): full name or product code first —
 *  "Item A" must match only Item A, not every "Item *". Only when no
 *  full name or code matches do we fall back to any distinctive token
 *  of the name ("Ali" matches "Ali Traders"). */
function findNameMatches<T extends NameLike>(
  q: string,
  qTokens: Set<string>,
  items: T[],
): T[] {
  const exact = items.filter((item) => {
    const nameLower = item.name.toLowerCase();
    if (nameLower.length >= 3 && includesName(q, nameLower)) return true;
    return Boolean(
      item.code && item.code.trim() && includesName(q, item.code.toLowerCase()),
    );
  });
  if (exact.length > 0) return exact;
  return items.filter((item) => {
    const nameTokens = item.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !NAME_STOPWORDS.has(t));
    return nameTokens.some((t) => qTokens.has(t));
  });
}

/** Generic nouns that can precede a single-letter name fragment, e.g.
 *  "Item Z" or "Product X": the letter is the name, but a bare
 *  length filter would drop it. A generic question never has a
 *  letter right after one of these nouns. */
const GENERIC_NOUNS = new Set([
  "item", "items", "product", "products",
  "party", "parties", "customer", "customers",
]);

function extractCandidate(qTokens: string[]): string {
  return qTokens
    .filter((t, i) => {
      if (t.length >= 2) return !ENTITY_STOPWORDS.has(t) && !/^\d+$/.test(t);
      return i > 0 && GENERIC_NOUNS.has(qTokens[i - 1]);
    })
    .join(" ");
}

function capList(names: string[], limit: number): string {
  if (names.length <= limit) return names.join(", ");
  return `${names.slice(0, limit).join(", ")} aur ${names.length - limit} aur`;
}

function productAnswer(
  item: ChatStockItem,
  urdu: boolean,
  mismatchNote: string,
): string {
  const code = item.code ? ` (${item.code})` : "";
  const base = urdu
    ? `${item.name}${code}: stock ${formatQty(item.qty)} ${item.unit} bacha hai. Stock value ${formatRs(item.value)} hai (purchase rate ${formatRs(item.purchaseRate)}, sale rate ${formatRs(item.saleRate)}).`
    : `${item.name}${code}: ${formatQty(item.qty)} ${item.unit} left in stock. Stock value ${formatRs(item.value)} (purchase rate ${formatRs(item.purchaseRate)}, sale rate ${formatRs(item.saleRate)}).`;
  const status =
    item.qty <= 0
      ? urdu
        ? " Ye product khatam ho gaya hai (out of stock)."
        : " This product is out of stock."
      : item.low
        ? urdu
          ? " Ye low stock par hai."
          : " This is low on stock."
        : "";
  return base + status + mismatchNote;
}

function partyAnswer(
  party: ChatPartyBalance,
  urdu: boolean,
  mismatchNote: string,
): string {
  const totals = urdu
    ? ` Total bills ${formatRs(party.totalBills)}, received ${formatRs(party.paymentsReceived)}.`
    : ` Total bills ${formatRs(party.totalBills)}, received ${formatRs(party.paymentsReceived)}.`;
  if (party.balance > 0) {
    return urdu
      ? `${party.name} ka balance ${formatRs(party.balance)} hai (aapko unse lena hai).${totals}${mismatchNote}`
      : `${party.name}'s balance is ${formatRs(party.balance)} (they owe us).${totals}${mismatchNote}`;
  }
  if (party.balance < 0) {
    return urdu
      ? `${party.name} ne ${formatRs(Math.abs(party.balance))} advance diye hain.${totals}${mismatchNote}`
      : `${party.name} has paid ${formatRs(Math.abs(party.balance))} in advance.${totals}${mismatchNote}`;
  }
  return urdu
    ? `${party.name} ka balance clear hai (Rs. 0).${totals}${mismatchNote}`
    : `${party.name}'s balance is clear (Rs. 0).${totals}${mismatchNote}`;
}

function ambiguousAnswer(
  names: string[],
  kindUrdu: string,
  kindEnglish: string,
  urdu: boolean,
): string {
  const list = capList(names, 8);
  return urdu
    ? `Is naam se ${names.length} ${kindUrdu} mile hain: ${list}. Kaun sa wala? Poora naam likhein.`
    : `I found ${names.length} ${kindEnglish} matching that name: ${list}. Which one? Please use the full name.`;
}

function profitBlock(label: string, pl: ChatProfitLoss, urdu: boolean): string {
  const word =
    pl.net >= 0
      ? urdu
        ? "munafa"
        : "profit"
      : urdu
        ? "nuqsan"
        : "loss";
  return urdu
    ? `${label} ka net ${word} ${formatRs(Math.abs(pl.net))} hai (sale ${formatRs(pl.sales)} − laagat ${formatRs(pl.cogs)} − kharcha ${formatRs(pl.expenses)}).`
    : `${label} net ${word} is ${formatRs(Math.abs(pl.net))} (sales ${formatRs(pl.sales)} − COGS ${formatRs(pl.cogs)} − expenses ${formatRs(pl.expenses)}).`;
}

function fallbackAnswer(urdu: boolean): string {
  return urdu
    ? "Main sirf recorded figures bata sakta hoon — masalan:\n• 'Total stock value kitni hai?'\n• 'Kaun se products low stock par hain?'\n• 'Ali Traders ka balance kitna hai?'\n• 'Aaj ki sale kitni hai?'\n• 'Aaj ka profit kitna hai?'\n• 'Total pending kitna hai?'"
    : "I can only answer from recorded figures — for example:\n• 'What is the total stock value?'\n• 'Which products are low on stock?'\n• 'What is Ali Traders' balance?'\n• 'How much were today's sales?'\n• 'How much profit did we make today?'\n• 'What is the total pending amount?'";
}

export function answerQuestion(
  question: string,
  snap: ChatSnapshot,
): ChatAnswer {
  const raw = question.toLowerCase().trim();
  const rawTokens = tokens(raw);
  const urdu = isRomanUrdu(rawTokens);

  if (!raw) {
    return {
      refused: false,
      answer: urdu
        ? "Sawaal likhein — main stock, pending, sale, kharcha ya profit bata sakta hoon."
        : "Type a question — I can tell you about stock, pending payments, sales, expenses or profit.",
    };
  }

  // --- Refusal: any mutation request. Checked FIRST. No action is
  // ever taken through the chatbot. ---
  if (isMutationRequest(raw, rawTokens)) {
    return {
      refused: true,
      answer: urdu
        ? "Main ye nahi kar sakta. Main sirf parh sakta hoon — record banana, badalna ya delete karna mere kaam mein nahi hai. Product, payment ya expense ke liye uska apna page use karein."
        : "I can't do that. I'm read-only — I cannot create, edit or delete any record. Please use the relevant page to add or change a product, payment or expense.",
    };
  }

  // --- Greeting: strip leading greeting words and keep going, so
  // "Hello, total stock value kitni hai?" still gets its answer. ---
  let q = raw;
  let qTokens = rawTokens;
  if (qTokens.length > 0 && GREETING_TOKENS.has(qTokens[0])) {
    let i = 0;
    while (i < qTokens.length && GREETING_TOKENS.has(qTokens[i])) i++;
    if (i >= qTokens.length) {
      return {
        refused: false,
        answer: urdu
          ? "Wa Alaikum Assalam. Main aapke business records se sawaal ke jawab deta hoon — stock, pending, sale ya profit pooch sakte hain."
          : "Hello. I answer questions from your business records — ask me about stock, pending payments, sales or profit.",
      };
    }
    qTokens = qTokens.slice(i);
    q = qTokens.join(" ");
  }
  const qSet = new Set(qTokens);

  // --- Low / out-of-stock lists. Checked before named entities:
  // "Which products are low on stock?" is a list question even when
  // a product name token ("item") appears in it. ---
  const wantsLow =
    has(q, qSet, ["low", "kam"]) && has(q, qSet, ["stock"]);
  const wantsOut =
    has(q, qSet, ["out of stock"]) ||
    (has(q, qSet, ["khatam"]) && has(q, qSet, ["stock", "product", "products"])) ||
    (has(q, qSet, ["zero"]) && has(q, qSet, ["stock"]));
  if (wantsOut) {
    if (snap.outOfStock.length === 0) {
      return {
        refused: false,
        answer: urdu
          ? "Koi product out of stock nahi hai."
          : "No product is out of stock.",
      };
    }
    const list = capList(
      snap.outOfStock.map((p) => `${p.name} (0 ${p.unit})`),
      8,
    );
    return {
      refused: false,
      answer: urdu
        ? `Out of stock products (${snap.outOfStock.length}): ${list}.`
        : `Out of stock products (${snap.outOfStock.length}): ${list}.`,
    };
  }
  if (wantsLow) {
    if (snap.lowStock.length === 0) {
      return {
        refused: false,
        answer: urdu
          ? "Koi product low stock par nahi hai."
          : "No product is low on stock.",
      };
    }
    const list = capList(
      snap.lowStock.map((p) => `${p.name} — ${formatQty(p.qty)} ${p.unit}`),
      8,
    );
    return {
      refused: false,
      answer: urdu
        ? `Low stock par ${snap.lowStock.length} products hain: ${list}.`
        : `${snap.lowStock.length} products are low on stock: ${list}.`,
    };
  }

  // --- Today's figures. Checked before named entities, so "How much
  // did we receive today?" answers today's receipts even if a party
  // happens to share a word with the question. A named question with
  // "aaj" but no sales/payment/expense/profit word ("Aaj Ali Traders
  // ka balance kitna hai?") falls through to the entity branch. ---
  const isToday = has(q, qSet, ["today", "aaj"]);
  if (isToday && has(q, qSet, ["sale", "sales", "bill", "bills"])) {
    return {
      refused: false,
      answer: urdu
        ? `Aaj (${snap.today}) ki sale ${formatRs(snap.salesToday)} hai (${snap.salesTodayCount} bill${snap.salesTodayCount === 1 ? "" : "s"}).`
        : `Today's (${snap.today}) sales are ${formatRs(snap.salesToday)} (${snap.salesTodayCount} bill${snap.salesTodayCount === 1 ? "" : "s"}).`,
    };
  }
  if (
    isToday &&
    has(q, qSet, ["receive", "received", "wasool", "mili", "mile", "aayi", "aaye", "payment"])
  ) {
    return {
      refused: false,
      answer: urdu
        ? `Aaj (${snap.today}) total ${formatRs(snap.paymentsToday)} payment receive hui hai.`
        : `Today (${snap.today}) total payments received are ${formatRs(snap.paymentsToday)}.`,
    };
  }
  if (isToday && has(q, qSet, ["expense", "expenses", "kharcha", "kharchay"])) {
    return {
      refused: false,
      answer: urdu
        ? `Aaj ka kharcha ${formatRs(snap.expensesToday)} hai. Total expenses ${formatRs(snap.expensesTotal)} hain.`
        : `Today's expenses are ${formatRs(snap.expensesToday)}. Total expenses are ${formatRs(snap.expensesTotal)}.`,
    };
  }
  if (isToday && has(q, qSet, ["profit", "munafa", "faida", "loss", "nuqsan"])) {
    return {
      refused: false,
      answer: profitBlock(`Aaj (${snap.today})`, snap.profitToday, urdu),
    };
  }

  // --- Named product / party. Exactly one match -> answer for it;
  // several -> list the names and ask which one; a named question
  // with no match -> say so clearly, never invent one. ---
  const productMatches = findNameMatches(q, qSet, snap.stockItems);
  const partyMatches = findNameMatches(q, qSet, snap.parties);
  const productContext = has(q, qSet, [
    "stock", "qty", "quantity", "left", "bacha", "bachi", "bache",
    "value", "rate", "price", "khatam", "available",
  ]);
  const partyContext = has(q, qSet, [
    "balance", "pending", "udhaar", "baqi", "baki", "bill", "payment",
    "paid", "owe", "debt", "dena", "lena", "liye", "diye", "khata",
  ]);

  if (productMatches.length > 0 || partyMatches.length > 0) {
    const mismatchProductNote = urdu
      ? " Note: products ka balance nahi hota — ye stock ki maloomat hai."
      : " Note: products don't have a balance — this is stock information.";
    const mismatchPartyNote = urdu
      ? " Note: parties ka stock nahi hota — ye unka balance hai."
      : " Note: parties don't hold stock — this is their balance.";
    // Both kinds matched: let the context words decide, else ask.
    if (productMatches.length > 0 && partyMatches.length > 0) {
      if (productContext && !partyContext) {
        if (productMatches.length === 1) {
          return { refused: false, answer: productAnswer(productMatches[0], urdu, "") };
        }
        return {
          refused: false,
          answer: ambiguousAnswer(
            productMatches.map((p) => p.name), "products", "products", urdu,
          ),
        };
      }
      if (partyContext && !productContext) {
        if (partyMatches.length === 1) {
          return { refused: false, answer: partyAnswer(partyMatches[0], urdu, "") };
        }
        return {
          refused: false,
          answer: ambiguousAnswer(
            partyMatches.map((p) => p.name), "parties", "parties", urdu,
          ),
        };
      }
      return {
        refused: false,
        answer: urdu
          ? `Is naam se product bhi mila hai (${capList(productMatches.map((p) => p.name), 5)}) aur party bhi (${capList(partyMatches.map((p) => p.name), 5)}). Aap ko kis ke baare mein poochna hai — product ka stock ya party ka balance?`
          : `That name matches both a product (${capList(productMatches.map((p) => p.name), 5)}) and a party (${capList(partyMatches.map((p) => p.name), 5)}). Which one do you mean — the product's stock or the party's balance?`,
      };
    }
    if (productMatches.length > 0) {
      if (productMatches.length > 1) {
        return {
          refused: false,
          answer: ambiguousAnswer(
            productMatches.map((p) => p.name), "products", "products", urdu,
          ),
        };
      }
      return {
        refused: false,
        answer: productAnswer(
          productMatches[0],
          urdu,
          partyContext && !productContext ? mismatchProductNote : "",
        ),
      };
    }
    // Only party matches.
    if (partyMatches.length > 1) {
      return {
        refused: false,
        answer: ambiguousAnswer(
          partyMatches.map((p) => p.name), "parties", "parties", urdu,
        ),
      };
    }
    return {
      refused: false,
      answer: partyAnswer(
        partyMatches[0],
        urdu,
        productContext && !partyContext ? mismatchPartyNote : "",
      ),
    };
  }

  // Named question, no match: say clearly that no such
  // product/party exists. Generic questions have an empty candidate
  // (every word is an intent word), so they fall through safely.
  if (productContext || partyContext) {
    const candidate = extractCandidate(qTokens);
    if (candidate) {
      if (partyContext && !productContext) {
        return {
          refused: false,
          answer: urdu
            ? `Koi party '${candidate}' naam se nahi hai. Naam check karke dobara poochein.`
            : `There is no party named '${candidate}'. Please check the name and ask again.`,
        };
      }
      if (productContext && !partyContext) {
        return {
          refused: false,
          answer: urdu
            ? `Koi product '${candidate}' naam se nahi hai. Naam check karke dobara poochein.`
            : `There is no product named '${candidate}'. Please check the name and ask again.`,
        };
      }
      return {
        refused: false,
        answer: urdu
          ? `Koi product ya party '${candidate}' naam se nahi hai. Naam check karke dobara poochein.`
          : `There is no product or party named '${candidate}'. Please check the name and ask again.`,
      };
    }
  }

  // --- Total stock value ---
  if (
    has(q, qSet, ["stock"]) &&
    has(q, qSet, ["value", "total", "kul", "worth"])
  ) {
    return {
      refused: false,
      answer: urdu
        ? `Total stock value ${formatRs(snap.totalStockValue)} hai — ${snap.stockItems.length} products, kul quantity ${formatQty(snap.totalStockQty)}.`
        : `Total stock value is ${formatRs(snap.totalStockValue)} across ${snap.stockItems.length} products (total quantity ${formatQty(snap.totalStockQty)}).`,
    };
  }

  // --- Stock summary (no specific product named) ---
  if (has(q, qSet, ["stock"])) {
    const lowNote =
      snap.lowStock.length > 0
        ? urdu
          ? ` ${snap.lowStock.length} products low stock par hain.`
          : ` ${snap.lowStock.length} products are low on stock.`
        : "";
    const outNote =
      snap.outOfStock.length > 0
        ? urdu
          ? ` ${snap.outOfStock.length} products out of stock hain.`
          : ` ${snap.outOfStock.length} products are out of stock.`
        : "";
    return {
      refused: false,
      answer: urdu
        ? `Kul stock ${formatQty(snap.totalStockQty)} units hai (${snap.stockItems.length} products), value ${formatRs(snap.totalStockValue)}.${lowNote}${outNote}`
        : `Total stock is ${formatQty(snap.totalStockQty)} units (${snap.stockItems.length} products), worth ${formatRs(snap.totalStockValue)}.${lowNote}${outNote}`,
    };
  }

  // --- Top debtors ---
  if (
    has(q, qSet, ["zyada", "most", "top", "sab se", "sabse"]) &&
    has(q, qSet, ["pending", "udhaar", "baqi", "baki", "balance", "owe", "debt", "lena"])
  ) {
    if (snap.topDebtors.length === 0) {
      return {
        refused: false,
        answer: urdu
          ? "Kisi party ka balance baqi nahi hai — total pending Rs. 0 hai."
          : "No party owes anything — total pending is Rs. 0.",
      };
    }
    const list = capList(
      snap.topDebtors.map((p) => `${p.name} — ${formatRs(p.balance)}`),
      5,
    );
    return {
      refused: false,
      answer: urdu
        ? `Sab se zyada udhaar: ${list}.`
        : `The biggest debtors are: ${list}.`,
    };
  }

  // --- Advance-paid parties ---
  if (has(q, qSet, ["advance"])) {
    const advanceParties = snap.parties.filter((p) => p.balance < 0);
    if (advanceParties.length === 0) {
      return {
        refused: false,
        answer: urdu
          ? "Kisi party ne advance nahi diya hai."
          : "No party has paid in advance.",
      };
    }
    const list = capList(
      advanceParties.map((p) => `${p.name} — ${formatRs(Math.abs(p.balance))}`),
      8,
    );
    return {
      refused: false,
      answer: urdu
        ? `Advance dene wali parties (${advanceParties.length}), kul ${formatRs(snap.totalAdvance)}: ${list}.`
        : `Parties that paid in advance (${advanceParties.length}), ${formatRs(snap.totalAdvance)} in total: ${list}.`,
    };
  }

  // --- Total pending ---
  if (
    has(q, qSet, [
      "pending", "baqi", "baki", "remaining", "outstanding", "udhaar",
      "due", "lena hai", "lene hain",
    ])
  ) {
    const top =
      snap.topDebtors.length > 0
        ? urdu
          ? ` Sab se zyada: ${capList(snap.topDebtors.slice(0, 3).map((p) => `${p.name} — ${formatRs(p.balance)}`), 3)}.`
          : ` Biggest debtors: ${capList(snap.topDebtors.slice(0, 3).map((p) => `${p.name} — ${formatRs(p.balance)}`), 3)}.`
        : "";
    return {
      refused: false,
      answer: urdu
        ? `Total pending ${formatRs(snap.totalPending)} hai (parties se lena hai).${top}`
        : `Total pending payments are ${formatRs(snap.totalPending)} (owed by parties).${top}`,
    };
  }

  // --- Total / all-time sales ---
  if (has(q, qSet, ["sale", "sales", "bill", "bills"])) {
    // Biggest bill.
    if (has(q, qSet, ["biggest", "bara", "bari", "bada", "sab se", "sabse"])) {
      if (!snap.biggestBill) {
        return {
          refused: false,
          answer: urdu ? "Abhi tak koi bill nahi bana." : "No bills have been made yet.",
        };
      }
      const b = snap.biggestBill;
      return {
        refused: false,
        answer: urdu
          ? `Sab se bara bill ${b.invoiceNo} hai — ${b.partyName}, ${formatRs(b.total)} (${b.date}).`
          : `The biggest bill is ${b.invoiceNo} — ${b.partyName}, ${formatRs(b.total)} (${b.date}).`,
      };
    }
    // Recent bills.
    if (has(q, qSet, ["recent", "aakhri", "pichli", "pichla", "last", "latest"])) {
      if (snap.recentBills.length === 0) {
        return {
          refused: false,
          answer: urdu ? "Abhi tak koi bill nahi bana." : "No bills have been made yet.",
        };
      }
      const list = snap.recentBills
        .map((b) => `${b.invoiceNo} — ${b.partyName} — ${formatRs(b.total)} (${b.date})`)
        .join("\n");
      return {
        refused: false,
        answer: urdu ? `Aakhri bills:\n${list}` : `Recent bills:\n${list}`,
      };
    }
    return {
      refused: false,
      answer: urdu
        ? `Total sale ${formatRs(snap.salesTotal)} hai (${snap.salesTotalCount} bill${snap.salesTotalCount === 1 ? "" : "s"}). Aaj ki sale ${formatRs(snap.salesToday)} hai.`
        : `Total sales are ${formatRs(snap.salesTotal)} (${snap.salesTotalCount} bill${snap.salesTotalCount === 1 ? "" : "s"}). Today's sales are ${formatRs(snap.salesToday)}.`,
    };
  }

  // --- Payments received (total) ---
  if (has(q, qSet, ["receive", "received", "wasool", "payment", "payments"])) {
    return {
      refused: false,
      answer: urdu
        ? `Total received payment ${formatRs(snap.paymentsTotal)} hai. Aaj ${formatRs(snap.paymentsToday)} receive hue hain.`
        : `Total payments received are ${formatRs(snap.paymentsTotal)}. Today ${formatRs(snap.paymentsToday)} were received.`,
    };
  }

  // --- Profit / loss (month, all-time, or all three) ---
  if (has(q, qSet, ["profit", "munafa", "faida", "loss", "nuqsan"])) {
    const isMonth = has(q, qSet, ["month", "mahina", "maheena", "mahine", "maheene"]);
    if (isMonth) {
      return {
        refused: false,
        answer: profitBlock(urdu ? "Is month" : "This month", snap.profitMonth, urdu),
      };
    }
    if (has(q, qSet, ["total", "kul", "all", "overall"])) {
      return {
        refused: false,
        answer: profitBlock(urdu ? "Kul (all time)" : "All time", snap.profitAllTime, urdu),
      };
    }
    return {
      refused: false,
      answer: [
        profitBlock(`Aaj (${snap.today})`, snap.profitToday, urdu),
        profitBlock(urdu ? "Is month" : "This month", snap.profitMonth, urdu),
        profitBlock(urdu ? "Kul (all time)" : "All time", snap.profitAllTime, urdu),
      ].join("\n"),
    };
  }

  // --- Expenses ---
  if (has(q, qSet, ["expense", "expenses", "kharcha", "kharchay"])) {
    // A named category ("Rent par kitna kharcha hua?").
    const categoryMatches = findNameMatches(
      q,
      qSet,
      snap.expensesByCategory.map((c) => ({ name: c.category, total: c.total })),
    );
    if (categoryMatches.length === 1) {
      return {
        refused: false,
        answer: urdu
          ? `${categoryMatches[0].name} par total kharcha ${formatRs(categoryMatches[0].total)} hai.`
          : `Total expenses on ${categoryMatches[0].name} are ${formatRs(categoryMatches[0].total)}.`,
      };
    }
    if (has(q, qSet, ["month", "mahina", "maheena", "mahine", "maheene"])) {
      return {
        refused: false,
        answer: urdu
          ? `Is month ka kharcha ${formatRs(snap.profitMonth.expenses)} hai.`
          : `This month's expenses are ${formatRs(snap.profitMonth.expenses)}.`,
      };
    }
    const topCategory =
      snap.expensesByCategory.length > 0
        ? urdu
          ? ` Sab se zyada kharcha ${snap.expensesByCategory[0].category} par hai (${formatRs(snap.expensesByCategory[0].total)}).`
          : ` The biggest expense category is ${snap.expensesByCategory[0].category} (${formatRs(snap.expensesByCategory[0].total)}).`
        : "";
    return {
      refused: false,
      answer: urdu
        ? `Total expenses ${formatRs(snap.expensesTotal)} hain. Aaj ka kharcha ${formatRs(snap.expensesToday)} hai.${topCategory}`
        : `Total expenses are ${formatRs(snap.expensesTotal)}. Today's expenses are ${formatRs(snap.expensesToday)}.${topCategory}`,
    };
  }

  // --- Help / what can you do ---
  if (
    has(q, qSet, ["help", "madad", "what can you", "kya kar sakte", "kya pooch"])
  ) {
    return { refused: false, answer: fallbackAnswer(urdu) };
  }

  // --- Fallback: state clearly what is supported. Never invent a figure. ---
  return { refused: false, answer: fallbackAnswer(urdu) };
}
