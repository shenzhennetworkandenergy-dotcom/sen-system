// Deliberately synthetic master rows. AOC illustrates three independent Shenzhen price states.
export function examples(category) {
  const displays=[
    ["32","U32V","4K UHD","3840 × 2160","60 Hz","VA","4 ms","4K UHD 显示器","适合查看大幅图纸与多窗口文档。高分辨率面板便于观察细小文字与图形。","4K 超高清画面\n广视角面板\n双路视频输入","For detailed drawings and multi-window documents."],
    ["24","24B2","Full HD","1920 × 1080","75 Hz","IPS","4 ms","全高清显示器","全高清 IPS 显示器，适用于日常办公、文档编辑和视频会议。窄边框设计方便组合多屏工作区。","IPS 广视角面板\n低蓝光阅读模式\n支持 HDMI 数字输入","An IPS display for documents and calls. Slim borders make it easy to arrange multiple screens."],
    ["27","Q27G","QHD","2560 × 1440","165 Hz","IPS","1 ms","电竞显示器","这款显示器采用 27 英寸 QHD 面板，高刷新率有助于流畅呈现快速移动的画面。支持通过 HDMI 和 DisplayPort 连接电脑。","165 Hz 高刷新率\n1 ms 响应时间\n支持自适应同步","A 27-inch QHD display for fluid motion, with HDMI and DisplayPort inputs."],
  ];
  return displays.map(([size,model,resolution,pixels,hz,panel,response,title,zhDescription,zhFeatures,description],index)=>({
    id:"adcc0000-0000-4991-8590-0000000000"+size, sku:"AOC-"+model, name:"AOC "+size+"″ "+resolution+" Monitor",
    slug:"aoc-"+model.toLowerCase(),model_number:model,manufacturer_part_number:"DSP-"+model,
    product_type:"simple",status:"active",public_catalogue_visible:true,business_category_id:category,
    brand_id:"00000002-aaaa-4abc-9abc-000000000002",currency:"BDT",regular_price:18500+index*3200,stock_status:"in_stock",
    short_description:[panel+" panel",hz+" refresh rate",response+" response time"].join("\n"),description,
    specifications:{zh_description:zhDescription,zh_features:zhFeatures,screen_size:size+"″",panel_type:panel,resolution:pixels,refresh_rate:hz,response_time:response,
      inputs:size==="24"?"HDMI / VGA":"HDMI / DisplayPort",color:"Black",internal_notes:"PRIVATE_FIXTURE",price:"BDT 18500"},
    created_at:"2026-12-01T00:00:00Z",chinese:{zhName:"AOC "+size+" 英寸"+title,zhDescription,zhFeatures},
  }));
}

export function exampleView(item,source,lang,initial) {
  const sample=examples(item.category).find(p=>p.id===item.id);
  if(sample){
    item.demoPanel=({
      "24B2":["#0f4078","#20b1bf","#f1db98"],
      Q27G:["#232163","#7c52cb","#ff9572"],
      U32V:["#062854","#276bc7","#55d8fa"]
    })[item.model];
  }
  if(/^NET-00[1-8]$/.test(item.sku)){
    const original=initial.products[Number(item.sku.slice(-1))-1];
    if(original){
      item.name=lang==="zh"&&source.copy?.zhName||original.title[lang];
      item.search+=" "+original.title.zh;
      item.description=lang==="zh"&&source.copy?.zhDescription||original.body[lang];
      item.original="";
      item.image=original.image;
    }
  }
}
