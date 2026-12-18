// Each line has a spoken example, meaning, learning tip and accepted alternatives.
window.lessons = [
  {
    id: "hello", level: 0, icon: "messages-square", title: "First greetings", bn: "প্রথম পরিচয়",
    scene: "স্কুলে প্রথম দিন। পাশের বেঞ্চে বসা নতুন বন্ধুর সঙ্গে কথা বলো।",
    roles: ["Rafi", "Maya"],
    lines: [
      ["Hi, I'm Rafi. What's your name?", "হাই, আমি রাফি। তোমার নাম কী?", "I'm হলো I am-এর ছোট রূপ। নিজের নাম বসিয়ে বলো।", "Hello, my name is Rafi. What is your name?", "Hi, I am Rafi. What's your name?"],
      ["I'm Maya. Nice to meet you!", "আমি মায়া। তোমার সঙ্গে পরিচিত হয়ে ভালো লাগল!", "প্রথম আলাপে Nice to meet you বলো।", "My name is Maya. Nice to meet you!", "I am Maya. Pleased to meet you."],
      ["Nice to meet you too. Are you new here?", "আমারও ভালো লাগল। তুমি কি এখানে নতুন?", "একই অনুভূতি বোঝাতে বাক্যের শেষে too বসে।", "It's nice to meet you too. Are you new here?"],
      ["Yes, it's my first day at school.", "হ্যাঁ, আজ স্কুলে আমার প্রথম দিন।", "প্রথম দিন বোঝাতে my first day বলো।", "Yes, today is my first day at school.", "Yes, this is my first day at school."]
    ]
  },
  {
    id: "classroom", level: 0, icon: "hand", title: "In the classroom", bn: "ক্লাসে অনুমতি চাওয়া",
    scene: "শিক্ষক পড়াচ্ছেন। একটি প্রশ্ন করতে চাও।",
    roles: ["Student", "Teacher"],
    lines: [
      ["May I ask a question?", "আমি কি একটা প্রশ্ন করতে পারি?", "ভদ্রভাবে অনুমতি চাইতে May I দিয়ে শুরু করো।", "Can I ask a question?", "Could I ask you a question?"],
      ["Of course. What would you like to know?", "অবশ্যই। তুমি কী জানতে চাও?", "Of course বলে সম্মতি জানানো যায়।", "Sure. What would you like to know?"],
      ["Could you explain that again, please?", "দয়া করে বিষয়টা আবার বুঝিয়ে বলবেন?", "অনুরোধে Could you-এর পরে ক্রিয়ার মূল রূপ বসে।", "Could you please explain that again?", "Can you explain it again, please?"],
      ["Sure, let's try another example.", "নিশ্চয়ই, চলো আরেকটা উদাহরণ দেখি।", "একসঙ্গে কিছু করার প্রস্তাবে Let's ব্যবহার করো।", "Of course, let's try another example."]
    ]
  },
  {
    id: "homework", level: 0, icon: "notebook-pen", title: "Homework help", bn: "বাড়ির কাজ নিয়ে কথা",
    scene: "গতকাল স্কুলে যাওনি। বন্ধুকে মেসেজ করে বাড়ির কাজ জেনে নাও।",
    roles: ["You", "Friend"],
    lines: [
      ["I missed class yesterday.", "গতকাল আমি ক্লাস করতে পারিনি।", "গতকালের কাজ বোঝাতে miss বদলে missed হয়েছে।", "I was absent from class yesterday.", "I couldn't attend class yesterday."],
      ["We have some English homework.", "আমাদের ইংরেজির কিছু বাড়ির কাজ আছে।", "Homework গুনে বলা হয় না। তাই some homework বলো।", "We've got some English homework."],
      ["Which page should I read?", "আমার কোন পৃষ্ঠাটা পড়তে হবে?", "নির্দিষ্ট পৃষ্ঠা জানতে Which page ব্যবহার করো।", "What page should I read?", "Which page do I need to read?"],
      ["Please read page ten and answer the questions.", "দশ নম্বর পৃষ্ঠাটা পড়ে প্রশ্নগুলোর উত্তর দাও।", "দুটি কাজ জুড়তে and বসাও।", "Read page ten and answer the questions, please."]
    ]
  },
  {
    id: "absence", level: 0, icon: "mail", title: "A leave note", bn: "ছুটির আবেদন",
    scene: "অসুস্থতার জন্য এক দিনের ছুটি চেয়ে শিক্ষককে ছোট একটি চিঠি লেখো।",
    subject: "Request for one day of leave",
    lines: [
      ["Dear Ms. Khan,", "শ্রদ্ধেয় মিস খান,", "নামের আগে Ms. বসিয়ে ভদ্রভাবে সম্বোধন করো।", "Dear Ms Khan,"],
      ["I am not feeling well today.", "আজ আমার শরীর ভালো নেই।", "এখন কেমন লাগছে জানাতে am feeling ব্যবহার করো।", "I'm not feeling well today.", "I feel unwell today.", "I am sick today."],
      ["May I please take the day off?", "দয়া করে আজ আমাকে ছুটি দেবেন?", "Take the day off মানে আজকের দিনটি ছুটি নেওয়া।", "Could I take the day off, please?", "May I take the day off?"],
      ["Thank you for understanding.", "আমার পরিস্থিতি বোঝার জন্য ধন্যবাদ।", "কৃতজ্ঞতা জানানোর পরে নিজের নাম লেখো।", "Thank you for your understanding."]
    ], sign: "Rafi · Class 7"
  },
  {
    id: "directions", level: 1, icon: "map-pin", title: "Finding your class", bn: "ক্লাসরুম খুঁজে নেওয়া",
    scene: "কলেজের নতুন ভবনে ইংরেজি ক্লাসের ঘর খুঁজছ।",
    roles: ["You", "Student"],
    lines: [
      ["Excuse me, where is the English classroom?", "শুনবেন, ইংরেজি ক্লাসের ঘরটা কোথায়?", "অপরিচিত কারও দৃষ্টি আকর্ষণ করতে Excuse me বলো।", "Excuse me, where's the English classroom?", "Where is the English classroom?"],
      ["It's on the second floor.", "ঘরটি দ্বিতীয় তলায়।", "তলা বোঝাতে on ব্যবহার করো।", "It is on the second floor.", "It's on floor two."],
      ["Is it next to the library?", "এটা কি লাইব্রেরির পাশে?", "একেবারে পাশে বোঝাতে next to বলো।", "Is it beside the library?"],
      ["Yes, it's just past the stairs.", "হ্যাঁ, সিঁড়ি পেরিয়েই।", "Just past মানে একটু অতিক্রম করলেই।", "Yes, it is just past the stairs."]
    ]
  },
  {
    id: "notes", level: 1, icon: "book-open", title: "Borrowing notes", bn: "বন্ধুর নোট ধার করা",
    scene: "ক্লাসের নোট ধার চাও এবং ফেরত দেওয়ার সময় জানাও।",
    roles: ["You", "Friend"],
    lines: [
      ["Could I borrow your notes?", "তোমার নোটগুলো কি ধার নিতে পারি?", "ধার নিতে borrow আর ধার দিতে lend বলো।", "May I borrow your notes?", "Can I borrow your notes?", "Could you lend me your notes?"],
      ["Sure. When can you return them?", "অবশ্যই। কখন ফেরত দিতে পারবে?", "Notes একাধিক, তাই them ব্যবহার করো।", "Of course. When can you give them back?"],
      ["I'll bring them back tomorrow.", "আগামীকাল এগুলো ফেরত আনব।", "I'll হলো I will-এর সংক্ষিপ্ত রূপ।", "I will return them tomorrow.", "I'll return them tomorrow."],
      ["That works for me.", "আমার জন্য সেটা ঠিক আছে।", "সময় বা পরিকল্পনায় রাজি হলে এই বাক্যটি বলতে পারো।", "That's fine with me.", "That is fine with me."]
    ]
  },
  {
    id: "group", level: 1, icon: "users", title: "A study plan", bn: "একসঙ্গে পড়ার পরিকল্পনা",
    scene: "পরীক্ষার আগে বন্ধুকে একসঙ্গে পড়ার প্রস্তাব দাও।",
    roles: ["You", "Friend"],
    lines: [
      ["Would you like to study together?", "তুমি কি একসঙ্গে পড়তে চাও?", "Would you like to দিয়ে ভদ্রভাবে আমন্ত্রণ জানাও।", "Do you want to study together?", "Shall we study together?"],
      ["Yes, what time are you free?", "হ্যাঁ, তুমি কখন সময় পাবে?", "অবসর সময় জানতে What time are you free বলো।", "Yes, when are you free?", "Sure, when are you available?"],
      ["Let's meet at three in the library.", "চলো তিনটায় লাইব্রেরিতে দেখা করি।", "ঘড়ির সময়ের আগে at এবং ঘরের ভেতর বোঝাতে in বসে।", "Let's meet in the library at three.", "We can meet at three in the library."],
      ["Great, see you there!", "চমৎকার, সেখানেই দেখা হবে!", "জায়গা আগেই ঠিক হলে there বলতে পারো।", "Sounds good, see you there."]
    ]
  },
  {
    id: "club", level: 1, icon: "mail", title: "Joining a club", bn: "ক্লাবে যোগ দেওয়ার ইমেইল",
    scene: "কলেজের ইংরেজি ক্লাবে যোগ দিতে আয়োজকদের ইমেইল লেখো।",
    subject: "Joining the English Club",
    lines: [
      ["Dear Club Secretary,", "শ্রদ্ধেয় ক্লাব সম্পাদক,", "নাম জানা না থাকলে পদবি দিয়ে শুরু করতে পারো।", "Dear Secretary,"],
      ["I would like to join the English Club.", "আমি ইংরেজি ক্লাবে যোগ দিতে চাই।", "চিঠিতে নিজের আগ্রহ জানাতে I would like to বলো।", "I'd like to join the English Club.", "I am interested in joining the English Club."],
      ["Could you send me the registration form?", "আমাকে কি নিবন্ধন ফর্মটি পাঠাবেন?", "কী পাঠাতে হবে তা send me-এর পরে লেখো।", "Could you please send me the registration form?", "Can you send me the registration form?"],
      ["Thank you for your time.", "সময় দেওয়ার জন্য ধন্যবাদ।", "আনুষ্ঠানিক চিঠির শেষে এই ধন্যবাদটি মানানসই।", "Thanks for your time."]
    ], sign: "Best regards, Maya"
  },
  {
    id: "seminar", level: 2, icon: "graduation-cap", title: "At a seminar", bn: "সেমিনারে আলাপ",
    scene: "বিশ্ববিদ্যালয়ে সেমিনার শুরুর আগে পাশের শিক্ষার্থীর সঙ্গে আলাপ করো।",
    roles: ["You", "Student"],
    lines: [
      ["Is this seat taken?", "এই আসনে কি কেউ বসবে?", "খালি আসন কি না জানতে এই ছোট প্রশ্নটি করো।", "Is anyone sitting here?", "Is someone sitting here?"],
      ["No, please have a seat.", "না, বসুন।", "কাউকে বসতে বলতে have a seat ব্যবহার করো।", "No, please sit down.", "No, you can sit here."],
      ["What are you studying?", "আপনি কোন বিষয়ে পড়ছেন?", "বর্তমানে কী নিয়ে পড়ছে জানতে studying বলো।", "What subject are you studying?", "What's your major?"],
      ["I'm studying computer science.", "আমি কম্পিউটার বিজ্ঞান নিয়ে পড়ছি।", "Computer science-এর জায়গায় নিজের বিষয় বসাও।", "I study computer science.", "I am studying computer science."]
    ]
  },
  {
    id: "appointment", level: 2, icon: "calendar-days", title: "Office hours", bn: "শিক্ষকের সঙ্গে দেখা করা",
    scene: "গবেষণার বিষয়ে কথা বলতে শিক্ষকের কাছে সময় চাও।",
    roles: ["Student", "Professor"],
    lines: [
      ["Could we meet to discuss my project?", "আমার প্রকল্প নিয়ে কথা বলতে কি দেখা করতে পারি?", "Discuss-এর ঠিক পরেই আলোচনার বিষয়টি বলো।", "Can we meet to talk about my project?", "May I meet you to discuss my project?"],
      ["Are you available on Monday?", "সোমবার কি আপনার সময় আছে?", "বারের আগে on বসে।", "Are you free on Monday?", "Do you have time on Monday?"],
      ["Yes, would ten in the morning work for you?", "হ্যাঁ, সকাল দশটা কি আপনার জন্য সুবিধাজনক হবে?", "সময় প্রস্তাব করতে Would ... work for you বলো।", "Yes, is ten in the morning convenient for you?"],
      ["Yes, I'll see you in my office.", "হ্যাঁ, আমার অফিসে দেখা হবে।", "নিশ্চিত পরিকল্পনায় I'll see you বলতে পারো।", "Yes, I will see you in my office."]
    ]
  },
  {
    id: "deadline", level: 2, icon: "clock", title: "More time to submit", bn: "জমা দেওয়ার সময় বাড়ানো",
    scene: "অ্যাসাইনমেন্ট জমার সময় বাড়ানোর অনুরোধ করে ইমেইল লেখো।",
    subject: "Assignment extension request",
    lines: [
      ["Dear Professor Ahmed,", "শ্রদ্ধেয় অধ্যাপক আহমেদ,", "অধ্যাপকের পদবি ও নাম দিয়ে শুরু করো।", "Dear Professor Ahmed"],
      ["I need more time to finish my assignment.", "অ্যাসাইনমেন্ট শেষ করতে আমার আরও সময় দরকার।", "কী করতে সময় দরকার তা to-এর পরে লেখো।", "I need extra time to complete my assignment."],
      ["Could I submit it by Friday?", "আমি কি শুক্রবারের মধ্যে জমা দিতে পারি?", "By Friday মানে শুক্রবার বা তার আগে।", "May I submit it by Friday?", "Can I hand it in by Friday?"],
      ["Thank you for considering my request.", "আমার অনুরোধ বিবেচনা করার জন্য ধন্যবাদ।", "For-এর পরে ক্রিয়ায় ing যোগ হয়েছে।", "Thanks for considering my request."]
    ], sign: "Kind regards, Rafi"
  },
  {
    id: "attachment", level: 2, icon: "paperclip", title: "Sending a report", bn: "ইমেইলে রিপোর্ট পাঠানো",
    scene: "শিক্ষককে রিপোর্ট পাঠিয়ে তাঁর মতামত চাও।",
    subject: "Final project report",
    lines: [
      ["Dear Dr. Rahman,", "শ্রদ্ধেয় ডক্টর রহমান,", "ডক্টর উপাধির সংক্ষিপ্ত রূপ Dr.।", "Dear Doctor Rahman,"],
      ["I've attached my final report.", "আমার চূড়ান্ত রিপোর্টটি সংযুক্ত করেছি।", "ফাইলটি যুক্ত করার পরেই এই লাইনটি লেখো।", "I have attached my final report.", "Please find my final report attached."],
      ["I would appreciate your feedback.", "আপনার মতামত পেলে কৃতজ্ঞ থাকব।", "মতামত চাইতে Feedback-এর আগে a বসে না।", "I'd appreciate your feedback.", "Could you please give me your feedback?"],
      ["I look forward to hearing from you.", "আপনার উত্তরের অপেক্ষায় থাকলাম।", "Look forward to-এর পরে hearing ব্যবহার করো।", "I'm looking forward to hearing from you."]
    ], sign: "Best regards, Maya"
  }
];
