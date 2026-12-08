import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const apply = process.argv.includes("--apply");

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tokenSecret = process.env.PTERO_TOKEN_SECRET;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
if (!tokenSecret || tokenSecret.trim().length < 32) {
  console.error("Missing or too-short PTERO_TOKEN_SECRET (must be at least 32 characters).");
  process.exit(1);
}

const key = createHash("sha256").update(tokenSecret).digest();

function encryptToken(token, owner) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(JSON.stringify([owner.userId, owner.id, owner.panel, owner.identifier])));
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const parts = [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url"));
  return "v1." + parts.join(".");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: rows, error } = await supabase
  .from("connected_servers")
  .select("user_id,id,panel,identifier,token");

if (error) {
  console.error("Failed to query connected_servers:", error.message);
  process.exit(1);
}

let encryptedCount = 0;
let legacyCount = 0;
let emptyCount = 0;
let unknownCount = 0;
const toMigrate = [];

for (const row of rows || []) {
  if (!row.token) {
    emptyCount += 1;
  } else if (row.token.startsWith("v1.")) {
    encryptedCount += 1;
  } else if (row.token.startsWith("ptlc_") || row.token.startsWith("ptla_")) {
    legacyCount += 1;
    toMigrate.push(row);
  } else {
    unknownCount += 1;
  }
}

console.log(
  JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    total: (rows || []).length,
    encrypted: encryptedCount,
    legacyPlaintext: legacyCount,
    empty: emptyCount,
    unknown: unknownCount,
  })
);

if (!apply) {
  if (legacyCount > 0) {
    console.log("Re-run with --apply to encrypt legacy plaintext rows in place.");
  }
  process.exit(0);
}

let migrated = 0;
for (const row of toMigrate) {
  const panelOrigin = new URL(row.panel).origin;
  const encrypted = encryptToken(row.token, {
    userId: row.user_id,
    id: row.id,
    panel: panelOrigin,
    identifier: row.identifier,
  });
  const { error: updateError } = await supabase
    .from("connected_servers")
    .update({ token: encrypted })
    .eq("user_id", row.user_id)
    .eq("id", row.id);
  if (updateError) {
    console.error(`Failed to update row ${row.id}:`, updateError.message);
    process.exit(1);
  }
  migrated += 1;
}

console.log(`Migrated ${migrated} legacy plaintext token(s) to v1 AES-256-GCM format.`);
