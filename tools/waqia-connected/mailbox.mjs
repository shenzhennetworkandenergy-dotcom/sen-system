// Local mail delivery is isolated on a separate loopback service. No relay.
import http from "node:http";
import net from "node:net";
import { once } from "node:events";
const testAddress = email => /^[a-z0-9._+-]+@example\.test$/.test(email);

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

export async function mailbox(catalogue=false) {
  const inbox = new Map();
  const api=http.createServer((req,res)=>{
    if(req.headers.host!==(catalogue?"127.0.0.1:46324":"127.0.0.1:46304") || req.method!=="GET" || req.url!=="/" || req.headers.origin)
      return res.writeHead(403).end();
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
      "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"});
    const rows=Array.from(inbox).filter(([,v])=>Date.now()-v.at<300000).sort((a,b)=>b[1].at-a[1].at);
    res.end(`<!doctype html><html lang="zh-CN"><title>Waqia · Test inbox</title>
      <style>body{font:16px system-ui;margin:12vh auto;max-width:620px;background:#f1f6fc;color:#112e55;padding:20px}
      article{background:white;border:1px solid #dde9f8;border-radius:18px;display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;padding:24px;margin-bottom:16px}
      strong{font-size:30px;letter-spacing:7px;color:#1552a0}a{color:#0751ac}</style>
      <h1>深圳万吉亚 · 本机收件箱</h1><p>Local test mail · 5 minutes · <a href="/">刷新 / Refresh</a></p>
      ${rows.map(([email,v])=>"<article>"+email+"<strong>"+v.pin+"</strong></article>").join("")||"No current messages."}</html>`);
  });
  await Promise.all([once(api.listen(catalogue?46324:46304,"127.0.0.1"),"listening"),once(mailSink(inbox).listen(catalogue?46323:46303,"127.0.0.1"),"listening")]);
}
