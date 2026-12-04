import {
	createHash,
	createHmac,
	randomBytes,
	timingSafeEqual,
} from "node:crypto";
import { createServer } from "node:http";

const port = Number(process.env.INKBLOOM_STUDIO_AUTH_PORT ?? 18090);
const username = process.env.INKBLOOM_STUDIO_USERNAME?.trim() ?? "";
const password = process.env.INKBLOOM_STUDIO_PASSWORD ?? "";
const sessionSecret = process.env.INKBLOOM_STUDIO_SESSION_SECRET ?? "";
const publicOrigin = (
	process.env.INKBLOOM_STUDIO_PUBLIC_ORIGIN ?? "https://blog.spacedo.org"
)
	.trim()
	.replace(/\/+$/, "");
const sessionCookie = "inkbloom_studio_session";
const csrfCookie = "inkbloom_studio_csrf";
const sessionMaxAge = 7 * 24 * 60 * 60;
const loginWindowMs = 10 * 60 * 1000;
const maxLoginAttempts = 8;

if (!username || !password || sessionSecret.length < 32) {
	console.error(
		"[studio-auth] INKBLOOM_STUDIO_USERNAME, INKBLOOM_STUDIO_PASSWORD and a 32+ character INKBLOOM_STUDIO_SESSION_SECRET are required",
	);
	process.exit(1);
}

let publicUrl;
try {
	publicUrl = new URL(publicOrigin);
} catch {
	console.error("[studio-auth] INKBLOOM_STUDIO_PUBLIC_ORIGIN is invalid");
	process.exit(1);
}
if (publicUrl.protocol !== "https:" && publicUrl.protocol !== "http:") {
	console.error("[studio-auth] public origin must use http or https");
	process.exit(1);
}

const secureCookie =
	publicUrl.protocol === "https:" ? "; Secure" : "";
const passwordDigest = createHmac("sha256", sessionSecret)
	.update(`password:${password}`)
	.digest();
const attempts = new Map();

function digest(value) {
	return createHmac("sha256", sessionSecret).update(value).digest("base64url");
}

function equalText(left, right) {
	const a = createHash("sha256").update(left).digest();
	const b = createHash("sha256").update(right).digest();
	return timingSafeEqual(a, b);
}

function parseCookies(header = "") {
	const cookies = new Map();
	for (const part of header.split(";")) {
		const index = part.indexOf("=");
		if (index < 0) continue;
		cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
	}
	return cookies;
}

function cookie(name, value, options = {}) {
	const path = options.path ?? "/";
	const maxAge = options.maxAge
		? `; Max-Age=${Math.max(0, Math.floor(options.maxAge))}`
		: "";
	const httpOnly = options.httpOnly ? "; HttpOnly" : "";
	const sameSite = options.sameSite ? `; SameSite=${options.sameSite}` : "";
	return `${name}=${value}; Path=${path}${maxAge}${httpOnly}${sameSite}${secureCookie}`;
}

function issueSession() {
	const now = Math.floor(Date.now() / 1000);
	const payload = Buffer.from(
		JSON.stringify({
			sub: username,
			iat: now,
			exp: now + sessionMaxAge,
			jti: randomBytes(16).toString("base64url"),
		}),
	).toString("base64url");
	return `${payload}.${digest(payload)}`;
}

function verifySession(token) {
	const [payload, signature, extra] = String(token ?? "").split(".");
	if (!payload || !signature || extra) return false;
	const expected = digest(payload);
	if (!equalText(signature, expected)) return false;
	try {
		const parsed = JSON.parse(Buffer.from(payload, "base64url").toString());
		return (
			parsed.sub === username &&
			Number.isFinite(parsed.exp) &&
			parsed.exp > Math.floor(Date.now() / 1000)
		);
	} catch {
		return false;
	}
}

function escapeHtml(value) {
	return String(value).replace(
		/[&<>"']/g,
		(character) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[character],
	);
}

function safeNext(value) {
	if (typeof value !== "string") return "/studio/write/";
	if (
		!value.startsWith("/") ||
		value.startsWith("//") ||
		value.includes("\\") ||
		value.includes("\r") ||
		value.includes("\n")
	)
		return "/studio/write/";
	if (
		!value.startsWith("/studio/") &&
		!value.startsWith("/__studio/") &&
		!value.startsWith("/@")
	)
		return "/studio/write/";
	return value;
}

function clientAddress(req) {
	const forwarded = String(req.headers["x-forwarded-for"] ?? "")
		.split(",")[0]
		.trim();
	return forwarded || req.socket.remoteAddress || "unknown";
}

function loginLimited(address) {
	const now = Date.now();
	const current = attempts.get(address);
	if (!current || current.reset <= now) {
		attempts.set(address, { count: 1, reset: now + loginWindowMs });
		return false;
	}
	current.count += 1;
	return current.count > maxLoginAttempts;
}

function clearAttempts(address) {
	attempts.delete(address);
}

function loginPage({ next, csrf, error = "", loggedOut = false }) {
	const message = error
		? `<p class="error" role="alert">${escapeHtml(error)}</p>`
		: loggedOut
			? `<p class="note" role="status">已安全退出。</p>`
			: "";
	return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>登录 Inkbloom Studio</title>
<style>
:root{color-scheme:light dark;--bg:#f8f4ff;--surface:#fffbfe;--text:#1d1b20;--muted:#67616d;--outline:#d7cce3;--primary:#65558f;--primary-hover:#544582;--error:#ba1a1a;--shadow:0 24px 70px rgba(72,42,112,.18)}
@media(prefers-color-scheme:dark){:root{--bg:#141218;--surface:#211f26;--text:#e7e0e8;--muted:#cac4d0;--outline:#49454f;--primary:#cfbcff;--primary-hover:#e3d4ff;--error:#ffb4ab;--shadow:0 24px 70px rgba(0,0,0,.45)}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:radial-gradient(circle at 15% 15%,rgba(142,105,255,.23),transparent 34%),radial-gradient(circle at 85% 85%,rgba(255,113,177,.18),transparent 36%),var(--bg);color:var(--text);font-family:"PingFang SC","Microsoft YaHei",ui-sans-serif,system-ui,sans-serif}
.card{width:min(100%,420px);padding:34px;border:1px solid color-mix(in srgb,var(--outline) 76%,transparent);border-radius:28px;background:color-mix(in srgb,var(--surface) 94%,transparent);box-shadow:var(--shadow);backdrop-filter:blur(20px)}
.brand{display:flex;align-items:center;gap:14px;margin-bottom:30px}.brand img{width:54px;height:54px;border-radius:18px;object-fit:cover}.brand strong{display:block;font-size:22px;letter-spacing:-.02em}.brand span{display:block;margin-top:4px;color:var(--muted);font-size:13px}
h1{margin:0 0 8px;font-size:28px;letter-spacing:-.035em}p.sub{margin:0 0 24px;color:var(--muted);line-height:1.6}
label{display:block;margin:17px 0 7px;font-size:14px;font-weight:650}
input{width:100%;height:50px;padding:0 15px;border:1px solid var(--outline);border-radius:14px;background:transparent;color:var(--text);font:inherit;outline:none}
input:focus{border-color:var(--primary);box-shadow:0 0 0 4px color-mix(in srgb,var(--primary) 18%,transparent)}
button{width:100%;height:50px;margin-top:24px;border:0;border-radius:14px;background:var(--primary);color:#fff;font:inherit;font-weight:700;cursor:pointer}
button:hover{background:var(--primary-hover)}button:focus-visible{outline:3px solid color-mix(in srgb,var(--primary) 40%,transparent);outline-offset:3px}
.error{margin:16px 0 0;padding:12px 14px;border-radius:12px;background:color-mix(in srgb,var(--error) 12%,transparent);color:var(--error);font-size:14px}
.note{margin:16px 0 0;padding:12px 14px;border-radius:12px;background:color-mix(in srgb,var(--primary) 10%,transparent);color:var(--muted);font-size:14px}
.foot{margin:22px 0 0;color:var(--muted);font-size:12px;line-height:1.6;text-align:center}
@media(max-width:480px){.card{padding:26px 22px;border-radius:22px}h1{font-size:25px}}
</style>
</head>
<body>
<main class="card">
  <div class="brand"><img src="/logo/icon.webp" alt="Inkbloom"><div><strong>Inkbloom</strong><span>Private writing studio</span></div></div>
  <h1>登录写作台</h1>
  <p class="sub">这是站长专用空间。登录后才能访问文稿、媒体、历史记录与发布功能。</p>
  ${message}
  <form method="post" action="/studio/login">
    <input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
    <input type="hidden" name="next" value="${escapeHtml(next)}">
    <label for="username">用户名</label>
    <input id="username" name="username" autocomplete="username" required autofocus>
    <label for="password">密码</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required>
    <button type="submit">进入写作台</button>
  </form>
  <p class="foot">仅限授权用户 · 登录会话 7 天有效</p>
</main>
</body>
</html>`;
}

function setSecurityHeaders(res, contentType = "text/html; charset=utf-8") {
	res.setHeader("Content-Type", contentType);
	res.setHeader("Cache-Control", "no-store, max-age=0");
	res.setHeader("Pragma", "no-cache");
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Referrer-Policy", "same-origin");
	res.setHeader("X-Frame-Options", "DENY");
	res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
	res.setHeader(
		"Content-Security-Policy",
		"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
	);
}

function redirect(res, location, status = 303) {
	res.statusCode = status;
	res.setHeader("Location", location);
	res.end();
}

async function readForm(req) {
	let size = 0;
	const chunks = [];
	for await (const chunk of req) {
		size += chunk.length;
		if (size > 8192) throw new Error("body-too-large");
		chunks.push(chunk);
	}
	return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

const server = createServer(async (req, res) => {
	const url = new URL(req.url ?? "/", publicOrigin);
	const cookies = parseCookies(req.headers.cookie);
	const address = clientAddress(req);

	if (url.pathname === "/healthz") {
		res.statusCode = 200;
		res.setHeader("Content-Type", "text/plain; charset=utf-8");
		res.end("ok\n");
		return;
	}

	if (req.headers.host !== publicUrl.host) {
		setSecurityHeaders(res);
		res.statusCode = 421;
		res.end("Misdirected request");
		return;
	}

	if (url.pathname === "/verify") {
		if (verifySession(cookies.get(sessionCookie))) {
			res.statusCode = 204;
			res.end();
		} else {
			res.statusCode = 401;
			res.setHeader("Cache-Control", "no-store");
			res.end();
		}
		return;
	}

	if (url.pathname === "/logout") {
		setSecurityHeaders(res);
		res.setHeader("Set-Cookie", [
			cookie(sessionCookie, "", {
				maxAge: 0,
				httpOnly: true,
				sameSite: "Strict",
			}),
			cookie(csrfCookie, "", {
				path: "/studio",
				maxAge: 0,
				httpOnly: true,
				sameSite: "Strict",
			}),
		]);
		redirect(res, "/studio/login?loggedOut=1");
		return;
	}

	if (url.pathname === "/login" && req.method === "GET") {
		const next = safeNext(url.searchParams.get("next"));
		if (verifySession(cookies.get(sessionCookie))) {
			redirect(res, next);
			return;
		}
		const csrf = randomBytes(24).toString("base64url");
		setSecurityHeaders(res);
		res.setHeader(
			"Set-Cookie",
			cookie(csrfCookie, csrf, {
				path: "/studio",
				maxAge: loginWindowMs / 1000,
				httpOnly: true,
				sameSite: "Strict",
			}),
		);
		res.statusCode = 200;
		res.end(
			loginPage({
				next,
				csrf,
				loggedOut: url.searchParams.get("loggedOut") === "1",
			}),
		);
		return;
	}

	if (url.pathname === "/login" && req.method === "POST") {
		setSecurityHeaders(res);
		const originHeader = req.headers.origin;
		const referer = req.headers.referer;
		let requestOrigin = null;
		let requestReferer = null;
		try {
			if (originHeader) requestOrigin = new URL(originHeader.trim());
		} catch {}
		try {
			if (referer) requestReferer = new URL(referer.trim());
		} catch {}
		const originAllowed = originHeader
			? requestOrigin !== null &&
				requestOrigin.host.toLowerCase() === publicUrl.host.toLowerCase()
			: referer
				? requestReferer !== null &&
					requestReferer.host.toLowerCase() === publicUrl.host.toLowerCase()
				: true;
		if (!originAllowed) {
			console.warn(
				`[studio-auth] origin rejected host=${req.headers.host ?? ""} origin=${originHeader ?? ""} referer=${referer ?? ""}`,
			);
			res.statusCode = 403;
			res.end("Request origin rejected");
			return;
		}
		if (loginLimited(address)) {
			res.statusCode = 429;
			res.end("Too many login attempts. Try again later.");
			return;
		}
		let form;
		try {
			form = await readForm(req);
		} catch {
			res.statusCode = 413;
			res.end("Request body too large");
			return;
		}
		const next = safeNext(form.get("next"));
		const csrf = String(form.get("csrf") ?? "");
		const cookieCsrf = cookies.get(csrfCookie) ?? "";
		const candidatePassword = String(form.get("password") ?? "");
		const candidateDigest = createHmac("sha256", sessionSecret)
			.update(`password:${candidatePassword}`)
			.digest();
		const validPassword =
			candidateDigest.length === passwordDigest.length &&
			timingSafeEqual(candidateDigest, passwordDigest);
		const validUser = equalText(String(form.get("username") ?? ""), username);
		if (!csrf || !cookieCsrf || !equalText(csrf, cookieCsrf) || !validPassword || !validUser) {
			console.warn(`[studio-auth] rejected login from ${address}`);
			const nextCsrf = cookieCsrf || randomBytes(24).toString("base64url");
			if (!cookieCsrf) {
				res.setHeader(
					"Set-Cookie",
					cookie(csrfCookie, nextCsrf, {
						path: "/studio",
						maxAge: loginWindowMs / 1000,
						httpOnly: true,
						sameSite: "Strict",
					}),
				);
			}
			res.statusCode = 401;
			res.end(
				loginPage({
					next,
					csrf: nextCsrf,
					error: "用户名或密码错误，请重新输入。",
				}),
			);
			return;
		}
		clearAttempts(address);
		console.info(`[studio-auth] login accepted from ${address}`);
		res.setHeader("Set-Cookie", [
			cookie(sessionCookie, issueSession(), {
				maxAge: sessionMaxAge,
				httpOnly: true,
				sameSite: "Strict",
			}),
			cookie(csrfCookie, "", {
				path: "/studio",
				maxAge: 0,
				httpOnly: true,
				sameSite: "Strict",
			}),
		]);
		redirect(res, next);
		return;
	}

	setSecurityHeaders(res);
	res.statusCode = 404;
	res.end("Not found");
});

server.listen(port, "0.0.0.0", () => {
	console.log(`[studio-auth] listening on ${port}`);
});

function shutdown() {
	server.close(() => process.exit(0));
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
