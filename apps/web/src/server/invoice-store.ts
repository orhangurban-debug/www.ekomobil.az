import { randomUUID } from "node:crypto";
import { getPgPool } from "@/lib/postgres";
import { sendInvoiceEmail } from "@/lib/email";
import { INVOICE_PAYMENT_TYPE_LABELS } from "@/lib/invoice-labels";
import type { InvoicePaymentType } from "@/lib/invoice-labels";
import { DEFAULT_VAT_RATE_PERCENT, splitGrossWithVat } from "@/lib/tax-reporting";

export type { InvoicePaymentType };

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  userId: string;
  userEmail: string;
  userName: string;
  paymentType: InvoicePaymentType;
  paymentId: string;
  amountAzn: number;
  vatRate: number;
  netAmountAzn: number;
  vatAmountAzn: number;
  description: string;
  paymentReference?: string;
  emailSentAt?: string;
  emailError?: string;
  issuedAt: string;
  createdAt: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  user_id: string;
  user_email: string;
  user_name: string;
  payment_type: string;
  payment_id: string;
  amount_azn: number;
  vat_rate: number;
  net_amount_azn: number;
  vat_amount_azn: number;
  description: string;
  payment_reference: string | null;
  email_sent_at: Date | null;
  email_error: string | null;
  issued_at: Date;
  created_at: Date;
}

function mapRow(row: InvoiceRow): InvoiceRecord {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    userId: row.user_id,
    userEmail: row.user_email,
    userName: row.user_name,
    paymentType: row.payment_type as InvoicePaymentType,
    paymentId: row.payment_id,
    amountAzn: Number(row.amount_azn),
    vatRate: Number(row.vat_rate ?? DEFAULT_VAT_RATE_PERCENT),
    netAmountAzn: Number(row.net_amount_azn ?? 0),
    vatAmountAzn: Number(row.vat_amount_azn ?? 0),
    description: row.description,
    paymentReference: row.payment_reference ?? undefined,
    emailSentAt: row.email_sent_at?.toISOString(),
    emailError: row.email_error ?? undefined,
    issuedAt: row.issued_at.toISOString(),
    createdAt: row.created_at.toISOString()
  };
}

let invoicesTableReady: Promise<void> | null = null;

/**
 * Sxemin mənbəyi `scripts/migrations/044_invoices_tax_fields.sql`-dir. Bu funksiya yalnız
 * təhlükəsizlik toru kimi qalır və DDL prosesin ömrü boyunca BİR DƏFƏ işləyir (əvvəl hər
 * invoys sorğusunda CREATE/ALTER TABLE icra olunurdu — lazımsız kilidlər və gecikmə).
 * Paralel ilk çağırışlar eyni Promise-i gözləyir; xəta olarsa növbəti çağırış yenidən cəhd edir.
 */
export function ensureInvoicesTable(): Promise<void> {
  if (!invoicesTableReady) {
    invoicesTableReady = runEnsureInvoicesTable().catch((error) => {
      invoicesTableReady = null;
      throw error;
    });
  }
  return invoicesTableReady.catch(() => undefined);
}

async function runEnsureInvoicesTable(): Promise<void> {
  try {
    const pool = getPgPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS invoices (
        id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_number     TEXT NOT NULL UNIQUE,
        user_id            UUID NOT NULL,
        user_email         TEXT NOT NULL,
        user_name          TEXT NOT NULL DEFAULT '',
        payment_type       TEXT NOT NULL,
        payment_id         TEXT NOT NULL,
        amount_azn         NUMERIC(10,2) NOT NULL,
        vat_rate           NUMERIC(5,2) NOT NULL DEFAULT 18,
        net_amount_azn     NUMERIC(10,2) NOT NULL DEFAULT 0,
        vat_amount_azn     NUMERIC(10,2) NOT NULL DEFAULT 0,
        description        TEXT NOT NULL DEFAULT '',
        payment_reference  TEXT,
        email_sent_at      TIMESTAMPTZ,
        email_error        TEXT,
        issued_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS invoices_user_id_idx ON invoices(user_id);
      CREATE INDEX IF NOT EXISTS invoices_payment_id_idx ON invoices(payment_id);
      CREATE UNIQUE INDEX IF NOT EXISTS invoices_payment_unique_idx ON invoices(payment_type, payment_id);
      CREATE INDEX IF NOT EXISTS invoices_issued_at_idx ON invoices(issued_at DESC);
    `);
    await pool.query(`
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS vat_rate NUMERIC(5,2) NOT NULL DEFAULT 18;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS net_amount_azn NUMERIC(10,2) NOT NULL DEFAULT 0;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS vat_amount_azn NUMERIC(10,2) NOT NULL DEFAULT 0;
    `);
  } catch (error) {
    // Cədvəl artıq bir qədər fərqli formada mövcud ola bilər; sorğular davam edir,
    // amma növbəti çağırışda yenidən yoxlanılsın.
    console.warn("[invoices] ensureInvoicesTable failed:", error);
    throw error;
  }
}

async function generateInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  try {
    const pool = getPgPool();
    const result = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM invoices WHERE invoice_number LIKE $1`,
      [`INV-${year}-%`]
    );
    const seq = Number(result.rows[0]?.count ?? 0) + 1;
    return `INV-${year}-${String(seq).padStart(5, "0")}`;
  } catch {
    return `INV-${year}-${randomUUID().slice(0, 8).toUpperCase()}`;
  }
}

export async function createInvoice(input: {
  userId: string;
  userEmail: string;
  userName: string;
  paymentType: InvoicePaymentType;
  paymentId: string;
  amountAzn: number;
  description: string;
  paymentReference?: string;
}): Promise<InvoiceRecord | null> {
  await ensureInvoicesTable();
  const id = randomUUID();
  const invoiceNumber = await generateInvoiceNumber();
  const issuedAt = new Date().toISOString();
  const vat = splitGrossWithVat(input.amountAzn, DEFAULT_VAT_RATE_PERCENT);

  try {
    const pool = getPgPool();
    const result = await pool.query<InvoiceRow>(
      `INSERT INTO invoices (
         id, invoice_number, user_id, user_email, user_name,
         payment_type, payment_id, amount_azn, vat_rate, net_amount_azn, vat_amount_azn,
         description, payment_reference, issued_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (payment_type, payment_id) DO UPDATE
       SET user_email = EXCLUDED.user_email,
           user_name = EXCLUDED.user_name,
           amount_azn = EXCLUDED.amount_azn,
           vat_rate = EXCLUDED.vat_rate,
           net_amount_azn = EXCLUDED.net_amount_azn,
           vat_amount_azn = EXCLUDED.vat_amount_azn,
           description = EXCLUDED.description,
           payment_reference = COALESCE(EXCLUDED.payment_reference, invoices.payment_reference),
           issued_at = LEAST(invoices.issued_at, EXCLUDED.issued_at)
       RETURNING *`,
      [
        id,
        invoiceNumber,
        input.userId,
        input.userEmail,
        input.userName,
        input.paymentType,
        input.paymentId,
        vat.grossAzn,
        vat.vatRatePercent,
        vat.netAzn,
        vat.vatAzn,
        input.description,
        input.paymentReference ?? null,
        issuedAt
      ]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch (err) {
    console.error("[invoice-store] createInvoice failed:", err);
    return null;
  }
}

export async function getInvoice(invoiceId: string): Promise<InvoiceRecord | null> {
  await ensureInvoicesTable();
  try {
    const pool = getPgPool();
    const result = await pool.query<InvoiceRow>(
      `SELECT * FROM invoices WHERE id = $1 LIMIT 1`,
      [invoiceId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch (error) {
    console.error("getInvoice failed:", error);
    return null;
  }
}

export async function getInvoiceByPaymentId(paymentId: string): Promise<InvoiceRecord | null> {
  await ensureInvoicesTable();
  try {
    const pool = getPgPool();
    const result = await pool.query<InvoiceRow>(
      `SELECT * FROM invoices WHERE payment_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [paymentId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch {
    return null;
  }
}

export async function getInvoiceByPayment(input: {
  paymentType: InvoicePaymentType;
  paymentId: string;
}): Promise<InvoiceRecord | null> {
  await ensureInvoicesTable();
  try {
    const pool = getPgPool();
    const result = await pool.query<InvoiceRow>(
      `SELECT * FROM invoices WHERE payment_type = $1 AND payment_id = $2 ORDER BY created_at DESC LIMIT 1`,
      [input.paymentType, input.paymentId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch {
    return null;
  }
}

export async function listInvoicesForUser(userId: string, limit = 50): Promise<InvoiceRecord[]> {
  await ensureInvoicesTable();
  try {
    const pool = getPgPool();
    const result = await pool.query<InvoiceRow>(
      `SELECT * FROM invoices WHERE user_id = $1 ORDER BY issued_at DESC LIMIT $2`,
      [userId, limit]
    );
    return result.rows.map(mapRow);
  } catch {
    return [];
  }
}

export async function countInvoicesForUser(userId: string): Promise<number> {
  await ensureInvoicesTable();
  try {
    const pool = getPgPool();
    const result = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM invoices WHERE user_id = $1`,
      [userId]
    );
    return Number(result.rows[0]?.count ?? 0);
  } catch {
    return 0;
  }
}

export async function listInvoicesForPeriod(input: {
  from: string;
  to: string;
  limit?: number;
}): Promise<InvoiceRecord[]> {
  await ensureInvoicesTable();
  const limit = input.limit ?? 10_000;
  try {
    const pool = getPgPool();
    const result = await pool.query<InvoiceRow>(
      `SELECT * FROM invoices
       WHERE issued_at >= $1::timestamptz AND issued_at < ($2::date + INTERVAL '1 day')
       ORDER BY issued_at ASC
       LIMIT $3`,
      [input.from, input.to, limit]
    );
    return result.rows.map(mapRow);
  } catch {
    return [];
  }
}

export async function listAllInvoices(limit = 100, offset = 0, q?: string): Promise<InvoiceRecord[]> {
  await ensureInvoicesTable();
  try {
    const pool = getPgPool();
    const where: string[] = [];
    const values: Array<string | number> = [];
    if (q?.trim()) {
      values.push(`%${q.trim().toLowerCase()}%`);
      where.push(`(
        LOWER(invoice_number) LIKE $${values.length}
        OR LOWER(user_email) LIKE $${values.length}
        OR LOWER(user_name) LIKE $${values.length}
        OR LOWER(COALESCE(payment_reference, '')) LIKE $${values.length}
        OR LOWER(user_id::text) LIKE $${values.length}
      )`);
    }
    values.push(limit, offset);
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const result = await pool.query<InvoiceRow>(
      `SELECT * FROM invoices ${whereSql} ORDER BY issued_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );
    return result.rows.map(mapRow);
  } catch {
    return [];
  }
}

export async function countAllInvoices(q?: string): Promise<number> {
  await ensureInvoicesTable();
  try {
    const pool = getPgPool();
    const where: string[] = [];
    const values: string[] = [];
    if (q?.trim()) {
      values.push(`%${q.trim().toLowerCase()}%`);
      where.push(`(
        LOWER(invoice_number) LIKE $1
        OR LOWER(user_email) LIKE $1
        OR LOWER(user_name) LIKE $1
        OR LOWER(COALESCE(payment_reference, '')) LIKE $1
        OR LOWER(user_id::text) LIKE $1
      )`);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const result = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM invoices ${whereSql}`,
      values
    );
    return Number(result.rows[0]?.count ?? 0);
  } catch {
    return 0;
  }
}

const PAYMENT_TYPE_LABELS = INVOICE_PAYMENT_TYPE_LABELS;

export async function issueAndSendInvoice(input: {
  userId: string;
  userEmail: string;
  userName: string;
  paymentType: InvoicePaymentType;
  paymentId: string;
  amountAzn: number;
  description: string;
  paymentReference?: string;
  appBaseUrl: string;
}): Promise<{ ok: boolean; invoice?: InvoiceRecord; emailError?: string }> {
  const existing = await getInvoiceByPayment({
    paymentType: input.paymentType,
    paymentId: input.paymentId
  });
  if (existing) {
    return { ok: true, invoice: existing };
  }

  const invoice = await createInvoice(input);
  if (!invoice) {
    return { ok: false };
  }

  const invoiceUrl = `${input.appBaseUrl}/me/invoices/${invoice.id}`;
  const issuedDate = new Date(invoice.issuedAt).toLocaleDateString("az-AZ", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  const emailResult = await sendInvoiceEmail({
    to: input.userEmail,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: issuedDate,
    customerName: input.userName,
    customerEmail: input.userEmail,
    items: [
      {
        description: `${PAYMENT_TYPE_LABELS[input.paymentType]} – ${input.description}`,
        quantity: 1,
        unitPriceAzn: invoice.netAmountAzn,
        totalAzn: invoice.amountAzn
      }
    ],
    totalAzn: invoice.amountAzn,
    vatAmountAzn: invoice.vatAmountAzn,
    netAmountAzn: invoice.netAmountAzn,
    vatRatePercent: invoice.vatRate,
    paymentReference: input.paymentReference,
    invoiceUrl
  });

  try {
    const pool = getPgPool();
    if (emailResult.ok) {
      await pool.query(
        `UPDATE invoices SET email_sent_at = NOW() WHERE id = $1`,
        [invoice.id]
      );
      invoice.emailSentAt = new Date().toISOString();
    } else {
      await pool.query(
        `UPDATE invoices SET email_error = $2 WHERE id = $1`,
        [invoice.id, emailResult.error ?? "Naməlum xəta"]
      );
      invoice.emailError = emailResult.error;
    }
  } catch {
    // non-critical
  }

  return {
    ok: true,
    invoice,
    emailError: emailResult.ok ? undefined : emailResult.error
  };
}
