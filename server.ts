import express from "express";
import http from "http";
import path from "path";
import { createServer as createViteServer } from "vite";
import {
  generateWorkoutPlan,
  getAlternativeExercise,
  askCoachAI,
  generateTrainingPlan,
  getRealWeatherForecast,
} from "./server/ai";
import { registerImageImport } from "./server/imageImport";
import {
  ACCESS_CODE,
  CLIENT_HEADER,
  SESSION_COOKIE_NAME,
  budgetStatus,
  checkAccessCode,
  checkVerifyBruteForce,
  clientIp,
  createSessionToken,
  fail,
  int,
  isSessionValid,
  rateLimit,
  recordVerifyFailure,
  recordVerifySuccess,
  requireAccessCode,
  requireClientHeader,
  securityBanner,
  str,
  tryConsumeBudget,
} from "./server/security";
import {
  validatePrefs,
  validateOriginalExercise,
  validateTracks,
  validateExistingExercises,
  validateZip,
  validateDate,
  validateTime,
  sanitizeText,
  validateRecent,
} from "./server/validate";

const getCliArg = (flag: string): string | undefined => {
  const eqPrefix = `${flag}=`;
  const eqArg = process.argv.find((a) => a.startsWith(eqPrefix));
  if (eqArg) return eqArg.slice(eqPrefix.length);
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return undefined;
};

async function startServer() {
  const app = express();
  const portFromArg = Number(getCliArg("--port")) || undefined;
  const envPort = process.env.DEFAULT_APP_PORT ? Number(process.env.DEFAULT_APP_PORT) : undefined;
  const rawPort = Number(process.env.PORT);
  // Never bind to 8080 which is reserved for Nginx in this container
  const validEnvPort = rawPort && rawPort !== 8080 ? rawPort : undefined;
  const PORT = portFromArg || envPort || validEnvPort || 3000;

  const HOST = getCliArg("--host") || process.env.HOST || "0.0.0.0";

  app.disable("x-powered-by");
  app.set("trust proxy", true);

  // -------------------------------------------------------------------------
  // Security-Header für alle Antworten
  // -------------------------------------------------------------------------
  const CSP_POLICY =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://static.wixstatic.com https://wsrv.nl https://images.unsplash.com; connect-src 'self' https://static.wixstatic.com https://fonts.googleapis.com https://fonts.gstatic.com https://wsrv.nl https://images.unsplash.com; frame-ancestors 'self' https://aistudio.google.com https://*.google.com; base-uri 'self'; form-action 'self'; object-src 'none'";

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");

    if (process.env.NODE_ENV !== "production") {
      res.setHeader("Content-Security-Policy-Report-Only", CSP_POLICY);
    } else {
      res.setHeader("Content-Security-Policy", CSP_POLICY);
    }
    next();
  });

  // CORS: standardmaessig KEINE Cross-Origin-Freigabe.
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin as string | undefined;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", `Content-Type, X-App-Token, ${CLIENT_HEADER}`);
      res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") return res.sendStatus(origin && allowedOrigins.includes(origin) ? 204 : 403);
    next();
  });

  // -------------------------------------------------------------------------
  // Oeffentliche Endpunkte (kein KI-Aufruf, keine Kosten)
  // -------------------------------------------------------------------------

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Sagt dem Frontend, ob ein Zugangscode abgefragt werden muss.
  app.get("/api/config", (req, res) => {
    res.json({ authRequired: Boolean(ACCESS_CODE) });
  });

  // Neuer Session-Status Endpunkt (ersetzt rein client-seitiges hasAccessToken)
  app.get("/api/session", (req, res) => {
    res.json({
      authRequired: Boolean(ACCESS_CODE),
      authenticated: isSessionValid(req),
    });
  });

  // -------------------------------------------------------------------------
  // Zugangscode pruefen (mit Brute-Force-Schutz & HttpOnly Session Cookie)
  // -------------------------------------------------------------------------

  app.post(
    "/api/verify-code",
    requireClientHeader,
    rateLimit,
    express.json({ limit: "4kb" }),
    (req, res) => {
      // 1. Brute-Force Prüfung
      const brute = checkVerifyBruteForce(req);
      if (brute.blocked) {
        if (brute.retryAfter) {
          res.setHeader("Retry-After", String(brute.retryAfter));
        }
        return res.status(429).json({ ok: false, error: brute.error });
      }

      // 2. Code verifizieren
      const candidateCode = str(req.body?.code, 200);
      const ok = checkAccessCode(candidateCode);

      if (!ok) {
        recordVerifyFailure(req);
        console.warn(`[auth] Falscher Zugangscode von ${clientIp(req)}`);
        return res.status(401).json({ ok: false, error: "Zugangscode ungültig." });
      }

      // 3. Erfolg: Fehlversuche für diese IP zurücksetzen und Session-Cookie setzen
      recordVerifySuccess(req);
      const { token, maxAge } = createSessionToken();
      res.setHeader(
        "Set-Cookie",
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
      );

      res.json({ ok: true });
    }
  );

  // Optional: Logout (Cookie löschen)
  app.post("/api/logout", requireClientHeader, (req, res) => {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned`
    );
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // KI-Endpunkte: Client-Header + Zugangscode + Rate-Limit
  // Tagesbudget erst NACH erfolgreicher Validierung verbrauchen!
  // -------------------------------------------------------------------------

  const ai = express.Router();
  ai.use(requireClientHeader, requireAccessCode, rateLimit);
  ai.use(express.json({ limit: "512kb" }));

  ai.post("/generate-workout", async (req, res) => {
    try {
      const rawPrefs = req.body?.prefs;
      if (!rawPrefs || typeof rawPrefs !== "object") {
        return res.status(400).json({ error: "Missing prefs in request body" });
      }
      const validPrefs = validatePrefs(rawPrefs);
      const recentWorkouts = validateRecent(req.body?.recentWorkouts);

      // Prüfen, ob Wetterabruf innerhalb von generateWorkoutPlan stattfinden wird
      const willFetchWeather =
        !validPrefs.skipWeather &&
        validPrefs.locationType === "Outdoor" &&
        Boolean(validPrefs.zipCode) &&
        Boolean(validPrefs.date);

      // Tagesbudget erst nach erfolgreicher Validierung verbrauchen (Wetter zählt als 2. Call)
      const cost = willFetchWeather ? 2 : 1;
      const budget = tryConsumeBudget(cost);
      if (!budget.ok) {
        return res.status(429).json({ error: budget.error });
      }

      const plan = await generateWorkoutPlan(validPrefs, recentWorkouts);
      res.json({ plan });
    } catch (error) {
      fail(res, error, "generate-workout");
    }
  });

  ai.post("/alternative-exercise", async (req, res) => {
    try {
      const body = req.body || {};
      const { originalExercise, sectionTitle, prefs, existingExercises, tracks } = body;
      if (!originalExercise || !prefs) {
        return res.status(400).json({ error: "Missing parameters" });
      }

      const validExercise = validateOriginalExercise(originalExercise);
      const validPrefs = validatePrefs(prefs);
      const validExisting = validateExistingExercises(existingExercises);
      const validTitle = sanitizeText(sectionTitle, 100);
      const validTracks = validateTracks(tracks);

      // Budget nach erfolgreicher Validierung verbrauchen
      const budget = tryConsumeBudget(1);
      if (!budget.ok) {
        return res.status(429).json({ error: budget.error });
      }

      const exercise = await getAlternativeExercise(
        validExercise,
        validTitle,
        validPrefs,
        validExisting,
        validTracks
      );
      res.json({ exercise });
    } catch (error) {
      fail(res, error, "alternative-exercise");
    }
  });

  ai.post("/ask-coach", async (req, res) => {
    try {
      const body = req.body || {};
      const question = sanitizeText(body.question, 1000);
      if (!question) {
        return res.status(400).json({ error: "Missing question" });
      }
      if (!body.plan || typeof body.plan !== "object") {
        return res.status(400).json({ error: "Missing workout plan" });
      }

      // Budget nach erfolgreicher Validierung verbrauchen
      const budget = tryConsumeBudget(1);
      if (!budget.ok) {
        return res.status(429).json({ error: budget.error });
      }

      const history = Array.isArray(body.chatHistory) ? body.chatHistory.slice(-10) : [];
      const answer = await askCoachAI(body.plan, question, history);
      res.json({ answer });
    } catch (error) {
      fail(res, error, "ask-coach");
    }
  });

  ai.post("/generate-training-plan", async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.prefs || typeof body.prefs !== "object") {
        return res.status(400).json({ error: "Missing prefs" });
      }
      const validPrefs = validatePrefs(body.prefs);
      const weeks = int(body.weeks, 1, 16, 4);
      const daysPerWeek = int(body.daysPerWeek, 1, 7, 3);
      const goal = sanitizeText(body.goal, 300) || "Allgemeine Fitness verbessern";

      // Budget nach erfolgreicher Validierung verbrauchen
      const budget = tryConsumeBudget(1);
      if (!budget.ok) {
        return res.status(429).json({ error: budget.error });
      }

      const plan = await generateTrainingPlan(validPrefs, weeks, daysPerWeek, goal);
      res.json({ plan });
    } catch (error) {
      fail(res, error, "generate-training-plan");
    }
  });

  ai.post("/weather-forecast", async (req, res) => {
    try {
      const zip = str(req.body?.zip, 10).trim();
      const date = str(req.body?.date, 20).trim();
      const time = str(req.body?.time, 10).trim();

      if (!validateZip(zip) || !validateDate(date) || !validateTime(time)) {
        return res.status(400).json({
          error: "Invalid parameters. Format: zip=5 digits, date=YYYY-MM-DD, time=HH:MM",
        });
      }

      // Budget nach erfolgreicher Validierung verbrauchen
      const budget = tryConsumeBudget(1);
      if (!budget.ok) {
        return res.status(429).json({ error: budget.error });
      }

      const weather = await getRealWeatherForecast(zip, date, time);
      res.json({ weather });
    } catch (error) {
      fail(res, error, "weather-forecast");
    }
  });

  // Workout aus Bild: eigenes Body-Limit, MUSS vor app.use("/api", ai) stehen,
  // sonst greift dort das 512kb-Limit.
  registerImageImport(app);

  // Interner Status (nur mit Zugangscode / Session einsehbar)
  app.get("/api/usage", requireClientHeader, requireAccessCode, (req, res) => {
    res.json(budgetStatus());
  });

  app.use("/api", ai);

  // Alle uebrigen /api-Pfade sauber abweisen
  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // -------------------------------------------------------------------------
  // Frontend
  // -------------------------------------------------------------------------

  const httpServer = http.createServer(app);
  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (process.env.NODE_ENV !== "production") {
    const disableHmr = process.env.DISABLE_HMR === "true";
    let viteInitError: unknown = null;
    // Start Vite initialization in parallel with binding port 3000 so health checks
    // succeed immediately on cold boot, and share httpServer instead of opening port 24678.
    const viteReady = createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : { server: httpServer },
      },
      appType: "spa",
    })
      .then((vite) => {
        viteServer = vite;
        return vite;
      })
      .catch((err) => {
        viteInitError = err;
        console.error("[vite] Failed to initialize dev middleware:", err);
        return null;
      });

    app.use((req, res, next) => {
      if (viteServer) {
        return viteServer.middlewares(req, res, next);
      }
      if (viteInitError) {
        return next(viteInitError);
      }
      viteReady.then((vite) => {
        if (!vite) return next(viteInitError || new Error("Vite server unavailable"));
        return vite.middlewares(req, res, next);
      });
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.on("error", (err) => {
    console.error("HTTP server error:", err);
    process.exit(1);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
    securityBanner();
  });

  const shutdown = () => {
    const forceExit = setTimeout(() => process.exit(0), 1000);
    forceExit.unref();
    httpServer.close(() => {
      if (viteServer) {
        viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    httpServer.closeAllConnections?.();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
