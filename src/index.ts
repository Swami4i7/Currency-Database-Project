import util from 'node:util';

if (!(util as any).isDate) {
  (util as any).isDate = (obj: any): boolean => {
    return Object.prototype.toString.call(obj) === '[object Date]';
  };
}

import "dotenv/config";
import './Service/oraclePool';
import { exchangeRateRoute } from "./Router/router";
import { syncToDbController } from "./Controller/syncToDbController";
import express from "express";
import schedule from 'node-schedule';   

const app = express();
app.use(express.json());
app.use("/api", exchangeRateRoute);

let server: any;
let scheduledJob: schedule.Job | null = null;  

async function runSync() {
  console.log("\n" + "=".repeat(70));
  console.log(`🔄 [SCHEDULED SYNC] Running automatic exchange rate sync at ${new Date().toISOString()}`);
  console.log("=".repeat(70));

  const fakeReq = { query: {} } as any;
  const fakeRes = {
    status: (code: number) => ({
      json: (data: any) => console.log(`[SCHEDULED] HTTP ${code}:`, data),
      send: (data: any) => console.log("[SCHEDULED] Send:", data)
    }),
    json: (data: any) => console.log("[SCHEDULED] JSON:", data),
    send: (data: any) => console.log("[SCHEDULED] Send:", data)
  } as any;
  try {
    await syncToDbController(fakeReq, fakeRes);
    console.log("=".repeat(70) + "\n");
  } catch (err) {
    console.error("[SCHEDULED SYNC] Failed:", err);
  }
}

const startup = async () => {
  console.log("🚀 Starting Exchange Rate Sync Application");
  try {
    console.log("🌐 Initializing web server...");
    const port = process.env.PORT || 8080;
    server = app.listen(port, () => {
      console.log(`✅ Server running on http://localhost:${port}`);
    });

    await runSync();

    const MINUTES = process.env.INTERVAL_MINUTES?.trim();
    const hourStr = process.env.SCHEDULE_HOUR?.trim();
    const minStr  = process.env.SCHEDULE_MIN?.trim();

    const timezone = process.env.SCHEDULE_TIMEZONE ||
                    Intl.DateTimeFormat().resolvedOptions().timeZone ||
                    'UTC';

    if (MINUTES) {
      // ────────────── INTERVAL MODE ──────────────
      const intervalMin = Number(MINUTES);

      if (isNaN(intervalMin) || intervalMin < 1 || intervalMin > 60) {
        console.error(`[SCHEDULER] Invalid MINUTES value: ${MINUTES} (must be 1–60)`);
      } else {
        const cronStr = `*/${intervalMin} * * * *`;  

        console.log(
          `[SCHEDULER] INTERVAL MODE → every ${intervalMin} minute(s) ` +
          `(cron: "${cronStr}", tz: ${timezone} – note: node-schedule uses server tz unless using RecurrenceRule)`
        );
        scheduledJob = schedule.scheduleJob(cronStr, runSync);
      }
    } 
    else if (hourStr && minStr) {
      // ────────────── DAILY FIXED-TIME MODE ──────────────
      const hours   = Number(hourStr);
      const minutes = Number(minStr);

      if (
        isNaN(hours)   || hours   < 0 || hours   > 23 ||
        isNaN(minutes) || minutes < 0 || minutes > 59
      ) {
        console.error(
          `[SCHEDULER] Invalid schedule_hour=${hourStr} or schedule_min=${minStr} ` +
          `(hours 0-23, minutes 0-59)`
        );
      } else {
        const rule = new schedule.RecurrenceRule();
        rule.hour   = hours;
        rule.minute = minutes;
        rule.second = 0;           
        rule.tz     = timezone;    

        console.log(
          `[SCHEDULER] DAILY MODE → every day at ` +
          `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ` +
          `(${timezone})`
        );

        scheduledJob = schedule.scheduleJob(rule, runSync);
      }
    } 
    else {
      console.log("[SCHEDULER] No scheduling config found (MINUTES or schedule_hour+schedule_min)");
    }
    
  } catch (err) {
    console.error("❌ Startup failed:", err );
    process.exit(1);
  }
};

const shutdown = async (e?: Error) => {
  console.log("\n🛑 Shutting down...");

  if (scheduledJob) {
    console.log("[SCHEDULER] Cancelling node-schedule job...");
    scheduledJob.cancel();
    scheduledJob = null;
  }

  if (server) {
    await new Promise(resolve => server.close(resolve));
  }

  process.exit(e ? 1 : 0);
};

process.on("SIGTERM", () => shutdown());
process.on("SIGINT", () => shutdown());
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
  shutdown(err);    
});     

startup();