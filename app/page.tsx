import Link from "next/link";
import { inventory, memberships, clientApi, type Server } from "@/lib/hosting";
import { rolePermissions, type Role } from "@/lib/permissions";
import { Refresh } from "@/components/refresh";
import { login, logout, operate } from "./actions";

export const dynamic = "force-dynamic";
const notices: Record<string,string> = {accepted:"Request accepted.",failed:"Request failed. Check your access and provider connection.",signin:"Sign-in failed. Check your email and password."};
const formatBytes = (n?:number) => typeof n === "number" ? (n / 1073741824).toFixed(2) + " GiB" : "Unavailable";

export default async function Home({ searchParams }: {searchParams: Promise<Record<string,string|undefined>>}) {
  const query = await searchParams;
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const account = configured ? await memberships().catch(() => undefined) : null;
  const servers = account?.user ? inventory() : {};
  const available = account?.rows.filter(row => Object.hasOwn(servers,row.server_id)) || [];
  const selected = query.server ? available.find(row => row.server_id === query.server) : available[0];
  return <main className="portal"><header><strong>◈　Ptero-fly</strong><span>Minecraft hosting</span>{account?.user && <form action={logout}><button>Sign out</button></form>}</header>
    {query.message && Object.hasOwn(notices,query.message) && <p role="status">{notices[query.message]}</p>}
    {!account?.user ? <section className="entry"><small>PLAYER WORKSPACE</small><h1>Your Minecraft servers</h1>
      {!configured ? <p>Account access is awaiting hosting setup.</p> : account === undefined ? <p>Account service unavailable. Try again shortly.</p> :
      <form action={login}><label>Email<input name="email" type="email" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label><button>Sign in</button></form>}</section> :
      <><nav aria-label="Purchased servers">{available.map(row => <Link key={row.server_id} href={{query:{server:row.server_id}}}>{servers[row.server_id].name}</Link>)}</nav>
      {selected ? <Workspace id={selected.server_id} role={selected.role} server={servers[selected.server_id]} tab={query.tab || "overview"} directory={query.dir || "/"}/> : <section><h1>Your servers</h1><p>No purchased server is assigned here. Give your provider your account ID to link a purchase.</p><code>{account.user.id}</code></section>}</>}
  </main>;
}

type Item = { attributes: {name:string;is_file?:boolean;completed_at?:string;is_successful?:boolean;bytes?:number} };
async function Workspace({id,role,server,tab,directory}:{id:string;role:Role;server:Server;tab:string;directory:string}) {
  const perms = rolePermissions[role];
  const tabs = ["overview", ...(server.token ? ["files","plugins","backups","console"] : []), ...(role==="owner"?["access"]:[])];
  const current = tabs.includes(tab) ? tab : "overview";
  const provider = new URL("/server/"+server.identifier,server.panel).href;
  const hidden = <input type="hidden" name="id" value={id}/>;
  const dir = directory.startsWith("/") && !directory.split("/").includes("..") ? directory : "/";
  const read = (path:string) => clientApi(server,path).catch(()=>null);
  const [meta,usage,listing] = await Promise.all([
    current==="overview" && server.token ? read("") : null,
    current==="overview" && server.token ? read("/resources") : null,
    current==="backups" ? read("/backups") : ["files","plugins"].includes(current) ? read("/files/list?directory="+encodeURIComponent(current==="plugins"?"/plugins":dir)) : null
  ]);
  const limits = meta?.attributes?.limits;
  const stats = usage?.attributes?.resources;
  const items:Item[]|undefined = listing?.data;
  const url = (page:string,folder?:string) => ({query:{server:id,tab:page,...(folder?{dir:folder}:{})}});
  return <><small>{role.toUpperCase()} ACCESS</small><h1>{server.name}</h1>
    <nav aria-label="Server tools">{tabs.map(t=><Link aria-current={current===t?"page":undefined} key={t} href={url(t)}>{t}</Link>)}</nav>
    {current==="overview" && <><div className="metrics">{Object.entries({
      State:usage?.attributes?.current_state,CPU:stats?.cpu_absolute!=null?stats.cpu_absolute+"%":null,
      Memory:formatBytes(stats?.memory_bytes),Storage:formatBytes(stats?.disk_bytes)
    }).map(([k,v])=><section key={k}><small>{k}</small><h2>{v??"Unavailable"}</h2></section>)}</div>
    <section><h2>Purchased plan</h2><dl>{Object.entries({Plan:server.plan,Renewal:server.renewal,"Minecraft version (provider record)":server.version,"Join address":server.address,"Memory limit (MiB)":limits?.memory,"Disk limit (MiB)":limits?.disk,"CPU limit (%)":limits?.cpu,Node:meta?.attributes?.node,"SFTP endpoint":server.sftp}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v??"Unavailable"}</dd></div>)}</dl><a href={provider} target="_blank" rel="noreferrer">Open provider panel ↗</a></section>
    {server.token && <section><Refresh/><form action={operate}>{hidden}{(["start","restart","stop"] as const).filter(signal=>perms.includes(`power.${signal}`)).map(signal=><button name="action" value={signal} key={signal}>{signal}</button>)}</form></section>}</>}
    {["files","plugins","backups"].includes(current) && <section><h2>{current==="files"?dir:current==="plugins"?"Installed plugin files":"Server backups"}</h2>
      {current==="files" && dir!=="/" && <Link href={url("files",dir.split("/").slice(0,-1).join("/")||"/")}>Parent directory</Link>}
      {!items ? <p>Listing unavailable from the provider.</p> : <ul>{items.filter(({attributes:a})=>current!=="plugins" || (a.is_file && /\.jar$/i.test(a.name))).map(({attributes:a},i)=><li key={i}>{current==="files" && !a.is_file?<Link href={url("files",dir.replace(/\/$/,"")+"/"+a.name)}>▸ {a.name}</Link>:a.name}{current==="backups" && " · "+(!a.completed_at?"In progress":a.is_successful?"Completed":"Failed")}</li>)}</ul>}
      {current==="plugins" && <p>JAR filenames include versions when supplied by the publisher. Runtime status is available through the provider console.</p>}
      {current==="backups" && perms.includes("backups.create") && <form action={operate}>{hidden}<button name="action" value="backup">Create backup</button></form>}</section>}
    {current==="console" && <section><h2>Server console</h2><a href={provider} target="_blank" rel="noreferrer">Open live output at provider ↗</a>{perms.includes("console.send") && <form action={operate}>{hidden}<label>Minecraft command<input name="command" required maxLength={512}/></label><button name="action" value="command">Send command</button></form>}</section>}
    {current==="access" && <section><h2>Manage server access</h2><form action={operate}>{hidden}<label>Member’s Supabase account ID<input name="target" required/></label><label>Access<select name="role"><option value="viewer">Viewer</option><option value="operator">Operator (includes console commands)</option><option value="remove">Remove access</option></select></label><button name="action" value="member">Apply change</button></form></section>}
  </>;
}
