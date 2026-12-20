
const t = (en, zh, bn) => ({ en, zh, bn })
const img = file => '/waqia/assets/' + file
const entry = (id, title, body, image, date) => ({ id, title, body, image: img(image), ...(date && {date}) })
const product = (n, title, body) => ({...entry('p' + n, title, body, 'product'+n+'.jpg'), category:'c'+n})
const name = t('SHENZHEN WAQIA TRADING LIMITED COMPANY','深圳万吉亚贸易有限公司','শেনজেন ওয়াকিয়া ট্রেডিং লিমিটেড কোম্পানি')
export const initial = {
  identity: {name,logo:img('waqia-logo.webp'),headerImage:img('waqia-header.webp'),
    licenseImage:img('license-view.webp'),
    footer:t('Shenzhen branch of SEN','SEN 深圳分公司','SEN-এর শেনজেন শাখা')},
  nav: {home:t('Home','首页','হোম'),products:t('Products','产品中心','পণ্য'), responsibility:t('Responsibility','社会责任','দায়বদ্ধতা'),
    news:t('News','新闻资讯','সংবাদ'),about:t('About Us','关于我们','আমাদের সম্পর্কে'),services:t('EMS + Turnkey','电子制造与交钥匙服务','ইএমএস ও টার্নকি'),contact:t('Contact Us','联系我们','যোগাযোগ')},
  contact: {
    person:t('NAIMUL HASSAN','爱哈森（NAIMUL HASSAN）','নাঈমুল হাসান'),
    phone:'+86 183 1699 3023',phoneLabel:t('Telephone','电话','ফোন'),
    email:'szwaqia@vip.163.com',
    address:t(
      'Flat 303, Building 13B, Block A\nJindi Haijing Huayuan (Golden Seaview Garden)\nJindi 10th Road, Futian, Shenzhen, Guangdong, China',
      '中国广东省深圳市福田区沙头街道翠湾社区\n金地十路3号金地海景花园13栋303室',
      'ফ্ল্যাট ৩০৩, ভবন ১৩বি, ব্লক এ\nজিনদি হাইজিং হুয়ায়ুয়ান (গোল্ডেন সিভিউ গার্ডেন)\nজিনদি ১০ নম্বর রোড, ফুতিয়ান, শেনজেন, গুয়াংডং, চীন'),
    postalCode:'518000',license:'91440300MA5ECL7M62',
    body:t('For a quotation, include the model or specifications, quantity and delivery destination. You can attach a product photo when your email opens.',
      '询价时，请注明产品型号或规格、数量及收货地点。打开邮件草稿后，您还可以附上产品照片。',
      'দর জানতে পণ্যের মডেল বা বিবরণ, পরিমাণ ও কোথায় পৌঁছাতে হবে তা লিখুন। ইমেইলের খসড়া খুললে পণ্যের ছবিও সংযুক্ত করতে পারবেন।'),
    image:img('shenzhen.webp'),qr:''},
  directors:[
    {id:'d1',title:t('Naimul Hassan','爱哈森','নাঈমুল হাসান'),role:t('Director','董事','পরিচালক'),image:img('naimul-hassan.webp')},
    {id:'d2',title:t('Rabeya Akter Lucky','辛北亚','রাবেয়া আক্তার লাকি'),role:t('Director','董事','পরিচালক'),image:img('rabeya-akter-lucky.webp')}
  ],
  home: {
    title:t('Company Profile','公司简介','কোম্পানি পরিচিতি'),
    intro:t('Shenzhen Waqia Trading Limited Company is the Shenzhen branch of SEN. From our office in Futian, we work with suppliers in China and our team in Dhaka to source products for customers.',
      '深圳万吉亚贸易有限公司是 SEN 的深圳分支机构。我们在福田区办公，与中国供应商和达卡团队合作，为客户采购产品。',
      'শেনজেন ওয়াকিয়া ট্রেডিং লিমিটেড কোম্পানি চীনে SEN-এর শেনজেন শাখা। ফুতিয়ান কার্যালয় থেকে আমরা চীনের সরবরাহকারী ও ঢাকার দলের সঙ্গে মিলে গ্রাহকদের জন্য পণ্য সংগ্রহ করি।'),
    profileImage:img('shenzhen.webp'),newsImage:img('networking.webp'),responsibilityImage:img('energy.webp'),
    pageBanner:img('shenzhen.webp'),productBanner:img('semiconductors.webp'),
    interval:'7'},
  labels: { more:t('MORE+','更多+','আরও+'), search:t('Search products','搜索产品','পণ্য খুঁজুন'),empty:t('No results found.','没有找到相关结果。','কোনো ফল পাওয়া যায়নি।'),
    enquire:t('Enquire now','立即咨询','দাম জানতে যোগাযোগ করুন'),all:t('All products','全部产品','সব পণ্য'),
    next:t('Next','下一张','পরবর্তী'),previous:t('Previous','上一张','আগেরটি'),pause:t('Pause','暂停','থামান'),play:t('Play','播放','চালান'),
    menu:t('Menu','菜单','মেনু'),top:t('Back to top','返回顶部','উপরে যান'),credits:t('Image credits','图片来源','ছবির সূত্র'),
    email:t('Email','邮箱','ইমেইল'),message:t('Your enquiry','咨询内容','আপনার জিজ্ঞাসা'),sender:t('Your name','姓名','আপনার নাম'),
    compose:t('Open email draft','打开邮件草稿','ইমেইল খসড়া খুলুন'),download:t('Download enquiry','下载询价单','অনুসন্ধানপত্র ডাউনলোড করুন'),
    banner:t('Slide','轮播图','স্লাইড'),office:t('Shenzhen office','深圳办事处','শেনজেন কার্যালয়'),qr:t('Scan to connect','扫码联系','যোগাযোগের জন্য স্ক্যান করুন'),
    licenseLabel:t('Business license no.','统一社会信用代码','ব্যবসায়িক লাইসেন্স নম্বর'),
    postalLabel:t('Postcode','邮政编码','পোস্ট কোড'),
    contactPerson:t('Contact person','联系人','যোগাযোগের ব্যক্তি'),
    board:t('Board of Directors','董事会','পরিচালনা পর্ষদ'),
    licenseTitle:t('Business license','营业执照','ব্যবসায়িক লাইসেন্স'),
    licenseNotice:t('For reference only. This copy cannot be used for transactions or official purposes.',
      '仅供查阅，不得用于交易或办理任何业务。','শুধু তথ্যের জন্য। এই কপি কোনো লেনদেন বা দাপ্তরিক কাজে ব্যবহারযোগ্য নয়।'),
    writeUs:t('Send an enquiry','业务咨询','আপনার জিজ্ঞাসা লিখুন'),
    site:t('Website','网站','ওয়েবসাইট'),link:t('SEN head office','SEN 总部','SEN প্রধান কার্যালয়')},
  slides:[],
  categories: [
    t('Wireless Routers','无线路由器','ওয়্যারলেস রাউটার'),t('PON','无源光网络','পিওএন'),t('FWA / MBB','固定无线与移动宽带','এফডব্লিউএ / এমবিবি'),
    t('Switches','交换机','সুইচ'),t('Enterprise Wireless','企业无线','এন্টারপ্রাইজ ওয়্যারলেস'),
    t('Computing','计算设备','কম্পিউটিং'),t('Adapters','网卡','অ্যাডাপ্টার'),t('IP Cameras','网络摄像机','আইপি ক্যামেরা')
  ].map((title,n)=>({id:'c'+n,title,image:img('product'+n+'.jpg')})),
  products: [
    product(0,t('Wi-Fi mesh router','Mesh 无线路由器','ওয়াই-ফাই মেশ রাউটার'),t('For a home or office mesh network, tell us the floor area, number of rooms and expected users. Include your preferred Wi-Fi standard.','家庭或办公组网时，请提供使用面积、房间数量、用户人数和所需的无线标准。','বাসা বা অফিসের আয়তন, কক্ষ ও ব্যবহারকারীর সংখ্যা এবং কাঙ্ক্ষিত ওয়াই-ফাই সংস্করণ জানান।')),
    product(1,t('Optical network terminal','光网络终端','অপটিক্যাল নেটওয়ার্ক টার্মিনাল'),t('Confirm the fibre standard and the operator’s compatibility requirements. Specify the number of LAN and telephone ports needed.','请确认光纤标准和运营商的兼容要求，并说明所需的网口和电话端口数量。','ফাইবারের ধরন, অপারেটরের শর্ত এবং প্রয়োজনীয় ল্যান ও ফোন পোর্টের সংখ্যা জানান।')),
    product(2,t('5G indoor gateway','5G 室内网关','৫জি ইনডোর গেটওয়ে'),t('For mobile broadband, share the country of use, carrier, supported bands and SIM requirements.','移动宽带询价请提供使用国家、运营商、频段及 SIM 卡要求。','মোবাইল ব্রডব্যান্ডের জন্য ব্যবহারের দেশ, অপারেটর, ফ্রিকোয়েন্সি ব্যান্ড এবং সিমের ধরন জানান।')),
    product(3,t('Managed network switch','网管型交换机','ম্যানেজড নেটওয়ার্ক সুইচ'),t('Specify the port count, uplink speed, fibre interfaces and power budget for connected devices. Mention whether you need PoE or rack mounting.','请注明端口数量、上行速率、光纤接口和供电预算，并说明是否需要 PoE 或机架安装。','পোর্ট সংখ্যা, আপলিংক গতি, ফাইবার ইন্টারফেস এবং পাওয়ার বাজেট লিখুন। PoE বা র‍্যাক মাউন্ট দরকার হলে উল্লেখ করুন।')),
    product(4,t('Wireless access point','无线接入点','ওয়্যারলেস অ্যাক্সেস পয়েন্ট'),t('Share the installation plan, indoor or outdoor location and expected number of connected devices.','请提供安装方案、室内或室外环境及预计连接设备数量。','কোথায় বসাবেন, ঘরের ভেতর নাকি বাইরে এবং কতটি ডিভাইস যুক্ত হবে তা জানান।')),
    product(5,t('Server systems','服务器系统','সার্ভার সিস্টেম'),t('Send the processor, memory, storage, redundancy and networking requirements for your application.','请根据应用提供处理器、内存、存储、冗余和网络要求。','প্রসেসর, মেমোরি, স্টোরেজ, ব্যাকআপ ও নেটওয়ার্কের চাহিদা লিখুন।')),
    product(6,t('USB wireless adapter','USB 无线网卡','ইউএসবি ওয়্যারলেস অ্যাডাপ্টার'),t('Include the host operating system, USB interface and Wi-Fi bands when comparing adapters.','比较网卡时，请说明主机操作系统、USB 接口和无线频段。','অপারেটিং সিস্টেম, ইউএসবি ইন্টারফেস ও ওয়াই-ফাই ব্যান্ডের তথ্য দিন।')),
    product(7,t('Indoor IP camera','室内网络摄像机','ইনডোর আইপি ক্যামেরা'),t('Describe the viewing area, resolution and recording requirements. Specify the power source and storage method.','请说明监控区域、分辨率、录像需求、供电方式和存储方式。','ক্যামেরার আওতা, রেজোলিউশন, রেকর্ডিং, বিদ্যুৎ ও স্টোরেজের চাহিদা জানান।'))
  ],

  news:[
    entry('n1',t('Choosing a Wi-Fi router','如何选择无线路由器','ওয়াই-ফাই রাউটার নির্বাচন'),t('Start with the size of the space and the number of connected devices. For rooms behind thick walls, compare a mesh system with wired access points. Include a floor plan when requesting a quotation.','选择路由器时，先确定覆盖面积和连接设备数量。如果墙体较厚，可以比较 Mesh 组网与有线接入点。询价时可附上平面图。','প্রথমে জায়গার আয়তন ও সংযুক্ত ডিভাইসের সংখ্যা নির্ধারণ করুন। মোটা দেয়াল থাকলে মেশ ও তারযুক্ত অ্যাক্সেস পয়েন্টের তুলনা করুন। দর চাওয়ার সময় ফ্লোর প্ল্যান সংযুক্ত করতে পারেন।'),'wireless.webp','2026-12-20'),
    entry('n2',t('A guide to switch port selection','交换机端口选择指南','সুইচের পোর্ট বাছাই'),t('List your existing devices and allow spare ports for expansion. Count uplinks separately and confirm the fibre module type with the installer.','列出现有设备，预留扩展端口。单独计算上行端口，并与安装方确认光模块型号。','বর্তমান ডিভাইসগুলোর তালিকা করুন এবং ভবিষ্যতের জন্য কিছু পোর্ট খালি রাখুন। আপলিংক আলাদা করে গুনুন এবং ফাইবার মডিউলের ধরন নিশ্চিত করুন।'),'product3.jpg','2026-12-20'),
    entry('n3',t('Requesting a product quotation','产品询价指南','পণ্যের দর চাওয়ার নিয়ম'),t('A useful request includes the model number, acceptable alternatives, quantity and destination. Note any deadline for samples separately from the full order.','询价请提供型号、可接受的替代品、数量和目的地。样品和批量订单的交期请分别列明。','মডেল নম্বর, গ্রহণযোগ্য বিকল্প, পরিমাণ ও গন্তব্য লিখুন। নমুনা ও মূল অর্ডারের সময়সীমা আলাদা উল্লেখ করুন।'),'semiconductors.webp','2026-12-20'),
    entry('n4',t('Planning a wireless installation','无线网络部署规划','ওয়্যারলেস নেটওয়ার্কের পরিকল্পনা'),t('Mark work areas, meeting rooms and expected peak usage on the layout. Ask your installer to verify coverage before placing a volume order.','请在平面图中标注办公区、会议室及使用高峰。批量订购前请安装方确认覆盖情况。','নকশায় কাজের জায়গা, সভাকক্ষ ও সর্বোচ্চ ব্যবহারের তথ্য দিন। বড় অর্ডারের আগে কভারেজ যাচাই করুন।'),'networking.webp','2026-12-20')
  ],
  responsibility:[
    entry('r1',t('Clear product specifications','明确产品规格','পণ্যের সঠিক বিবরণ'),t(
      'A model number alone may not identify the right product. When requesting a quotation, include the version, power requirements and any accessories you need. Confirm substitutions before ordering.',
      '仅凭型号有时无法确定产品。询价时请说明版本、电源要求及所需配件。下单前，请先确认任何替代方案。',
      'শুধু মডেল নম্বর দিয়ে সব সময় সঠিক পণ্য চেনা যায় না। দর চাওয়ার সময় সংস্করণ, বিদ্যুৎ সংযোগের ধরন ও প্রয়োজনীয় আনুষঙ্গিক যন্ত্রের কথা লিখুন। বিকল্প পণ্যে সম্মতি দেওয়ার আগে পার্থক্যগুলো মিলিয়ে নিন।'),'networking.webp'),
    entry('r2',t('Supplier documents','供应商文件核对','সরবরাহকারীর নথি যাচাই'),t(
      'Compare the manufacturer, model and issue date on supplier documents with the quotation. If a detail is different, send both documents to the Shenzhen team so the difference can be clarified before purchase.',
      '请核对供应商文件与报价单上的制造商、型号及签发日期。如有出入，请将两份文件一并发送给深圳团队，以便在采购前确认。',
      'সরবরাহকারীর নথির সঙ্গে দরের প্রস্তাবে দেওয়া প্রস্তুতকারকের নাম, মডেল ও তারিখ মিলিয়ে দেখুন। অমিল পেলে কেনার আগে শেনজেনের দলকে দুটি নথিই পাঠান।'),'industrial-components.webp'),
    entry('r3',t('Packaging and transport','包装与运输','মোড়ক ও পরিবহন'),t(
      'The right packaging depends on how products travel. Discuss carton sizes, protective inserts and whether items can share a carton. This helps limit waste while protecting the goods in transit.',
      '包装方式需要考虑运输条件。可与我们沟通纸箱尺寸、防护内衬及合箱的可能性，在保护货物的同时减少包装浪费。',
      'পণ্য কীভাবে যাবে, তার ওপর মোড়কের ধরন নির্ভর করে। কার্টনের মাপ, ভেতরের সুরক্ষা ও একসঙ্গে কোন পণ্যগুলো পাঠানো যাবে, তা নিয়ে আমাদের সঙ্গে কথা বলুন। এতে পণ্য সুরক্ষিত রেখেও মোড়কের অপচয় কমানো যায়।'),'industrial-automation.webp'),
    entry('r4',t('Repair and spare parts','维修与备件','মেরামত ও খুচরা যন্ত্রাংশ'),t(
      'Before selecting equipment, ask which parts are replaceable and whether spare parts are available. For a repair enquiry, include the exact model and a description of the problem.',
      '选购设备前，请了解哪些部件可以更换以及备件能否采购。咨询维修事宜时，请提供准确的型号并描述故障。',
      'যন্ত্র কেনার আগে কোন অংশ বদলানো যায় আর খুচরা যন্ত্রাংশ পাওয়া যায় কি না জেনে নিন। মেরামত সম্পর্কে জানতে সঠিক মডেল ও সমস্যার বিবরণ পাঠান।'),'semiconductors.webp')
  ],
  about:[
    entry('a1',t('Company profile','公司简介','কোম্পানি পরিচিতি'),t(
      'Shenzhen Waqia Trading Limited Company is the Shenzhen branch of SEN. Our office is in Futian District, Shenzhen, Guangdong, China. We connect customers with suppliers in China and coordinate purchasing with SEN’s head office in Dhaka, Bangladesh.\n\nOur work starts with the product a customer needs. For networking equipment, electronics and industrial components, we discuss the model, specifications and quantity with suppliers and clarify the delivery requirements with the customer.',
      '深圳万吉亚贸易有限公司是 SEN 位于中国广东省深圳市福田区的分支机构。我们为客户对接中国供应商，并与位于孟加拉国达卡的 SEN 总部协调采购工作。\n\n我们从客户的具体需求出发。对于网络设备、电子产品及工业零部件，我们与供应商沟通型号、规格和数量，并与客户确认交付要求。',
      'শেনজেন ওয়াকিয়া ট্রেডিং লিমিটেড কোম্পানি চীনে SEN-এর শেনজেন শাখা। আমাদের কার্যালয় গুয়াংডং প্রদেশের শেনজেন শহরের ফুতিয়ান জেলায়। আমরা চীনের সরবরাহকারীদের সঙ্গে গ্রাহকদের যোগাযোগ করিয়ে দিই এবং ঢাকায় SEN-এর প্রধান কার্যালয়ের সঙ্গে সমন্বয় করে পণ্য সংগ্রহ করি।\n\nগ্রাহকের কী পণ্য প্রয়োজন, তা জেনেই আমাদের কাজ শুরু হয়। নেটওয়ার্ক সরঞ্জাম, ইলেকট্রনিক পণ্য ও শিল্প যন্ত্রাংশের মডেল, কারিগরি বিবরণ ও পরিমাণ নিয়ে আমরা সরবরাহকারীর সঙ্গে আলোচনা করি। কোথায় ও কীভাবে পণ্য পৌঁছাতে হবে, তা গ্রাহকের সঙ্গে ঠিক করি।'),'shenzhen.webp'),
    entry('a2',t('How we work','合作流程','আমাদের কাজের ধাপ'),t(
      'Send us a product name, model number or sample photo, along with the quantity and destination. If a particular specification is essential, mention it in the request.\n\nThe Shenzhen team can discuss available options with suppliers and coordinate with the SEN team in Dhaka. Review the quotation, specifications and delivery terms in writing before confirming an order.',
      '请提供产品名称、型号或样品照片，并注明采购数量和收货地点。如有必须满足的技术要求，请在询价时说明。\n\n深圳团队可与供应商沟通可选方案，并与 SEN 达卡团队协调。确认订单前，请仔细核对书面报价、产品规格和交付条款。',
      'পণ্যের নাম, মডেল নম্বর বা নমুনার ছবি পাঠান। সঙ্গে পরিমাণ ও গন্তব্য লিখুন। বিশেষ কোনো বৈশিষ্ট্য বাধ্যতামূলক হলে তা শুরুতেই জানান।\n\nশেনজেনের দল সরবরাহকারীর সঙ্গে সম্ভাব্য বিকল্প নিয়ে কথা বলতে পারে এবং ঢাকার SEN দলের সঙ্গে সমন্বয় করতে পারে। অর্ডার নিশ্চিত করার আগে লিখিত দর, পণ্যের বিবরণ ও সরবরাহের শর্ত মিলিয়ে নিন।'),'networking.webp')
  ],
  services:[
    entry('s1',t('Electronics manufacturing enquiries','电子制造服务咨询','ইলেকট্রনিকস উৎপাদন সংক্রান্ত অনুসন্ধান'),t('For an electronics manufacturing services (EMS) enquiry, share a project overview, target quantity and testing needs. We can discuss component sourcing, assembly and packaging with potential suppliers.','如需咨询电子制造服务，请提供项目概况、目标数量和测试需求。我们可与潜在供应商讨论元器件采购、组装和包装。','ইলেকট্রনিকস উৎপাদন সেবার জন্য প্রকল্পের সারাংশ, পরিমাণ ও পরীক্ষার চাহিদা পাঠান। সম্ভাব্য সরবরাহকারীদের সঙ্গে যন্ত্রাংশ সংগ্রহ, অ্যাসেম্বলি ও প্যাকিং নিয়ে আলোচনা করা যাবে।'),'industrial-automation.webp'),
    entry('s2',t('Turnkey sourcing','整套采购方案','টার্নকি প্রকল্পের পণ্য সংগ্রহ'),t('List the components, finished product requirements, inspection criteria and shipping destination. Identify parts you will supply directly so they can be excluded from the quotation.','请列出元件、成品要求、检验标准及收货地点。请注明自行提供的部件，以便报价时扣除。','যন্ত্রাংশ, প্রস্তুত পণ্যের চাহিদা, পরিদর্শনের মানদণ্ড ও গন্তব্যের তালিকা দিন। নিজেরা কোন অংশ সরবরাহ করবেন তা উল্লেখ করুন।'),'semiconductors.webp')
  ]
}
