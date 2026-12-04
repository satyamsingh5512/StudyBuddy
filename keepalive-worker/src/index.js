// Pings the Render backend's liveness endpoint once a minute so the free
// instance never reaches Render's 15-minute idle spin-down.
//
// /api/health/live does not touch MongoDB, so these pings cost no database
// reads. A non-200 throws, which marks the run as failed in Cloudflare's
// Workers logs (Workers & Pages > studybuddy-keepalive > Logs).

async function ping(env) {
  const url = env.HEALTHCHECK_URL;
  const started = Date.now();
  const res = await fetch(url, {
    headers: { 'user-agent': 'studybuddy-keepalive' },
    // A spun-down instance takes ~1 minute to answer; let it finish waking.
    signal: AbortSignal.timeout(90_000),
  });
  const ms = Date.now() - started;
  console.log(`${url} -> ${res.status} in ${ms} ms`);
  if (res.status !== 200) {
    throw new Error(`health check returned ${res.status}`);
  }
  return { status: res.status, ms };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(ping(env));
  },

  // Visiting the worker URL runs one ping, handy for checking the setup.
  async fetch(_request, env) {
    try {
      const result = await ping(env);
      return Response.json({ ok: true, ...result });
    } catch (err) {
      return Response.json({ ok: false, error: String(err) }, { status: 502 });
    }
  },
};
