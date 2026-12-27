// The desktop preview can run alongside the private staging tunnel.
// Keep the allowed host and POST origin independent of incoming headers.
export function loopback(desktop) {
  const port = desktop ? "46181" : "46180"
  const host = "127.0.0.1:" + port
  return {
    port, host, origin: "http://" + host,
    cookie: desktop ? "sz-desktop-workspace" : "sz-local-workspace"
  }
}
