/**
 * Worker/API role separation.
 *
 * WORKER_ROLE:
 *   "all"    – single-process deployments run API and background pollers (default)
 *   "api"    – API replicas only; background pollers are disabled
 *   "worker" – worker replicas; pollers run (the HTTP server still starts for health checks)
 */
export function backgroundWorkersEnabled(): boolean {
  const role = (process.env.WORKER_ROLE ?? "all").toLowerCase();
  if (role === "api") return false;
  if (role === "worker" || role === "all") return true;
  return true;
}
