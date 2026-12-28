// Process-local substitutes for the SEN services. No persistent records or external delivery.
import http from "node:http";
import net from "node:net";
import { once } from "node:events";
import { randomBytes, randomUUID, createHmac } from "node:crypto";

const testAddress = email => /^[a-z0-9._+-]+@example\.test$/.test(email);
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");

function mailSink(inbox) {
  return net.createServer(socket => {
    let buffer = "", message = null, email;
    const say = text => socket.write(text + "\r\n");
    socket.setEncoding("utf8").setTimeout(15000, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    say("220 local.test ESMTP");
    socket.on("data", chunk => {
      buffer += chunk;
      while (buffer.includes("\r\n")) {
        const i = buffer.indexOf("\r\n");
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (message !== null) {
          if (line !== ".") { message += line; continue; }
          const pin = message.match(/PIN is (\d{4})\./)?.[1];
          if (pin && testAddress(email)) inbox.set(email, { pin, at: Date.now() });
          message = null;
          say("250 OK");
        } else if (line.startsWith("RCPT TO:")) {
          email = line.match(/<([^>]+)>/)?.[1];
          say(testAddress(email) ? "250 OK" : "550 Test addresses only");
        } else if (line === "DATA") { message = ""; say("354 Start"); }
        else if (line === "QUIT") socket.end("221 Bye\r\n");
        else say("250 localhost");
      }
    });
  });
}

export async function startFixtures(env) {
  const inbox = new Map(), accounts = new Map(), sessions = new Map();
  const challenges = new Map(), boxes = new Map(), signing = randomBytes(32);
  function create(email, password, role) {
    const id = randomUUID(), full_name = email.split("@")[0];
    const user = { id, email, aud: "authenticated", role: "authenticated", app_metadata: {},
      user_metadata: { full_name }, email_confirmed_at: new Date().toISOString() };
    const profile = { id, email, full_name, role, archived_at: null, status: "active", country_code: "CN" };
    accounts.set(email, { user, profile, password });
    return user;
  }
  for (const role of ["admin", "employee"]) create(role + "@example.test", "WaqiaDemo!", role);

  const api = http.createServer(async (req, res) => {
    const send = (data, code = 200) => {
      res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(data));
    };
    const deny = () => send({ message: "Test account unavailable" }, 403);
    const master = req.headers.apikey === env.SUPABASE_SECRET_KEY;
    if (req.headers.host !== "127.0.0.1:46201" || req.headers.origin ||
      (!master && req.headers.apikey !== env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)) return deny();
    try {
      const url = new URL(req.url, env.NEXT_PUBLIC_SUPABASE_URL);
      const path = url.pathname;
      let raw = "";
      for await (const part of req) raw += part;
      const body = JSON.parse(raw || "{}");
      const token = req.headers.authorization?.replace(/^Bearer /, "");
      const session = sessions.get(token);
      const email = body.requested_email || body.email;
      if (email && !testAddress(email)) return deny();
      const account = accounts.get(email);
      if (path === "/inbox" && master) {
        const mail = inbox.get(email);
        return send(mail && Date.now() - mail.at < 300000 ? mail.pin : null);
      }
      if (path === "/auth/v1/admin/users" && master && email && !account && body.password) {
        return send(create(email, body.password, "customer"));
      }
      if (path === "/auth/v1/token") {
        if (!account || account.password !== body.password) return deny();
        const now = Math.floor(Date.now() / 1000), session_id = randomUUID();
        const payload = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({
          sub: account.user.id, session_id, exp: now + 3600, iat: now, role: "authenticated", aud: "authenticated" });
        const access_token = payload + "." + createHmac("sha256", signing).update(payload).digest("base64url");
        sessions.set(access_token, { account, session_id, portal: null });
        return send({ access_token, refresh_token: randomUUID(), expires_in: 3600, user: account.user, token_type: "bearer" });
      }
      if (path === "/auth/v1/user" && session) return send(session.account.user);
      if (path === "/auth/v1/logout") { sessions.delete(token); return send(null, 204); }
      if (path === "/rest/v1/profiles") {
        const id = url.searchParams.get("id");
        const found = [...accounts.values()].find(a => a === session?.account || master && id === "eq." + a.user.id);
        if (!found || id !== "eq." + found.user.id) return deny();
        return send(req.headers.accept?.includes("object") ? found.profile : [found.profile]);
      }
      if (path === "/rest/v1/audit_logs") return send(null, 201);
      if (path === "/rest/v1/rpc/current_sen_portal_role") return send(session?.portal ?? null);
      if (!master || !path.startsWith("/rest/v1/rpc/")) return deny();
      const box = boxes.get(email);
      switch (path.split("/").pop()) {
        case "staff_role_for_sign_in_email": return send(account?.profile.role ?? null);
        case "customer_pin_mailbox": return send({ id: account?.user.id ?? null, revision: "1", phone: null,
          verified: !!account, hasPassword: !!account, knownPin: !!box?.active,
          active: !!box?.active, sealed: box?.sealed ?? null });
        case "issue_customer_email_sign_in_code":
          challenges.set(body.requested_challenge, { email, hash: body.requested_hash, expires: Date.now()+300000, attempts: 0 });
          return send(true);
        case "save_customer_pin_delivery":
          if (body.expected_revision !== "1") return deny();
          boxes.set(email, { active: body.activate, sealed: body.sealed });
          return send(true);
        case "consume_customer_email_sign_in_code": {
          const challenge = challenges.get(body.requested_challenge);
          if (!challenge || ++challenge.attempts > 5 || Date.now() > challenge.expires ||
              challenge.hash !== body.requested_hash) return send(null);
          challenges.delete(body.requested_challenge);
          return send(challenge.email);
        }
        case "claim_customer_pin_reminder":
        case "claim_customer_pin_login":
        case "clear_customer_pin_login_limit": return send(true);
        case "customer_pin_login_identity": return send(account ? "email:" + email : null);
        case "bind_sen_portal_session": {
          const login = [...sessions.values()].find(s => s.session_id === body.requested_session);
          if (!login || login.account.user.id !== body.requested_profile ||
            !["admin","employee","customer"].slice(["admin","employee","customer"].indexOf(login.account.profile.role))
              .includes(body.requested_portal)) return deny();
          login.portal = body.requested_portal;
          return send(true);
        }
        default: return deny();
      }
    } catch { return deny(); }
  });
  await Promise.all([once(api.listen(46201, "127.0.0.1"), "listening"),
    once(mailSink(inbox).listen(46202, "127.0.0.1"), "listening")]);
}
