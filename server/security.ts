/**
 * Security-Layer für die HYROX Coach Assist API.
 *
 * Ziel: Der Gemini-API-Key liegt ausschliesslich serverseitig und die
 * /api/*-Endpunkte lassen sich nicht als kostenloser LLM-Proxy missbrauchen.
 *
 * Alle Werte lassen sich per Umgebungsvariable (AI Studio -> Secrets) steuern.
 * Ohne jede Konfiguration laeuft die App mit sinnvollen Defaults.
 */

import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";

const num = (v: string | undefined, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Optionaler Zugangscode. Leer => kein Login noetig. */
export const ACCESS_CODE = (process.env.APP_ACCESS_CODE || "").trim();

/** Custom-Header, den unser Frontend bei jedem API-Call mitschickt. */
export const CLIENT_HEADER = "x-app-client";
export const CLIENT_HEADER_VALUE = "hyrox-coach-assist";

/** Session-Cookie Name und Lebensdauer (12 Stunden). */
export const SESSION_COOKIE_NAME = "hca_session";
export const SESSION_TTL_SECONDS = 12 * 3600;

/** Optionale, strikte Origin-Pruefung (Default aus, damit Previews laufen). */
const STRICT_ORIGIN = String(process.env.STRICT_ORIGIN || "").toLowerCase() === "true";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/** Rate-Limit pro IP. */
const RATE_LIMIT = num(process.env.RATE_LIMIT, 30);
const RATE_WINDOW_MS = num(process.env.RATE_WINDOW_MINUTES, 60) * 60_000;

/** Harte Obergrenze an KI-Aufrufen pro Tag (Kostenbremse). */
const DAILY_CAP = num(process.env.DAILY_REQUEST_CAP, 300);

/** Maximale Zeichen pro Freitext-Feld, das in einen Prompt wandert. */
export const MAX_STRING_LENGTH = num(process.env.MAX_STRING_LENGTH, 2000);

// ---------------------------------------------------------------------------
// Client-IP
// ---------------------------------------------------------------------------

/**
 * Cloud Run haengt die echte Client-IP hinten an X-Forwarded-For an
 * (Format: "<evtl. gefaelscht>, <echte client ip>, <google lb>").
 * Der vorletzte Eintrag ist deshalb deutlich vertrauenswuerdiger als der erste.
 */
export function clientIp(req: Request): string {
  const raw = req.headers["x-forwarded-for"];
  const header = Array.isArray(raw) ? raw.join(",") : raw || "";
  const parts = header.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) return parts[parts.length - 2];
  if (parts.length === 1) return parts[0];
  return req.socket?.remoteAddress || "unknown";
}

// ---------------------------------------------------------------------------
// Rate-Limiting (In-Memory, pro Instanz)
// ---------------------------------------------------------------------------

const hits = new Map<string, number[]>();

export function rateLimit(req: Request, res: Response, next: NextFunction) {
  const ip = clientIp(req);
  const now = Date.now();

  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    console.warn(`[rate-limit] blocked ${ip} (${recent.length} requests)`);
    res.setHeader("Retry-After", String(Math.ceil(RATE_WINDOW_MS / 1000)));
    return res.status(429).json({ error: "Zu viele Anfragen. Bitte spaeter erneut versuchen." });
  }
  recent.push(now);
  hits.set(ip, recent);

  // Speicher aufraeumen, damit die Map nicht unbegrenzt waechst.
  if (hits.size > 5000) {
    for (const [key, list] of hits) {
      if (list.every((t) => now - t >= RATE_WINDOW_MS)) hits.delete(key);
    }
    if (hits.size > 5000) hits.clear();
  }

  next();
}

// ---------------------------------------------------------------------------
// Brute-Force-Schutz für /api/verify-code
// ---------------------------------------------------------------------------

const IP_FAIL_WINDOW_MS = 15 * 60 * 1000; // 15 Minuten
const IP_FAIL_LIMIT = 5;
const GLOBAL_FAIL_WINDOW_MS = 60 * 60 * 1000; // 60 Minuten
const GLOBAL_FAIL_LIMIT = 50;

const ipFailures = new Map<string, number[]>();
let globalFailures: number[] = [];

export function checkVerifyBruteForce(req: Request): {
  blocked: boolean;
  retryAfter?: number;
  error?: string;
} {
  const now = Date.now();

  // 1. Global prüfen
  globalFailures = globalFailures.filter((t) => now - t < GLOBAL_FAIL_WINDOW_MS);
  if (globalFailures.length >= GLOBAL_FAIL_LIMIT) {
    const oldest = globalFailures[0] || now;
    const retryAfter = Math.max(1, Math.ceil((GLOBAL_FAIL_WINDOW_MS - (now - oldest)) / 1000));
    return {
      blocked: true,
      retryAfter,
      error: "Zu viele Fehlversuche (global). Bitte spaeter erneut versuchen.",
    };
  }

  // 2. Pro IP prüfen
  const ip = clientIp(req);
  const attempts = (ipFailures.get(ip) || []).filter((t) => now - t < IP_FAIL_WINDOW_MS);
  if (attempts.length >= IP_FAIL_LIMIT) {
    const oldest = attempts[0] || now;
    const retryAfter = Math.max(1, Math.ceil((IP_FAIL_WINDOW_MS - (now - oldest)) / 1000));
    return {
      blocked: true,
      retryAfter,
      error: "Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.",
    };
  }

  return { blocked: false };
}

export function recordVerifyFailure(req: Request): void {
  const now = Date.now();
  globalFailures.push(now);

  const ip = clientIp(req);
  const list = (ipFailures.get(ip) || []).filter((t) => now - t < IP_FAIL_WINDOW_MS);
  list.push(now);
  ipFailures.set(ip, list);
}

export function recordVerifySuccess(req: Request): void {
  const ip = clientIp(req);
  ipFailures.delete(ip);
}

// ---------------------------------------------------------------------------
// Tages-Budget (Kostenbremse fuer KI-Aufrufe)
// ---------------------------------------------------------------------------

let budgetDay = "";
let budgetUsed = 0;

export function budgetStatus() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== budgetDay) {
    budgetDay = today;
    budgetUsed = 0;
  }
  return { used: budgetUsed, cap: DAILY_CAP, day: budgetDay };
}

export function tryConsumeBudget(count = 1): { ok: boolean; error?: string } {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== budgetDay) {
    budgetDay = today;
    budgetUsed = 0;
  }
  if (budgetUsed + count > DAILY_CAP) {
    console.error(`[budget] Tageslimit erreicht (${budgetUsed}/${DAILY_CAP})`);
    return {
      ok: false,
      error: "Tageslimit fuer KI-Generierungen erreicht. Morgen wieder verfuegbar.",
    };
  }
  budgetUsed += count;
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Client-Kennung + Origin
// ---------------------------------------------------------------------------

/**
 * Verlangt den Custom-Header, den nur unser Frontend setzt.
 * Wirkung: Ein fremder Browser kann den Header nur mit CORS-Preflight senden
 * (den wir ablehnen), und simple Scanner/curl-Aufrufe scheitern sofort.
 */
export function requireClientHeader(req: Request, res: Response, next: NextFunction) {
  if (String(req.headers[CLIENT_HEADER] || "").toLowerCase() !== CLIENT_HEADER_VALUE.toLowerCase()) {
    console.warn(`[client-header] blocked ${clientIp(req)} ${req.method} ${req.path}`);
    return res.status(403).json({ error: "Forbidden" });
  }

  const origin = req.headers.origin as string | undefined;
  if (origin) {
    const host = req.headers.host || "";
    const sameHost = origin.endsWith(`//${host}`);
    const allowed = ALLOWED_ORIGINS.includes(origin);
    if (STRICT_ORIGIN && !sameHost && !allowed) {
      return res.status(403).json({ error: "Forbidden origin" });
    }
  }

  next();
}

// ---------------------------------------------------------------------------
// Session-Tokens & Cookies (HMAC-SHA256)
// ---------------------------------------------------------------------------

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0) {
    return process.env.SESSION_SECRET.trim();
  }
  return crypto
    .createHash("sha256")
    .update(String(ACCESS_CODE) + String(process.env.GEMINI_API_KEY || ""))
    .digest("hex");
}

export function createSessionToken(): { token: string; maxAge: number } {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const secret = getSessionSecret();
  const signature = crypto.createHmac("sha256", secret).update(String(exp)).digest("base64url");
  return {
    token: `${exp}.${signature}`,
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  const pairs = header.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token || typeof token !== "string") return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx === -1) return false;
  const expStr = token.slice(0, dotIdx);
  const signature = token.slice(dotIdx + 1);

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }

  const secret = getSessionSecret();
  const expected = crypto.createHmac("sha256", secret).update(expStr).digest("base64url");

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isSessionValid(req: Request): boolean {
  if (!ACCESS_CODE) return true;

  // 1. Cookie prüfen
  const cookies = parseCookies(req.headers.cookie);
  const sessionCookie = cookies[SESSION_COOKIE_NAME];
  if (verifySessionToken(sessionCookie)) {
    return true;
  }

  // 2. Fallback: X-App-Token Header
  const headerToken = String(req.headers["x-app-token"] || "");
  if (headerToken && checkAccessCode(headerToken)) {
    return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Zugangscode
// ---------------------------------------------------------------------------

export function checkAccessCode(candidate: string): boolean {
  if (!ACCESS_CODE) return true;
  const a = Buffer.from(String(candidate || ""));
  const b = Buffer.from(ACCESS_CODE);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function requireAccessCode(req: Request, res: Response, next: NextFunction) {
  if (!ACCESS_CODE) return next();
  if (isSessionValid(req)) {
    return next();
  }
  return res.status(401).json({ error: "Zugangscode fehlt oder ist ungueltig." });
}

// ---------------------------------------------------------------------------
// Input-Sanitizing
// ---------------------------------------------------------------------------

export function clean(value: any, depth = 0): any {
  if (depth > 6) return null;
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.slice(0, MAX_STRING_LENGTH);
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 60).map((v) => clean(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, any> = {};
    for (const key of Object.keys(value).slice(0, 40)) {
      out[key] = clean(value[key], depth + 1);
    }
    return out;
  }
  return null;
}

export const str = (v: any, max = MAX_STRING_LENGTH): string =>
  typeof v === "string" ? v.slice(0, max) : "";

export const int = (v: any, min: number, max: number, fallback: number): number => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};

// ---------------------------------------------------------------------------
// Fehler-Ausgabe
// ---------------------------------------------------------------------------

/** Details nur ins Log, nie an den Client (verhindert Leaks aus API-Fehlern). */
export function fail(res: Response, err: unknown, tag: string, status = 500) {
  console.error(`[api] ${tag}:`, err);
  res.status(status).json({ error: "Interner Fehler bei der Generierung." });
}

export function securityBanner() {
  console.log(
    `[security] rate=${RATE_LIMIT}/${RATE_WINDOW_MS / 60000}min` +
      ` dailyCap=${DAILY_CAP}` +
      ` accessCode=${ACCESS_CODE ? "aktiv" : "AUS"}` +
      ` strictOrigin=${STRICT_ORIGIN}`
  );
  if (!process.env.GEMINI_API_KEY) {
    console.error("[security] WARNUNG: GEMINI_API_KEY ist nicht gesetzt.");
  }
  if (!ACCESS_CODE) {
    console.warn(
      "[security] Hinweis: APP_ACCESS_CODE ist nicht gesetzt - die API ist " +
        "nur durch Rate-Limit und Tagesbudget geschuetzt."
    );
  }
}
