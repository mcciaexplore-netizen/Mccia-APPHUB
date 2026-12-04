import { pgTable } from "drizzle-orm/pg-core";
import { ticketBaseColumns } from "./design-schema";

/**
 * design_tickets WITHOUT the columns of migration 0059 (closing and re-ticketing). The same table, for databases where 0059 has not been
 * run yet: queries built on it never name a column that is not there. Not listed in drizzle.config.ts on purpose (drizzle-kit must only
 * see the full table in design-schema.ts). src/lib/design/ticket-table.ts decides which one a query uses.
 */
export const ticketsBase = pgTable("design_tickets", ticketBaseColumns());
