/* ============================================================
   RIVO Production · YOUR VIDEOS LIVE HERE
   ------------------------------------------------------------
   TO ADD A PROJECT
   1. Put the video in      media/videos/    (MP4, H.264, ideally under 30 MB)
   2. Put the thumbnail in  media/posters/   (JPG, 1280×720)
      Use simple file names: English letters, numbers and dashes, no spaces.
   3. Copy the block below, paste it between the [ and ] of
      RIVO_PROJECTS, and fill it in. Keep the comma after the last }.

  {
    title: "",
    description: "",
    category: "",
    duration: "",
    video: "",
    thumbnail: "",
    featured: true
  },

   title         Project name
   description   One short sentence
   category      One of: commercial, food, medical, corporate, educational, events
   duration      Minutes and seconds, like 01:30
   video         File name only, like my-film.mp4
   thumbnail     File name only, like my-film.jpg
   featured      true = also show in "Selected Work", false = category only

   Optional Arabic lines:  titleAr: "",   descriptionAr: "",   (English is shown if they are missing)
   Optional extra lines:  client: "",   year: 2026,
   Projects show in the order they are listed here, so put the best first.
   Vertical videos (Reels, TikTok) work too: the player adjusts to their shape.
   ============================================================ */

/* These play the light web copies in media/web. The originals in media/videos are not used by the site. */
window.RIVO_PROJECTS = [
  {
    title: "CAN · V60 Pour-Over",
    description: "A V60 coffee, from weighing the beans to the finished cup.",
    descriptionAr: "قهوة V60 من وزن الحبوب حتى الفنجان الجاهز.",
    category: "food",
    duration: "00:20",
    video: "media/web/can-v60-pour-over.mp4",
    thumbnail: "can-v60-pour-over.jpg",
    featured: true
  },
  {
    title: "Volta · Chicken Burger",
    description: "A crispy chicken burger built layer by layer.",
    descriptionAr: "برجر دجاج مقرمش يُبنى طبقة فوق طبقة.",
    category: "food",
    duration: "00:18",
    video: "media/web/volta-chicken-burger.mp4",
    thumbnail: "volta-chicken-burger.jpg",
    featured: true
  },
  {
    title: "Bemart · Lucky Letter Box",
    description: "A presenter-led promo for Bemart's Lucky Letter Box offer.",
    descriptionAr: "فيديو ترويجي بتقديم مباشر لعرض Lucky Letter Box من Bemart.",
    category: "commercial",
    duration: "01:04",
    video: "media/web/bemart-lucky-letter-box.mp4",
    thumbnail: "bemart-lucky-letter-box.jpg",
    featured: true
  },
  {
    title: "Dovi Beauty Clinics · Treatment Offers",
    description: "A presenter walks through treatment offers inside the clinic.",
    descriptionAr: "عروض الجلسات العلاجية من داخل العيادة، بتقديم مباشر أمام الكاميرا.",
    category: "medical",
    duration: "00:59",
    video: "media/web/dovi-treatment-offers.mp4",
    thumbnail: "dovi-treatment-offers.jpg",
    featured: true
  },
  {
    title: "5 Warning Signs of a Company Crisis",
    titleAr: "5 علامات تحذّر من أزمة في الشركة",
    description: "Bassel Nabil Elkhamy on five signs that a company is heading for a crisis.",
    descriptionAr: "يتحدث Bassel Nabil Elkhamy عن خمس علامات تدل على أن الشركة مقبلة على أزمة.",
    category: "corporate",
    duration: "01:14",
    video: "media/web/company-crisis-warning-signs.mp4",
    thumbnail: "company-crisis-warning-signs.jpg",
    featured: true
  },
  {
    title: "Golden Drip · Latte",
    description: "A latte from the first grind to the finished cup.",
    descriptionAr: "لاتيه من أول طحنة حتى الكوب الجاهز.",
    category: "food",
    duration: "00:11",
    video: "media/web/golden-drip-latte.mp4",
    thumbnail: "golden-drip-latte.jpg",
    featured: true
  },
  {
    title: "Volta · Morning, Afternoon, Night",
    description: "Three drinks for three times of day, in one split-screen shot.",
    descriptionAr: "ثلاثة مشروبات لثلاثة أوقات من اليوم في لقطة واحدة مقسّمة.",
    category: "food",
    duration: "00:10",
    video: "media/web/volta-morning-afternoon-night.mp4",
    thumbnail: "volta-morning-afternoon-night.jpg",
    featured: false
  },
  {
    title: "CAN · Brunch with Friends",
    description: "Friends share sandwiches, drinks and dessert.",
    descriptionAr: "أصدقاء يتشاركون الساندويتشات والمشروبات والحلويات.",
    category: "food",
    duration: "00:48",
    video: "media/web/can-brunch-with-friends.mp4",
    thumbnail: "can-brunch-with-friends.jpg",
    featured: false
  },
  {
    title: "Volta · Breakfast",
    description: "A full breakfast tray, shot outdoors in the sun.",
    descriptionAr: "صينية فطور كاملة، مصوّرة في الهواء الطلق تحت الشمس.",
    category: "food",
    duration: "00:21",
    video: "media/web/volta-breakfast.mp4",
    thumbnail: "volta-breakfast.jpg",
    featured: false
  },
  {
    title: "Volta · Burger Reveal",
    description: "A phone slides across the frame to reveal the burger.",
    descriptionAr: "هاتف ينزلق أمام الكاميرا ليكشف عن البرجر.",
    category: "food",
    duration: "00:15",
    video: "media/web/volta-burger-reveal.mp4",
    thumbnail: "volta-burger-reveal.jpg",
    featured: false
  },
  {
    title: "Volta · Crispy Chicken",
    description: "Crispy chicken, fries and dips, up close.",
    descriptionAr: "دجاج مقرمش وبطاطس وصوصات في لقطات قريبة.",
    category: "food",
    duration: "00:19",
    video: "media/web/volta-crispy-chicken.mp4",
    thumbnail: "volta-crispy-chicken.jpg",
    featured: false
  },
  {
    title: "Volta · Peach Ice Tea",
    description: "An empty cup turns into a peach ice tea.",
    descriptionAr: "كوب فارغ يتحوّل إلى آيس تي بالخوخ.",
    category: "food",
    duration: "00:13",
    video: "media/web/volta-peach-ice-tea.mp4",
    thumbnail: "volta-peach-ice-tea.jpg",
    featured: false
  },
  {
    title: "Golden Drip · Caramel Drink",
    description: "A caramel drink made step by step, topped with cream.",
    descriptionAr: "مشروب كراميل يُحضَّر خطوة بخطوة ويُتوَّج بالكريمة.",
    category: "food",
    duration: "00:19",
    video: "media/web/golden-drip-caramel-drink.mp4",
    thumbnail: "golden-drip-caramel-drink.jpg",
    featured: false
  },
  {
    title: "Golden Drip · Caramel Pour",
    description: "Milk, caramel and whipped cream in close-up.",
    descriptionAr: "حليب وكراميل وكريمة مخفوقة في لقطات قريبة.",
    category: "food",
    duration: "00:15",
    video: "media/web/golden-drip-caramel-pour.mp4",
    thumbnail: "golden-drip-caramel-pour.jpg",
    featured: false
  },
  {
    title: "CAN · Iced Drink",
    description: "A purple iced drink, served in the can.",
    descriptionAr: "مشروب بنفسجي مثلّج يُقدَّم داخل العلبة.",
    category: "food",
    duration: "00:14",
    video: "media/web/can-iced-drink.mp4",
    thumbnail: "can-iced-drink.jpg",
    featured: false
  },
  {
    title: "CAN · Drinks with Friends",
    description: "Two friends catch up over drinks and dessert.",
    descriptionAr: "لقاء بين الأصدقاء على المشروبات والحلويات.",
    category: "food",
    duration: "00:16",
    video: "media/web/can-drinks-with-friends.mp4",
    thumbnail: "can-drinks-with-friends.jpg",
    featured: false
  },
  {
    title: "CAN · Café Visit",
    description: "A visit to the café, from the front door to dessert.",
    descriptionAr: "زيارة إلى الكافيه، من باب المكان حتى الحلوى.",
    category: "food",
    duration: "00:30",
    video: "media/web/can-cafe-visit.mp4",
    thumbnail: "can-cafe-visit.jpg",
    featured: false
  },
  {
    title: "Dovi Beauty Clinics · Loyalty Cards",
    description: "A White Friday promo introducing the clinic's loyalty cards.",
    descriptionAr: "فيديو ترويجي للجمعة البيضاء يقدّم بطاقات الولاء الخاصة بالعيادة.",
    category: "medical",
    duration: "00:27",
    video: "media/web/dovi-loyalty-cards.mp4",
    thumbnail: "dovi-loyalty-cards.jpg",
    featured: false
  },
  {
    title: "Nuvo Clinics · Doctor Introduction",
    description: "An animated introduction to a plastic surgery consultant.",
    descriptionAr: "فيديو أنيميشن للتعريف باستشاري جراحة تجميل.",
    category: "medical",
    duration: "00:30",
    video: "media/web/nuvo-doctor-introduction.mp4",
    thumbnail: "nuvo-doctor-introduction.jpg",
    featured: false
  },
  {
    title: "More Academy · Financial Accounting",
    description: "An instructor introduces the financial accounting course.",
    descriptionAr: "مقدمة عن كورس المحاسبة المالية يقدّمها محاضر الكورس.",
    category: "educational",
    duration: "01:34",
    video: "media/web/more-academy-accounting.mp4",
    thumbnail: "more-academy-accounting.jpg",
    featured: false
  },
  {
    title: "More Academy · English Course",
    description: "An instructor introduces the English course.",
    descriptionAr: "مقدمة عن كورس اللغة الإنجليزية يقدّمها محاضر الكورس.",
    category: "educational",
    duration: "01:44",
    video: "media/web/more-academy-english.mp4",
    thumbnail: "more-academy-english.jpg",
    featured: false
  },
  {
    title: "West Academy · Courses",
    description: "A presenter-led promo for the academy's courses.",
    descriptionAr: "فيديو ترويجي لكورسات الأكاديمية بتقديم مباشر أمام الكاميرا.",
    category: "educational",
    duration: "00:44",
    video: "media/web/west-academy-courses.mp4",
    thumbnail: "west-academy-courses.jpg",
    featured: false
  },
];

/* Category names as visitors see them. Use the word on the left in your projects. */
window.RIVO_CATEGORIES = {
  commercial: "Commercial & Advertising",
  food: "Restaurants & Cafes",
  medical: "Medical & Clinics",
  corporate: "Corporate & Business",
  educational: "Educational Content",
  events: "Events"
};

/* The same categories in Arabic: name, then the short description. */
window.RIVO_CATEGORIES_AR = {
  commercial: ["إعلانات تجارية","أفلام المنتجات وإعلانات العلامات التجارية وحملات الإطلاق."],
  food: ["مطاعم وكافيهات","أفلام قوائم الطعام وحكايات الشيف والقهوة وريلز الخدمة."],
  medical: ["طبي وعيادات","جولات داخل العيادات وفيديوهات تشرح العلاجات للمرضى."],
  corporate: ["شركات وأعمال","أفلام تعريفية ومقابلات وفيديوهات داخلية للشركات."],
  educational: ["محتوى تعليمي","إعلانات الكورسات وسلاسل الدروس."],
  events: ["فعاليات ومناسبات","حفلات الزفاف والمؤتمرات وحفلات الإطلاق."]
};

/* Contact details: change these and every button on the site updates. */
window.RIVO_CONTACT = {
  whatsapp: "201095889282",            // country code + number, no + or spaces
  whatsappDisplay: "+20 109 588 9282",
  instagram: "rivo_production",        // your handle without @
  email: "rivo.production1@gmail.com"
};
