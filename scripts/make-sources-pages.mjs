// Builds /sources and /editorial (ar + en) from the privacy pages as the skeleton, so the
// head, nav, fonts, ad slots and footer stay identical to the rest of the site.
// Idempotent: it always rewrites the article body from the copy below.
import fs from 'fs';
import path from 'path';

const root = path.resolve(process.argv[2] || '.');
const UPDATED = { ar: '31 ديسمبر 2026', en: '31 December 2026' };

const PAGES = {
  'sources.html': {
    ar: {
      title: 'المصادر والمنهجية | عيار',
      desc: 'مصادر أسعار الذهب والفضة والبلاتين وأسعار الصرف في عيار: مزود كل رقم، وتاريخ تحديثه، وكيف يُحسب سعر الجرام، والمصادر الرسمية للضرائب في 12 دولة.',
      h1: 'المصادر والمنهجية',
      body: `
<p>كل رقم على عيار له مصدر يمكن تتبعه. هذه الصفحة تشرح من أين يأتي كل سعر، وكم مرة يتحدث، وكيف يتحول سعر الأونصة العالمي إلى سعر جرام بالعملة المحلية، وأين نستخدم تقديرًا وأين ننقل سعرًا معلنًا كما هو.</p>

<h2>كيف يصل الرقم إلى الصفحة</h2>
<ol>
  <li>نجلب سعر الأونصة من سوق المعادن العالمي.</li>
  <li>نقسمه على 31.1035 لنحصل على سعر الجرام عيار 24.</li>
  <li>نضرب في نسبة نقاء العيار: 24 = 0.999، 22 = 0.916، 21 = 0.875، 18 = 0.750.</li>
  <li>نضرب في سعر صرف الدولار مقابل العملة المحلية.</li>
  <li>نكتب الناتج في الصفحة مع وقت المصدر ووقت الجلب، ثم نعيد الحساب كل ثلاث ساعات.</li>
</ol>
<p>الصفحة تُبنى HTML ثابتًا، فالسعر يظهر قبل تشغيل جافاسكريبت، ثم يُحدَّث في المتصفح إذا تغيّر سعر السوق بعد آخر بناء.</p>

<h2>أسعار المعادن</h2>
<ul>
  <li><strong>الذهب والفضة والبلاتين:</strong> بيانات سوق المعادن من Yahoo Finance (عقود الذهب والفضة والبلاتين في بورصة كومكس)، مع Stooq لسلسلة الإغلاقات اليومية التي تُستخدم في الرسوم البيانية، وCoinGecko كبديل عند تعذّر المصدرين الأولين.</li>
  <li><strong>سعر الأونصة:</strong> المعروض على الصفحة هو سعر الأونصة بالدولار في لحظة الجلب، ومعه وقت المصدر كما يعلنه المزود.</li>
</ul>

<h2>أسعار الصرف</h2>
<ul>
  <li><strong>الأساس:</strong> open.er-api.com بقاعدة الدولار، ويُستخدم exchangerate-api بديلًا عند الحاجة.</li>
  <li><strong>الدولار الموازي:</strong> في الدول التي لا يغطيها مزود عالمي (السودان والجزائر والعراق) نأخذ سعر السوق الموازي من مصدر محلي مسمّى في صفحة الدولة، ونعرضه بجانب السعر الرسمي للبنك المركزي، لا بدلًا منه.</li>
  <li><strong>قاعدة التقادم:</strong> إذا مرّ 48 ساعة على آخر تحديث لسعر السوق الموازي، لا نعرضه كأنه اليوم. الصفحة تكتب أن التحديث تعذّر وتستخدم السعر الرسمي، حتى لا يقرأ الزائر رقمًا قديمًا على أنه سعر اللحظة.</li>
</ul>

<h2>المصادر الرسمية للضرائب والرسوم</h2>
<p>الأرقام التي تخص الضريبة أو الرسم أو الدمغة في صفحة كل دولة تُبنى على مصدر رسمي، وهذه هي:</p>
<ul>
  <li><strong>مصر:</strong> البنك المركزي المصري <a href="https://www.cbe.org.eg" rel="nofollow noopener" target="_blank">cbe.org.eg</a> ومصلحة الضرائب المصرية <a href="https://www.eta.gov.eg" rel="nofollow noopener" target="_blank">eta.gov.eg</a>.</li>
  <li><strong>السعودية:</strong> دليل قطاع المعادن الاستثمارية في ضريبة القيمة المضافة من هيئة الزكاة والضريبة والجمارك <a href="https://zatca.gov.sa/en/HelpCenter/guidelines/Documents/Guideline-For-the-Investment-Metals-Sector-under-VAT-Provisions.pdf" rel="nofollow noopener" target="_blank">zatca.gov.sa</a>.</li>
  <li><strong>الإمارات:</strong> الهيئة الاتحادية للضرائب <a href="https://tax.gov.ae/en/legislation/vat.aspx" rel="nofollow noopener" target="_blank">tax.gov.ae</a>.</li>
  <li><strong>البحرين:</strong> الجهاز الوطني للإيرادات <a href="https://www.nbr.gov.bh/vat_faqs" rel="nofollow noopener" target="_blank">nbr.gov.bh</a>.</li>
  <li><strong>عُمان:</strong> جهاز الضرائب <a href="https://tms.taxoman.gov.om/portal/vat-faqs" rel="nofollow noopener" target="_blank">taxoman.gov.om</a>.</li>
  <li><strong>قطر:</strong> مصرف قطر المركزي <a href="https://www.qcb.gov.qa/en/Pages/MonetaryPolicyTools.aspx" rel="nofollow noopener" target="_blank">qcb.gov.qa</a>.</li>
  <li><strong>الكويت:</strong> بنك الكويت المركزي <a href="https://www.cbk.gov.kw/en/monetary-policy/exchange-rate-policy" rel="nofollow noopener" target="_blank">cbk.gov.kw</a>.</li>
  <li><strong>الأردن:</strong> البنك المركزي الأردني <a href="https://www.cbj.gov.jo/EN/Pages/Overview_of_the_Central_Bank_of_Jordan" rel="nofollow noopener" target="_blank">cbj.gov.jo</a>.</li>
  <li><strong>العراق:</strong> البنك المركزي العراقي <a href="https://cbi.iq/page/26" rel="nofollow noopener" target="_blank">cbi.iq</a>.</li>
  <li><strong>المغرب:</strong> المديرية العامة للضرائب، النص المنظم للضريبة الداخلية على الاستهلاك <a href="https://www.mcinet.gov.ma/sites/default/files/Dahir%20portant%20%20loi%20%20n1-77-340%20relative%20%C3%A0%20la%20taxe%20int%C3%A9rieure%20de%20consommation.pdf" rel="nofollow noopener" target="_blank">mcinet.gov.ma</a>.</li>
  <li><strong>الجزائر:</strong> وزارة التجارة، نصوص استيراد وبيع المعادن الثمينة <a href="https://commerce.gov.dz/telecharger/reglementation/887/article" rel="nofollow noopener" target="_blank">commerce.gov.dz</a>.</li>
  <li><strong>السودان:</strong> بنك السودان المركزي، سياسات شراء وتصدير الذهب الحر <a href="https://cbos.gov.sd" rel="nofollow noopener" target="_blank">cbos.gov.sd</a>.</li>
</ul>

<h2>الأخبار</h2>
<p>صفحة الأخبار تجمع عناوين من نشرات إخبارية عامة، وكل خبر يحمل اسم الناشر ورابط المادة الأصلية وتاريخها. الصفحة <code>noindex</code> لأنها ليست محتوى أصليًا لنا، ولا تُدرج في خريطة الموقع. الأخبار لا تُستخدم لتوليد أي رقم سعر.</p>

<h2>ما لا نفعله</h2>
<ul>
  <li>لا نعرض سعرًا بلا مصدر مسمّى.</li>
  <li>لا نستخدم رقمًا من مزود مجهول أو من تعليق أو من منشور اجتماعي.</li>
  <li>لا نقدّم توصية بشراء أو بيع، ولا نتنبأ بالسعر.</li>
  <li>لا نغيّر رقمًا يدويًا لتجميل صفحة؛ التصحيح يكون من المصدر ثم إعادة بناء الصفحة.</li>
</ul>


<h2>لماذا يختلف رقمنا عن سعر المحل</h2>
<p>سعر الجرام على الصفحة هو قيمة المعدن نفسه. المحل يضيف عليها مصنعية الصياغة وضريبة القيمة المضافة وهامش التاجر، ثم يقرّب الرقم. لذلك سعر عيار 21 في محل صاغة أعلى من سعر المعدن في الصفحة، والفرق بينهما ليس خطأ في الحساب بل بند إضافي في فاتورة المحل. الصفحة تعرض تقديرًا لسعر الصاغة في بطاقة العيار وتحته سعر المعدن الخام، حتى يرى القارئ البندين منفصلين.</p>
<p>ونفس المنطق في اتجاه البيع: التاجر يشتري منك أقل من سعر المعدن لأن المصنعية لا تُسترد كاملة عند إعادة البيع. الرقم المسمّى «البيع للتاجر» هو تقدير لسعر الشراء بعد خصم فرق التاجر، وليس عرضًا ملزمًا من أحد.</p>

<h2>وقت التحديث وفروق التوقيت</h2>
<p>الأسعار تُبنى كل ثلاث ساعات بتوقيت القاهرة، والوقت المعروض على الصفحة هو وقت مصدر السعر ووقت آخر جلب، وليس وقت فتحك للصفحة. سوق المعادن العالمي مغلق في عطلة نهاية الأسبوع، فالسعر الذي تراه يوم السبت هو آخر إغلاق يوم الجمعة، ويظل صحيحًا كآخر سعر معلن حتى يفتح السوق. أسعار الصرف المحلية قد تتحرك في هذه الأثناء، فالسعر المحلي قد يتغير قليلًا بينما سعر الأونصة ثابت.</p>
<p>إذا تعذّر الوصول إلى مزود السعر، لا نخمّن: الصفحة تحتفظ بآخر رقم موثّق وتذكر أن التحديث متأخر. وإذا تجاوز التأخر يومين في بلد يعتمد على سوق موازٍ، نستخدم السعر الرسمي ونكتب ذلك صريحًا في الصفحة.</p>

<h2>الإبلاغ عن خطأ</h2>
<p>لو لقيت رقمًا لا يطابق مصدره، ابعت لينك الصفحة والتاريخ والرقم المتوقع على <a href="mailto:info@ayargo.com">info@ayargo.com</a>. نراجع البلاغ من المصدر ونصحح، ونذكر التصحيح في سجل التعديلات.</p>
<p class="updated">آخر مراجعة لهذه الصفحة: ${UPDATED.ar}.</p>`,
    },
    en: {
      title: 'Sources and methodology | Ayar',
      desc: 'Where Ayar gets gold, silver and platinum prices and exchange rates, how the gram price is calculated, how often it updates, and the official tax sources used for 12 countries.',
      h1: 'Sources and methodology',
      body: `
<p>Every number on Ayar traces back to a named source. This page explains where each price comes from, how often it updates, how the global ounce price becomes a gram price in local currency, and where we estimate instead of quoting.</p>

<h2>How a number reaches the page</h2>
<ol>
  <li>We fetch the ounce price from the international metals market.</li>
  <li>We divide by 31.1035 to get the 24-karat gram price.</li>
  <li>We multiply by the karat purity: 24 = 0.999, 22 = 0.916, 21 = 0.875, 18 = 0.750.</li>
  <li>We multiply by the USD rate for the local currency.</li>
  <li>We write the result into the page with both the source time and the fetch time, and rebuild every three hours.</li>
</ol>
<p>Pages are pre-rendered HTML, so the price is visible before JavaScript runs and is then refreshed in the browser if the market moved after the last build.</p>

<h2>Metals prices</h2>
<ul>
  <li><strong>Gold, silver and platinum:</strong> market data from Yahoo Finance (COMEX gold, silver and platinum contracts), with Stooq for the daily close series behind the charts, and CoinGecko as a fallback when the first two fail.</li>
  <li><strong>The ounce price:</strong> the figure shown is the dollar ounce price at fetch time, next to the source time as the provider reports it.</li>
</ul>

<h2>Exchange rates</h2>
<ul>
  <li><strong>Base:</strong> open.er-api.com with USD as the base, exchangerate-api as a fallback.</li>
  <li><strong>Parallel rates:</strong> for countries no global provider covers (Sudan, Algeria, Iraq) we take the parallel-market rate from the local source named on that country's page and show it beside the official central-bank rate, never instead of it.</li>
  <li><strong>Staleness rule:</strong> if a parallel rate has not updated for 48 hours we do not present it as today's. The page says the update failed and falls back to the official rate, so a reader never takes an old figure for a live one.</li>
</ul>

<h2>Official sources for taxes and fees</h2>
<ul>
  <li><strong>Egypt:</strong> Central Bank of Egypt <a href="https://www.cbe.org.eg" rel="nofollow noopener" target="_blank">cbe.org.eg</a> and the Egyptian Tax Authority <a href="https://www.eta.gov.eg" rel="nofollow noopener" target="_blank">eta.gov.eg</a>.</li>
  <li><strong>Saudi Arabia:</strong> ZATCA guideline for the investment metals sector under VAT <a href="https://zatca.gov.sa/en/HelpCenter/guidelines/Documents/Guideline-For-the-Investment-Metals-Sector-under-VAT-Provisions.pdf" rel="nofollow noopener" target="_blank">zatca.gov.sa</a>.</li>
  <li><strong>UAE:</strong> Federal Tax Authority <a href="https://tax.gov.ae/en/legislation/vat.aspx" rel="nofollow noopener" target="_blank">tax.gov.ae</a>.</li>
  <li><strong>Bahrain:</strong> National Bureau for Revenue <a href="https://www.nbr.gov.bh/vat_faqs" rel="nofollow noopener" target="_blank">nbr.gov.bh</a>.</li>
  <li><strong>Oman:</strong> Tax Authority <a href="https://tms.taxoman.gov.om/portal/vat-faqs" rel="nofollow noopener" target="_blank">taxoman.gov.om</a>.</li>
  <li><strong>Qatar:</strong> Qatar Central Bank <a href="https://www.qcb.gov.qa/en/Pages/MonetaryPolicyTools.aspx" rel="nofollow noopener" target="_blank">qcb.gov.qa</a>.</li>
  <li><strong>Kuwait:</strong> Central Bank of Kuwait <a href="https://www.cbk.gov.kw/en/monetary-policy/exchange-rate-policy" rel="nofollow noopener" target="_blank">cbk.gov.kw</a>.</li>
  <li><strong>Jordan:</strong> Central Bank of Jordan <a href="https://www.cbj.gov.jo/EN/Pages/Overview_of_the_Central_Bank_of_Jordan" rel="nofollow noopener" target="_blank">cbj.gov.jo</a>.</li>
  <li><strong>Iraq:</strong> Central Bank of Iraq <a href="https://cbi.iq/page/26" rel="nofollow noopener" target="_blank">cbi.iq</a>.</li>
  <li><strong>Morocco:</strong> the consumption-tax text as published by the government <a href="https://www.mcinet.gov.ma/sites/default/files/Dahir%20portant%20%20loi%20%20n1-77-340%20relative%20%C3%A0%20la%20taxe%20int%C3%A9rieure%20de%20consommation.pdf" rel="nofollow noopener" target="_blank">mcinet.gov.ma</a>.</li>
  <li><strong>Algeria:</strong> Ministry of Trade rules on importing and selling precious metals <a href="https://commerce.gov.dz/telecharger/reglementation/887/article" rel="nofollow noopener" target="_blank">commerce.gov.dz</a>.</li>
  <li><strong>Sudan:</strong> Central Bank of Sudan policy on buying and exporting free gold <a href="https://cbos.gov.sd" rel="nofollow noopener" target="_blank">cbos.gov.sd</a>.</li>
</ul>

<h2>News</h2>
<p>The news page collects headlines from public news feeds. Every item carries the publisher, the link to the original article and its date. The page is <code>noindex</code> because it is not our own reporting, and it stays out of the sitemap. News is never used to produce a price.</p>

<h2>What we do not do</h2>
<ul>
  <li>We do not show a price without a named source.</li>
  <li>We do not use a figure from an unnamed provider, a comment or a social post.</li>
  <li>We do not give buy or sell recommendations, and we do not forecast prices.</li>
  <li>We do not edit a number by hand to make a page look better; a fix starts at the source and the page is rebuilt.</li>
</ul>


<h2>Why our figure differs from a shop's price</h2>
<p>The gram price on the page is the value of the metal itself. A shop adds the making charge for the piece, VAT where it applies, and the dealer's margin, then rounds the number. That is why 21-karat jewellery in a shop costs more than the metal price on this page, and the gap is not a calculation error but an extra line on the shop's invoice. The karat card shows the estimated shop price first and the raw metal price underneath, so both parts are visible separately.</p>
<p>The same holds in the other direction: a dealer buys from you below the metal price, because the making charge is not recovered in full on resale. The figure labelled as the dealer's buying price is an estimate after that spread, not a binding quote from anyone.</p>

<h2>Update timing and time zones</h2>
<p>Prices are rebuilt every three hours on Cairo time. The time on the page is the source's own timestamp and the last fetch time, not the moment you opened it. The international metals market is closed at the weekend, so the figure you see on a Saturday is Friday's last close and remains the last published price until the market reopens. Local exchange rates can still move in the meantime, so a local price may shift slightly while the ounce price stays put.</p>
<p>When a provider cannot be reached we do not guess: the page keeps the last documented figure and says the update is late. If a country that relies on a parallel market goes two days without an update, we fall back to the official rate and say so on the page.</p>

<h2>The archive and the historical record</h2>
<p>Each country keeps an archive of the prices it published, one page per country listing the recorded days. The archive is not rebuilt: a figure that was published on a date stays as it was, even if a provider later revises its own data, because rewriting history would make the series useless for anyone comparing weeks. When a correction does reach the archive, the page says what changed and when.</p>

<h2>Reporting an error</h2>
<p>If a number does not match its source, email the page link, the date and the figure you expected to <a href="mailto:info@ayargo.com">info@ayargo.com</a>. We check the source, fix it, and record the correction.</p>
<p class="updated">This page was last reviewed on ${UPDATED.en}.</p>`,
    },
  },
  'editorial.html': {
    ar: {
      title: 'السياسة التحريرية | عيار',
      desc: 'كيف يُكتب محتوى عيار ويُراجع: من يكتب، وكيف تُتحقق الأرقام، وسياسة التصحيح، والفصل بين الإعلان والمحتوى، وما لا نقدمه من توصيات.',
      h1: 'السياسة التحريرية',
      body: `
<p>عيار موقع لأسعار المعادن في 12 دولة عربية. هذه الصفحة توضح كيف نكتب، وكيف نتحقق، وماذا نفعل عندما نخطئ، ومن المسؤول عن المحتوى.</p>

<h2>من يكتب المحتوى</h2>
<p>يكتب المحتوى فريق عيار: محرر مسؤول عن النص العربي، ومراجعة للنسختين الإنجليزية والفرنسية. كل صفحة تخرج باسم الموقع لا باسم مجهول، والمسؤول عن المحتوى هو فريق التحرير، ويمكن الوصول إليه على <a href="mailto:info@ayargo.com">info@ayargo.com</a>.</p>

<h2>كيف نتحقق من الأرقام</h2>
<ul>
  <li>الأرقام تُحسب آليًا من مصدر مسمّى في صفحة <a href="/sources.html">المصادر والمنهجية</a>، ولا تُكتب يدويًا.</li>
  <li>كل صفحة تعرض وقت المصدر ووقت آخر تحديث، حتى يعرف القارئ عمر الرقم الذي يقرأه.</li>
  <li>نراجع أسبوعيًا عينة من صفحات الدول: هل الرقم يطابق المصدر؟ هل السعر الرسمي والموازي في مكانهما؟ هل نص الضريبة ما زال مطابقًا للنص الرسمي؟</li>
  <li>أي تعديل في نص قانوني أو ضريبي يُراجع من المصدر الرسمي قبل نشره، ونذكر تاريخ التغيير.</li>
</ul>

<h2>التصحيح</h2>
<p>لو ظهر خطأ في رقم أو معلومة، نصححه من المصدر خلال 24 ساعة من التأكد، ونعيد بناء الصفحة، ونحدّث تاريخ آخر مراجعة. لا نحذف الرقم القديم من السجل التاريخي؛ السجل يحفظ ما نُشر فعلًا في يومه.</p>

<h2>الإعلانات</h2>
<p>الموقع يعرض إعلانات عبر Google AdSense. الإعلانات منفصلة عن المحتوى ومعلّمة كإعلانات، ولا تؤثر على الأرقام ولا على ترتيب الصفحات ولا على ما نكتبه. لا نقبل محتوى مدفوعًا يظهر كأنه خبر أو تحليل من فريقنا.</p>

<h2>ما لا نقدمه</h2>
<ul>
  <li>لا نقدم توصية بشراء أو بيع ذهب أو فضة أو بلاتين.</li>
  <li>لا نتنبأ بأسعار المستقبل، ولا ننشر «أهدافًا سعرية».</li>
  <li>لا نبيع ذهبًا ولا نتوسط في بيع، ولا نأخذ عمولة من محل أو تاجر مقابل رقم.</li>
</ul>

<h2>المحتوى الأصلي والأخبار</h2>
<p>الأدلة والحاسبات وشرح العيارات والضرائب مكتوبة لموقع عيار. صفحات الأخبار تعرض عناوين من نشرات عامة مع رابط الناشر الأصلي، ولا ننسبها لأنفسنا، وتبقى خارج خريطة الموقع.</p>

<h2>اللغات</h2>
<p>العربية هي لغة الموقع الأساسية. صفحات الأسعار والدول والأدلة الرئيسية لها نسخة إنجليزية وفرنسية. عند اختلاف النسخ، النسخة العربية هي المرجع في الأرقام.</p>


<h2>كيف نختار ما نكتبه</h2>
<p>نكتب عن السؤال الذي يتردد فعلًا: كيف يُحسب العيار، ولماذا يختلف سعر مدينة عن أخرى، وماذا تعني الدمغة، وكيف تُقرأ فاتورة سبيكة. الأدلة تُكتب من المصدر الرسمي أو من حساب قابل للتحقق، وتُحدَّث عندما يتغير النص الذي بُنيت عليه. الدليل الذي لا يضيف شيئًا فوق ما تقوله صفحة السعر لا يُنشر.</p>
<p>نفرّق بين ثلاثة أنواع من المحتوى: أرقام محسوبة آليًا من مصدر مسمّى، وشرح تحريري مكتوب لنا، وعناوين أخبار من ناشرين آخرين بروابطها. كل نوع معلّم في مكانه، ولا يُخلط أحدها بالآخر.</p>

<h2>المراجعة الدورية</h2>
<p>كل صفحة تحمل تاريخ آخر مراجعة. صفحات الدول تُراجع أسبوعيًا لأن أرقامها تتغير، والأدلة تُراجع كل ثلاثة أشهر ولحظة تغيّر أي نص ضريبي أو رسمي يخصها. الصفحات القانونية تُراجع عند تغيّر طريقة عمل الموقع، مثل إضافة أداة أو خدمة خارجية جديدة.</p>

<h2>الاستقلال</h2>
<p>لا أحد يدفع لنا مقابل نشر رقم أو حجبه. دخل الموقع من الإعلانات فقط، ولا يرى أي معلن أو تاجر أو بورصة صفحة قبل نشرها، ولا يطلب تعديلها. ولو نشرنا مادة مدفوعة يومًا ستكون معلّمة في أعلى الصفحة، ولن تظهر كصفحة سعر أو كخبر.</p>

<h2>التواصل</h2>
<p>لأي استفسار أو تصحيح أو ملاحظة: <a href="mailto:info@ayargo.com">info@ayargo.com</a>. صفحة <a href="/about.html">من نحن</a> تشرح ما يفعله الموقع وما لا يفعله.</p>
<p class="updated">آخر مراجعة لهذه الصفحة: ${UPDATED.ar}.</p>`,
    },
    en: {
      title: 'Editorial policy | Ayar',
      desc: 'How Ayar content is written and checked: who writes it, how numbers are verified, the correction policy, how advertising is kept apart from content, and what we do not advise.',
      h1: 'Editorial policy',
      body: `
<p>Ayar publishes metal prices for 12 Arab countries. This page explains how we write, how we check, what we do when we get something wrong, and who is accountable for the content.</p>

<h2>Who writes it</h2>
<p>The Ayar team writes the content: an editor for the Arabic text, with review for the English and French versions. Pages are published under the site's name, not an anonymous byline. The editorial team is accountable and reachable at <a href="mailto:info@ayargo.com">info@ayargo.com</a>.</p>

<h2>How numbers are verified</h2>
<ul>
  <li>Figures are calculated automatically from the sources named on the <a href="/sources.html">sources and methodology</a> page. They are not typed in by hand.</li>
  <li>Every page shows the source time and the last update time, so a reader always knows how old the number is.</li>
  <li>Each week we check a sample of country pages: does the figure match its source, are the official and parallel rates in the right place, is the tax text still the current official one?</li>
  <li>Any change to a law or tax rule is checked against the official text before it is published, with the date of the change.</li>
</ul>

<h2>Corrections</h2>
<p>If a number or a fact is wrong, we fix it from the source within 24 hours of confirming it, rebuild the page and update the review date. We do not rewrite the historical record: the archive keeps what was actually published on that day.</p>

<h2>Advertising</h2>
<p>The site shows ads through Google AdSense. Ads are separate from content and labelled as ads. They do not affect the numbers, the order of pages or what we write. We do not accept paid content presented as news or as our own analysis.</p>

<h2>What we do not do</h2>
<ul>
  <li>We do not advise buying or selling gold, silver or platinum.</li>
  <li>We do not forecast prices or publish price targets.</li>
  <li>We do not sell metal, broker sales, or take a dealer's commission for a figure.</li>
</ul>

<h2>Original content and news</h2>
<p>The guides, calculators and the explanations of karats and taxes are written for Ayar. News pages show headlines from public feeds with a link to the original publisher; we do not claim them as our own, and they stay out of the sitemap.</p>

<h2>Languages</h2>
<p>Arabic is the site's primary language. Price pages, country pages and the main guides also have English and French versions. Where versions disagree, the Arabic version is the reference for numbers.</p>


<h2>How we choose what to write</h2>
<p>We write about the question people actually ask: how a karat is calculated, why one city's price differs from another, what a hallmark means, how to read a bullion invoice. Guides are built from the official source or from a checkable calculation, and they are updated when the text they rest on changes. A guide that adds nothing beyond what the price page already says does not get published.</p>
<p>We keep three kinds of content apart: figures calculated automatically from a named source, editorial explanation written for this site, and news headlines from other publishers with their links. Each kind is labelled where it appears, and none is passed off as another.</p>

<h2>Periodic review</h2>
<p>Every page carries the date it was last reviewed. Country pages are reviewed weekly because their numbers move, guides every three months and whenever a tax or official text they rely on changes, and the legal pages whenever the way the site works changes, such as adding a tool or an outside service.</p>

<h2>Independence</h2>
<p>Nobody pays us to publish a figure or to leave one out. The site earns from advertising only, and no advertiser, dealer or exchange sees a page before it is published or can ask for a change. If we ever publish sponsored material, it will be labelled as such at the top of the page, and it will not appear as a price page or as news.</p>

<h2>Contact</h2>
<p>Questions, corrections and feedback: <a href="mailto:info@ayargo.com">info@ayargo.com</a>. The <a href="/about.html">about page</a> explains what the site does and does not do.</p>
<p class="updated">This page was last reviewed on ${UPDATED.en}.</p>`,
    },
  },
};

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

let built = 0;
for (const [file, langs] of Object.entries(PAGES)) {
  for (const [L, p] of Object.entries(langs)) {
    const target = L === 'ar' ? path.join(root, file) : path.join(root, L, file);
    const skeleton = L === 'ar' ? path.join(root, 'privacy.html') : path.join(root, L, 'privacy.html');
    if (!fs.existsSync(skeleton)) { console.log('missing skeleton', skeleton); continue; }
    let html = fs.readFileSync(skeleton, 'utf8');
    const url = `https://ayargo.com/${L === 'ar' ? '' : L + '/'}${file}`;
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`);
    html = html.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(p.desc)}">`);
    html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
    html = html.replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(p.title)}">`);
    // swap the article body, keep the ad slot that sits right before the footer
    const artRe = /(<article>)([\s\S]*?)(<\/article>)/;
    if (!artRe.test(html)) { console.log('no article block in', skeleton); continue; }
    html = html.replace(artRe, (_, a, __, c) => `${a}\n      <h1>${esc(p.h1)}</h1>${p.body}\n    ${c}`);
    fs.writeFileSync(target, html);
    built++;
  }
}
console.log(`built ${built} pages`);
