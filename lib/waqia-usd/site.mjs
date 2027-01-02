export const storefrontPolicy="default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const brandFiles=[
  "waqia-company.svg","waqia-on-black.svg","waqia-icon.svg","waqia-icon-32.png","waqia-touch.png"
];
export const storeFiles=["index.html","shop.mjs","shop.css","showcase.mjs","showcase.css",...brandFiles];
// The public proxy forwards media requests under /media/. Keep the app allowlist exact.
export const storePath=file=>(brandFiles.includes(file)?"/media/":"/")+file;
const destinations=new Map([
  ["/","/waqia-usd/store/index.html"],
  ["/catalog.json","/api/waqia-usd/catalog"],
  ["/api/waqia-usd","/api/waqia-usd"],
  ...storeFiles.slice(1).map(file=>[storePath(file),"/waqia-usd/store/"+file]),
  ...["manrope-latin.woff2","semiconductors.webp","networking.webp","industrial-components.webp","energy.webp","shenzhen.webp"]
    .map(file=>["/media/"+file,"/waqia/assets/"+file]),
  ...["options.mjs","studio.mjs","models.mjs","art.css","vendor/three.module.min.js","vendor/three.core.min.js",
    "vendor/RoomEnvironment.mjs","vendor/RoundedBoxGeometry.mjs","vendor/LICENSE"].map(file=>["/waqia-usd/"+file,"/waqia-usd/"+file])
]);

// This host serves the anonymous USD storefront only. Never fall through to the SEN app.
export function usdDestination(path,method){
  if(method!=="GET"&&method!=="HEAD")return null;
  if(/^\/api\/waqia-usd\/photo\/[a-z0-9][a-z0-9_-]{0,179}$/.test(path))return path;
  return destinations.get(path)??null;
}
