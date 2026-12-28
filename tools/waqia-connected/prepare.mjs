import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { initializePortal } from "./provision.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url));
const shop=root+"tools/waqia-connected/";
if (process.argv[2]==="--assets") {
  for (const dir of [root,shop]) for(const name of [".env",".env.local",".env.production",".env.production.local"])
    if(existsSync(dir+name)) throw Error("Build without environment files");
  for(const asset of ["website","waqia/assets"]) cpSync(root+"public/"+asset,shop+"public/"+asset,{recursive:true});
} else if(process.argv[2]==="--create-empty-portal" && process.env.SEN_WAQIA_CONNECTED==="portal-v1") {
  console.log("Provisioned new, empty portal",initializePortal());
} else throw Error("Choose --assets or an explicit approved empty portal initialization");
