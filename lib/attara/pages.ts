// Public shop copy is separate from the short logo name and from editor credentials.
export const pageDefaults = {
  company: {
    title: 'Al Attara Fragrance and Perfume',
    body: 'All rights reserved.',
    fields: {
      tagline: 'Where Sunnah meets elegance',
      taglineBn: 'বিশুদ্ধ ও হালাল আতরের প্রিমিয়াম সংগ্রহ।',
    },
  },
  about: {
    title: 'About Al Attara',
    body: 'From the warmth of oud to the softness of musk, our collection brings together attars and perfumes for everyday wear and special occasions. Try a few scents in a discovery pack or choose your favourite in a single bottle.',
    fields: {
      titleBn: 'আমাদের কথা',
      bodyBn: 'উদের গভীর সুবাস থেকে মিশকের কোমল ঘ্রাণ, আমাদের সংগ্রহে আছে প্রতিদিনের ব্যবহার আর বিশেষ দিনের জন্য আতর ও পারফিউম। কম্বো প্যাকে কয়েকটি ঘ্রাণ পরখ করে দেখুন, অথবা পছন্দের সুগন্ধিটি বেছে নিন সিঙ্গেল প্যাকে।',
    },
  },
  contact: {
    title: 'Contact Us',
    body: 'Need help choosing a fragrance or following up on an order? Get in touch with us.',
    fields: {
      titleBn: 'যোগাযোগ করুন',
      bodyBn: 'সুগন্ধি বেছে নিতে সাহায্য লাগবে বা অর্ডারের খবর জানতে চান? আমাদের সঙ্গে যোগাযোগ করুন।',
      person: 'Mr. Sajid Shofiq',
      personBn: 'মি. সাজিদ শফিক',
      email: 'sajidshofiq1999@gmail.com',
      phone: '+880 1521-558913',
      whatsapp: '+880 1521-558913',
      address: 'Agargaon Taltola, Dhaka 1207',
      addressBn: 'আগারগাঁও তালতলা, ঢাকা ১২০৭',
      facebook: 'https://www.facebook.com/profile.php?id=61594115016482',
    },
  },
}

type PageKey = keyof typeof pageDefaults
type TextPage = {title:string; body:string}
type PageFields = Record<string,string>
export function hasFields(key:string):key is PageKey {
  return Object.hasOwn(pageDefaults,key)
}

// Keep the original single text column, so photos, visibility and copy save atomically.
// Older pages have a plain body. Their existing copy stays intact until it is edited.
export function readPage(key:PageKey, row?:TextPage | null) {
  const preset=pageDefaults[key]
  const fields:PageFields={...preset.fields}
  let body=row?.body ?? preset.body
  if(body.startsWith('{')){
    try{
      const saved=JSON.parse(body)
      if(saved?.version===1 && typeof saved.text==='string' && saved.fields){
        body=saved.text
        for(const k of Object.keys(fields)){
          if(typeof saved.fields[k]==='string')fields[k]=saved.fields[k]
        }
      }
    }catch{ /* Plain text can begin with a brace. */ }
  }
  return {title:row?.title??preset.title,body,fields}
}

function validFacebook(value:string){
  if(!value)return true
  try{
    const url=new URL(value)
    return url.protocol==='https:' && ['facebook.com','www.facebook.com','m.facebook.com'].includes(url.hostname)
      && !url.username && !url.password && !url.port
  }catch{return false}
}

export function writePage(key:PageKey, text:string, form:FormData, old?:TextPage|null) {
  const {fields}=readPage(key,old)
  if(key==='company' && (!text || text.length>120))return {error:'Check the copyright line.'}
  for(const k of Object.keys(fields)){
    const value=form.get(k)
    if(value===null)continue
    if(typeof value!=='string')return {error:'Enter text in each field.'}
    const limit=k==='bodyBn'?6000:k==='facebook'?500:k==='email'?254:k.startsWith('address')?260:120
    const clean=value.trim()
    if(clean.length>limit || (k!=='bodyBn' && /[\r\n]/.test(clean)))return {error:'Check the field length and line breaks.'}
    if(!clean && !['facebook','bodyBn'].includes(k))return {error:'Please complete the required fields.'}
    fields[k]=clean
  }
  if(key==='contact'){
    if(!/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(fields.email))return {error:'Enter a valid email address.'}
    for(const k of ['phone','whatsapp']){
      const number=fields[k].replace(/[\s().-]/g,'')
      if(fields[k].length>32 || !/^\+?[1-9]\d{6,14}$/.test(number)){
        return {error:'Enter the '+(k==='phone'?'phone':'WhatsApp')+' number with its country code, e.g. +880 1521-558913.'}
      }
    }
    if(!validFacebook(fields.facebook))return {error:'Enter an https://www.facebook.com page link or clear the field.'}
  }
  return {body:JSON.stringify({version:1,text,fields})}
}
