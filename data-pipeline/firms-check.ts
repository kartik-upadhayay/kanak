// Checks the FIRMS key and prints which VIIRS products cover which dates. `npx tsx data-pipeline/firms-check.ts`
process.loadEnvFile(".env.local");
const key = process.env.FIRMS_MAP_KEY;
if (!key) throw new Error("FIRMS_MAP_KEY missing from .env.local");

const status = await fetch(`https://firms.modaps.eosdis.nasa.gov/mapserver/mapkey_status/?MAP_KEY=${key}`);
console.log("key status:", status.status, (await status.text()).slice(0, 300));

const avail = await fetch(`https://firms.modaps.eosdis.nasa.gov/api/data_availability/csv/${key}/all`);
const text = await avail.text();
console.log(
  text
    .split("\n")
    .filter((l) => /VIIRS|data_id/.test(l))
    .join("\n"),
);
