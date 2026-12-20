import sharp from 'sharp'
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'

// Only the server can attest that a replacement passed through the watermark
// renderer. Keep this short-lived proof outside the stored and public documents.
const key=process.env.WAQIA_PREVIEW_SECRET||randomBytes(32)
export function licenseProof(image,revision){
  return createHmac('sha256',key).update('waqia-license:'+revision+':').update(image).digest('hex')
}
export function approvedLicense(image,revision,proof){
  if(typeof proof!=='string'||!/^[a-f0-9]{64}$/.test(proof))return false
  return timingSafeEqual(Buffer.from(proof,'hex'),Buffer.from(licenseProof(image,revision),'hex'))
}

function watermark(width,height){
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 780 500" preserveAspectRatio="xMidYMid slice">
    <defs><pattern id="wm" width="223" height="78" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
      <g font-family="sans-serif" text-anchor="middle" fill="#153553" fill-opacity=".31">
        <text x="111" y="32" font-weight="bold" font-size="15">WAQIA · VIEW ONLY</text>
        <text x="111" y="48" font-size="12">shenzhenwaqia.sen.com.bd</text>
      </g>
    </pattern></defs>
    <rect width="780" height="500" fill="url(#wm)"/>
    <g transform="rotate(-24 656 404)">
      <rect x="576" y="393" width="160" height="22" rx="2" fill="#18344d" fill-opacity=".58"/>
      <text x="656" y="409" font-family="sans-serif" font-weight="bold" text-anchor="middle" font-size="13" fill="#fff">WAQIA · VIEW ONLY</text>
    </g>
    <g transform="rotate(-24 390 250)">
      <rect x="40" y="224" width="700" height="52" rx="4" fill="#fff" fill-opacity=".29" stroke="#872d2d" stroke-opacity=".43" stroke-width="2"/>
      <text x="390" y="261" font-family="sans-serif" font-weight="bold" text-anchor="middle" font-size="30" fill="#892627" fill-opacity=".64">WAQIA · FOR REFERENCE ONLY</text>
    </g>
  </svg>`)
}

export async function licensePreview(file,revision){
  if(!file.size||file.size>4000000)throw Error('Invalid file size.')
  const source=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:24000000})
  const {format,hasAlpha,pages}=await source.metadata()
  if(!['png','jpeg','webp'].includes(format)||pages>1)throw Error('Unsupported license image.')
  // Remove only fully transparent outer padding. Keep every edge of the document.
  if(hasAlpha){
    const {data,info}=await source.clone().extractChannel('alpha').raw().toBuffer({resolveWithObject:true})
    let left=info.width,right=-1,top=info.height,bottom=-1
    for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++)if(data[y*info.width+x]){
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y
    }
    if(right<0)throw Error('Blank license image.')
    source.extract({left,top,width:right-left+1,height:bottom-top+1})
  }
  const {data,info}=await source.rotate().flatten({background:'#fff'})
    .resize(780,640,{fit:'inside',withoutEnlargement:true}).png().toBuffer({resolveWithObject:true})
  if(Math.min(info.width,info.height)<180)throw Error('License image too small.')
  const result=await sharp(data).composite([{input:watermark(info.width,info.height)}])
    .webp({quality:78}).toBuffer()
  if(result.length>300000)throw Error('Please use a smaller license image.')
  const image='data:image/webp;base64,'+result.toString('base64')
  return {image,proof:licenseProof(image,revision)}
}
