import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { DATABASE_URL } from "$app/env/private";
import * as schema from "./schema";

const url = DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { ssl: "verify-full", prepare: false, max: 1 });
export const db = drizzle(client, { schema });
