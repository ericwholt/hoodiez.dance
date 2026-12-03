// Sheet layout for registrations ("Sheet1") and the notify list ("Notify").
import * as Effect from "effect/Effect";
import * as Sheets from "./sheets.ts";
import type { SheetsCredentials } from "./sheets.ts";

const SHEET_HEADERS = [
  "Submitted At", "Registration ID",
  "Dancer First Name", "Dancer Last Name",
  "Signer First Name", "Signer Last Name", "Signer Relationship",
  "Email", "Phone",
  "Emergency First Name", "Emergency Last Name", "Emergency Relationship", "Emergency Phone",
  "Liability Agreed", "Medical Agreed", "Photo Agreed",
  "Signature (PNG data URL) Part 1",
  "Signature (PNG data URL) Part 2",
  "Status", "Payment ID", "Amount", "Paid At",
];

// A1 column letter for a 1-indexed column. SHEET_HEADERS fits within A:Z.
const col = (n: number) => String.fromCharCode(64 + n);
const column = (header: string) => col(SHEET_HEADERS.indexOf(header) + 1);
const LAST_COL = col(SHEET_HEADERS.length);

// A Sheets cell holds at most 50,000 characters, so the signature spans two.
const SIGNATURE_CELL_PART_LENGTH = 45000;

const ensureHeaders = (creds: SheetsCredentials, r: string, headers: string[]) =>
  Effect.gen(function* () {
    const existing = (yield* Sheets.getValues(creds, r))[0] ?? [];
    if (!headers.every((h, i) => existing[i] === h)) {
      yield* Sheets.updateValues(creds, r, [headers]);
    }
  });

export interface Registration {
  registrationId: string;
  dancerFirstName: string;
  dancerLastName: string;
  signerFirstName: string;
  signerLastName: string;
  signerRelationship: string;
  email: string;
  phone: string;
  emergencyFirstName: string;
  emergencyLastName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  liabilityAgreed: unknown;
  medicalAgreed: unknown;
  photoAgreed: unknown;
  signature: string;
}

export const appendRegistration = (creds: SheetsCredentials, r: Registration) =>
  Effect.gen(function* () {
    yield* ensureHeaders(creds, `Sheet1!A1:${LAST_COL}1`, SHEET_HEADERS);
    yield* Sheets.appendValues(creds, `Sheet1!A:${LAST_COL}`, [[
      new Date().toISOString(),
      r.registrationId,
      r.dancerFirstName,
      r.dancerLastName,
      r.signerFirstName,
      r.signerLastName,
      r.signerRelationship,
      r.email,
      r.phone,
      r.emergencyFirstName,
      r.emergencyLastName,
      r.emergencyRelationship,
      r.emergencyPhone,
      String(r.liabilityAgreed),
      String(r.medicalAgreed),
      String(r.photoAgreed),
      r.signature.slice(0, SIGNATURE_CELL_PART_LENGTH),
      r.signature.slice(SIGNATURE_CELL_PART_LENGTH),
      "pending",
      "",
      "",
      "",
    ]]);
  });

/** Returns false when no row has this registration ID. */
export const markPaid = (
  creds: SheetsCredentials,
  p: { registrationId: string; paymentIntent: string; amount: string; paidAt: string },
) =>
  Effect.gen(function* () {
    const idCol = column("Registration ID");
    const ids = yield* Sheets.getValues(creds, `Sheet1!${idCol}:${idCol}`);
    const index = ids.findIndex((row, i) => i > 0 && row[0] === p.registrationId);
    if (index === -1) return false;
    const row = index + 1;
    const cell = (header: string) => `Sheet1!${column(header)}${row}`;
    yield* Sheets.batchUpdateValues(creds, [
      { range: cell("Status"), values: [["paid"]] },
      { range: cell("Payment ID"), values: [[p.paymentIntent]] },
      { range: cell("Amount"), values: [[p.amount]] },
      { range: cell("Paid At"), values: [[p.paidAt]] },
    ]);
    return true;
  });

const NOTIFY_TAB = "Notify";
const NOTIFY_HEADERS = ["Submitted At", "Email", "Source"];

/** Adds the email to the Notify tab unless it is already there. */
export const addToNotifyList = (creds: SheetsCredentials, email: string) =>
  Effect.gen(function* () {
    const titles = yield* Sheets.sheetTitles(creds);
    if (!titles.includes(NOTIFY_TAB)) yield* Sheets.addSheet(creds, NOTIFY_TAB);
    yield* ensureHeaders(creds, `${NOTIFY_TAB}!A1:C1`, NOTIFY_HEADERS);

    const existing = yield* Sheets.getValues(creds, `${NOTIFY_TAB}!B2:B`);
    if (existing.some((row) => row[0]?.trim().toLowerCase() === email)) return;

    yield* Sheets.appendValues(creds, `${NOTIFY_TAB}!A:C`, [
      [new Date().toISOString(), email, "standby"],
    ]);
  });
