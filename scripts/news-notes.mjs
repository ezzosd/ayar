// Short original commentary for each headline, written by Ayar (not copied from
// the source). Neutral, no figures, no forecasts: it only says why the item
// matters to someone following gold and currency prices. Every line is authored
// in all three languages, so nothing here is machine-translated.
// Same key function as news-i18n.mjs (duplicated to keep this module dependency-free).
function newsKey(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

// Prepositional phrases, so the sentence reads correctly in each language.
const COUNTRIES = [
  { test: /الإمارات|الامارات/, ar: 'في الإمارات', en: 'in the UAE', fr: 'aux Émirats' },
  { test: /البحرين/, ar: 'في البحرين', en: 'in Bahrain', fr: 'à Bahreïn' },
  { test: /السعودية/, ar: 'في السعودية', en: 'in Saudi Arabia', fr: 'en Arabie saoudite' },
  { test: /قطر/, ar: 'في قطر', en: 'in Qatar', fr: 'au Qatar' },
  { test: /مصر/, ar: 'في مصر', en: 'in Egypt', fr: 'en Égypte' },
  { test: /الكويت/, ar: 'في الكويت', en: 'in Kuwait', fr: 'au Koweït' },
  { test: /الأردن|الاردن/, ar: 'في الأردن', en: 'in Jordan', fr: 'en Jordanie' },
  { test: /عُمان|عمان/, ar: 'في عُمان', en: 'in Oman', fr: 'à Oman' },
  { test: /العراق/, ar: 'في العراق', en: 'in Iraq', fr: 'en Irak' },
  { test: /الجزائر/, ar: 'في الجزائر', en: 'in Algeria', fr: 'en Algérie' },
  { test: /المغرب/, ar: 'في المغرب', en: 'in Morocco', fr: 'au Maroc' },
  { test: /السودان/, ar: 'في السودان', en: 'in Sudan', fr: 'au Soudan' }
];

const GOLD_COUNTRY = [
  { ar: 'سعر المعدن {c} بيتحرك مع الأوقية العالمية، والفارق بيرجع للمصنعية والرسوم المحلية.',
    en: 'Metal prices {c} track the global ounce, and the gap is local making charges and taxes.',
    fr: 'Les prix {c} suivent l\'once mondiale, et l\'écart vient des frais de façonnage et des taxes locales.' },
  { ar: 'لو ناوي تشتري {c}، قارن سعر الجرام مع المصنعية قبل ما تعتمد على السعر المعلن.',
    en: 'If you plan to buy {c}, compare the gram price with the making charge, not the headline figure.',
    fr: 'Avant d\'acheter {c}, comparez le prix du gramme avec les frais de façonnage, pas seulement l\'affichage.' },
  { ar: 'الأرقام {c} بتتأخر ساعات عن الأوقية، فالاتجاه العالمي أدق من رقم لحظة واحدة.',
    en: 'Local numbers {c} lag the global ounce, so the trend matters more than a single quote.',
    fr: 'Les chiffres {c} retardent sur l\'once mondiale : la tendance compte plus qu\'une cotation isolée.' },
  { ar: 'السوق {c} بيتأثر كمان بحركة العملة المحلية، فسعر الذهب مش بيتحرك لوحده.',
    en: 'The market {c} also moves with the local currency, so metal prices rarely move alone.',
    fr: 'Le marché {c} dépend aussi de la monnaie locale, donc le métal ne bouge jamais seul.' },
  { ar: 'متابعة الأسعار {c} مفيدة لمقارنة المحلات، لكنها مش بديل عن سعر الأوقية.',
    en: 'Watching prices {c} helps compare shops, but it is no substitute for the global ounce.',
    fr: 'Suivre les prix {c} aide à comparer les bijoutiers, sans remplacer le prix de l\'once.' },
  { ar: 'الفرق بين سعر الجرام في المحلات بيرجع للمصنعية مش لسعر المعدن نفسه.',
    en: 'The gap between shop prices comes from making charges, not from the metal price itself.',
    fr: 'L\'écart entre les bijoutiers vient des frais de façonnage, pas du prix du métal.' },
  { ar: 'لو السعر مستقر، فده وقت مناسب للمقارنة بدل الاستعجال في الشراء.',
    en: 'When the price is steady, it is a good moment to compare rather than rush a purchase.',
    fr: 'Quand le prix est stable, c\'est le moment de comparer plutôt que d\'acheter dans la précipitation.' }
];

const GOLD_GLOBAL = [
  { ar: 'حركة الأوقية هي المرجع اللي بتتحدد عليه الأسعار المحلية بعدها، فمتابعتها بتفسّر تقلبات السوق.',
    en: 'The global ounce sets the reference local prices follow, so it explains most of the swings.',
    fr: 'L\'once mondiale fixe la référence que suivent les prix locaux : elle explique l\'essentiel des variations.' },
  { ar: 'الطلب على الذهب كملاذ آمن بيتحرك مع الفائدة والدولار، مش مع الأخبار المحلية بس.',
    en: 'Gold demand as a safe haven moves with rates and the dollar, not with local news alone.',
    fr: 'La demande d\'or comme valeur refuge suit les taux et le dollar, pas seulement l\'actualité locale.' },
  { ar: 'أي تغيير في سعر الأوقية بيوصل للأسواق المحلية بفارق وقت، فالمقارنة أهم من الرقم.',
    en: 'A change in the ounce price reaches local markets after a lag, so direction matters more than one quote.',
    fr: 'Une variation de l\'once arrive sur les marchés locaux avec un décalage : la direction compte plus qu\'une cotation.' },
  { ar: 'المستثمر بيشوف الذهب مخزن قيمة على المدى الطويل، لكن حركته القصيرة حساسة للدولار.',
    en: 'Investors hold gold as a long-term store of value, but its short-term moves are sensitive to the dollar.',
    fr: 'Les investisseurs voient l\'or comme une réserve de valeur, mais ses mouvements courts suivent le dollar.' }
];

const CURRENCY = [
  { ar: 'سعر الصرف بيحدد تكلفة الذهب المستورد، فتحرك العملة المحلية بيظهر في الأسعار بعدها.',
    en: 'The exchange rate sets the cost of imported gold, so a move in the local currency shows up in prices later.',
    fr: 'Le taux de change fixe le coût de l\'or importé : une variation de la monnaie locale apparaît ensuite dans les prix.' },
  { ar: 'البنوك بتسعّر بفروق مختلفة، فالسعر المعلن في بنك مش بالضرورة متاح في بنك تاني.',
    en: 'Banks quote different spreads, so a rate published by one bank is not what another will give you.',
    fr: 'Les banques affichent des écarts différents : un taux publié par une banque n\'est pas celui d\'une autre.' },
  { ar: 'متابعة سعر الصرف يوميًا بتفسّر ليه سعر الذهب المحلي بيتحرك في اتجاه مختلف عن الأوقية.',
    en: 'Watching the rate daily explains why local gold prices sometimes move against the global ounce.',
    fr: 'Suivre le taux chaque jour explique pourquoi l\'or local bouge parfois à l\'inverse de l\'once.' },
  { ar: 'الفرق بين سعر الشراء والبيع هو اللي بيحدد تكلفتك الحقيقية، مش السعر المعلن.',
    en: 'The gap between buy and sell rates decides your real cost, not the headline number.',
    fr: 'L\'écart entre achat et vente détermine votre coût réel, pas le chiffre affiché.' },
  { ar: 'السعر الرسمي مش هو اللي بتدفعه دايمًا، فاسأل عن سعر البنك أو الصراف وقت التنفيذ.',
    en: 'The official quote is not always what you pay, so ask the bank or exchange for the rate when you transact.',
    fr: 'La cotation officielle n\'est pas toujours ce que vous payez : demandez le taux au moment de l\'opération.' },
  { ar: 'تحرك العملة المحلية بيغيّر تكلفة أي شراء بالدولار، ومنها المعدن المستورد.',
    en: 'A move in the local currency changes the cost of anything priced in dollars, imported metal included.',
    fr: 'Une variation de la monnaie locale change le coût de tout achat libellé en dollars, métal importé compris.' },
  { ar: 'الأسعار بتتغير خلال اليوم، فالرقم المنشور الصبح مش شرط يكون متاح بالليل.',
    en: 'Rates move during the day, so a figure published in the morning may not be available at night.',
    fr: 'Les taux bougent dans la journée : un chiffre publié le matin peut ne plus être disponible le soir.' },
  { ar: 'مقارنة أكتر من بنك بتوريك الفرق الحقيقي، وده أهم من متابعة رقم واحد.',
    en: 'Comparing more than one bank shows the real difference, which matters more than tracking a single figure.',
    fr: 'Comparer plusieurs banques révèle l\'écart réel, ce qui compte plus que suivre un seul chiffre.' },
  { ar: 'الرقم اللي بيتنشر مش هو سعر التنفيذ، والفارق بيبان وقت التحويل الفعلي.',
    en: 'The published figure is not the execution rate; the difference shows up when you actually convert.',
    fr: 'Le chiffre publié n\'est pas le taux d\'exécution : l\'écart apparaît lors de la conversion réelle.' },
  { ar: 'تحرك سعر العملة بيأثر على تكلفة السفر والتحويلات زي ما بيأثر على المعدن المستورد.',
    en: 'Currency moves affect travel and transfers as much as the cost of imported metal.',
    fr: 'Les mouvements de change pèsent sur les voyages et les transferts autant que sur le métal importé.' },
  { ar: 'المقارنة بين سعر الأمس واليوم بتوريك الاتجاه، والاتجاه أهم من رقم واحد.',
    en: 'Comparing yesterday with today shows the direction, and direction matters more than one figure.',
    fr: 'Comparer hier et aujourd\'hui montre la tendance, et la tendance compte plus qu\'un chiffre.' }
];

const ECONOMY = [
  { ar: 'قرارات الفائدة بتغيّر تكلفة الادخار والاقتراض، وده بيحرّك الطلب على الذهب كبديل.',
    en: 'Rate decisions change the cost of saving and borrowing, which moves demand for gold as an alternative.',
    fr: 'Les décisions de taux changent le coût de l\'épargne et du crédit, ce qui déplace la demande d\'or.' },
  { ar: 'لما العائد على الأدوات البنكية يعلى، بيقل إقبال بعض المستثمرين على المعدن.',
    en: 'When yields on bank products rise, some investors cut back on metal holdings.',
    fr: 'Quand les rendements bancaires montent, certains investisseurs allègent leurs positions en métal.' },
  { ar: 'الأسواق بتقرأ قرارات البنوك المركزية قبل إعلانها، فالتوقعات بتتحرك أسرع من القرار نفسه.',
    en: 'Markets price central-bank decisions before they are announced, so expectations move faster than the decision.',
    fr: 'Les marchés anticipent les décisions des banques centrales, donc les attentes bougent avant l\'annonce.' },
  { ar: 'الخبر بيأثر على شهية المخاطرة، وده اللي بيتترجم بعدها لحركة في أسعار المعدن والعملات.',
    en: 'The news shifts risk appetite, which later shows up in metal and currency prices.',
    fr: 'L\'actualité modifie l\'appétit pour le risque, ce qui se retrouve ensuite dans les prix du métal et des devises.' }
];

const GENERIC = [
  { ar: 'الخبر إشارة عامة لاتجاه السوق، والأفضل تقارنه بسعر الأوقية قبل أي قرار شراء.',
    en: 'Treat the item as a signal for market direction and compare it with the ounce price before deciding.',
    fr: 'Prenez l\'article comme un signal de tendance et comparez-le au prix de l\'once avant de décider.' },
  { ar: 'متابعة الأخبار مفيدة للسياق، لكن القرار العملي بيتحدد بسعر اليوم في السوق اللي بتشتري منه.',
    en: 'News gives context, but the practical decision depends on today\'s price in the market where you buy.',
    fr: 'L\'actualité donne le contexte, mais la décision dépend du prix du jour sur votre marché.' },
  { ar: 'التفاصيل الكاملة في المصدر الأصلي، والرقم اللي يهمك هو سعر السوق وقت الشراء.',
    en: 'The full detail sits in the original source; the number that matters is the market price when you buy.',
    fr: 'Le détail complet se trouve dans la source ; le chiffre qui compte est le prix au moment de l\'achat.' }
];

// Spread the variants across the headlines on the page instead of letting a hash
// put the same line on several cards at once.
function choose(list, key, bucket) {
  const base = parseInt(newsKey(key).slice(0, 6), 16);
  let best = 0, bestScore = Infinity;
  for (let i = 0; i < list.length; i++) {
    const idx = (base + i) % list.length;
    const score = bucket[idx] || 0;
    if (score < bestScore) { bestScore = score; best = idx; }
  }
  bucket[best] = (bucket[best] || 0) + 1;
  return list[best];
}

export function makeNote(item, usage) {
  const U = usage || {};
  const bucket = name => (U[name] = U[name] || {});
  const title = String(item.title || '');
  const tag = String(item.tag || '');
  const key = String(item.sourceUrl || title);
  const country = COUNTRIES.find(c => c.test.test(title)) || null;

  let template;
  if (tag === 'الذهب' || /الذهب|الأوقية|المعدن/.test(title)) {
    template = country ? choose(GOLD_COUNTRY, key, bucket('goldCountry')) : choose(GOLD_GLOBAL, key, bucket('goldGlobal'));
  } else if (tag === 'العملات' || /دولار|يورو|دينار|ريال|درهم|جنيه|العملة/.test(title)) {
    template = choose(CURRENCY, key, bucket('currency'));
  } else if (tag === 'اقتصاد' || /فائدة|التضخم|البنك المركزي|أذون/.test(title)) {
    template = choose(ECONOMY, key, bucket('economy'));
  } else {
    template = choose(GENERIC, key, bucket('generic'));
  }

  const fill = s => country ? s.replace('{c}', country.ar).replace(/\s+/g, ' ') : s.replace(/\s*\{c\}\s*/g, ' ');
  return {
    noteAr: fill(template.ar).replace(/\s+([،.])/g, '$1').trim(),
    noteEn: (country ? template.en.replace('{c}', country.en) : template.en.replace(/\s*\{c\}\s*/g, ' ')).replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').trim(),
    noteFr: (country ? template.fr.replace('{c}', country.fr) : template.fr.replace(/\s*\{c\}\s*/g, ' ')).replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').trim()
  };
}
