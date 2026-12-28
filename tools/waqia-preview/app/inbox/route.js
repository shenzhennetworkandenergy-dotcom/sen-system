// Only the test runner can serve this page. Never use an account or mailbox from a deployed system.
export async function POST(request) {
  const { email } = await request.json();
  if (typeof email !== "string" || !/^[a-z0-9._+-]+@example\.test$/.test(email)) {
    return Response.json(null, { status: 400 });
  }
  const reply = await fetch("http://127.0.0.1:46201/inbox", {
    method: "POST", cache: "no-store", headers: { apikey: process.env.SUPABASE_SECRET_KEY },
    body: JSON.stringify({ email }),
  });
  return Response.json(reply.ok ? await reply.json() : null, { headers: { "Cache-Control": "no-store" } });
}
