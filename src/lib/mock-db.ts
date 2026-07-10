import "server-only";
import fs from "fs";
import os from "os";
import path from "path";
import type { Plan } from "./plans";

const dbPath = process.env.TALENTLAUNCH_MOCK_DB_PATH || path.join(os.tmpdir(), "talentlaunch-mock-db.json");

type MockDb = {
  plans?: Record<string, Plan>;
};

function readMockDb(): MockDb {
  if (!fs.existsSync(dbPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(dbPath, "utf8")) as MockDb;
  } catch {
    return {};
  }
}

function writeMockDb(data: MockDb): void {
  fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), "utf8");
}

export function getMockUserPlan(userId: string): Plan {
  try {
    if (fs.existsSync(dbPath)) {
      const data = JSON.parse(fs.readFileSync(dbPath, "utf8"));
      return data.plans?.[userId] || "free";
    }
  } catch (err) {
    console.error("[getMockUserPlan] read failed:", err);
  }
  return "free";
}

export function setMockUserPlan(userId: string, plan: Plan) {
  try {
    const data = readMockDb();
    if (!data.plans) data.plans = {};
    data.plans[userId] = plan;
    writeMockDb(data);
  } catch (err) {
    console.error("[setMockUserPlan] write failed:", err);
  }
}
