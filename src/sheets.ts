// Google Sheets over plain REST. `googleapis` is Node-only and too heavy for a
// Worker, so this signs the service-account JWT with WebCrypto instead.
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

export class SheetsError extends Data.TaggedError("SheetsError")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export interface SheetsCredentials {
  readonly clientEmail: string;
  readonly privateKey: Redacted.Redacted<string>;
  readonly sheetId: string;
}

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://sheets.googleapis.com/v4/spreadsheets";

const base64Url = (bytes: Uint8Array | string): string => {
  const raw = typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const importKey = (pem: string): Promise<CryptoKey> => {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
};

const signJwt = async (clientEmail: string, privateKey: string): Promise<string> => {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({ iss: clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }),
  );
  const input = `${header}.${claims}`;
  const key = await importKey(privateKey);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(input),
  );
  return `${input}.${base64Url(new Uint8Array(signature))}`;
};

// One token per isolate, reused until shortly before it expires. Saves an RSA
// signature (CPU time on the free plan) and a round trip on warm requests.
let cachedToken: { value: string; expiresAt: number } | undefined;

const accessToken = (creds: SheetsCredentials) =>
  Effect.tryPromise({
    try: async () => {
      if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
      const assertion = await signJwt(creds.clientEmail, Redacted.value(creds.privateKey));
      const res = await fetch(TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }),
      });
      if (!res.ok) throw new Error(`token exchange failed: ${res.status} ${await res.text()}`);
      const json = (await res.json()) as { access_token: string; expires_in: number };
      cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
      return json.access_token;
    },
    catch: (cause) => new SheetsError({ message: "Google auth failed", cause }),
  });

const call = <A>(creds: SheetsCredentials, method: string, path: string, body?: unknown) =>
  Effect.flatMap(accessToken(creds), (token) =>
    Effect.tryPromise({
      try: async () => {
        const res = await fetch(`${API}/${creds.sheetId}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
        return (await res.json()) as A;
      },
      catch: (cause) => new SheetsError({ message: "Google Sheets request failed", cause }),
    }),
  );

const range = (r: string) => `/values/${encodeURIComponent(r)}`;

export const getValues = (creds: SheetsCredentials, r: string) =>
  call<{ values?: string[][] }>(creds, "GET", range(r)).pipe(Effect.map((d) => d.values ?? []));

export const updateValues = (creds: SheetsCredentials, r: string, values: unknown[][]) =>
  call(creds, "PUT", `${range(r)}?valueInputOption=RAW`, { values });

export const appendValues = (creds: SheetsCredentials, r: string, values: unknown[][]) =>
  call(creds, "POST", `${range(r)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    values,
  });

export const batchUpdateValues = (
  creds: SheetsCredentials,
  data: { range: string; values: unknown[][] }[],
) => call(creds, "POST", "/values:batchUpdate", { valueInputOption: "RAW", data });

export const sheetTitles = (creds: SheetsCredentials) =>
  call<{ sheets?: { properties?: { title?: string } }[] }>(
    creds,
    "GET",
    "?fields=sheets.properties.title",
  ).pipe(Effect.map((d) => (d.sheets ?? []).map((s) => s.properties?.title ?? "")));

export const addSheet = (creds: SheetsCredentials, title: string) =>
  call(creds, "POST", ":batchUpdate", { requests: [{ addSheet: { properties: { title } } }] });
