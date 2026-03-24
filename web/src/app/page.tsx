"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { geocodePlace } from "@/lib/travelGeocode";
import { getCountryRegionRank, regionLabel } from "@/lib/travelRegions";
import {
  TRAVEL_TRIPS_STORAGE_KEY,
  type TravelTrip,
  type TravelVisitedPlace,
} from "@/lib/travelTypes";

type NavKey =
  | "cover"
  | "todo"
  | "health"
  | "diary"
  | "finance"
  | "guanlan"
  | "travel"
  | "dining";

type TodoItem = {
  id: string;
  text: string;
  done: boolean;
  createdAt: string; // ISO
};

type TodoByDate = Record<string, TodoItem[]>; // key: YYYY-MM-DD

type HealthRecord = {
  weightKg: number | null;
  sleepHours: number | null;
  exerciseMinutes: number | null;
};

type HealthByDate = Record<string, HealthRecord>; // key: YYYY-MM-DD

type FinanceType = "income" | "expense";
type CurrencyCode = "CNY" | "USD" | "EUR" | "JPY" | "GBP" | "HKD";
type FinanceItem = {
  id: string;
  dateISO: string; // YYYY-MM-DD
  type: FinanceType;
  amount: number;
  currency: CurrencyCode;
  exchangeRateToCNY: number;
  amountCNY: number;
  source: string;
  accountId: string;
  bookId: string;
  note: string;
  createdAt: string; // ISO
};
type FinanceAccount = {
  id: string;
  name: string;
  initialBalance: number;
  createdAt: string;
};
type FinanceBook = {
  id: string;
  name: string;
  createdAt: string;
};
type DiningPlace = {
  id: string;
  dateISO: string;
  city: string;
  shopName: string;
  address: string;
  ateWhat: string;
  location?: {
    lat: number;
    lng: number;
  };
  createdAt: string;
};

const LS_KEYS = {
  // todo storage upgraded: per-day lists
  todoByDate: "mlm.todoByDate.v1",
  todoLegacy: "mlm.todo.v1",
  // health storage upgraded: per-day records
  healthByDate: "mlm.healthByDate.v1",
  healthLegacy: "mlm.health.v1",
  diary: "mlm.diary.v1",
  finance: "mlm.finance.v1",
  financeAccounts: "mlm.financeAccounts.v1",
  financeBooks: "mlm.financeBooks.v1",
  guanlan: "mlm.guanlan.v1",
  travelTrips: TRAVEL_TRIPS_STORAGE_KEY,
  travelVisited: "mlm.travelVisited.v1",
  diningPlaces: "mlm.diningPlaces.v1",
} as const;

const CURRENCY_OPTIONS: Array<{ code: CurrencyCode; label: string }> = [
  { code: "CNY", label: "人民币 CNY" },
  { code: "USD", label: "美元 USD" },
  { code: "EUR", label: "欧元 EUR" },
  { code: "JPY", label: "日元 JPY" },
  { code: "GBP", label: "英镑 GBP" },
  { code: "HKD", label: "港币 HKD" },
];

 

type GuanlanCategory = "book" | "film" | "theatre";
type GuanlanRating = 1 | 2 | 3 | 4 | 5;

type GuanlanBase = {
  id: string;
  category: GuanlanCategory;
  rating: GuanlanRating;
  notes: string;
  consumedDate?: string; // YYYY-MM-DD (read/watch date)
  createdAt: string; // ISO
};

type GuanlanBook = GuanlanBase & {
  category: "book";
  title: string;
  publisher: string;
  publishDate: string; // YYYY-MM-DD
  isbn: string;
};

type GuanlanFilm = GuanlanBase & {
  category: "film";
  title: string;
  directorOrProducer: string;
  releaseDate: string; // YYYY-MM-DD
};

type GuanlanTheatre = GuanlanBase & {
  category: "theatre";
  title: string;
  troupeOrLead: string;
  showDateTime: string; // YYYY-MM-DD (prototype: date)
  venue: string;
};

type GuanlanEntry = GuanlanBook | GuanlanFilm | GuanlanTheatre;

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function lastYearSameDayISO(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function safeParseJSON<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function uid(prefix: string): string {
  // short, readable id; good enough for local-only
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const CN_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"] as const;

function cnYear(year: number): string {
  return String(year)
    .split("")
    .map((c) => CN_DIGITS[Number(c)] ?? c)
    .join("");
}

function cn1to31(n: number): string {
  if (n <= 9) return CN_DIGITS[n];
  if (n === 10) return "十";
  if (n < 20) return `十${CN_DIGITS[n % 10]}`;
  if (n === 20) return "二十";
  if (n < 30) return `二十${CN_DIGITS[n % 10]}`;
  if (n === 30) return "三十";
  return `三十${CN_DIGITS[n % 10]}`;
}

function formatISOToCN(iso: string): string {
  const [y, m, d] = iso.split("-").map((x) => Number(x));
  if (!y || !m || !d) return iso;
  return `${cnYear(y)}年${cn1to31(m)}月${cn1to31(d)}日`;
}

function formatISOToCNMonthDay(iso: string): string {
  const [, m, d] = iso.split("-").map((x) => Number(x));
  if (!m || !d) return iso;
  return `${cn1to31(m)}月${cn1to31(d)}日`;
}

function addDaysISO(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map((x) => Number(x));
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function toISODate(year: number, monthIndex0: number, day: number): string {
  const mm = String(monthIndex0 + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function clampNumberOrNull(input: string): number | null {
  if (input.trim() === "") return null;
  const n = parseFloat(input);
  return Number.isFinite(n) ? n : null;
}

function clampWeight2OrNull(input: string): number | null {
  const n = clampNumberOrNull(input);
  if (n === null) return null;
  return Math.round(n * 100) / 100;
}

function rangeDatesISO(startISO: string, endISO: string): string[] {
  if (startISO > endISO) return [];
  const out: string[] = [];
  let cur = startISO;
  while (cur <= endISO) {
    out.push(cur);
    cur = addDaysISO(cur, 1);
    if (out.length > 4000) break; // safety
  }
  return out;
}

function readDiaryEntriesFromStorage(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith("diary-")) continue;
    const v = localStorage.getItem(key);
    if (typeof v === "string") out[key] = v;
  }
  return out;
}

function monthISOFromDateISO(dateISO: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? dateISO.slice(0, 7) : todayISO().slice(0, 7);
}

function shiftMonthISO(monthISO: string, deltaMonths: number): string {
  const [y, m] = monthISO.split("-").map((x) => Number(x));
  const dt = new Date(Number.isFinite(y) ? y : new Date().getFullYear(), (Number.isFinite(m) ? m : 1) - 1, 1);
  dt.setMonth(dt.getMonth() + deltaMonths);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

export default function Home() {
  const [hydrated, setHydrated] = useState(false);
  const [active, setActive] = useState<NavKey>("cover");

  const [todoByDate, setTodoByDate] = useState<TodoByDate>({});
  const [todoDateISO, setTodoDateISO] = useState<string>(todayISO());
  const [todoDraft, setTodoDraft] = useState("");

  const [healthByDate, setHealthByDate] = useState<HealthByDate>({});
  const [healthDateISO, setHealthDateISO] = useState<string>(todayISO());
  const [healthRange, setHealthRange] = useState<"week" | "month" | "year">(
    "week",
  );

  const [diaryCursorISO, setDiaryCursorISO] = useState<string>(todayISO());
  const [diaryTextsByYear, setDiaryTextsByYear] = useState<Record<number, string>>(
    {},
  );

  const [finance, setFinance] = useState<FinanceItem[]>([]);
  const [financeAccounts, setFinanceAccounts] = useState<FinanceAccount[]>([]);
  const [financeBooks, setFinanceBooks] = useState<FinanceBook[]>([]);
  const [financeViewMonthISO, setFinanceViewMonthISO] = useState<string>(todayISO().slice(0, 7));
  const [financeViewBookId, setFinanceViewBookId] = useState<string>("all");
  const [financeDraft, setFinanceDraft] = useState<{
    dateISO: string;
    type: FinanceType;
    amount: string;
    currency: CurrencyCode;
    exchangeRateToCNY: string;
    source: string;
    accountId: string;
    bookId: string;
    note: string;
  }>({
    dateISO: todayISO(),
    type: "expense",
    amount: "",
    currency: "CNY",
    exchangeRateToCNY: "1",
    source: "",
    accountId: "",
    bookId: "",
    note: "",
  });
  const [financeAccountDraft, setFinanceAccountDraft] = useState<{
    name: string;
    initialBalance: string;
  }>({
    name: "",
    initialBalance: "",
  });
  const [financeBookDraftName, setFinanceBookDraftName] = useState("");

  const [guanlanCategory, setGuanlanCategory] =
    useState<GuanlanCategory>("book");
  const [guanlan, setGuanlan] = useState<GuanlanEntry[]>([]);
  const [guanlanModalOpen, setGuanlanModalOpen] = useState(false);
  const [guanlanDraft, setGuanlanDraft] = useState<{
    title: string;
    publisher: string;
    publishDate: string;
    isbn: string;
    directorOrProducer: string;
    releaseDate: string;
    troupeOrLead: string;
    showDateTime: string;
    venue: string;
    consumedDate: string;
    rating: GuanlanRating;
    notes: string;
  }>({
    title: "",
    publisher: "",
    publishDate: "",
    isbn: "",
    directorOrProducer: "",
    releaseDate: "",
    troupeOrLead: "",
    showDateTime: "",
    venue: "",
    consumedDate: "",
    rating: 4,
    notes: "",
  });

  const [travelTrips, setTravelTrips] = useState<TravelTrip[]>([]);
  const [travelDraft, setTravelDraft] = useState<{
    code: string;
    fromLabel: string;
    toLabel: string;
    travelAt: string;
    mode: "flight" | "train";
  }>({
    code: "",
    fromLabel: "",
    toLabel: "",
    travelAt: "",
    mode: "flight",
  });
  const [travelGeocodeError, setTravelGeocodeError] = useState("");
  const [travelBusy, setTravelBusy] = useState(false);
  const [travelChinaDomesticOnly, setTravelChinaDomesticOnly] = useState(true);

  const [travelVisited, setTravelVisited] = useState<TravelVisitedPlace[]>([]);
  const [travelVisitedDraft, setTravelVisitedDraft] = useState<{
    country: string;
    province: string;
    city: string;
    memo: string;
  }>({ country: "", province: "", city: "", memo: "" });
  const [diningPlaces, setDiningPlaces] = useState<DiningPlace[]>([]);
  const [diningDraft, setDiningDraft] = useState<{
    dateISO: string;
    city: string;
    shopName: string;
    address: string;
    ateWhat: string;
  }>({
    dateISO: todayISO(),
    city: "",
    shopName: "",
    address: "",
    ateWhat: "",
  });
  const [diningBusy, setDiningBusy] = useState(false);
  const [diningGeocodeError, setDiningGeocodeError] = useState("");
  const [diningFocusedId, setDiningFocusedId] = useState("");
  const [storageError, setStorageError] = useState("");

  const mainRef = useRef<HTMLDivElement | null>(null);

  const now = useMemo(() => new Date(), []);
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const tISO = useMemo(() => todayISO(), []);
  const lastYearISO = useMemo(() => lastYearSameDayISO(), []);
  const todayYMD = useMemo(
    () => ({ y: now.getFullYear(), m: now.getMonth(), d: now.getDate() }),
    [now],
  );

  const safeSetStorage = useCallback((key: string, value: string): boolean => {
    try {
      localStorage.setItem(key, value);
      setStorageError("");
      return true;
    } catch {
      setStorageError("本地存储写入失败（可能空间已满），新内容刷新后可能丢失。请先清理部分旧数据。");
      return false;
    }
  }, []);

  const buildLocalBackup = useCallback(() => {
    return {
      todoByDate: todoByDate as Record<string, unknown>,
      healthByDate: healthByDate as Record<string, unknown>,
      finance: finance as unknown[],
      financeAccounts: financeAccounts as unknown[],
      financeBooks: financeBooks as unknown[],
      guanlan: guanlan as unknown[],
      travelTrips: travelTrips as unknown[],
      travelVisited: travelVisited as unknown[],
      diningPlaces: diningPlaces as unknown[],
      diaryEntries: readDiaryEntriesFromStorage(),
    };
  }, [
    diningPlaces,
    finance,
    financeAccounts,
    financeBooks,
    guanlan,
    healthByDate,
    todoByDate,
    travelTrips,
    travelVisited,
  ]);

  // hydrate from localStorage
  useEffect(() => {
    const storedTodoByDate = safeParseJSON<TodoByDate>(
      localStorage.getItem(LS_KEYS.todoByDate),
      {},
    );
    const legacyTodos = safeParseJSON<TodoItem[]>(
      localStorage.getItem(LS_KEYS.todoLegacy),
      [],
    );
    const storedHealthByDate = safeParseJSON<HealthByDate>(
      localStorage.getItem(LS_KEYS.healthByDate),
      {},
    );
    const legacyHealth = safeParseJSON<any>(
      localStorage.getItem(LS_KEYS.healthLegacy),
      null,
    );
    const legacyDiary = safeParseJSON<Record<string, string>>(
      localStorage.getItem(LS_KEYS.diary),
      {},
    );
    const storedFinance = safeParseJSON<any[]>(
      localStorage.getItem(LS_KEYS.finance),
      [],
    );
    const storedFinanceAccounts = safeParseJSON<any[]>(
      localStorage.getItem(LS_KEYS.financeAccounts),
      [],
    );
    const storedFinanceBooks = safeParseJSON<any[]>(
      localStorage.getItem(LS_KEYS.financeBooks),
      [],
    );
    const storedGuanlan = safeParseJSON<GuanlanEntry[]>(
      localStorage.getItem(LS_KEYS.guanlan),
      [],
    );
    const storedTravelTrips = safeParseJSON<TravelTrip[]>(
      localStorage.getItem(LS_KEYS.travelTrips),
      [],
    );
    const storedTravelVisited = safeParseJSON<TravelVisitedPlace[]>(
      localStorage.getItem(LS_KEYS.travelVisited),
      [],
    );
    const storedDiningPlaces = safeParseJSON<any[]>(
      localStorage.getItem(LS_KEYS.diningPlaces),
      [],
    );

    // migrate legacy global todos -> today's list (one-time)
    const migrated =
      Object.keys(storedTodoByDate).length === 0 && legacyTodos.length > 0
        ? { [tISO]: legacyTodos }
        : storedTodoByDate;
    setTodoByDate(migrated);
    setTodoDateISO(tISO);

    // migrate legacy "single health object" -> healthByDate (one-time)
    const migratedHealth =
      Object.keys(storedHealthByDate).length === 0 &&
      legacyHealth &&
      typeof legacyHealth === "object"
        ? {
            [typeof legacyHealth.dateISO === "string" ? legacyHealth.dateISO : tISO]:
              {
                weightKg:
                  typeof legacyHealth.weightKg === "number"
                    ? legacyHealth.weightKg
                    : null,
                sleepHours:
                  typeof legacyHealth.sleepHours === "number"
                    ? legacyHealth.sleepHours
                    : null,
                exerciseMinutes:
                  typeof legacyHealth.exerciseMinutes === "number"
                    ? legacyHealth.exerciseMinutes
                    : null,
              } satisfies HealthRecord,
          }
        : storedHealthByDate;

    setHealthByDate(migratedHealth);
    setHealthDateISO(tISO);
    setDiaryCursorISO(tISO);
    const migratedAccounts: FinanceAccount[] =
      storedFinanceAccounts.length > 0
        ? storedFinanceAccounts
            .map((a) => ({
              id: typeof a?.id === "string" ? a.id : uid("acc"),
              name: typeof a?.name === "string" ? a.name.trim() : "",
              initialBalance:
                typeof a?.initialBalance === "number" && Number.isFinite(a.initialBalance)
                  ? a.initialBalance
                  : 0,
              createdAt:
                typeof a?.createdAt === "string"
                  ? a.createdAt
                  : new Date().toISOString(),
            }))
            .filter((a) => a.name)
        : [
            { id: uid("acc"), name: "现金", initialBalance: 0, createdAt: new Date().toISOString() },
            { id: uid("acc"), name: "微信", initialBalance: 0, createdAt: new Date().toISOString() },
            { id: uid("acc"), name: "支付宝", initialBalance: 0, createdAt: new Date().toISOString() },
          ];
    setFinanceAccounts(migratedAccounts);
    const migratedBooks: FinanceBook[] =
      storedFinanceBooks.length > 0
        ? storedFinanceBooks
            .map((b) => ({
              id: typeof b?.id === "string" ? b.id : uid("book"),
              name: typeof b?.name === "string" ? b.name.trim() : "",
              createdAt:
                typeof b?.createdAt === "string" ? b.createdAt : new Date().toISOString(),
            }))
            .filter((b) => b.name)
        : [{ id: "book_default", name: "日常总账", createdAt: new Date().toISOString() }];
    setFinanceBooks(migratedBooks);

    const fallbackAccountId = migratedAccounts[0]?.id ?? "";
    const fallbackBookId = migratedBooks[0]?.id ?? "book_default";
    const migratedFinance: FinanceItem[] = storedFinance
      .map((i) => {
        const amount = typeof i?.amount === "number" ? i.amount : Number(i?.amount);
        if (!Number.isFinite(amount) || amount <= 0) return null;
        const currency: CurrencyCode =
          i?.currency && CURRENCY_OPTIONS.some((c) => c.code === i.currency)
            ? i.currency
            : "CNY";
        const exchangeRateToCNYRaw =
          typeof i?.exchangeRateToCNY === "number" ? i.exchangeRateToCNY : Number(i?.exchangeRateToCNY);
        const exchangeRateToCNY =
          currency === "CNY"
            ? 1
            : Number.isFinite(exchangeRateToCNYRaw) && exchangeRateToCNYRaw > 0
              ? exchangeRateToCNYRaw
              : 1;
        const amountCNYRaw = typeof i?.amountCNY === "number" ? i.amountCNY : Number(i?.amountCNY);
        const amountCNY =
          Number.isFinite(amountCNYRaw) && amountCNYRaw > 0 ? amountCNYRaw : amount * exchangeRateToCNY;
        return {
          id: typeof i?.id === "string" ? i.id : uid("fin"),
          dateISO: typeof i?.dateISO === "string" ? i.dateISO : tISO,
          type: i?.type === "income" ? "income" : "expense",
          amount,
          currency,
          exchangeRateToCNY,
          amountCNY,
          source: typeof i?.source === "string" ? i.source.trim() : "",
          accountId:
            typeof i?.accountId === "string" && i.accountId
              ? i.accountId
              : fallbackAccountId,
          bookId:
            typeof i?.bookId === "string" && i.bookId
              ? i.bookId
              : fallbackBookId,
          note: typeof i?.note === "string" ? i.note : "",
          createdAt: typeof i?.createdAt === "string" ? i.createdAt : new Date().toISOString(),
        } satisfies FinanceItem;
      })
      .filter((x): x is FinanceItem => x !== null);
    setFinance(migratedFinance);
    setGuanlan(storedGuanlan);
    setTravelTrips(storedTravelTrips);
    setTravelVisited(storedTravelVisited);
    const migratedDiningPlaces: DiningPlace[] = storedDiningPlaces
      .map((d) => {
        const city = typeof d?.city === "string" ? d.city.trim() : "";
        const shopName = typeof d?.shopName === "string" ? d.shopName.trim() : "";
        const address = typeof d?.address === "string" ? d.address.trim() : "";
        const ateWhat = typeof d?.ateWhat === "string" ? d.ateWhat.trim() : "";
        if (!shopName || !address || !ateWhat) return null;
        const lat = Number(d?.location?.lat);
        const lng = Number(d?.location?.lng ?? d?.location?.lon);
        const hasLoc = Number.isFinite(lat) && Number.isFinite(lng);
        return {
          id: typeof d?.id === "string" ? d.id : uid("dine"),
          dateISO: typeof d?.dateISO === "string" ? d.dateISO : tISO,
          city,
          shopName,
          address,
          ateWhat,
          ...(hasLoc ? { location: { lat, lng } } : {}),
          createdAt: typeof d?.createdAt === "string" ? d.createdAt : new Date().toISOString(),
        } satisfies DiningPlace;
      })
      .filter((x): x is DiningPlace => x !== null);
    setDiningPlaces(migratedDiningPlaces);
    setFinanceDraft((p) => ({
      ...p,
      accountId: fallbackAccountId,
      bookId: fallbackBookId,
    }));

    // migrate legacy diary map (mlm.diary.v1) -> per-key diary-YYYY-MM-DD
    for (const [iso, text] of Object.entries(legacyDiary)) {
      if (!iso || typeof text !== "string" || text.trim() === "") continue;
      const key = `diary-${iso}`;
      if (localStorage.getItem(key) === null) safeSetStorage(key, text);
    }

    setHydrated(true);
  }, [tISO]);

  // persist
  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.todoByDate, JSON.stringify(todoByDate));
  }, [hydrated, todoByDate, safeSetStorage]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.healthByDate, JSON.stringify(healthByDate));
  }, [hydrated, healthByDate, safeSetStorage]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.finance, JSON.stringify(finance));
  }, [hydrated, finance, safeSetStorage]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.financeAccounts, JSON.stringify(financeAccounts));
  }, [financeAccounts, hydrated, safeSetStorage]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.financeBooks, JSON.stringify(financeBooks));
  }, [financeBooks, hydrated, safeSetStorage]);

  useEffect(() => {
    if (!financeDraft.accountId && financeAccounts.length > 0) {
      setFinanceDraft((p) => ({ ...p, accountId: financeAccounts[0].id }));
      return;
    }
    if (
      financeDraft.accountId &&
      !financeAccounts.some((acc) => acc.id === financeDraft.accountId)
    ) {
      setFinanceDraft((p) => ({ ...p, accountId: financeAccounts[0]?.id ?? "" }));
    }
  }, [financeAccounts, financeDraft.accountId]);

  useEffect(() => {
    if (!financeDraft.bookId && financeBooks.length > 0) {
      setFinanceDraft((p) => ({ ...p, bookId: financeBooks[0].id }));
      return;
    }
    if (financeDraft.bookId && !financeBooks.some((b) => b.id === financeDraft.bookId)) {
      setFinanceDraft((p) => ({ ...p, bookId: financeBooks[0]?.id ?? "" }));
    }
  }, [financeBooks, financeDraft.bookId]);

  useEffect(() => {
    if (financeViewBookId === "all") return;
    if (!financeBooks.some((b) => b.id === financeViewBookId)) {
      setFinanceViewBookId("all");
    }
  }, [financeBooks, financeViewBookId]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.guanlan, JSON.stringify(guanlan));
  }, [guanlan, hydrated, safeSetStorage]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.travelTrips, JSON.stringify(travelTrips));
  }, [hydrated, travelTrips, safeSetStorage]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.travelVisited, JSON.stringify(travelVisited));
  }, [hydrated, travelVisited, safeSetStorage]);

  useEffect(() => {
    if (!hydrated) return;
    safeSetStorage(LS_KEYS.diningPlaces, JSON.stringify(diningPlaces));
  }, [diningPlaces, hydrated, safeSetStorage]);

  const travelVisitedByCountry = useMemo(() => {
    const m = new Map<string, TravelVisitedPlace[]>();
    for (const p of travelVisited) {
      const k = p.country.trim() || "未填国家";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(p);
    }
    const entries = Array.from(m.entries()).map(([country, rows]) => [
      country,
      [...rows].sort((a, b) => a.city.localeCompare(b.city, "zh")),
    ] as const);
    entries.sort(([countryA], [countryB]) => {
      const ra = getCountryRegionRank(countryA);
      const rb = getCountryRegionRank(countryB);
      if (ra !== rb) return ra - rb;
      return countryA.localeCompare(countryB, "zh");
    });
    return entries;
  }, [travelVisited]);

  /** 用于在分组标题旁显示大洲（便于核对排序） */
  const travelVisitedRegionHint = useMemo(() => {
    return new Map(
      travelVisitedByCountry.map(([country]) => [
        country,
        regionLabel(getCountryRegionRank(country)),
      ]),
    );
  }, [travelVisitedByCountry]);

  /** 国内按省拆分；国外仍为扁平城市列表 */
  const travelVisitedDisplayBlocks = useMemo(() => {
    type ForeignBlock = { kind: "foreign"; country: string; rows: TravelVisitedPlace[] };
    type DomesticBlock = {
      kind: "domestic";
      country: string;
      provinces: Array<{ province: string; rows: TravelVisitedPlace[] }>;
    };

    const out: Array<ForeignBlock | DomesticBlock> = [];
    for (const [country, rows] of travelVisitedByCountry) {
      if (getCountryRegionRank(country) !== 0) {
        out.push({ kind: "foreign", country, rows });
        continue;
      }
      const byProv = new Map<string, TravelVisitedPlace[]>();
      for (const p of rows) {
        const provKey = p.province?.trim() || "未填省份";
        if (!byProv.has(provKey)) byProv.set(provKey, []);
        byProv.get(provKey)!.push(p);
      }
      const provinces = Array.from(byProv.entries()).map(([province, list]) => ({
        province,
        rows: [...list].sort((a, b) => a.city.localeCompare(b.city, "zh")),
      }));
      provinces.sort((a, b) => {
        if (a.province === "未填省份") return 1;
        if (b.province === "未填省份") return -1;
        return a.province.localeCompare(b.province, "zh");
      });
      out.push({ kind: "domestic", country, provinces });
    }
    return out;
  }, [travelVisitedByCountry]);

  const financeForView = useMemo(() => {
    return finance.filter((i) => {
      if (monthISOFromDateISO(i.dateISO) !== financeViewMonthISO) return false;
      if (financeViewBookId !== "all" && i.bookId !== financeViewBookId) return false;
      return true;
    });
  }, [finance, financeViewBookId, financeViewMonthISO]);

  const financeSummary = useMemo(() => {
    const income = financeForView
      .filter((i) => i.type === "income")
      .reduce((acc, i) => acc + i.amountCNY, 0);
    const expense = financeForView
      .filter((i) => i.type === "expense")
      .reduce((acc, i) => acc + i.amountCNY, 0);
    const fxIncomeCNY = financeForView
      .filter((i) => i.type === "income" && i.currency !== "CNY")
      .reduce((acc, i) => acc + i.amountCNY, 0);
    const fxExpenseCNY = financeForView
      .filter((i) => i.type === "expense" && i.currency !== "CNY")
      .reduce((acc, i) => acc + i.amountCNY, 0);
    return { income, expense, net: income - expense, fxIncomeCNY, fxExpenseCNY };
  }, [financeForView]);

  const financeAccountBalances = useMemo(() => {
    return financeAccounts.map((acc) => {
      const accountFlows = finance.filter((x) => x.accountId === acc.id);
      const income = accountFlows
        .filter((x) => x.type === "income")
        .reduce((sum, x) => sum + x.amountCNY, 0);
      const expense = accountFlows
        .filter((x) => x.type === "expense")
        .reduce((sum, x) => sum + x.amountCNY, 0);
      return {
        ...acc,
        balance: acc.initialBalance + income - expense,
      };
    });
  }, [finance, financeAccounts]);

  function jump(key: NavKey) {
    setActive(key);
    // keep it single-page; subtle "page change" feel
    requestAnimationFrame(() => mainRef.current?.scrollTo({ top: 0, behavior: "smooth" }));
  }

  const todosForSelectedDate = useMemo<TodoItem[]>(
    () => todoByDate[todoDateISO] ?? [],
    [todoByDate, todoDateISO],
  );

  const todoDateMark = useMemo<"past" | "future" | "today">(() => {
    if (todoDateISO < tISO) return "past";
    if (todoDateISO > tISO) return "future";
    return "today";
  }, [todoDateISO, tISO]);

  const healthForSelectedDate = useMemo<HealthRecord>(() => {
    return (
      healthByDate[healthDateISO] ?? {
        weightKg: null,
        sleepHours: null,
        exerciseMinutes: null,
      }
    );
  }, [healthByDate, healthDateISO]);

  const healthDateMark = useMemo<"past" | "future" | "today">(() => {
    if (healthDateISO < tISO) return "past";
    if (healthDateISO > tISO) return "future";
    return "today";
  }, [healthDateISO, tISO]);

  const healthChartDomain = useMemo(() => {
    const end = healthDateISO;
    if (healthRange === "week") {
      return { start: addDaysISO(end, -6), end };
    }
    if (healthRange === "month") {
      return { start: addDaysISO(end, -29), end };
    }
    const y = Number(end.slice(0, 4));
    const start = `${y}-01-01`;
    const yearEnd = `${y}-12-31`;
    return { start, end: yearEnd };
  }, [healthDateISO, healthRange]);

  const healthChartData = useMemo(() => {
    const dates = rangeDatesISO(healthChartDomain.start, healthChartDomain.end);
    return dates.map((iso) => {
      const rec = healthByDate[iso];
      const weight = rec?.weightKg ?? null;
      const sleep = rec?.sleepHours ?? null;
      const [y, m, d] = iso.split("-").map((x) => Number(x));
      const label =
        healthRange === "year"
          ? `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}`
          : `${m}/${d}`;
      return { iso, label, weight, sleep };
    });
  }, [healthByDate, healthChartDomain.end, healthChartDomain.start, healthRange]);

  function addTodo() {
    const text = todoDraft.trim();
    if (!text) return;
    setTodoByDate((prev) => {
      const list = prev[todoDateISO] ?? [];
      const next: TodoItem = {
        id: uid("todo"),
        text,
        done: false,
        createdAt: new Date().toISOString(),
      };
      return { ...prev, [todoDateISO]: [next, ...list] };
    });
    setTodoDraft("");
  }

  function setHealthField<K extends keyof HealthRecord>(
    dateISO: string,
    key: K,
    value: HealthRecord[K],
  ) {
    setHealthByDate((prev) => {
      const cur =
        prev[dateISO] ?? ({ weightKg: null, sleepHours: null, exerciseMinutes: null } as const);
      const next: HealthRecord = { ...cur, [key]: value };
      const allNull =
        next.weightKg === null &&
        next.sleepHours === null &&
        next.exerciseMinutes === null;
      const out = { ...prev, [dateISO]: next };
      if (allNull) delete out[dateISO];
      return out;
    });
  }

  const diaryMonthDayKey = useMemo(() => {
    const [, mm, dd] = diaryCursorISO.split("-");
    return `${mm}-${dd}`;
  }, [diaryCursorISO]);

  const diaryCenterYear = useMemo(() => Number(diaryCursorISO.slice(0, 4)), [diaryCursorISO]);
  const diaryYears = useMemo(() => {
    const y = diaryCenterYear;
    if (!Number.isFinite(y)) return [];
    return [y - 2, y - 1, y, y + 1, y + 2];
  }, [diaryCenterYear]);

  useEffect(() => {
    if (!hydrated) return;
    const [, mm, dd] = diaryCursorISO.split("-");
    if (!mm || !dd) return;
    const loaded: Record<number, string> = {};
    for (const year of diaryYears) {
      loaded[year] = localStorage.getItem(`diary-${year}-${mm}-${dd}`) ?? "";
    }
    setDiaryTextsByYear(loaded);
  }, [diaryCursorISO, diaryYears, hydrated]);

  function setDiaryText(year: number, next: string) {
    setDiaryTextsByYear((prev) => ({ ...prev, [year]: next }));
    const [, mm, dd] = diaryCursorISO.split("-");
    if (!mm || !dd) return;
    safeSetStorage(`diary-${year}-${mm}-${dd}`, next);
  }

  function addFinance() {
    const amount = Number(financeDraft.amount);
    const exchangeRateToCNY =
      financeDraft.currency === "CNY" ? 1 : Number(financeDraft.exchangeRateToCNY);
    if (!Number.isFinite(amount) || amount <= 0) return;
    if (!financeDraft.accountId) return;
    if (!financeDraft.bookId) return;
    if (
      financeDraft.currency !== "CNY" &&
      (!Number.isFinite(exchangeRateToCNY) || exchangeRateToCNY <= 0)
    ) {
      return;
    }
    const note = financeDraft.note.trim();
    const source = financeDraft.source.trim();
    const amountCNY = amount * exchangeRateToCNY;
    setFinance((prev) => [
      {
        id: uid("fin"),
        dateISO: financeDraft.dateISO,
        type: financeDraft.type,
        amount,
        currency: financeDraft.currency,
        exchangeRateToCNY,
        amountCNY,
        source,
        accountId: financeDraft.accountId,
        bookId: financeDraft.bookId,
        note,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setFinanceViewMonthISO(monthISOFromDateISO(financeDraft.dateISO));
    setFinanceViewBookId(financeDraft.bookId);
    setFinanceDraft((p) => ({ ...p, amount: "", source: "", note: "" }));
  }

  function addFinanceBook() {
    const name = financeBookDraftName.trim();
    if (!name) return;
    const next: FinanceBook = {
      id: uid("book"),
      name,
      createdAt: new Date().toISOString(),
    };
    setFinanceBooks((prev) => [...prev, next]);
    setFinanceDraft((p) => ({ ...p, bookId: next.id }));
    setFinanceViewBookId(next.id);
    setFinanceBookDraftName("");
  }

  function removeFinanceBook(bookId: string) {
    if (finance.some((x) => x.bookId === bookId)) return;
    setFinanceBooks((prev) => {
      const next = prev.filter((x) => x.id !== bookId);
      if (financeDraft.bookId === bookId) {
        setFinanceDraft((p) => ({ ...p, bookId: next[0]?.id ?? "" }));
      }
      if (financeViewBookId === bookId) setFinanceViewBookId("all");
      return next;
    });
  }

  function addFinanceAccount() {
    const name = financeAccountDraft.name.trim();
    const initialBalance = Number(financeAccountDraft.initialBalance || "0");
    if (!name || !Number.isFinite(initialBalance)) return;
    const next: FinanceAccount = {
      id: uid("acc"),
      name,
      initialBalance,
      createdAt: new Date().toISOString(),
    };
    setFinanceAccounts((prev) => [...prev, next]);
    setFinanceDraft((p) => ({ ...p, accountId: p.accountId || next.id }));
    setFinanceAccountDraft({ name: "", initialBalance: "" });
  }

  function removeFinanceAccount(accountId: string) {
    const used = finance.some((x) => x.accountId === accountId);
    if (used) return;
    setFinanceAccounts((prev) => {
      const next = prev.filter((x) => x.id !== accountId);
      if (financeDraft.accountId === accountId) {
        setFinanceDraft((p) => ({ ...p, accountId: next[0]?.id ?? "" }));
      }
      return next;
    });
  }

  const guanlanCounts = useMemo(() => {
    const byCat: Record<GuanlanCategory, number> = { book: 0, film: 0, theatre: 0 };
    for (const e of guanlan) byCat[e.category] += 1;
    return byCat;
  }, [guanlan]);

  const guanlanFiltered = useMemo(() => {
    return guanlan.filter((e) => e.category === guanlanCategory);
  }, [guanlan, guanlanCategory]);

  function resetGuanlanDraft() {
    setGuanlanDraft({
      title: "",
      publisher: "",
      publishDate: "",
      isbn: "",
      directorOrProducer: "",
      releaseDate: "",
      troupeOrLead: "",
      showDateTime: "",
      venue: "",
      consumedDate: "",
      rating: 4,
      notes: "",
    });
  }

  function addGuanlanEntry() {
    const title = guanlanDraft.title.trim();
    if (!title) return;

    const base: Omit<GuanlanBase, "category"> = {
      id: uid("gl"),
      rating: guanlanDraft.rating,
      notes: guanlanDraft.notes.trim(),
      consumedDate: guanlanDraft.consumedDate,
      createdAt: new Date().toISOString(),
    };

    let entry: GuanlanEntry | null = null;
    if (guanlanCategory === "book") {
      entry = {
        ...base,
        category: "book",
        title,
        publisher: guanlanDraft.publisher.trim(),
        publishDate: guanlanDraft.publishDate,
        isbn: guanlanDraft.isbn.trim(),
      };
    } else if (guanlanCategory === "film") {
      entry = {
        ...base,
        category: "film",
        title,
        directorOrProducer: guanlanDraft.directorOrProducer.trim(),
        releaseDate: guanlanDraft.releaseDate,
      };
    } else {
      entry = {
        ...base,
        category: "theatre",
        title,
        troupeOrLead: guanlanDraft.troupeOrLead.trim(),
        showDateTime: guanlanDraft.showDateTime,
        venue: guanlanDraft.venue.trim(),
      };
    }

    setGuanlan((prev) => [entry, ...prev]);
    setGuanlanModalOpen(false);
    resetGuanlanDraft();
  }

  async function addTravelTrip() {
    const code = travelDraft.code.trim();
    const fromL = travelDraft.fromLabel.trim();
    const toL = travelDraft.toLabel.trim();
    if (!code || !fromL || !toL) {
      setTravelGeocodeError("请填写票号代号与起点、终点");
      return;
    }
    setTravelBusy(true);
    setTravelGeocodeError("");
    try {
      const fromPt = await geocodePlace(fromL);
      const toPt = await geocodePlace(toL);
      if (!fromPt || !toPt) {
        setTravelGeocodeError(
          !fromPt && !toPt
            ? "起点与终点均未能定位，请尝试更标准的市名"
            : !fromPt
              ? "起点未能定位"
              : "终点未能定位",
        );
      }
      let travelAtISO: string | undefined;
      if (travelDraft.travelAt.trim()) {
        const d = new Date(travelDraft.travelAt);
        if (Number.isFinite(d.getTime())) travelAtISO = d.toISOString();
      }
      const trip: TravelTrip = {
        id: uid("travel"),
        code,
        mode: travelDraft.mode,
        fromLabel: fromL,
        toLabel: toL,
        from: fromPt,
        to: toPt,
        ...(travelAtISO ? { travelAt: travelAtISO } : {}),
        createdAt: new Date().toISOString(),
      };
      setTravelTrips((prev) => [trip, ...prev]);
      setTravelDraft((p) => ({
        ...p,
        code: "",
        fromLabel: "",
        toLabel: "",
        travelAt: "",
      }));
    } finally {
      setTravelBusy(false);
    }
  }

  function addTravelVisitedPlace() {
    const country = travelVisitedDraft.country.trim();
    const city = travelVisitedDraft.city.trim();
    if (!country || !city) return;
    const province = travelVisitedDraft.province.trim();
    const memo = travelVisitedDraft.memo.trim();
    const row: TravelVisitedPlace = {
      id: uid("visit"),
      country,
      city,
      ...(province ? { province } : {}),
      ...(memo ? { memo } : {}),
      createdAt: new Date().toISOString(),
    };
    setTravelVisited((prev) => [row, ...prev]);
    setTravelVisitedDraft({ country: "", province: "", city: "", memo: "" });
  }

  async function addDiningPlace() {
    const city = diningDraft.city.trim();
    const shopName = diningDraft.shopName.trim();
    const address = diningDraft.address.trim();
    const ateWhat = diningDraft.ateWhat.trim();
    if (!city || !shopName || !address || !ateWhat) return;
    setDiningBusy(true);
    setDiningGeocodeError("");
    try {
      // Prefer "shop + address" for better global geocoding hit rate.
      const geo = (await geocodePlace(`${shopName} ${address}`)) ?? (await geocodePlace(address));
      const row: DiningPlace = {
        id: uid("dine"),
        dateISO: diningDraft.dateISO,
        city,
        shopName,
        address,
        ateWhat,
        ...(geo ? { location: { lat: geo.lat, lng: geo.lng } } : {}),
        createdAt: new Date().toISOString(),
      };
      if (!geo) {
        setDiningGeocodeError(
          "本地定位服务未命中，已保存记录；可直接点「地图」在 Google Maps 里按店名+地址查看。",
        );
      }
      setDiningPlaces((prev) => [row, ...prev]);
      setDiningFocusedId(row.id);
      setDiningDraft((p) => ({ ...p, city: "", shopName: "", address: "", ateWhat: "" }));
    } finally {
      setDiningBusy(false);
    }
  }

  function diningMapLink(p: DiningPlace): string {
    // Google Maps provides better global coverage (Asia/Europe/North America, etc.).
    if (p.location) {
      const { lat, lng } = p.location;
      return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${p.shopName} ${p.address}`,
    )}`;
  }

  function diningMapEmbedLink(p: DiningPlace): string {
    const q = p.location
      ? `${p.location.lat},${p.location.lng}`
      : `${p.shopName} ${p.address}`;
    return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=15&output=embed`;
  }

  function handleExportLocalBackup() {
    const payload = buildLocalBackup();
    const text = JSON.stringify(payload, null, 2);
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const ts = new Date().toISOString().replaceAll(":", "-");
    const a = document.createElement("a");
    a.href = url;
    a.download = `mlm-local-backup-${ts}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const NAV: Array<{ key: NavKey; title: string; subtitle: string }> = [
    { key: "cover", title: "年历封面", subtitle: "Year Cover" },
    { key: "todo", title: "今日圣旨", subtitle: "To Do List" },
    { key: "health", title: "龙体安康", subtitle: "Health" },
    { key: "diary", title: "五载春秋", subtitle: "5-Year Diary" },
    { key: "finance", title: "内务府账目", subtitle: "Finance" },
    { key: "guanlan", title: "观澜阁", subtitle: "Book·Film·Drama" },
    { key: "travel", title: "万里行", subtitle: "Travel" },
    { key: "dining", title: "御膳房", subtitle: "Dining Check-in" },
  ];

  const weekdayCN = ["一", "二", "三", "四", "五", "六", "日"] as const;
  const monthTitleTC = [
    "一月",
    "二月",
    "三月",
    "四月",
    "五月",
    "六月",
    "七月",
    "八月",
    "九月",
    "十月",
    "十一月",
    "十二月",
  ] as const;

  function monthMatrix(year: number, monthIndex0: number) {
    const first = new Date(year, monthIndex0, 1);
    const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
    // convert JS getDay (Sun=0) -> Mon-based index (Mon=0..Sun=6)
    const offset = (first.getDay() + 6) % 7;
    const cells: Array<number | null> = [];
    for (let i = 0; i < offset; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks: Array<Array<number | null>> = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  }

  return (
    <div className="min-h-screen bg-[#F5F2E9] text-[#2C2C2C]">
      <div className="mx-auto flex min-h-screen max-w-6xl">
        <aside className="w-56 shrink-0 border-r border-black/10 px-4 py-6 font-serif">
          <div className="space-y-1">
            <div className="text-xs tracking-[0.25em] text-black/60">帝王起居录·MLM</div>
            <div className="text-lg leading-6">起居注</div>
            <div className="pt-2 text-xs text-black/50">{tISO}</div>
          </div>

          <nav className="mt-8 space-y-1">
            {NAV.map((item) => {
              const selected = item.key === active;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => jump(item.key)}
                  className={[
                    "w-full rounded-xl px-3 py-2 text-left transition",
                    selected
                      ? "bg-black/5 ring-1 ring-black/10"
                      : "hover:bg-black/5",
                  ].join(" ")}
                >
                  <div className="text-sm">{item.title}</div>
                  <div className="text-[11px] tracking-wide text-black/55">
                    {item.subtitle}
                  </div>
                </button>
              );
            })}
          </nav>

          <div className="mt-8 rounded-2xl border border-black/10 bg-white/30 p-3 text-xs leading-5 text-black/70">
            <div className="tracking-[0.2em] text-black/55">提示</div>
            <div className="mt-1">
              所有数据仅保存在本机浏览器的 LocalStorage。
            </div>
            <button
              type="button"
              onClick={handleExportLocalBackup}
              className="mt-3 w-full rounded-xl border border-black/10 bg-white/40 px-3 py-1.5 text-[11px] text-black/70 hover:bg-black/5"
            >
              导出本地备份（JSON）
            </button>
          </div>

        </aside>

        <main ref={mainRef} className="flex-1 px-8 py-8">
          <header className="mb-8 flex items-end justify-between gap-6">
            <div>
              <div className="text-xs tracking-[0.25em] text-black/60">
                极简原型 · 单页
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <button
                  type="button"
                  onClick={() => jump("cover")}
                  className="text-2xl font-medium tracking-wide hover:opacity-80"
                >
                  帝王起居录
                </button>
                <div className="text-sm text-black/50">
                  {active === "cover" ? "年历封面" : NAV.find((n) => n.key === active)?.title}
                </div>
              </div>
            </div>
          </header>

          {storageError ? (
            <div className="mb-6 rounded-2xl border border-[#B23A3A]/25 bg-[#B23A3A]/10 px-4 py-3 text-sm text-[#7A1E1E]">
              {storageError}
            </div>
          ) : null}

          {/* 年历封面 */}
          {active === "cover" && (
            <section className="max-w-5xl">
              <div className="rounded-3xl border border-black/10 bg-white/35 p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="font-serif text-lg tracking-wide">
                      {currentYear} 年
                    </div>
                    <div className="mt-1 text-xs text-black/60">
                      十二月平铺 · 今日以朱砂圆印标注
                    </div>
                  </div>
                  <div className="rounded-2xl border border-black/10 bg-white/25 px-4 py-2 text-xs text-black/70">
                    <span className="text-black/55">今日：</span>
                    {tISO}
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {Array.from({ length: 12 }).map((_, monthIndex0) => {
                    const weeks = monthMatrix(currentYear, monthIndex0);
                    return (
                      <div
                        key={monthIndex0}
                        className="rounded-3xl border border-black/10 bg-[#F5F2E9]/45 p-4"
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="font-serif text-sm tracking-wide">
                            {monthTitleTC[monthIndex0]}
                          </div>
                          <div className="text-[11px] text-black/50">
                            {String(monthIndex0 + 1).padStart(2, "0")}
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] text-black/60">
                          {weekdayCN.map((w) => (
                            <div key={w} className="py-1">
                              {w}
                            </div>
                          ))}
                        </div>

                        <div className="mt-1 grid grid-cols-7 gap-1">
                          {weeks.flat().map((day, idx) => {
                            const isToday =
                              day !== null &&
                              todayYMD.y === currentYear &&
                              todayYMD.m === monthIndex0 &&
                              todayYMD.d === day;
                            const iso =
                              day === null ? null : toISODate(currentYear, monthIndex0, day);
                            return (
                              <div
                                key={idx}
                                className="flex items-center justify-center py-1"
                              >
                                {day === null ? (
                                  <div className="h-6 w-6" />
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!iso) return;
                                      setTodoDateISO(iso);
                                      jump("todo");
                                    }}
                                    className="relative flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-black/5"
                                    aria-label={`打开 ${iso} 的今日圣旨`}
                                  >
                                    {isToday && (
                                      <div className="absolute inset-0 rounded-full border border-[#B23A3A]/35 bg-[#B23A3A]/10" />
                                    )}
                                    <div
                                      className={[
                                        "relative text-[11px] tabular-nums",
                                        isToday ? "text-[#7A1E1E]" : "text-black/75",
                                      ].join(" ")}
                                    >
                                      {day}
                                    </div>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 今日圣旨 */}
          {active === "todo" && (
            <section className="max-w-3xl">
              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-sm font-medium">今日圣旨</div>
                      {todoDateMark !== "today" && (
                        <span className="rounded-full border border-black/10 bg-white/25 px-2 py-0.5 text-[11px] text-black/60">
                          {todoDateMark === "future" ? "预" : "史"}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-black/65">
                      <span className="font-serif tracking-wide">
                        {formatISOToCN(todoDateISO)}
                      </span>
                      <span className="mx-2 text-black/30">·</span>
                      速记要办的大事，勾选以示已办。
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTodoDateISO((p) => addDaysISO(p, -1))}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      ‹ 前一日
                    </button>
                    <button
                      type="button"
                      onClick={() => setTodoDateISO(tISO)}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      回今日
                    </button>
                    <button
                      type="button"
                      onClick={() => setTodoDateISO((p) => addDaysISO(p, 1))}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      后一日 ›
                    </button>
                    <div className="ml-1 text-xs text-black/60">
                      共 {todosForSelectedDate.length} 条
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex gap-2">
                  <input
                    value={todoDraft}
                    onChange={(e) => setTodoDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addTodo();
                    }}
                    placeholder="写下今日圣旨…"
                    className="flex-1 rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none ring-black/10 placeholder:text-black/35 focus:ring-2"
                  />
                  <button
                    type="button"
                    onClick={addTodo}
                    className="rounded-2xl bg-[#2C2C2C] px-4 py-3 text-sm text-[#F5F2E9] transition hover:opacity-90"
                  >
                    颁布
                  </button>
                </div>

                <div className="mt-6 space-y-2">
                  {todosForSelectedDate.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/15 bg-white/20 p-5 text-sm text-black/55">
                      此日尚无圣旨。
                    </div>
                  ) : (
                    todosForSelectedDate.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-start gap-3 rounded-2xl border border-black/10 bg-white/35 px-4 py-3"
                      >
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={(e) =>
                            setTodoByDate((prev) => {
                              const list = prev[todoDateISO] ?? [];
                              return {
                                ...prev,
                                [todoDateISO]: list.map((x) =>
                                  x.id === t.id ? { ...x, done: e.target.checked } : x,
                                ),
                              };
                            })
                          }
                          className="mt-1 h-4 w-4 accent-[#2C2C2C]"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={[
                              "text-sm leading-6",
                              t.done ? "line-through text-black/45" : "",
                            ].join(" ")}
                          >
                            {t.text}
                          </div>
                          <div className="text-[11px] text-black/40">
                            {new Date(t.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setTodoByDate((prev) => {
                              const list = prev[todoDateISO] ?? [];
                              const nextList = list.filter((x) => x.id !== t.id);
                              const next = { ...prev, [todoDateISO]: nextList };
                              if (nextList.length === 0) delete next[todoDateISO];
                              return next;
                            })
                          }
                          className="rounded-xl px-2 py-1 text-xs text-black/55 hover:bg-black/5"
                        >
                          诛
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 龙体安康 */}
          {active === "health" && (
            <section className="max-w-3xl">
              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-sm font-medium">龙体安康</div>
                      {healthDateMark !== "today" && (
                        <span className="rounded-full border border-black/10 bg-white/25 px-2 py-0.5 text-[11px] text-black/60">
                          {healthDateMark === "future" ? "预" : "史"}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-black/65">
                      <span className="font-serif tracking-wide">
                        {formatISOToCN(healthDateISO)}
                      </span>
                      <span className="mx-2 text-black/30">·</span>
                      体重、睡眠与运动，按日存档。
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHealthDateISO((p) => addDaysISO(p, -1))}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      ‹ 前一日
                    </button>
                    <button
                      type="button"
                      onClick={() => setHealthDateISO(tISO)}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      回今日
                    </button>
                    <button
                      type="button"
                      onClick={() => setHealthDateISO((p) => addDaysISO(p, 1))}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      后一日 ›
                    </button>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <label className="rounded-2xl border border-black/10 bg-white/30 p-4">
                    <div className="text-xs text-black/60">体重（kg）</div>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={healthForSelectedDate.weightKg ?? ""}
                      onChange={(e) =>
                        setHealthField(
                          healthDateISO,
                          "weightKg",
                          clampWeight2OrNull(e.target.value),
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                      placeholder="如 68.50"
                    />
                  </label>

                  <label className="rounded-2xl border border-black/10 bg-white/30 p-4">
                    <div className="text-xs text-black/60">睡眠（小时）</div>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min="0"
                      value={healthForSelectedDate.sleepHours ?? ""}
                      onChange={(e) =>
                        setHealthField(
                          healthDateISO,
                          "sleepHours",
                          clampNumberOrNull(e.target.value),
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                      placeholder="如 7.5"
                    />
                  </label>

                  <label className="rounded-2xl border border-black/10 bg-white/30 p-4">
                    <div className="text-xs text-black/60">运动（分钟）</div>
                    <input
                      inputMode="numeric"
                      value={healthForSelectedDate.exerciseMinutes ?? ""}
                      onChange={(e) =>
                        setHealthField(
                          healthDateISO,
                          "exerciseMinutes",
                          clampNumberOrNull(e.target.value),
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                      placeholder="如 30"
                    />
                  </label>
                </div>

                <div className="mt-6 rounded-2xl border border-black/10 bg-white/25 p-4 text-sm text-black/70">
                  <div className="text-xs tracking-[0.2em] text-black/55">小结</div>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <span className="text-black/55">体重：</span>
                      {healthForSelectedDate.weightKg === null
                        ? "—"
                        : `${healthForSelectedDate.weightKg.toFixed(2)} kg`}
                    </div>
                    <div>
                      <span className="text-black/55">睡眠：</span>
                      {healthForSelectedDate.sleepHours === null
                        ? "—"
                        : `${healthForSelectedDate.sleepHours.toFixed(1)} h`}
                    </div>
                    <div>
                      <span className="text-black/55">运动：</span>
                      {healthForSelectedDate.exerciseMinutes === null
                        ? "—"
                        : `${healthForSelectedDate.exerciseMinutes} min`}
                    </div>
                  </div>
                </div>

                <div className="mt-8 rounded-3xl border border-black/10 bg-white/30 p-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium">趋势看板</div>
                      <div className="mt-1 text-xs text-black/60">
                        悬停（或点按）折线点，可见具体日期与数值。
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {(
                        [
                          { key: "week", label: "周" },
                          { key: "month", label: "月" },
                          { key: "year", label: "年" },
                        ] as const
                      ).map((opt) => {
                        const selected = healthRange === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setHealthRange(opt.key)}
                            className={[
                              "rounded-2xl px-3 py-2 transition",
                              selected
                                ? "bg-black/5 ring-1 ring-black/10"
                                : "border border-black/10 bg-white/25 hover:bg-black/5",
                            ].join(" ")}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-6">
                    <div className="rounded-2xl border border-black/10 bg-[#F5F2E9]/35 p-4">
                      <div className="mb-2 flex items-baseline justify-between gap-4">
                        <div className="font-serif text-sm tracking-wide">体重趋势</div>
                        <div className="text-[11px] text-black/50">
                          {healthChartDomain.start} ～ {healthChartDomain.end}
                        </div>
                      </div>
                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={healthChartData} margin={{ left: 8, right: 12, top: 8, bottom: 0 }}>
                            <CartesianGrid stroke="rgba(44,44,44,0.08)" vertical={false} />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 11, fill: "rgba(44,44,44,0.6)" }}
                              axisLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              tickLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              interval="preserveStartEnd"
                              minTickGap={12}
                            />
                            <YAxis
                              tick={{ fontSize: 11, fill: "rgba(44,44,44,0.6)" }}
                              axisLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              tickLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              width={40}
                            />
                            <Tooltip
                              content={({ active: a, payload, label }) => {
                                if (!a || !payload || payload.length === 0) return null;
                                const p = payload[0]?.payload as any;
                                const v = p?.weight;
                                if (v === null || v === undefined) {
                                  return (
                                    <div className="rounded-2xl border border-black/10 bg-[#F5F2E9]/90 px-3 py-2 text-xs text-black/70 shadow-sm">
                                      <div className="font-serif">{p?.iso ?? label}</div>
                                      <div className="mt-1 text-black/50">无记录</div>
                                    </div>
                                  );
                                }
                                return (
                                  <div className="rounded-2xl border border-black/10 bg-[#F5F2E9]/90 px-3 py-2 text-xs text-black/70 shadow-sm">
                                    <div className="font-serif">{p?.iso ?? label}</div>
                                    <div className="mt-1">
                                      <span className="text-black/55">体重：</span>
                                      <span className="font-medium">{Number(v).toFixed(2)} kg</span>
                                    </div>
                                  </div>
                                );
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="weight"
                              stroke="rgba(44,44,44,0.55)"
                              strokeWidth={1.5}
                              dot={{ r: 2, stroke: "rgba(44,44,44,0.4)", strokeWidth: 1, fill: "rgba(245,242,233,0.9)" }}
                              activeDot={{ r: 4, stroke: "rgba(178,58,58,0.45)", strokeWidth: 1.5, fill: "rgba(178,58,58,0.15)" }}
                              connectNulls={false}
                              isAnimationActive={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-black/10 bg-[#F5F2E9]/35 p-4">
                      <div className="mb-2 flex items-baseline justify-between gap-4">
                        <div className="font-serif text-sm tracking-wide">睡眠趋势</div>
                        <div className="text-[11px] text-black/50">
                          {healthChartDomain.start} ～ {healthChartDomain.end}
                        </div>
                      </div>
                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={healthChartData} margin={{ left: 8, right: 12, top: 8, bottom: 0 }}>
                            <CartesianGrid stroke="rgba(44,44,44,0.08)" vertical={false} />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 11, fill: "rgba(44,44,44,0.6)" }}
                              axisLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              tickLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              interval="preserveStartEnd"
                              minTickGap={12}
                            />
                            <YAxis
                              tick={{ fontSize: 11, fill: "rgba(44,44,44,0.6)" }}
                              axisLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              tickLine={{ stroke: "rgba(44,44,44,0.12)" }}
                              width={40}
                            />
                            <Tooltip
                              content={({ active: a, payload, label }) => {
                                if (!a || !payload || payload.length === 0) return null;
                                const p = payload[0]?.payload as any;
                                const v = p?.sleep;
                                if (v === null || v === undefined) {
                                  return (
                                    <div className="rounded-2xl border border-black/10 bg-[#F5F2E9]/90 px-3 py-2 text-xs text-black/70 shadow-sm">
                                      <div className="font-serif">{p?.iso ?? label}</div>
                                      <div className="mt-1 text-black/50">无记录</div>
                                    </div>
                                  );
                                }
                                return (
                                  <div className="rounded-2xl border border-black/10 bg-[#F5F2E9]/90 px-3 py-2 text-xs text-black/70 shadow-sm">
                                    <div className="font-serif">{p?.iso ?? label}</div>
                                    <div className="mt-1">
                                      <span className="text-black/55">睡眠：</span>
                                      <span className="font-medium">{Number(v).toFixed(1)} h</span>
                                    </div>
                                  </div>
                                );
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="sleep"
                              stroke="rgba(178,58,58,0.45)"
                              strokeWidth={1.5}
                              dot={{ r: 2, stroke: "rgba(178,58,58,0.35)", strokeWidth: 1, fill: "rgba(245,242,233,0.9)" }}
                              activeDot={{ r: 4, stroke: "rgba(178,58,58,0.55)", strokeWidth: 1.5, fill: "rgba(178,58,58,0.15)" }}
                              connectNulls={false}
                              isAnimationActive={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 五载春秋 */}
          {active === "diary" && (
            <section className="max-w-4xl">
              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">五载春秋</div>
                    <div className="mt-1 text-xs text-black/65">
                      <span className="font-serif tracking-wide">
                        {formatISOToCNMonthDay(diaryCursorISO)}
                      </span>
                      <span className="mx-2 text-black/30">·</span>
                      同日异年，纵观五载。
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDiaryCursorISO((p) => addDaysISO(p, -1))}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      ‹ 前一日
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiaryCursorISO(tISO)}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      回今日
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiaryCursorISO((p) => addDaysISO(p, 1))}
                      className="rounded-2xl border border-black/10 bg-white/25 px-3 py-2 text-xs text-black/70 transition hover:bg-black/5"
                    >
                      后一日 ›
                    </button>
                  </div>
                </div>

                <div className="mt-6 space-y-4">
                  {diaryYears.map((year) => {
                    const delta = year - diaryCenterYear;
                    const tag =
                      delta === -2
                        ? "往昔"
                        : delta === -1
                          ? "去年"
                          : delta === 0
                            ? "如今"
                            : delta === 1
                              ? "来年"
                              : "远方";
                    return (
                    <div
                      key={year}
                      className="rounded-3xl border border-black/10 bg-white/25 p-4"
                    >
                      <div className="flex gap-4">
                        <div className="w-20 shrink-0 pt-1 text-center font-serif">
                          <div className="text-xs tracking-[0.12em] text-black/60">
                            {year} · {tag}
                          </div>
                          <div className="mt-1 text-[11px] text-black/45">
                            {diaryMonthDayKey}
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div
                            className={[
                              "rounded-2xl border border-black/10 px-4 py-3",
                              "bg-[#F5F2E9]/60",
                              // subtle stationery texture
                              "bg-[repeating-linear-gradient(0deg,rgba(44,44,44,0.035)_0px,rgba(44,44,44,0.035)_1px,transparent_1px,transparent_24px)]",
                            ].join(" ")}
                          >
                            <textarea
                              value={diaryTextsByYear[year]}
                              onChange={(e) => setDiaryText(year, e.target.value)}
                              placeholder="落笔于此…"
                              className="h-28 w-full resize-none bg-transparent text-sm leading-7 outline-none placeholder:text-black/35"
                            />
                            <div className="mt-2 border-b border-dashed border-black/15" />
                          </div>
                          <div className="mt-2 text-[11px] text-black/45">
                            存储键：{`diary-${year}-${diaryMonthDayKey}`}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 内务府账目 */}
          {active === "finance" && (
            <section className="max-w-4xl">
              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">收支速记</div>
                    <div className="mt-1 text-xs text-black/60">
                      支持多账户、多币种；汇率手动输入，统一折算人民币记账。
                    </div>
                  </div>
                  <div className="rounded-2xl border border-black/10 bg-white/25 px-4 py-2 text-xs text-black/70">
                    <span className="text-black/55">入(￥)：</span>
                    {financeSummary.income.toFixed(2)}{" "}
                    <span className="ml-2 text-black/55">出(￥)：</span>
                    {financeSummary.expense.toFixed(2)}{" "}
                    <span className="ml-2 text-black/55">结余：</span>
                    {financeSummary.net.toFixed(2)}
                    <div className="mt-1 text-[11px] text-black/50">
                      外币入(折￥)：{financeSummary.fxIncomeCNY.toFixed(2)} · 外币出(折￥)：
                      {financeSummary.fxExpenseCNY.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="md:col-span-6 rounded-2xl border border-black/10 bg-white/25 p-3">
                    <div className="text-xs text-black/60">按月查看</div>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFinanceViewMonthISO((m) => shiftMonthISO(m, -1))}
                        className="rounded-xl border border-black/10 bg-white/40 px-2 py-1 text-xs text-black/70 hover:bg-black/5"
                      >
                        ‹
                      </button>
                      <input
                        type="month"
                        value={financeViewMonthISO}
                        onChange={(e) => setFinanceViewMonthISO(e.target.value)}
                        className="rounded-xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-black/10"
                      />
                      <button
                        type="button"
                        onClick={() => setFinanceViewMonthISO((m) => shiftMonthISO(m, 1))}
                        className="rounded-xl border border-black/10 bg-white/40 px-2 py-1 text-xs text-black/70 hover:bg-black/5"
                      >
                        ›
                      </button>
                    </div>
                  </div>
                  <div className="md:col-span-6 rounded-2xl border border-black/10 bg-white/25 p-3">
                    <div className="text-xs text-black/60">账目分类</div>
                    <select
                      value={financeViewBookId}
                      onChange={(e) => setFinanceViewBookId(e.target.value)}
                      className="mt-2 w-full rounded-xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    >
                      <option value="all">全部分类</option>
                      {financeBooks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-12">
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">日期</div>
                    <input
                      type="date"
                      value={financeDraft.dateISO}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({ ...p, dateISO: e.target.value }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">类型</div>
                    <select
                      value={financeDraft.type}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({
                          ...p,
                          type: e.target.value as FinanceType,
                        }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    >
                      <option value="expense">支出</option>
                      <option value="income">收入</option>
                    </select>
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">金额</div>
                    <input
                      inputMode="decimal"
                      value={financeDraft.amount}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({ ...p, amount: e.target.value }))
                      }
                      placeholder="如 88.00"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">货币单位</div>
                    <select
                      value={financeDraft.currency}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({
                          ...p,
                          currency: e.target.value as CurrencyCode,
                          exchangeRateToCNY:
                            e.target.value === "CNY" ? "1" : p.exchangeRateToCNY || "",
                        }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    >
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">汇率 (1单位兑人民币)</div>
                    <input
                      inputMode="decimal"
                      value={financeDraft.exchangeRateToCNY}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({
                          ...p,
                          exchangeRateToCNY: e.target.value,
                        }))
                      }
                      disabled={financeDraft.currency === "CNY"}
                      placeholder={financeDraft.currency === "CNY" ? "人民币固定 1" : "如 7.24"}
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none placeholder:text-black/35 disabled:cursor-not-allowed disabled:opacity-60 focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">来源</div>
                    <input
                      value={financeDraft.source}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({ ...p, source: e.target.value }))
                      }
                      placeholder="如：工资、客户回款、超市、房租"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">资金流向（账户）</div>
                    <select
                      value={financeDraft.accountId}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({ ...p, accountId: e.target.value }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    >
                      {financeAccounts.length === 0 ? (
                        <option value="">请先新增账户</option>
                      ) : (
                        financeAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))
                      )}
                    </select>
                    <div className="mt-1 text-[11px] text-black/45">
                      收入流入该账户，支出从该账户流出。
                    </div>
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">记入账目</div>
                    <select
                      value={financeDraft.bookId}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({ ...p, bookId: e.target.value }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    >
                      {financeBooks.length === 0 ? (
                        <option value="">请先新建账目</option>
                      ) : (
                        financeBooks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))
                      )}
                    </select>
                  </label>

                  <div className="md:col-span-3">
                    <div className="text-xs text-black/60">操作</div>
                    <button
                      type="button"
                      onClick={addFinance}
                      className="mt-2 w-full rounded-2xl bg-[#2C2C2C] px-4 py-2 text-sm text-[#F5F2E9] transition hover:opacity-90"
                    >
                      入账
                    </button>
                  </div>

                  <label className="md:col-span-12">
                    <div className="text-xs text-black/60">备注</div>
                    <input
                      value={financeDraft.note}
                      onChange={(e) =>
                        setFinanceDraft((p) => ({ ...p, note: e.target.value }))
                      }
                      placeholder="如：赏银 / 采买 / 俸禄…"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                </div>

                <div className="mt-6 rounded-2xl border border-black/10 bg-white/20 p-4">
                  <div className="text-xs text-black/60">账户设置</div>
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
                    <label className="md:col-span-5">
                      <div className="text-xs text-black/60">账户名称</div>
                      <input
                        value={financeAccountDraft.name}
                        onChange={(e) =>
                          setFinanceAccountDraft((p) => ({ ...p, name: e.target.value }))
                        }
                        placeholder="如：招商银行卡 / 微信 / 支付宝"
                        className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                      />
                    </label>
                    <label className="md:col-span-4">
                      <div className="text-xs text-black/60">初始余额(￥)</div>
                      <input
                        inputMode="decimal"
                        value={financeAccountDraft.initialBalance}
                        onChange={(e) =>
                          setFinanceAccountDraft((p) => ({
                            ...p,
                            initialBalance: e.target.value,
                          }))
                        }
                        placeholder="可为空，默认0"
                        className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                      />
                    </label>
                    <div className="md:col-span-3">
                      <div className="text-xs text-black/60">操作</div>
                      <button
                        type="button"
                        onClick={addFinanceAccount}
                        className="mt-2 w-full rounded-2xl border border-black/15 bg-white/35 px-4 py-2 text-sm text-black/75 transition hover:bg-white/60"
                      >
                        新增账户
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mt-6 rounded-2xl border border-black/10 bg-white/20 p-4">
                  <div className="text-xs text-black/60">账目设置（特殊事项）</div>
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
                    <label className="md:col-span-9">
                      <div className="text-xs text-black/60">新建账目名称</div>
                      <input
                        value={financeBookDraftName}
                        onChange={(e) => setFinanceBookDraftName(e.target.value)}
                        placeholder="如：旅游 / 装修 / 婚礼"
                        className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                      />
                    </label>
                    <div className="md:col-span-3">
                      <div className="text-xs text-black/60">操作</div>
                      <button
                        type="button"
                        onClick={addFinanceBook}
                        className="mt-2 w-full rounded-2xl border border-black/15 bg-white/35 px-4 py-2 text-sm text-black/75 transition hover:bg-white/60"
                      >
                        新建账目
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {financeBooks.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center gap-2 rounded-xl border border-black/10 bg-white/35 px-3 py-1.5 text-xs"
                      >
                        <span>{b.name}</span>
                        <button
                          type="button"
                          onClick={() => removeFinanceBook(b.id)}
                          className="rounded px-1 text-black/45 hover:bg-black/5"
                          title="有账目关联时不可删除"
                        >
                          删
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-6 rounded-2xl border border-black/10 bg-white/20 p-4">
                  <div className="text-xs text-black/60">账户实时余额（人民币）</div>
                  <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                    {financeAccountBalances.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-black/15 px-3 py-2 text-xs text-black/50">
                        尚无账户，请先新增。
                      </div>
                    ) : (
                      financeAccountBalances.map((acc) => (
                        <div
                          key={acc.id}
                          className="flex items-center justify-between rounded-xl border border-black/10 bg-white/35 px-3 py-2 text-sm"
                        >
                          <div className="min-w-0">
                            <div className="truncate">{acc.name}</div>
                            <div className="text-[11px] text-black/45">
                              初始 {acc.initialBalance.toFixed(2)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="font-medium">{acc.balance.toFixed(2)}</div>
                            <button
                              type="button"
                              onClick={() => removeFinanceAccount(acc.id)}
                              className="rounded-lg px-2 py-1 text-[11px] text-black/50 hover:bg-black/5"
                              title="有账目关联时不可删除"
                            >
                              删
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-6 space-y-2">
                  {financeForView.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/15 bg-white/20 p-5 text-sm text-black/55">
                      当前月份/分类下尚无账目。
                    </div>
                  ) : (
                    financeForView.map((it) => (
                      <div
                        key={it.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white/35 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm">
                            <span className="text-black/55">{it.dateISO}</span>{" "}
                            <span className="mx-2 text-black/30">·</span>{" "}
                            <span className={it.type === "income" ? "text-emerald-800" : "text-rose-800"}>
                              {it.type === "income" ? "入" : "出"}
                            </span>{" "}
                            <span className="ml-2 font-medium">
                              {it.amount.toFixed(2)} {it.currency}
                            </span>
                            <span className="ml-2 text-xs text-black/55">
                              折￥{it.amountCNY.toFixed(2)}
                            </span>
                          </div>
                          <div className="truncate text-xs text-black/55">
                            账目：{financeBooks.find((x) => x.id === it.bookId)?.name ?? "日常总账"}
                            {" · "}
                            来源：{it.source || "未填"} · 账户：
                            {financeAccounts.find((x) => x.id === it.accountId)?.name ?? "未分配"}
                            {" · "}
                            备注：{it.note || "（无备注）"}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="text-[11px] text-black/40">
                            {new Date(it.createdAt).toLocaleString()}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setFinance((prev) => prev.filter((x) => x.id !== it.id))
                            }
                            className="rounded-xl px-2 py-1 text-xs text-black/55 hover:bg-black/5"
                          >
                            删
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 观澜阁 / 琅嬛记 */}
          {active === "guanlan" && (
            <section className="max-w-5xl">
              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">观澜阁</div>
                    <div className="mt-1 text-xs text-black/65">
                      书影音艺，尽收一阁。添一笔，便是繁华一寸。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetGuanlanDraft();
                      setGuanlanModalOpen(true);
                    }}
                    className="rounded-2xl bg-[#2C2C2C] px-4 py-3 text-sm text-[#F5F2E9] transition hover:opacity-90"
                  >
                    添笔
                  </button>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {(
                      [
                        { key: "book", label: "书卷", count: guanlanCounts.book },
                        { key: "film", label: "光影", count: guanlanCounts.film },
                        { key: "theatre", label: "梨园", count: guanlanCounts.theatre },
                      ] as const
                    ).map((t) => {
                      const selected = guanlanCategory === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setGuanlanCategory(t.key)}
                          className={[
                            "rounded-2xl px-4 py-2 text-sm transition",
                            selected
                              ? "bg-black/5 ring-1 ring-black/10"
                              : "border border-black/10 bg-white/25 hover:bg-black/5",
                          ].join(" ")}
                        >
                          <span className="font-serif tracking-wide">{t.label}</span>
                          <span className="ml-2 text-xs text-black/55">({t.count})</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-xs text-black/60">
                    已收录：书卷 {guanlanCounts.book} · 光影 {guanlanCounts.film} · 梨园{" "}
                    {guanlanCounts.theatre}
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {guanlanFiltered.length === 0 ? (
                    <div className="md:col-span-2 rounded-2xl border border-dashed border-black/15 bg-white/20 p-6 text-sm text-black/55">
                      此类尚无藏品。点“添笔”写下第一条。
                    </div>
                  ) : (
                    guanlanFiltered.map((e) => (
                      <div
                        key={e.id}
                        className={[
                          "rounded-3xl border border-black/15 bg-white/35 p-5",
                          "shadow-[0_1px_0_rgba(44,44,44,0.04)]",
                        ].join(" ")}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-serif text-base leading-7">
                              {e.title}
                            </div>
                            <div className="mt-1 text-xs text-black/55">
                              {e.category === "book" &&
                                `出版社：${e.publisher || "—"} · 出版：${e.publishDate || "—"} · 阅读：${e.consumedDate || "—"} · ISBN：${e.isbn || "—"}`}
                              {e.category === "film" &&
                                `导演/制片：${e.directorOrProducer || "—"} · 上映：${e.releaseDate || "—"} · 观看：${e.consumedDate || "—"}`}
                              {e.category === "theatre" &&
                                `剧团/主演：${e.troupeOrLead || "—"} · 演出：${e.showDateTime || "—"} · 观看：${e.consumedDate || "—"} · 剧场：${e.venue || "—"}`}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setGuanlan((prev) => prev.filter((x) => x.id !== e.id))}
                            className="rounded-xl px-2 py-1 text-xs text-black/55 hover:bg-black/5"
                          >
                            删
                          </button>
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-1">
                            {([1, 2, 3, 4, 5] as const).map((i) => {
                              const on = i <= e.rating;
                              return (
                                <span
                                  key={i}
                                  className={[
                                    "select-none text-sm",
                                    on ? "text-[#B23A3A]/80" : "text-black/25",
                                  ].join(" ")}
                                  aria-hidden="true"
                                >
                                  ★
                                </span>
                              );
                            })}
                            <span className="ml-2 text-xs text-black/55">
                              {e.rating.toFixed(1)}
                            </span>
                          </div>
                          <div className="text-[11px] text-black/40">
                            {new Date(e.createdAt).toLocaleString()}
                          </div>
                        </div>

                        <div className="mt-4 rounded-2xl border border-black/10 bg-[#F5F2E9]/55 p-4">
                          <div className="whitespace-pre-wrap text-sm leading-7 text-black/75">
                            {e.notes?.trim() ? e.notes : "（无心得）"}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {guanlanModalOpen && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-8"
                  role="dialog"
                  aria-modal="true"
                >
                  <div className="w-full max-w-2xl rounded-3xl border border-black/10 bg-[#F5F2E9] p-6 shadow-lg">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium">添笔</div>
                        <div className="mt-1 text-xs text-black/60">
                          {guanlanCategory === "book"
                            ? "书卷"
                            : guanlanCategory === "film"
                              ? "光影"
                              : "梨园"}
                          · 记一则
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setGuanlanModalOpen(false)}
                        className="rounded-2xl border border-black/10 bg-white/30 px-3 py-2 text-xs text-black/70 hover:bg-black/5"
                      >
                        收笔
                      </button>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
                      <label className="md:col-span-12">
                        <div className="text-xs text-black/60">
                          {guanlanCategory === "book"
                            ? "书名"
                            : guanlanCategory === "film"
                              ? "片名"
                              : "剧名"}
                        </div>
                        <input
                          value={guanlanDraft.title}
                          onChange={(e) =>
                            setGuanlanDraft((p) => ({ ...p, title: e.target.value }))
                          }
                          className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                          placeholder="题名落款…"
                        />
                      </label>

                      {guanlanCategory === "book" && (
                        <>
                          <label className="md:col-span-4">
                            <div className="text-xs text-black/60">阅读日期</div>
                            <input
                              type="date"
                              value={guanlanDraft.consumedDate}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  consumedDate: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                            />
                          </label>
                          <label className="md:col-span-5">
                            <div className="text-xs text-black/60">出版社</div>
                            <input
                              value={guanlanDraft.publisher}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  publisher: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                              placeholder="如：中华书局"
                            />
                          </label>
                          <label className="md:col-span-3">
                            <div className="text-xs text-black/60">出版时间</div>
                            <input
                              type="date"
                              value={guanlanDraft.publishDate}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  publishDate: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                            />
                          </label>
                          <label className="md:col-span-3">
                            <div className="text-xs text-black/60">ISBN</div>
                            <input
                              value={guanlanDraft.isbn}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({ ...p, isbn: e.target.value }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                              placeholder="可空"
                            />
                          </label>
                        </>
                      )}

                      {guanlanCategory === "film" && (
                        <>
                          <label className="md:col-span-5">
                            <div className="text-xs text-black/60">导演/制片</div>
                            <input
                              value={guanlanDraft.directorOrProducer}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  directorOrProducer: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                              placeholder="如：某某"
                            />
                          </label>
                          <label className="md:col-span-4">
                            <div className="text-xs text-black/60">上映时间</div>
                            <input
                              type="date"
                              value={guanlanDraft.releaseDate}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  releaseDate: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                            />
                          </label>
                          <label className="md:col-span-3">
                            <div className="text-xs text-black/60">观看日期</div>
                            <input
                              type="date"
                              value={guanlanDraft.consumedDate}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  consumedDate: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                            />
                          </label>
                        </>
                      )}

                      {guanlanCategory === "theatre" && (
                        <>
                          <label className="md:col-span-5">
                            <div className="text-xs text-black/60">剧团/主演</div>
                            <input
                              value={guanlanDraft.troupeOrLead}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  troupeOrLead: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                              placeholder="如：某某"
                            />
                          </label>
                          <label className="md:col-span-4">
                            <div className="text-xs text-black/60">演出时间</div>
                            <input
                              type="date"
                              value={guanlanDraft.showDateTime}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  showDateTime: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                            />
                          </label>
                          <label className="md:col-span-3">
                            <div className="text-xs text-black/60">观看日期</div>
                            <input
                              type="date"
                              value={guanlanDraft.consumedDate}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({
                                  ...p,
                                  consumedDate: e.target.value,
                                }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                            />
                          </label>
                          <label className="md:col-span-3">
                            <div className="text-xs text-black/60">剧场地点</div>
                            <input
                              value={guanlanDraft.venue}
                              onChange={(e) =>
                                setGuanlanDraft((p) => ({ ...p, venue: e.target.value }))
                              }
                              className="mt-2 w-full rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                              placeholder="如：某某剧院"
                            />
                          </label>
                        </>
                      )}

                      <div className="md:col-span-12">
                        <div className="text-xs text-black/60">评分</div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl border border-black/10 bg-white/30 px-4 py-3">
                          {([1, 2, 3, 4, 5] as const).map((i) => {
                            const on = i <= guanlanDraft.rating;
                            return (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setGuanlanDraft((p) => ({ ...p, rating: i }))}
                                className={[
                                  "rounded-xl px-2 py-1 text-sm transition",
                                  on ? "text-[#B23A3A]/85" : "text-black/25 hover:text-black/45",
                                ].join(" ")}
                                aria-label={`评分 ${i} 星`}
                              >
                                ★
                              </button>
                            );
                          })}
                          <div className="ml-1 text-xs text-black/55">
                            {guanlanDraft.rating.toFixed(1)} / 5.0
                          </div>
                        </div>
                      </div>

                      <label className="md:col-span-12">
                        <div className="text-xs text-black/60">评价心得</div>
                        <textarea
                          value={guanlanDraft.notes}
                          onChange={(e) =>
                            setGuanlanDraft((p) => ({ ...p, notes: e.target.value }))
                          }
                          className="mt-2 h-40 w-full resize-none rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm leading-7 outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                          placeholder="写下所思所感…"
                        />
                      </label>
                    </div>

                    <div className="mt-5 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setGuanlanModalOpen(false)}
                        className="rounded-2xl border border-black/10 bg-white/30 px-4 py-2 text-sm text-black/70 hover:bg-black/5"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={addGuanlanEntry}
                        className="rounded-2xl bg-[#2C2C2C] px-4 py-2 text-sm text-[#F5F2E9] transition hover:opacity-90"
                      >
                        落款入阁
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 万里行 / 旅行足迹 */}
          {active === "travel" && (
            <section className="max-w-5xl space-y-6">
              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="text-sm font-medium">万里行</div>
                <div className="mt-1 text-xs text-black/65">
                  录机票与高铁之号，标起讫之地。双图连线，一览足迹。
                </div>

                <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">票号代号</div>
                    <input
                      value={travelDraft.code}
                      onChange={(e) =>
                        setTravelDraft((p) => ({ ...p, code: e.target.value }))
                      }
                      placeholder="如 CA123 / G1234"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">起点</div>
                    <input
                      value={travelDraft.fromLabel}
                      onChange={(e) =>
                        setTravelDraft((p) => ({ ...p, fromLabel: e.target.value }))
                      }
                      placeholder="城市或机场所在城市"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">终点</div>
                    <input
                      value={travelDraft.toLabel}
                      onChange={(e) =>
                        setTravelDraft((p) => ({ ...p, toLabel: e.target.value }))
                      }
                      placeholder="城市或机场所在城市"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <div className="md:col-span-3">
                    <div className="text-xs text-black/60">类型</div>
                    <select
                      value={travelDraft.mode}
                      onChange={(e) =>
                        setTravelDraft((p) => ({
                          ...p,
                          mode: e.target.value as "flight" | "train",
                        }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    >
                      <option value="flight">航班</option>
                      <option value="train">高铁 / 铁路</option>
                    </select>
                  </div>
                  <label className="md:col-span-6">
                    <div className="text-xs text-black/60">出行时间（可选）</div>
                    <input
                      type="datetime-local"
                      value={travelDraft.travelAt}
                      onChange={(e) =>
                        setTravelDraft((p) => ({ ...p, travelAt: e.target.value }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-4 md:col-span-12">
                    <button
                      type="button"
                      disabled={travelBusy}
                      onClick={() => void addTravelTrip()}
                      className="rounded-2xl bg-[#2C2C2C] px-4 py-3 text-sm text-[#F5F2E9] transition hover:opacity-90 disabled:opacity-50"
                    >
                      {travelBusy ? "定位中…" : "添一笔"}
                    </button>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-black/65">
                      <input
                        type="checkbox"
                        checked={travelChinaDomesticOnly}
                        onChange={(e) => setTravelChinaDomesticOnly(e.target.checked)}
                        className="h-4 w-4 accent-[#2C2C2C]"
                      />
                      中国地图仅显示国内段（两端皆在中国）
                    </label>
                    <span className="text-xs text-black/55">
                      已录 {travelTrips.length} 条
                    </span>
                  </div>
                </div>

                {travelGeocodeError ? (
                  <div className="mt-4 rounded-2xl border border-[#B23A3A]/25 bg-[#B23A3A]/10 px-4 py-3 text-sm text-[#7A1E1E]">
                    {travelGeocodeError}
                    <span className="block text-xs text-black/55">
                      仍可保存本笔；若无坐标，地图上将不画线。请稍后在地名更精确时补录新条。
                    </span>
                  </div>
                ) : null}

                <div className="mt-6 space-y-3">
                  {travelTrips.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/15 bg-white/20 p-5 text-sm text-black/55">
                      尚无行程。填写票号与起终点后点「添一笔」。
                    </div>
                  ) : (
                    travelTrips.map((t) => (
                      <div
                        key={t.id}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-black/15 bg-white/35 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium">
                            {t.code}{" "}
                            <span className="text-black/45">
                              · {t.mode === "flight" ? "航班" : "铁路"}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-black/60">
                            {t.fromLabel} → {t.toLabel}
                          </div>
                          <div className="mt-1 text-[11px] text-black/45">
                            {t.travelAt ? (
                              <>
                                出行：
                                {new Date(t.travelAt).toLocaleString("zh-CN", {
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                })}
                                {" · "}
                              </>
                            ) : null}
                            {t.from && t.to
                              ? "已定位，地图可见连线"
                              : "未完全定位"}
                            {" · 录入："}
                            {new Date(t.createdAt).toLocaleString("zh-CN")}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setTravelTrips((prev) => prev.filter((x) => x.id !== t.id))
                          }
                          className="rounded-xl px-2 py-1 text-xs text-black/55 hover:bg-black/5"
                        >
                          删
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="text-sm font-medium">履痕 · 去过的地方</div>
                <div className="mt-1 text-xs text-black/65">
                  按国家与城市记下足迹，无需地图。国内可填省份，列表会按省聚类；国外仍为扁平城市列表。
                </div>

                <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">国家 / 地区</div>
                    <input
                      value={travelVisitedDraft.country}
                      onChange={(e) =>
                        setTravelVisitedDraft((p) => ({
                          ...p,
                          country: e.target.value,
                        }))
                      }
                      placeholder="如：中国、日本、新加坡"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">省份（国内选填）</div>
                    <input
                      value={travelVisitedDraft.province}
                      onChange={(e) =>
                        setTravelVisitedDraft((p) => ({
                          ...p,
                          province: e.target.value,
                        }))
                      }
                      placeholder="如：浙江、广东、北京市"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">城市 / 地点</div>
                    <input
                      value={travelVisitedDraft.city}
                      onChange={(e) =>
                        setTravelVisitedDraft((p) => ({ ...p, city: e.target.value }))
                      }
                      placeholder="如：杭州、京都"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">随记（可选）</div>
                    <input
                      value={travelVisitedDraft.memo}
                      onChange={(e) =>
                        setTravelVisitedDraft((p) => ({ ...p, memo: e.target.value }))
                      }
                      placeholder="一句备忘"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>
                  <div className="md:col-span-12 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={addTravelVisitedPlace}
                      className="rounded-2xl bg-[#2C2C2C] px-4 py-3 text-sm text-[#F5F2E9] transition hover:opacity-90"
                    >
                      记入履痕
                    </button>
                    <span className="text-xs text-black/55">
                      共 {travelVisited.length} 地
                    </span>
                  </div>
                </div>

                <div className="mt-6 space-y-6">
                  {travelVisited.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/15 bg-white/20 p-5 text-sm text-black/55">
                      暂无记录。填写国家与城市后点「记入履痕」。
                    </div>
                  ) : (
                    travelVisitedDisplayBlocks.map((block) => {
                      if (block.kind === "foreign") {
                        const { country, rows } = block;
                        return (
                          <div key={country}>
                            <div className="mb-2 font-serif text-sm tracking-wide text-black/75">
                              {country}
                              <span className="ml-2 text-xs font-normal text-black/45">
                                · {travelVisitedRegionHint.get(country) ?? "其它"}
                              </span>
                              <span className="ml-2 text-xs font-normal text-black/45">
                                ({rows.length})
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {rows.map((p) => (
                                <div
                                  key={p.id}
                                  className="group flex max-w-full items-start gap-2 rounded-2xl border border-black/12 bg-[#F5F2E9]/55 px-3 py-2 text-sm"
                                >
                                  <span className="text-black/80">{p.city}</span>
                                  {p.memo ? (
                                    <span className="text-xs text-black/50">
                                      · {p.memo}
                                    </span>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTravelVisited((prev) =>
                                        prev.filter((x) => x.id !== p.id),
                                      )
                                    }
                                    className="ml-1 shrink-0 rounded-lg px-1.5 text-[11px] text-black/40 opacity-70 hover:bg-black/5 hover:opacity-100"
                                  >
                                    删
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      }

                      const total = block.provinces.reduce((n, g) => n + g.rows.length, 0);
                      return (
                        <div key={block.country}>
                          <div className="mb-3 font-serif text-sm tracking-wide text-black/75">
                            {block.country}
                            <span className="ml-2 text-xs font-normal text-black/45">
                              · {travelVisitedRegionHint.get(block.country) ?? "国内"}
                            </span>
                            <span className="ml-2 text-xs font-normal text-black/45">
                              ({total})
                            </span>
                          </div>
                          <div className="space-y-4 border-l-2 border-black/10 pl-3">
                            {block.provinces.map(({ province, rows }) => (
                              <div key={`${block.country}-${province}`}>
                                <div className="mb-1.5 text-xs font-medium tracking-wide text-black/60">
                                  {province}
                                  <span className="ml-1.5 font-normal text-black/40">
                                    ({rows.length})
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {rows.map((p) => (
                                    <div
                                      key={p.id}
                                      className="group flex max-w-full items-start gap-2 rounded-2xl border border-black/12 bg-[#F5F2E9]/55 px-3 py-2 text-sm"
                                    >
                                      <span className="text-black/80">{p.city}</span>
                                      {p.memo ? (
                                        <span className="text-xs text-black/50">
                                          · {p.memo}
                                        </span>
                                      ) : null}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setTravelVisited((prev) =>
                                            prev.filter((x) => x.id !== p.id),
                                          )
                                        }
                                        className="ml-1 shrink-0 rounded-lg px-1.5 text-[11px] text-black/40 opacity-70 hover:bg-black/5 hover:opacity-100"
                                      >
                                        删
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="rounded-3xl border border-black/10 bg-white/30 p-5">
                <div className="text-sm text-black/70">
                  双地图在独立页面打开，避免主页面卡顿、瓦片加载失败。
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a
                    href="/travel/world"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-2xl bg-[#2C2C2C] px-4 py-3 text-sm text-[#F5F2E9] transition hover:opacity-90"
                  >
                    新窗口 · 世界地图
                  </a>
                  <a
                    href={
                      travelChinaDomesticOnly
                        ? "/travel/china?domestic=1"
                        : "/travel/china?domestic=0"
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-2xl border border-black/10 bg-white/40 px-4 py-3 text-sm text-[#2C2C2C] transition hover:bg-black/5"
                  >
                    新窗口 · 中国地图
                  </a>
                </div>
                <p className="mt-2 text-xs text-black/50">
                  数据来自本机同城存储；若新窗口空白，请先在上方「添一笔」保存至少一条有定位的行程。
                </p>
              </div>
            </section>
          )}

          {/* 御膳房 */}
          {active === "dining" && (
            <section className="max-w-5xl">
              <div className="rounded-3xl border border-black/10 bg-white/40 p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">御膳房</div>
                    <div className="mt-1 text-xs text-black/65">
                      记下吃饭地点、地址与所食之物；可一键打开地图查看店铺位置。
                    </div>
                  </div>
                  <div className="rounded-2xl border border-black/10 bg-white/25 px-4 py-2 text-xs text-black/70">
                    已录 {diningPlaces.length} 条
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
                  <label className="md:col-span-2">
                    <div className="text-xs text-black/60">日期</div>
                    <input
                      type="date"
                      value={diningDraft.dateISO}
                      onChange={(e) =>
                        setDiningDraft((p) => ({ ...p, dateISO: e.target.value }))
                      }
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">城市（区域）</div>
                    <input
                      value={diningDraft.city}
                      onChange={(e) =>
                        setDiningDraft((p) => ({ ...p, city: e.target.value }))
                      }
                      placeholder="如：东京 / 杭州 / Paris"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-3">
                    <div className="text-xs text-black/60">店铺名称</div>
                    <input
                      value={diningDraft.shopName}
                      onChange={(e) =>
                        setDiningDraft((p) => ({ ...p, shopName: e.target.value }))
                      }
                      placeholder="如：外婆家（湖滨店）"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-4">
                    <div className="text-xs text-black/60">地址</div>
                    <input
                      value={diningDraft.address}
                      onChange={(e) =>
                        setDiningDraft((p) => ({ ...p, address: e.target.value }))
                      }
                      placeholder="如：杭州市上城区延安路258号"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <label className="md:col-span-8">
                    <div className="text-xs text-black/60">吃了什么</div>
                    <input
                      value={diningDraft.ateWhat}
                      onChange={(e) =>
                        setDiningDraft((p) => ({ ...p, ateWhat: e.target.value }))
                      }
                      placeholder="如：东坡肉、龙井虾仁、米饭"
                      className="mt-2 w-full rounded-2xl border border-black/10 bg-[#F5F2E9]/60 px-4 py-3 text-sm outline-none placeholder:text-black/35 focus:ring-2 focus:ring-black/10"
                    />
                  </label>

                  <div className="md:col-span-4">
                    <div className="text-xs text-black/60">操作</div>
                    <button
                      type="button"
                      disabled={diningBusy}
                      onClick={() => void addDiningPlace()}
                      className="mt-2 w-full rounded-2xl bg-[#2C2C2C] px-4 py-3 text-sm text-[#F5F2E9] transition hover:opacity-90 disabled:opacity-50"
                    >
                      {diningBusy ? "定位中…" : "添一笔"}
                    </button>
                  </div>
                </div>

                {diningGeocodeError ? (
                  <div className="mt-4 rounded-2xl border border-[#B23A3A]/25 bg-[#B23A3A]/10 px-4 py-3 text-sm text-[#7A1E1E]">
                    {diningGeocodeError}
                  </div>
                ) : null}

                <div className="mt-6 rounded-2xl border border-black/10 bg-white/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs text-black/60">世界地图定位（Google Maps）</div>
                    <div className="text-[11px] text-black/45">
                      点击下方记录的「定位」可切换地图中心
                    </div>
                  </div>
                  {(() => {
                    const focused =
                      diningPlaces.find((x) => x.id === diningFocusedId) ?? diningPlaces[0];
                    if (!focused) {
                      return (
                        <div className="mt-3 rounded-xl border border-dashed border-black/15 px-3 py-8 text-center text-xs text-black/50">
                          暂无餐食记录，尚无法定位地图。
                        </div>
                      );
                    }
                    return (
                      <div className="mt-3 overflow-hidden rounded-2xl border border-black/10 bg-white/35">
                        <iframe
                          title="御膳房地图"
                          src={diningMapEmbedLink(focused)}
                          className="h-[360px] w-full"
                          loading="lazy"
                          referrerPolicy="no-referrer-when-downgrade"
                        />
                        <div className="border-t border-black/10 px-3 py-2 text-xs text-black/60">
                          当前：{focused.shopName} · {focused.address}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="mt-6 space-y-3">
                  {diningPlaces.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/15 bg-white/20 p-5 text-sm text-black/55">
                      尚无餐食打卡。填好店铺名称、地址和所食之物后点「添一笔」。
                    </div>
                  ) : (
                    diningPlaces.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-black/15 bg-white/35 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium">
                            {p.shopName}
                            <span className="ml-2 text-xs text-black/50">{p.dateISO}</span>
                          </div>
                          <div className="mt-1 text-xs text-black/65">{p.address}</div>
                          <div className="mt-1 text-xs text-black/65">城市：{p.city}</div>
                          <div className="mt-1 text-xs text-black/70">所食：{p.ateWhat}</div>
                          <div className="mt-1 text-[11px] text-black/45">
                            {p.location ? "已定位" : "未定位"} · 录入：
                            {new Date(p.createdAt).toLocaleString("zh-CN")}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDiningFocusedId(p.id)}
                            className="rounded-xl border border-black/15 bg-white/40 px-3 py-1.5 text-xs text-black/70 hover:bg-white/70"
                          >
                            定位
                          </button>
                          <a
                            href={diningMapLink(p)}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-xl border border-black/15 bg-white/40 px-3 py-1.5 text-xs text-black/70 hover:bg-white/70"
                          >
                            地图
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setDiningPlaces((prev) => prev.filter((x) => x.id !== p.id));
                              if (diningFocusedId === p.id) setDiningFocusedId("");
                            }}
                            className="rounded-xl px-2 py-1 text-xs text-black/55 hover:bg-black/5"
                          >
                            删
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
