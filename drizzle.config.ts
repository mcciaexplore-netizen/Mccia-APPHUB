import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local" });
config();

export default defineConfig({
  dialect: "postgresql",
  // The Approvals, Inventory and Cab Booking, IVR-CRM, DesignDesk, AI Studio, ERU, Attendance, Recruitment and HR profiles modules keep their apr_, inventory_, cab_, ivr_, design_, aistudio_, eru_, att_, rec_ and hr_ tables in their own files; all feed the same migration journal.
  schema: ["./src/db/schema.ts", "./src/db/approvals-schema.ts", "./src/db/inventory-schema.ts", "./src/db/cabs-schema.ts", "./src/db/ivr-schema.ts", "./src/db/design-schema.ts", "./src/db/aistudio-schema.ts", "./src/db/eru-schema.ts", "./src/db/attendance-schema.ts", "./src/db/recruitment-schema.ts", "./src/db/hr-schema.ts"],
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
