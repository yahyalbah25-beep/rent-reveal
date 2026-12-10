import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

export const isDemo = !SUPABASE_URL || !SUPABASE_KEY;

// Random ID for this browser. getRandomValues also works over plain http,
// which matters when testing from a phone on the local network.
function deviceId() {
  let id = localStorage.getItem("device");
  if (!id) {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
    localStorage.setItem("device", id);
  }
  return id;
}

async function rpc(name, args = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `HTTP ${response.status}`);
  }
  return response.json();
}

const demoResult = { level: "example", total: 20, less: 8, same: 7, more: 5 };

export async function submitReport(district, type, bracket) {
  if (isDemo) return demoResult;
  return rpc("submit_report", {
    p_device: deviceId(), p_district: district, p_type: type, p_bracket: bracket,
  });
}

// Guess mode: reads only, saves nothing.
export async function getSummary(district, type, bracket) {
  if (isDemo) return demoResult;
  return rpc("get_summary", { p_district: district, p_type: type, p_bracket: bracket });
}

export async function getCount() {
  return isDemo ? 0 : rpc("get_count");
}
