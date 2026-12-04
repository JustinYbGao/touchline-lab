// Test-only preload (node --require qa/rss-probe.cjs dist-server/production.js). The application is not modified.
// Writes the process's own resident set size to RSS_FILE every 200 ms. The `ps` tool is not available in the sandbox this was developed in,
// and a process can read its own memory without it. maxRss is the kernel's peak, which also covers spikes between samples.
const fs = require('node:fs');
const file = process.env.RSS_FILE;
if (file) {
  let peak = 0;
  const write = () => {
    const rss = process.memoryUsage.rss();
    if (rss > peak) peak = rss;
    try { fs.writeFileSync(file, JSON.stringify({ rss, sampledPeak: peak, maxRss: process.resourceUsage().maxRSS, at: Date.now() })); } catch { /* the probe must never affect the server */ }
  };
  write();
  setInterval(write, 200).unref();
  process.on('exit', write);
}
