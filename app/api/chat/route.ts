// Rule-based, READ-ONLY chatbot (POST /api/chat).
// Takes {"question": "..."} and returns {"answer": "...", "refused": true|false}.
// The answer comes only from a snapshot of live figures built here
// per request from lib/db + lib/calc — the chatbot itself
// (lib/chatbot.ts) is pure and never touches the database.
// Signed-in users only; no writes anywhere, no new tables, no env vars.

import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import {
  monthStartISO,
  partyOutstandingRows,
  profitLoss,
  stockReportRows,
} from "@/lib/calc";
import {
  getExpenseCategories,
  getExpenses,
  getInvoices,
  getPayments,
  getSettings,
} from "@/lib/db";
import { answerQuestion, type ChatSnapshot } from "@/lib/chatbot";
import { todayISO } from "@/lib/money";

/** Build the chatbot snapshot from live data. Money is integer paisa
 *  everywhere; quantities come from stock movements via
 *  stockReportRows; P&L comes from profitLoss (gross = sales - COGS,
 *  net = gross - expenses). All-time P&L runs from the earliest
 *  recorded date to today. */
async function buildChatSnapshot(today: string): Promise<ChatSnapshot> {
  const monthStart = monthStartISO(today);
  const [
    stockRows,
    outstanding,
    invoices,
    payments,
    expenses,
    categories,
    settings,
    profitToday,
    profitMonth,
  ] = await Promise.all([
    stockReportRows(),
    partyOutstandingRows(),
    getInvoices(),
    getPayments(),
    getExpenses(),
    getExpenseCategories(),
    getSettings(),
    profitLoss(today, today),
    profitLoss(monthStart, today),
  ]);

  const allDates = [
    ...invoices.map((i) => i.date),
    ...payments.map((p) => p.date),
    ...expenses.map((e) => e.date),
  ];
  const earliest = allDates.length > 0 ? [...allDates].sort()[0] : today;
  const profitAllTime = await profitLoss(earliest, today);

  const stockItems = stockRows.map((r) => ({
    name: r.product.name,
    code: r.product.code,
    unit: r.product.unit,
    qty: r.qty,
    value: r.value,
    low: r.low,
    purchaseRate: r.product.purchase_rate,
    saleRate: r.product.sale_rate,
  }));
  const totalStockValue = stockItems.reduce((sum, i) => sum + i.value, 0);
  const totalStockQty = stockItems.reduce((sum, i) => sum + i.qty, 0);

  const parties = outstanding.map((r) => ({
    name: r.party.name,
    balance: r.balance,
    totalBills: r.totalBills,
    paymentsReceived: r.paymentsReceived,
  }));
  const totalPending = parties
    .filter((p) => p.balance > 0)
    .reduce((sum, p) => sum + p.balance, 0);
  const totalAdvance = parties
    .filter((p) => p.balance < 0)
    .reduce((sum, p) => sum + Math.abs(p.balance), 0);
  const topDebtors = parties
    .filter((p) => p.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 5);

  const partyNameById = new Map(outstanding.map((r) => [r.party.id, r.party.name]));
  const toBill = (inv: (typeof invoices)[number]) => ({
    invoiceNo: inv.invoice_no,
    date: inv.date,
    partyName: partyNameById.get(inv.party_id) ?? "Unknown party",
    total: inv.bill_total,
  });
  const todayInvoices = invoices.filter((i) => i.date === today);
  const salesToday = todayInvoices.reduce((sum, i) => sum + i.bill_total, 0);
  const salesTotal = invoices.reduce((sum, i) => sum + i.bill_total, 0);
  const recentBills = [...invoices]
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at),
    )
    .slice(0, 5)
    .map(toBill);
  const biggestInvoice = invoices.reduce<(typeof invoices)[number] | null>(
    (max, inv) => (max === null || inv.bill_total > max.bill_total ? inv : max),
    null,
  );

  const paymentsToday = payments
    .filter((p) => p.date === today)
    .reduce((sum, p) => sum + p.amount, 0);
  const paymentsTotal = payments.reduce((sum, p) => sum + p.amount, 0);

  const expensesToday = expenses
    .filter((e) => e.date === today)
    .reduce((sum, e) => sum + e.amount, 0);
  const expensesTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const byCategoryTotals = new Map<string, number>();
  for (const e of expenses) {
    const name = categoryNameById.get(e.category_id) ?? "Other";
    byCategoryTotals.set(name, (byCategoryTotals.get(name) ?? 0) + e.amount);
  }
  const expensesByCategory = [...byCategoryTotals.entries()]
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);

  return {
    today,
    businessName: settings.business_name,
    stockItems,
    totalStockValue,
    totalStockQty,
    lowStock: stockItems.filter((i) => i.low),
    outOfStock: stockItems.filter((i) => i.qty <= 0),
    parties,
    totalPending,
    totalAdvance,
    topDebtors,
    salesToday,
    salesTodayCount: todayInvoices.length,
    salesTotal,
    salesTotalCount: invoices.length,
    recentBills,
    biggestBill: biggestInvoice === null ? null : toBill(biggestInvoice),
    paymentsToday,
    paymentsTotal,
    expensesToday,
    expensesTotal,
    expensesByCategory,
    profitToday,
    profitMonth,
    profitAllTime,
  };
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const question = (body as { question?: unknown } | null)?.question;
  if (typeof question !== "string" || question.trim() === "") {
    return NextResponse.json({ error: "Question is required." }, { status: 400 });
  }

  try {
    const snapshot = await buildChatSnapshot(todayISO());
    const { answer, refused } = answerQuestion(question, snapshot);
    return NextResponse.json({ answer, refused });
  } catch {
    return NextResponse.json(
      { error: "Could not load business data." },
      { status: 500 },
    );
  }
}
