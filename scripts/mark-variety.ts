/**
 * Turns the monthly collections of loose streams («Enero 2023», «Febrero 2024»…)
 * into the «Variados» type (`variety`).
 *
 * A collection qualifies when its whole title is a month name and a year —
 * «Enero 2023», «enero de 2023», «Setiembre 2024» —, accents and case ignored.
 * Only the `type` column changes: title, episodes, counters and published state
 * are left as they are.
 *
 * Run locally:  pnpm variety:mark            (report only, writes nothing)
 *               pnpm variety:mark --apply    (write the changes)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local,
 * and supabase/schema.sql already applied (it adds `variety` to the type check).
 */

import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APPLY = process.argv.includes("--apply");

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "setiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const MONTH_TITLE = new RegExp(`^(${MONTHS.join("|")})\\s+(?:de(?:l)?\\s+)?(\\d{4})$`);

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

async function main() {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local.");
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await supabase
    .from("media_items")
    .select("id, title, slug, type, published")
    .order("title");

  if (error) throw new Error(`No se pudo leer media_items: ${error.message}`);

  const matches = (data ?? []).filter((row) => MONTH_TITLE.test(normalize(row.title)));
  const pending = matches.filter((row) => row.type !== "variety");
  const already = matches.length - pending.length;

  if (matches.length === 0) {
    console.log("Ninguna colección tiene un título «Mes Año».");
    return;
  }

  console.log(`Colecciones con título «Mes Año»: ${matches.length} (ya en Variados: ${already})\n`);
  for (const row of pending) {
    console.log(
      `  ${row.title.padEnd(22)} ${row.type.padEnd(8)} → variety` +
        `${row.published === false ? "  (borrador)" : ""}  /v/${row.slug}`
    );
  }

  if (pending.length === 0) {
    console.log("Nada que cambiar.");
    return;
  }

  if (!APPLY) {
    console.log(`\nSimulación: no se escribió nada. Vuelve a ejecutarlo con --apply para guardar.`);
    return;
  }

  const { error: updateError, count } = await supabase
    .from("media_items")
    .update({ type: "variety" }, { count: "exact" })
    .in(
      "id",
      pending.map((row) => row.id)
    );

  if (updateError) {
    throw new Error(
      `No se pudo actualizar: ${updateError.message}` +
        (updateError.message.includes("media_items_type_check")
          ? " — ejecuta antes supabase/schema.sql para que acepte el tipo «variety»."
          : "")
    );
  }

  console.log(`\nListo: ${count ?? pending.length} colecciones pasadas a Variados.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
