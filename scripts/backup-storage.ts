// Copies every file in the storage buckets to a local folder (read-only). Run: pnpm backup:storage [output-dir]
// Backups contain personal photos: the folder is created owner-only and ./backups is git-ignored.
import { config } from "dotenv";
config({ path: ".env.local" });
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BUCKETS = ["avatars", "recaps"];
const PAGE = 1000;

type Admin = ReturnType<typeof import("../lib/supabase/admin").createSupabaseAdminClient>;

/** Lists every file under a prefix, descending into folders (folders have no id). */
async function listAll(supabase: Admin, bucket: string, prefix = ""): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: PAGE, offset });
    if (error) throw error;
    for (const item of data ?? []) {
      const full = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id) files.push(full);
      else files.push(...(await listAll(supabase, bucket, full)));
    }
    if (!data || data.length < PAGE) break;
  }
  return files;
}

async function main() {
  const { createSupabaseAdminClient } = await import("../lib/supabase/admin");
  const supabase = createSupabaseAdminClient();
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const root = path.resolve(process.argv[2] ?? "./backups", `paldo-storage-${stamp}`);
  await mkdir(root, { recursive: true, mode: 0o700 });

  let count = 0;
  let bytes = 0;
  for (const bucket of BUCKETS) {
    const names = await listAll(supabase, bucket);
    for (const name of names) {
      const { data, error } = await supabase.storage.from(bucket).download(name);
      if (error || !data) throw new Error(`Could not download ${bucket}/${name}: ${error?.message ?? "no data"}`);
      const buf = Buffer.from(await data.arrayBuffer());
      const dest = path.resolve(root, bucket, name);
      if (!dest.startsWith(root + path.sep)) throw new Error(`Refusing to write outside the backup folder: ${bucket}/${name}`);
      await mkdir(path.dirname(dest), { recursive: true, mode: 0o700 });
      await writeFile(dest, buf, { mode: 0o600 });
      count += 1;
      bytes += buf.length;
    }
    console.log(`${bucket}: ${names.length} file(s)`);
  }
  console.log(`Wrote ${count} file(s), ${(bytes / 1024 / 1024).toFixed(1)} MB, to ${root}`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
