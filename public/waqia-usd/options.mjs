const themes=new Map(Object.entries({
  networking:["Servers, switches & optics","Switches, optical transceivers and server hardware for enterprise networks.","#163b73","#51c6ff"],
  "medical-equipment":["Monitoring & clinical supplies","Patient monitors, diagnostic instruments and clinical supplies.","#16576a","#69e4ff"],
  energy:["Power & efficiency","Explore power equipment and components for industrial installations.","#125a62","#58eabb"],
  "commercial-equipment":["Audio & safety systems","Public address systems, alarm equipment and commercial appliances.","#41356f","#ae95ff"],
  "digital-services":["Campaigns & reach","Explore digital campaigns and services for your business.","#312e78","#50d4ff"],
  fragrances:["Oils & perfume collections","Explore Al Attara perfume oils, individual scents and gift collections.","#673e21","#ffbd6d"],
  garments:["Fabrics & accessories","Discover our selection of fabrics, colors and accessories.","#604052","#ffc695"],
  "government-public-sector":["Technical education","Training equipment for electronics labs and technical education.","#1d4966","#85d7ff"],
  "industrial-automation":["PLCs, drives & controls","Control systems, drives and components for the factory floor.","#733920","#ffaf73"],
  "industrial-components":["Parts & instruments","Precision components, tools and measuring instruments for industry.","#344c64","#bddfff"],
  semiconductors:["ICs & power electronics","Integrated circuits, rectifiers and power devices for electronic designs.","#15388d","#489dff"]
}));

// The category's ID is the persistent key. Its slug only selects a default scene.
export const models = {
  auto:"Automatic for category", networking:"Network switch", "medical-equipment":"Patient monitor",
  energy:"Wind turbine & solar array", "commercial-equipment":"Speakers", "digital-services":"Digital campaign",
  fragrances:"Perfume bottle", garments:"Fabric collection", "government-public-sector":"Training board",
  "industrial-automation":"Robotic arm", "industrial-components":"Bearings", semiconductors:"Microchip",
  parcel:"Waqia parcel"
};
export const defaults = {
  mode:"model", model:"auto", seconds:8, cycles:1, image:"", title:"", details:"", summary:"", label:""
};
export const limits = {title:48, details:140, summary:38, label:24};
export function scene(c, settings=c.settings) {
  const [summary,copy,edge,rim]=themes.get(c.slug)||["Explore products","Explore our "+c.name+" range and request a USD quotation.","#203f72","#9fd8ff"];
  const x={...defaults,...settings};
  return {...c,edge,rim,heading:x.title||c.name,copy:x.details||c.tagline||copy,
    summary:x.summary||summary,label:x.label||"Learn more",seconds:x.seconds,cycles:x.cycles,
    mode:x.mode,image:x.image,model:x.model==="auto"?c.slug:x.model};
}
export function scenes(categories){return categories.map(c=>scene(c))}
export function applyArt(stage,c) {
  stage.dataset.mode=c.mode;
  const img=stage.querySelector(".slide-image");
  const src=c.mode==="model"?"":c.image;
  if(src && img.getAttribute("src")!==src)img.src=src;
  if(!src)img.removeAttribute("src");
}
