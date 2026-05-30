# Shift Attendance Tracker

A simple Node.js CLI tool that calculates your late, short-leave, and half-day
thresholds based on your shift timing and time of arrival.

## Requirements

- Node.js (any modern version, no external dependencies)

## Usage

```bash
node index.js
```

## First Run

On first launch you'll be asked to enter your **shift start time** (24-hour format,
e.g. `09:00`). The app automatically calculates the 9-hour shift end and saves your
preference to `shift-config.json` in the same directory.

On every subsequent run it reloads your saved shift and only asks for today's
**arrival time**.

## Policy

| Mark        | Minimum time in office |
|-------------|------------------------|
| On time     | Arrive within 15 min of shift start |
| Short leave | 6 hours 45 minutes     |
| Half day    | 4 hours 30 minutes     |
| Full shift  | 9 hours                |

The app also warns you when your arrival time makes it physically impossible
(or requires staying past shift end) to meet a given threshold.

## Example Output

```
╔══════════════════════════════════════╗
║       Shift Attendance Tracker       ║
╚══════════════════════════════════════╝

📁  Stored shift: 09:00 – 18:00 (09:00 – 18:00)
   Change shift timing? (y/N): n

─── Today's Arrival ─────────────────────

   What time did you arrive? (HH:MM): 09:20

╔══════════════════════════════════════╗
║           Attendance Report          ║
╚══════════════════════════════════════╝

   Shift        : 09:00 – 18:00
   Arrived at   : 09:20

──────────────────────────────────────────

   🔴  LATE
       You are 5m late.
       (Late threshold: after 09:15)

──────────────────────────────────────────

   🟡  SHORT LEAVE
       Minimum office time required : 6h 45m
       You must stay until at least : 16:05

──────────────────────────────────────────

   🟠  HALF DAY
       Minimum office time required : 4h 30m
       You must stay until at least : 13:50

──────────────────────────────────────────

   🟢  FULL SHIFT
       You must stay until at least : 18:20
       ⚠  Due to late arrival, you need to stay 20m extra
          past your original shift end (18:00).

==========================================
```
