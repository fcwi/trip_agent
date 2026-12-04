import { createServer } from "node:http";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import { pathToFileURL } from "node:url";

export function createApp(
  env = process.env,
  fetchImpl = fetch,
  clock = Date.now,
) {
  if (!env.APP_ORIGIN || !env.APP_PASSWORD_HASH)
    throw new Error("APP_ORIGIN and APP_PASSWORD_HASH required");
  const origin = new URL(env.APP_ORIGIN).origin;
  const secure = origin.startsWith("https:");
  const [salt, hash] = env.APP_PASSWORD_HASH.split(":");
  if (!salt || !/^[a-f0-9]{128}$/.test(hash || ""))
    throw new Error("Invalid password hash");
  if (
    env.GAS_URL &&
    !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(
      env.GAS_URL,
    )
  )
    throw new Error("Invalid GAS_URL");
  const revokedSessions = new Map();
  const limits = new Map();
  const signingKey = env.SESSION_SECRET
    ? createHmac("sha256", env.SESSION_SECRET)
        .update(`trip-session-v1:${env.APP_PASSWORD_HASH}:${origin}`)
        .digest()
    : createHmac("sha256", env.APP_PASSWORD_HASH)
        .update(`trip-session-v1:${origin}`)
        .digest();
  const signSessionToken = (id, expires) => {
    const payload = `v1.${id}.${expires}`;
    const sig = createHmac("sha256", signingKey).update(payload).digest("hex");
    return `${payload}.${sig}`;
  };
  const verifySessionToken = (rawToken, now) => {
    if (typeof rawToken !== "string") return null;
    const match =
      /^v1\.([a-f0-9]{32})\.(\d{10,16})\.([a-f0-9]{64})$/.exec(rawToken);
    if (!match) return null;
    const [, id, expStr, sig] = match;
    const expires = Number(expStr);
    if (!Number.isSafeInteger(expires) || expires <= now) return null;
    const expected = createHmac("sha256", signingKey)
      .update(`v1.${id}.${expStr}`)
      .digest("hex");
    if (!timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex")))
      return null;
    if (revokedSessions.has(id)) return null;
    return { id, expires };
  };
  const cookie = (value, age) =>
    `trip_session=${value}; Path=/api; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}${age === undefined ? "" : `; Max-Age=${age}`}`;
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const send = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    try {
      const path = new URL(req.url, origin).pathname;
      if (!path.startsWith("/api/")) return send(404, { error: "Not found" });
      if (req.headers.origin && req.headers.origin !== origin)
        return send(403, { error: "Origin rejected" });
      if (req.method !== "GET" && req.headers.origin !== origin)
        return send(403, { error: "Origin required" });
      const now = clock();
      for (const [key, expires] of revokedSessions)
        if (expires <= now) revokedSessions.delete(key);
      for (const [key, value] of limits)
        if (value.expires <= now) limits.delete(key);
      const rate = (key, max) => {
        const entry = limits.get(key) || { count: 0, expires: now + 60000 };
        entry.count++;
        limits.set(key, entry);
        return entry.count <= max;
      };
      // Use the socket address, never an untrusted X-Forwarded-For header.
      if (!rate(`ip:${req.socket.remoteAddress}`, 120) || !rate("global", 1000))
        return send(429, { error: "Too many requests" });
      const token =
        /(?:^|;\s*)trip_session=(v1\.[a-f0-9]{32}\.\d{10,16}\.[a-f0-9]{64})(?:;|$)/.exec(
          req.headers.cookie || "",
        )?.[1];
      const session = token ? verifySessionToken(token, now) : null;
      const config = () => ({
        apiKey: env.GEMINI_API_KEY ? "server" : "",
        mapsApiKey: env.GOOGLE_MAPS_API_KEY ? "server" : "",
        gasUrl: env.GAS_URL && env.GAS_TOKEN ? "/api/gas" : "",
        gasToken: env.GAS_URL && env.GAS_TOKEN ? "server" : "",
        maptilerKey: env.MAPTILER_PUBLIC_KEY || "",
      });
      if (path === "/api/session" && req.method === "GET")
        return send(
          session ? 200 : 401,
          session ? config() : { error: "Login required" },
        );
      if (path === "/api/logout" && req.method === "POST") {
        if (session) {
          revokedSessions.set(session.id, session.expires);
          if (revokedSessions.size > 5000)
            revokedSessions.delete(revokedSessions.keys().next().value);
        }
        res.setHeader("Set-Cookie", cookie("", 0));
        return send(200, { ok: true });
      }
      if (req.method !== "POST") return send(405, { error: "Method rejected" });
      if (
        path === "/api/login" &&
        (!rate(`login:${req.socket.remoteAddress}`, 5) ||
          !rate("login-global", 30))
      )
        return send(429, { error: "Try again later" });
      if (path !== "/api/login" && !session)
        return send(401, { error: "Login required" });
      let raw = "";
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 12 * 1024 * 1024)
          return send(413, { error: "Request too large" });
        raw += chunk;
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return send(400, { error: "Invalid JSON" });
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        return send(400, { error: "Invalid body" });
      if (path === "/api/login") {
        if (typeof body.password !== "string" || body.password.length > 1024)
          return send(400, { error: "Invalid password" });
        const actual = scryptSync(body.password, salt, 64);
        if (!timingSafeEqual(actual, Buffer.from(hash, "hex")))
          return send(401, { error: "Login failed" });
        const lifetime = body.remember ? 30 * 86400 : 8 * 3600;
        const id = randomBytes(16).toString("hex");
        const value = signSessionToken(id, now + lifetime * 1000);
        res.setHeader(
          "Set-Cookie",
          cookie(value, body.remember ? lifetime : undefined),
        );
        return send(200, config());
      }
      if (
        !rate(
          `session:${session.id}`,
          path.startsWith("/api/gemini/") ? 10 : 60,
        )
      )
        return send(429, { error: "Too many requests" });
      let url,
        headers = { "Content-Type": "application/json" },
        payload = body;
      if (path.startsWith("/api/gemini/")) {
        const model = path.slice("/api/gemini/".length);
        const models = [
          "gemini-flash-lite-latest",
          "gemini-3.5-flash-lite",
          "gemini-3.8-flash",
          "gemini-4-hydrogen",
        ];
        if (!models.includes(model))
          return send(400, { error: "Invalid model" });
        if (!env.GEMINI_API_KEY)
          return send(503, { error: "Service unavailable" });
        url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        headers["x-goog-api-key"] = env.GEMINI_API_KEY;
        const nextGenConfig = {
          ...body.generationConfig,
          candidateCount: 1,
          maxOutputTokens: Math.min(
            8192,
            Math.max(
              1,
              Number(body.generationConfig?.maxOutputTokens) || 8192,
            ),
          ),
        };
        if (model.startsWith("gemini-4-")) {
          delete nextGenConfig.temperature;
          delete nextGenConfig.topP;
          delete nextGenConfig.topK;
        }
        payload = {
          ...body,
          generationConfig: nextGenConfig,
        };
      } else if (path === "/api/gas") {
        if (!env.GAS_URL || !env.GAS_TOKEN)
          return send(503, { error: "Service unavailable" });
        if (
          ![
            "add",
            "addBatch",
            "edit",
            "delete",
            "getAll",
            "getLocations",
          ].includes(body.action)
        )
          return send(400, { error: "Invalid action" });
        url = env.GAS_URL;
        headers["Content-Type"] = "text/plain;charset=utf-8";
        payload = { ...body, token: env.GAS_TOKEN };
      } else if (path === "/api/places") {
        if (!env.GOOGLE_MAPS_API_KEY)
          return send(503, { error: "Service unavailable" });
        url = "https://places.googleapis.com/v1/places:searchNearby";
        headers["X-Goog-Api-Key"] = env.GOOGLE_MAPS_API_KEY;
        headers["X-Goog-FieldMask"] =
          "places.displayName,places.addressDescriptor";
        payload = { ...body, maxResultCount: 1 };
      } else return send(404, { error: "Not found" });
      const upstream = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(55000),
      });
      if (!upstream.ok) {
        const upstreamBody = await upstream.json().catch(() => null);
        const allowedReasons = [
          "INVALID_ARGUMENT",
          "PERMISSION_DENIED",
          "NOT_FOUND",
          "RESOURCE_EXHAUSTED",
          "FAILED_PRECONDITION",
          "INTERNAL",
          "UNAVAILABLE",
          "DEADLINE_EXCEEDED",
        ];
        const rawReason = upstreamBody?.error?.status;
        const upstreamReason = allowedReasons.includes(rawReason)
          ? rawReason
          : undefined;
        let safeUpstreamMsg = String(upstreamBody?.error?.message || "").slice(
          0,
          240,
        );
        for (const secret of [
          env.GEMINI_API_KEY,
          env.GOOGLE_MAPS_API_KEY,
          env.GAS_TOKEN,
          env.GAS_URL,
        ].filter(Boolean))
          safeUpstreamMsg = safeUpstreamMsg.split(secret).join("[redacted]");
        console.error(
          `[api] ${path} upstream=${upstream.status} reason=${upstreamReason || "UNKNOWN"}${safeUpstreamMsg ? ` msg=${safeUpstreamMsg}` : ""}`,
        );
        const groundingRequest =
          path.startsWith("/api/gemini/") &&
          Array.isArray(body.tools) &&
          body.tools.some((tool) => tool?.google_search || tool?.googleMaps);
        if (groundingRequest && [400, 403].includes(upstream.status))
          return send(502, {
            error: "Grounding request failed",
            code: "GROUNDING_REQUEST_FAILED",
            upstreamStatus: upstream.status,
            ...(upstreamReason ? { upstreamReason } : {}),
          });
        return send(502, {
          error: "Upstream request failed",
          upstreamStatus: upstream.status,
          ...(upstreamReason ? { upstreamReason } : {}),
        });
      }
      const data = await upstream.json();
      // Never relay upstream error text or accidentally echoed credentials.
      if (path === "/api/gas" && data.status === "error") {
        const codes = [
          "UNAUTHORIZED",
          "MISSING_TRIP_ID",
          "TRIP_STORAGE_NOT_CONFIGURED",
          "SPREADSHEET_NOT_CONFIGURED",
          "FOLDER_NOT_CONFIGURED",
          "SCHEMA_MISMATCH",
          "INVALID_PAYLOAD",
          "BUSY",
          "IMAGE_UPLOAD_FAILED",
          "IMAGE_DELETE_FAILED",
          "SYSTEM_ERROR",
        ];
        return send(200, {
          status: "error",
          code: codes.includes(data.code) ? data.code : "SYSTEM_ERROR",
        });
      }
      if (data.error || data.status === "error")
        return send(502, { error: "Upstream request failed" });
      let output = JSON.stringify(data);
      for (const secret of [
        env.GEMINI_API_KEY,
        env.GOOGLE_MAPS_API_KEY,
        env.GAS_TOKEN,
        env.GAS_URL,
      ].filter(Boolean))
        output = output.split(secret).join("[redacted]");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(output);
    } catch (err) {
      console.error("[api] proxy error", req?.url || "", err?.name || "Error");
      if (!res.headersSent)
        send(502, {
          error: "Request failed",
          upstreamReason:
            err?.name === "TimeoutError" ? "DEADLINE_EXCEEDED" : "PROXY_ERROR",
        });
      else res.end();
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  createApp().listen(
    Number(process.env.PORT || 3001),
    process.env.HOST || "127.0.0.1",
  );
}
