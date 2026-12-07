"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { access, clientApi } from "@/lib/hosting";
import type { Permission } from "@/lib/permissions";

export async function login(form: FormData) {
  const db = await createClient();
  const {error} = await db.auth.signInWithPassword({email:String(form.get("email")),password:String(form.get("password"))});
  redirect(error ? "/?message=signin" : "/");
}
export async function logout() {
  await (await createClient()).auth.signOut();
  redirect("/");
}
const actions: Record<string, Permission> = {
  start:"power.start", stop:"power.stop", restart:"power.restart", command:"console.send",
  backup:"backups.create", member:"users.manage"
};
export async function operate(form: FormData) {
  const id = String(form.get("id"));
  const action = String(form.get("action"));
  let success = false;
  try {
    if (!Object.hasOwn(actions,action)) throw Error();
    const { server } = await access(id, actions[action]);
    if (action === "member") {
      const db = await createClient();
      const {error} = await db.rpc("set_server_member",{s:id,target:String(form.get("target")),new_role:String(form.get("role"))});
      if(error) throw error;
    } else if (action === "command") {
      const command = String(form.get("command") || "").trim();
      if (!command || command.length > 512 || /[\r\n]/.test(command)) throw Error();
      await clientApi(server,"/command",{command});
    } else if (action === "backup") await clientApi(server,"/backups",{name:"Manual backup"});
    else await clientApi(server,"/power",{signal:action});
    success = true;
  } catch {}
  redirect("/?server="+encodeURIComponent(id)+"&message="+(success?"accepted":"failed"));
}
