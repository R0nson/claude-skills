// Browsers slow timers down in background tabs, but not inside a worker. This keeps a shared battle in step.
setInterval(() => postMessage(0), 100);
