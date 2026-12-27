if (process.env.SEN_LOCAL_PREVIEW!=="shenzhen" || process.env.NODE_ENV!=="development") {
  throw Error("Local preview only. Start via node tools/branch-pilot/start.mjs --local")
}

import { fileURLToPath } from "node:url"
const config={
  webpack(config) {
    config.resolve.alias["@"]=fileURLToPath(new URL("../../",import.meta.url))
    return config
  },
  devIndicators:false,
  experimental:{ externalDir:true },
  serverExternalPackages:["sharp"],
  images:{unoptimized:true},
  async headers(){
    return [{ source:"/:path*",headers:[
      {key:"X-Robots-Tag",value:"noindex, nofollow"},
      {key:"X-Frame-Options",value:"DENY"},
      {key:"Referrer-Policy",value:"same-origin"},
      {key:"Content-Security-Policy",value:"form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:"}
    ]}]
  }
}
export default config
