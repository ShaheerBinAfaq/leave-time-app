#!/usr/bin/env node

const readline = require("readline");
const fs = require("fs");
const path = require("path");

// ─── Config ───────────────────────────────────────────────────────────────────

const CONFIG_FILE = path.join(__dirname, "shift-config.json");

const POLICY = {
  LATE_GRACE_MINUTES: 15,       // allowed buffer before marked late
  SHORT_LEAVE_MIN_MINUTES: 6 * 60 + 45,   // 6h 45m
  HALF_DAY_MIN_MINUTES: 4 * 60 + 30,      // 4h 30m
  SHIFT_TOTAL_HOURS: 9,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Parse "HH:MM" or "H:MM" (24-hr) → total minutes since midnight.
 * Returns null if invalid.
 */
function parseTime(str) {
  const match = str.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** Format minutes-since-midnight → "HH:MM" */
function formatTime(totalMinutes) {
  const h = Math.floor(((totalMinutes % 1440) + 1440) % 1440 / 60);
  const m = ((totalMinutes % 1440) + 1440) % 1440 % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Format a duration in minutes → "Xh Ym" */
function formatDuration(minutes) {
  if (minutes < 0) minutes = 0;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// ─── Config persistence ───────────────────────────────────────────────────────

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    }
  } catch (_) {}
  return null;
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf8");
}

// ─── Core logic ───────────────────────────────────────────────────────────────

/**
 * Given shiftStart (minutes) and arrivalTime (minutes),
 * compute and return the key attendance thresholds.
 */
function computeThresholds(shiftStartMinutes, arrivalMinutes) {
  const shiftEndMinutes = shiftStartMinutes + POLICY.SHIFT_TOTAL_HOURS * 60;
  const lateThreshold = shiftStartMinutes + POLICY.LATE_GRACE_MINUTES; // if arrival > this → late
  const lateBy = Math.max(0, arrivalMinutes - lateThreshold);

  // The user's actual available time in office (assuming they stay till shift end or later)
  // We compute: how long would they need to stay for each mark?

  // Time they are present = departureTime - arrivalMinutes
  // For each policy, minimum stay needed:
  const shortLeaveDepart = arrivalMinutes + POLICY.SHORT_LEAVE_MIN_MINUTES;
  const halfDayDepart = arrivalMinutes + POLICY.HALF_DAY_MIN_MINUTES;
  const fullShiftDepart = arrivalMinutes + POLICY.SHIFT_TOTAL_HOURS * 60;

  // Feasibility: can the user even achieve these if they arrived at arrivalMinutes?
  // We check against a reasonable end-of-day (e.g. midnight = 1440)
  const canAvoidLate = arrivalMinutes <= lateThreshold;

  // Short leave is achievable if they can stay SL_MIN minutes from arrival
  // and if they arrived before shift end
  const shortLeaveFeasible = arrivalMinutes < shiftEndMinutes;
  const halfDayFeasible = arrivalMinutes < shiftEndMinutes;

  return {
    shiftStart: shiftStartMinutes,
    shiftEnd: shiftEndMinutes,
    lateThreshold,
    lateBy,
    canAvoidLate,
    shortLeaveDepart,
    halfDayDepart,
    fullShiftDepart,
    shortLeaveFeasible,
    halfDayFeasible,
  };
}

// ─── I/O ──────────────────────────────────────────────────────────────────────

function createRL() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
}

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const rl = createRL();

  console.log("\n╔══════════════════════════════════════╗");
  console.log("║       Shift Attendance Tracker       ║");
  console.log("╚══════════════════════════════════════╝\n");

  // ── Step 1: Shift configuration ──────────────────────────────────────────

  let config = loadConfig();

  if (config) {
    console.log(`📁  Stored shift: ${config.shiftLabel} (${config.shiftStart} – ${config.shiftEnd})`);
    const change = await ask(rl, "   Change shift timing? (y/N): ");
    if (change.trim().toLowerCase() === "y") {
      config = null;
    }
  }

  if (!config) {
    console.log("\n─── Set Your Shift ──────────────────────\n");
    console.log("   Enter times in 24-hour format (e.g. 09:00, 14:30)\n");

    let shiftStartStr, shiftStart;
    while (true) {
      shiftStartStr = await ask(rl, "   Shift start time: ");
      shiftStart = parseTime(shiftStartStr);
      if (shiftStart !== null) break;
      console.log("   ⚠  Invalid format. Use HH:MM (e.g. 09:00)\n");
    }

    const shiftEndMinutes = shiftStart + POLICY.SHIFT_TOTAL_HOURS * 60;
    const shiftEndStr = formatTime(shiftEndMinutes);

    console.log(`\n   ✔  Shift: ${formatTime(shiftStart)} – ${shiftEndStr}  (${POLICY.SHIFT_TOTAL_HOURS}h total)\n`);

    config = {
      shiftLabel: `${formatTime(shiftStart)} – ${shiftEndStr}`,
      shiftStart: formatTime(shiftStart),
      shiftEnd: shiftEndStr,
      shiftStartMinutes: shiftStart,
    };

    saveConfig(config);
    console.log(`   💾  Shift saved to ${CONFIG_FILE}\n`);
  }

  // ── Step 2: Arrival time ──────────────────────────────────────────────────

  console.log("\n─── Today's Arrival ─────────────────────\n");

  let arrivalStr, arrivalMinutes;
  while (true) {
    arrivalStr = await ask(rl, "   What time did you arrive? (HH:MM): ");
    arrivalMinutes = parseTime(arrivalStr);
    if (arrivalMinutes !== null) break;
    console.log("   ⚠  Invalid format. Use HH:MM (e.g. 09:20)\n");
  }

  rl.close();

  // ── Step 3: Compute & display ─────────────────────────────────────────────

  const t = computeThresholds(config.shiftStartMinutes, arrivalMinutes);

  console.log("\n╔══════════════════════════════════════╗");
  console.log("║           Attendance Report          ║");
  console.log("╚══════════════════════════════════════╝\n");

  console.log(`   Shift        : ${config.shiftLabel}`);
  console.log(`   Arrived at   : ${formatTime(arrivalMinutes)}\n`);
  console.log("─".repeat(42));

  // Late
  if (t.canAvoidLate) {
    console.log(`\n   ✅  ON TIME`);
    console.log(`       You arrived within the ${POLICY.LATE_GRACE_MINUTES}-min grace period.`);
  } else {
    const lateAtStr = formatTime(t.lateThreshold + 1); // first minute after grace
    console.log(`\n   🔴  LATE`);
    console.log(`       You are ${formatDuration(t.lateBy)} late.`);
    console.log(`       (Late threshold: after ${formatTime(t.lateThreshold)})`);
  }

  // Short leave
  console.log("\n─".padEnd(42, "─"));
  if (!t.shortLeaveFeasible) {
    console.log(`\n   ⛔  SHORT LEAVE — Not applicable`);
    console.log(`       You arrived after shift end (${config.shiftEnd}).`);
  } else {
    console.log(`\n   🟡  SHORT LEAVE`);
    console.log(`       Minimum office time required : ${formatDuration(POLICY.SHORT_LEAVE_MIN_MINUTES)}`);
    console.log(`       You must stay until at least : ${formatTime(t.shortLeaveDepart)}`);
    if (t.shortLeaveDepart > t.shiftEnd) {
      const extra = t.shortLeaveDepart - t.shiftEnd;
      console.log(`       ⚠  This is ${formatDuration(extra)} beyond your shift end (${config.shiftEnd}).`);
      console.log(`          Arriving earlier would avoid this.`);
    }
  }

  // Half day
  console.log("\n─".padEnd(42, "─"));
  if (!t.halfDayFeasible) {
    console.log(`\n   ⛔  HALF DAY — Not applicable`);
    console.log(`       You arrived after shift end (${config.shiftEnd}).`);
  } else {
    console.log(`\n   🟠  HALF DAY`);
    console.log(`       Minimum office time required : ${formatDuration(POLICY.HALF_DAY_MIN_MINUTES)}`);
    console.log(`       You must stay until at least : ${formatTime(t.halfDayDepart)}`);
    if (t.halfDayDepart > t.shiftEnd) {
      const extra = t.halfDayDepart - t.shiftEnd;
      console.log(`       ⚠  This is ${formatDuration(extra)} beyond your shift end (${config.shiftEnd}).`);
    }
  }

  // Full shift
  // console.log("\n─".padEnd(42, "─"));
  // console.log(`\n   🟢  FULL SHIFT`);
  // console.log(`       You must stay until at least : ${formatTime(t.fullShiftDepart)}`);
  // if (t.fullShiftDepart > t.shiftEnd) {
  //   const over = t.fullShiftDepart - t.shiftEnd;
  //   console.log(`       ⚠  Due to late arrival, you need to stay ${formatDuration(over)} extra`);
  //   console.log(`          past your original shift end (${config.shiftEnd}).`);
  // }

  console.log("\n" + "═".repeat(42) + "\n");
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
