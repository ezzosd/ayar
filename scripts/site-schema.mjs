// The site's own entity data (Organization + WebSite), emitted on every page by
// scripts/inject-site-schema.mjs so the name, logo and profiles never drift between pages.

export const SITE = 'https://ayargo.com';
export const ORG_ID = SITE + '/#org';
export const WEBSITE_ID = SITE + '/#website';

export const MARK_START = '<!-- ay-site-schema:start -->';
export const MARK_END = '<!-- ay-site-schema:end -->';
export const FEED_LINK =
  '<link rel="alternate" type="application/rss+xml" title="عيار" href="' + SITE + '/feed.xml">';

export const siteGraph = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'عيار',
      alternateName: 'ayargo',
      url: SITE + '/',
      logo: { '@type': 'ImageObject', url: SITE + '/assets/ayar-icon.svg', width: 32, height: 32 },
      description:
        'عيار موقع عربي لأسعار الذهب والفضة والبلاتين والسبائك في 12 دولة عربية، بالعملة المحلية، مع أخبار وتنبيهات أسعار وحاسبات الذهب والزكاة.',
      email: 'info@ayargo.com',
      contactPoint: [
        {
          '@type': 'ContactPoint',
          telephone: '+201125638514',
          contactType: 'customer support',
          areaServed: ['EG', 'AE', 'SA', 'QA', 'KW', 'OM', 'BH', 'JO', 'IQ', 'MA', 'DZ', 'SD'],
          availableLanguage: ['ar', 'en', 'fr'],
        },
      ],
      sameAs: [
        'https://t.me/AyarPricesBot',
        'https://whatsapp.com/channel/0029VbEPGkO89innLmCYiY1H',
        'https://www.facebook.com/ayargo.1',
      ],
    },
    {
      '@type': 'WebSite',
      '@id': WEBSITE_ID,
      name: 'عيار',
      alternateName: 'ayargo',
      url: SITE + '/',
      publisher: { '@id': ORG_ID },
      inLanguage: ['ar', 'en', 'fr'],
    },
  ],
};

export function siteSchemaBlock() {
  return (
    MARK_START +
    '<script type="application/ld+json">' +
    JSON.stringify(siteGraph).replace(/</g, '\\u003c') +
    '</script>' +
    MARK_END
  );
}
