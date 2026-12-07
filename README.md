# Ptero-fly

Authenticated Minecraft hosting workspace for existing purchases. Run with Node 22 and `npm ci && npm run dev`. For a production build use `npm run build && npm start`.

## Connect a purchase

1. Configure Supabase Auth email/password, create the customer account, and apply `supabase/purchased-servers.sql`. This schema replaces the old single-server grants. Existing users need explicit purchase assignments.
2. Set the public Supabase URL and anon key in your deployment. Put the following shape in the **server-only** environment variable `PTERO_SERVERS_JSON`. Each key identifies one purchase. Supply actual provider records for the optional plan, renewal, version, address and SFTP endpoint fields. Use hostname and port only for SFTP. Customers connect with their own provider credentials.

   ```json
   {"survival":{"name":"Survival","identifier":"SERVER_IDENTIFIER","panel":"https://panel.example.org","token":"SCOPED_CLIENT_KEY","plan":"PLAN_NAME","version":"PROVIDER_REPORTED_VERSION","address":"JOIN_ADDRESS","sftp":"SFTP_HOST:PORT"}}
   ```

3. Use a Client API credential belonging to a dedicated Pterodactyl subuser restricted to that server and required capabilities. Omit the token for provider-panel access only. The provider handles its own login. Configure secrets in local environment settings or the Vercel project's Production environment.
4. Assign an existing customer in the Supabase SQL editor. Replace the purchase key and account UUID below.

   ```sql
   insert into public.server_members(server_id,user_id,role)
   values ('survival','CUSTOMER_UUID','owner');
   ```

Owners can grant viewer/operator access per purchase. Operators can issue Minecraft console commands with the game server's console authority. The provider controls access to its native console, file editor and SFTP. The workspace reads file and plugin listings, polls CPU/memory/disk/state, sends permitted power and command requests, and lists and creates backups. JAR names are inventory evidence, not verified active plugin versions. Plan and renewal records are entered by the deployment operator until the provider supplies a billing integration.

## Deploy

Push this project to the intended GitHub repository and import it as a Next.js app in Vercel. Configure the environment, redeploy, and test with two accounts assigned to different purchases. Verify that changing the server selector URL does not reveal another customer's data. A blank installation displays the hosting setup state. The included GitHub workflow runs type checks, permission tests and a production build.
