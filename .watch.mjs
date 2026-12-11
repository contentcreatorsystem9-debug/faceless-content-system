process.loadEnvFile(".env.local");
const { runs } = await import("@trigger.dev/sdk");
const done = ["COMPLETED","FAILED","CRASHED","CANCELED","SYSTEM_FAILURE","TIMED_OUT","EXPIRED"];
let last = "";
for (let i = 0; i < 50; i++) {
  const r = await runs.retrieve(process.argv[2]);
  const line = `${r.status} v=${r.version} ms=${r.durationMs}`;
  if (line !== last) { console.log(new Date().toISOString().slice(11,19), line); last = line; }
  if (done.includes(r.status)) { console.log(JSON.stringify(r.output ?? r.error ?? null).slice(0, 600)); break; }
  await new Promise((ok) => setTimeout(ok, 10000));
}
