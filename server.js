/* bibibowl Korean Grill — static site + Brevo form relay (lane template) */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");

const PORT = process.env.PORT || 8080;
const SLUG = "bibibowl-korean-grill";
const PUBLIC_DIR = path.join(__dirname, "public");
const OWNER_EMAIL = "info@dragonhousekitchen.com";
const FROM_NAME = "bibibowl Korean Grill site form";

const PAGES = {
  "/": { file: "index.html", type: "text/html; charset=utf-8", title: "Home" },
  "/menu": { file: "menu.html", type: "text/html; charset=utf-8", title: "Menu" },
  "/bibimbap-bowls": { file: "bibimbap-bowls.html", type: "text/html; charset=utf-8", title: "Build-your-own bibimbap bowls" },
  "/korean-corndogs": { file: "korean-corndogs.html", type: "text/html; charset=utf-8", title: "Korean corndogs & extras" },
  "/visit": { file: "visit.html", type: "text/html; charset=utf-8", title: "Hours & directions" },
  "/contact": { file: "contact.html", type: "text/html; charset=utf-8", title: "Contact" },
  "/privacy": { file: "privacy.html", type: "text/html; charset=utf-8", title: "Privacy" },
  "/404": { file: "404.html", type: "text/html; charset=utf-8", title: "Not found" },
  "/thanks": { file: "thanks.html", type: "text/html; charset=utf-8", title: "Thanks" },
};

const ASSET_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".gif": "image/gif",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

const pixelGif = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

function logOpen(req, params) {
  const ua = String(req.headers["user-agent"] || "").slice(0, 60);
  console.log(
    "OPEN " + SLUG + " " +
      JSON.stringify({
        t: params.get("t") || "none",
        ua,
        ts: new Date().toISOString(),
      })
  );
}

function maybeLogClick(req) {
  const qs = new URLSearchParams((req.url || "").split("?")[1] || "");
  let clicked = null;
  for (const key of ["utm_content", "utm_source", "utm_medium", "utm_term", "utm_id", "utm_campaign"]) {
    const v = qs.get(key);
    if (v) { clicked = key; break; }
  }
  if (!clicked) return;
  const ua = String(req.headers["user-agent"] || "").slice(0, 60);
  console.log(
    "CLICK " + SLUG + " " +
      JSON.stringify({
        c: qs.get("utm_content") || "",
        path: (req.url || "/").split("?")[0],
        ua,
        ts: new Date().toISOString(),
      })
  );
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function sendViaBrevo(fields) {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) throw new Error("BREVO_API_KEY not set");

  const name = (fields.name || "").trim() || "Website visitor";
  const email = (fields.email || "").trim();
  const phone = (fields.phone || "").trim();
  const purpose = (fields.purpose || "Question").trim();
  const message = (fields.message || "").trim();
  const subject = purpose + " — bibibowl Korean Grill website";

  const text = [
    "New website enquiry (bibibowl Korean Grill demo site)",
    "",
    "Name:    " + name,
    "Email:   " + email,
    "Phone:   " + phone,
    "About:   " + purpose,
    "",
    "Message:",
    message,
    "",
    "Sent from the website at " + new Date().toISOString(),
  ].join("\n");

  const html = [
    "<p><b>New website enquiry</b> (bibibowl Korean Grill demo site)</p><ul>",
    "<li><b>Name:</b> " + escapeHtml(name) + "</li>",
    "<li><b>Email:</b> " + escapeHtml(email) + "</li>",
    "<li><b>Phone:</b> " + escapeHtml(phone) + "</li>",
    "<li><b>About:</b> " + escapeHtml(purpose) + "</li>",
    "</ul><p><b>Message:</b></p><p>" + escapeHtml(message).replace(/\n/g, "<br>") + "</p>",
    "<p style='color:#888;font-size:12px'>Sent from the website at " + new Date().toISOString() + "</p>",
  ].join("");

  const payload = {
    sender: { name: FROM_NAME, email: OWNER_EMAIL },
    to: [{ name: "bibibowl Korean Grill", email: OWNER_EMAIL }],
    replyTo: { name: name || email, email: email || OWNER_EMAIL },
    subject,
    htmlContent: html,
    textContent: text,
  };

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error("Brevo " + res.status + " " + body.slice(0, 200));
  }
  return res.json().catch(() => ({}));
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sameHost(raw, req) {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.host === (req.headers.host || u.host);
  } catch {
    return false;
  }
}

function fileResp(res, file, status = 200) {
  const ext = path.extname(file).toLowerCase();
  const type = ASSET_TYPES[ext] || "application/octet-stream";
  const data = fs.readFileSync(file);
  const cache = ext === ".css" ? "public, max-age=0, must-revalidate"
    : ext === ".html" ? "public, max-age=300, must-revalidate"
    : "public, max-age=86400";
  res.writeHead(status, { "Content-Type": type, "Cache-Control": cache, "Content-Length": data.length });
  res.end(data);
}

const server = http.createServer(async (req, res) => {
  res.setHeader("x-robots-tag", "noindex, nofollow");
  try {
    const u = new URL(req.url, "http://localhost");
    const pathname = decodeURIComponent(u.pathname);
    const params = u.searchParams;

    if (pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
      return;
    }

    if (pathname === "/open") {
      logOpen(req, params);
      res.writeHead(200, {
        "Content-Type": "image/gif",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Content-Length": pixelGif.length,
      });
      res.end(pixelGif);
      return;
    }

    if (req.method === "POST" && pathname === "/contact") {
      const raw = await readBody(req);
      const fields = Object.fromEntries(new URLSearchParams(raw));
      const redirectUri = fields.redirect_uri && sameHost(fields.redirect_uri, req)
        ? new URL(fields.redirect_uri, "http://localhost").pathname
        : "";
      try {
        const qs = new URLSearchParams(raw);
        const paramsPost = new URLSearchParams((req.url || "").split("?")[1] || "");
        const ev = {
          name: (qs.get("name") || "").trim() ? 1 : 0,
          phone: (qs.get("phone") || "").trim() ? 1 : 0,
          email: (qs.get("email") || "").trim() ? 1 : 0,
          message: (qs.get("message") || "").trim() ? 1 : 0,
          t: paramsPost.get("t") || params.get("t") || "none",
          ts: new Date().toISOString(),
        };
        console.log("CONTACT " + SLUG + " " + JSON.stringify(ev));
      } catch { /* event log is best-effort, never blocks the send */ }
      try {
        if (!(fields.email || "").trim()) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end("<!doctype html><meta charset='utf-8'><title>Missing email</title><p style='font-family:sans-serif;max-width:40em;margin:40px auto;line-height:1.6'>Please include your email so we can reply.</p>");
          return;
        }
        await sendViaBrevo(fields);
        const target = redirectUri
          ? (redirectUri.replace(/\/$/, "") || "/") + "?ok=1"
          : "/thanks?ok=1";
        res.writeHead(303, { Location: target });
        res.end();
      } catch (err) {
        console.log("MAILERR", err && err.message);
        res.writeHead(502, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<!doctype html><meta charset='utf-8'><title>Message not sent</title>" +
          "<p style='font-family:sans-serif;max-width:40em;margin:40px auto;line-height:1.6'>" +
          "Sorry — your message could not be sent right now. Please try again in a minute, " +
          "or email us at <a href='mailto:info@dragonhousekitchen.com'>info@dragonhousekitchen.com</a>.</p>"
        );
      }
      return;
    }

    // .html file URLs redirect to their clean canonical path
    if (pathname.endsWith(".html")) {
      const clean = pathname === "/index.html" ? "/" : pathname.replace(/\.html$/, "");
      if (PAGES[clean]) {
        res.writeHead(301, { Location: clean });
        res.end();
        return;
      }
    }

    let page = PAGES[pathname];
    if (page) {
      maybeLogClick(req);
      const status = pathname === "/404" ? 404 : 200;
      fileResp(res, path.join(PUBLIC_DIR, page.file), status);
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      const asset = path.normalize(path.join(PUBLIC_DIR, pathname));
      if (asset.startsWith(PUBLIC_DIR) && fs.existsSync(asset) && fs.statSync(asset).isFile()) {
        maybeLogClick(req);
        fileResp(res, asset);
        return;
      }
      if (pathname === "/pixel.gif") {
        res.writeHead(200, { "Content-Type": "image/gif", "Cache-Control": "no-store", "Content-Length": pixelGif.length });
        res.end(pixelGif);
        return;
      }
    }

    fileResp(res, path.join(PUBLIC_DIR, "404.html"), 404);
  } catch (err) {
    console.log("ERR", err && err.message);
    try {
      fileResp(res, path.join(PUBLIC_DIR, "404.html"), 404);
    } catch {
      res.writeHead(500);
      res.end("server error");
    }
  }
});

server.listen(PORT, () => {
  console.log("bibibowl-korean-grill listening on " + PORT);
});
