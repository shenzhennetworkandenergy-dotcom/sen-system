import sharp from "sharp";
import {isDeepStrictEqual} from "node:util";
import {defaults,limits,models} from "../../public/waqia-usd/options.mjs";

export class SlideError extends Error {
  constructor(message,status=400){super(message);this.status=status}
}
export const fresh=()=>({revision:0,draft:null,published:null,previous:null,canRestore:false});
const prefix="data:image/webp;base64,";
const english=value=>typeof value==="string" && !/[^\p{Script=Latin}\p{Script=Common}\p{M}]|[\p{Cc}\p{Cf}<>]/u.test(value);
const category=({id,slug,name,tagline})=>({
  id,slug,name:english(name)&&name.trim()?name:slug.replaceAll("-"," ").replace(/\b\w/g,c=>c.toUpperCase()),
  tagline:english(tagline)?tagline:""
});

export function editable(c,state=fresh()){
  return {...category(c),revision:state.revision,draft:state.draft??defaults,
    changed:!isDeepStrictEqual(state.draft,state.published),custom:state.published!==null,canRestore:state.canRestore};
}
// Explicit projection. Never return unpublished images or historical data.
export function publication(categories,states){
  return categories.map(c=>{
    const published=states.get(c.id)?.published;
    if(!published)return category(c);
    const settings=Object.fromEntries(Object.keys(defaults).map(k=>[k,published[k]]));
    if(settings.mode==="model")settings.image="";
    return {...category(c),settings};
  });
}

export async function readSlideRequest(request){
  const kind=request.headers.get("x-waqia-usd");
  if(!["image","edit"].includes(kind))throw new SlideError("Use the Waqia USD editor.",403);
  const limit=kind==="image"?4000000:410000;
  const tooBig=()=>new SlideError("File or draft is too large.",413);
  if(!request.body || Number(request.headers.get("content-length"))>limit)throw tooBig();
  const chunks=[];
  let size=0;
  for await(const chunk of request.body){
    size+=chunk.length;
    if(size>limit)throw tooBig();
    chunks.push(chunk);
  }
  const data=Buffer.concat(chunks);
  if(kind==="image")return data;
  try{
    const input=JSON.parse(data.toString("utf8"));
    if(!input || typeof input.id!=="string" || !Number.isSafeInteger(input.revision))throw Error();
    return input;
  }catch{throw new SlideError("Invalid slide request.")}
}

export async function prepareImage(bytes){
  try{
    if(!bytes.length||bytes.length>4000000)throw Error();
    const image=sharp(bytes,{limitInputPixels:24000000});
    const info=await image.metadata();
    if(!["jpeg","png","webp"].includes(info.format)||info.pages>1)throw Error();
    const adjusted=image.rotate().resize({width:1920,height:1200,fit:"inside",withoutEnlargement:true});
    for(const quality of [88,78,64,48]){
      const data=await adjusted.clone().webp({quality}).toBuffer();
      if(data.length<=300000)return prefix+data.toString("base64");
    }
  }catch{/* Return a consistent, non-sensitive upload error. */}
  throw new SlideError("Use a smaller, still JPG, PNG or WebP image up to 4 MB.");
}
async function validateImage(uri){
  if(!uri.startsWith(prefix)||uri.length>400000+prefix.length)throw new SlideError("Please upload the image again.");
  try{
    const raw=Buffer.from(uri.slice(prefix.length),"base64");
    if(prefix+raw.toString("base64")!==uri)throw Error();
    const image=sharp(raw,{limitInputPixels:1920*1200});
    const info=await image.metadata();
    if(info.format!=="webp" || info.pages>1 || info.width>1920 || info.height>1200 || info.exif || info.xmp)throw Error();
    await image.raw().toBuffer();
  }catch{throw new SlideError("Please upload the image again.")}
}
async function validated(value){
  if(!value || !["model","image","both"].includes(value.mode) || typeof value.model!=="string" ||
    !Object.hasOwn(models,value.model) || !Number.isInteger(value.seconds) || value.seconds<2 || value.seconds>60 ||
    ![1,2,3].includes(value.cycles))throw new SlideError("Choose a scene, 1–3 loops and a duration of 2–60 seconds.");
  const {mode,model,seconds,cycles,image}=value;
  if(typeof image!=="string" || (mode!=="model"&&!image))throw new SlideError("Choose a picture for this display mode.");
  const safe={mode,model,seconds,cycles,image};
  for(const [field,max] of Object.entries(limits)){
    if(!english(value[field])||value[field].length>max)throw new SlideError("Check the English "+field+" (up to "+max+" characters).");
    safe[field]=value[field].trim();
  }
  if(image)await validateImage(image);
  return isDeepStrictEqual(defaults,safe)?null:safe;
}
export async function change(categories,state,input){
  if(!categories.some(c=>c.id===input.id))throw new SlideError("This category is no longer active.",404);
  if(input.revision!==state.revision)throw new SlideError("This slide changed. Reload before editing.",409);
  const next={...state,revision:state.revision+1};
  switch(input.action){
    case "save": next.draft=await validated(input.draft); break;
    case "discard": next.draft=state.published; break;
    case "publish":
      if(isDeepStrictEqual(state.draft,state.published))throw new SlideError("Save your changes first.");
      next.previous=state.published;next.published=state.draft;next.canRestore=true;break;
    case "restore":
      if(!state.canRestore || !isDeepStrictEqual(state.draft,state.published))throw new SlideError("Discard your draft before restoring.");
      next.draft=next.published=state.previous;next.previous=null;next.canRestore=false;break;
    default:throw new SlideError("Unknown action.");
  }
  return next;
}
