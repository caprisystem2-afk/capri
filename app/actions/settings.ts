// Settings server actions (Brief section 5: settings are used on the
// printed bill and for the invoice prefix). The invoice prefix is
// validated here and nowhere else, so a bad prefix can never reach
// nextInvoiceNo. last_invoice_no is preserved on save — it only ever
// moves forward, so invoice numbers are never reused.

"use server";

import { revalidatePath } from "next/cache";
import { readSettings, writeSettings } from "@/lib/store";
import { requireAuth } from "@/lib/auth";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

export async function saveSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const businessName = String(formData.get("business_name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const invoicePrefix = String(formData.get("invoice_prefix") ?? "").trim();

  if (!businessName) return fail("Business name is required.");
  if (!invoicePrefix) return fail("Invoice prefix is required.");
  if (!/^[A-Za-z0-9-]{1,10}$/.test(invoicePrefix)) {
    return fail(
      "Invoice prefix must be 1–10 characters: letters, digits or dashes only.",
    );
  }

  const current = await readSettings();
  await writeSettings({
    business_name: businessName,
    address,
    phone,
    invoice_prefix: invoicePrefix,
    // Keep the highest invoice number ever issued, so numbers are
    // never reused even if the prefix changes.
    ...(current.last_invoice_no !== undefined
      ? { last_invoice_no: current.last_invoice_no }
      : {}),
  });

  revalidatePath("/");
  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return done("Settings saved.");
}
