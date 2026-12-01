// Newspaper feeds to ingest. Add or remove feeds here; `type` is a hint the enricher may override.
export const SOURCES = {
  TH: {
    name: 'The Hindu',
    home: 'https://www.thehindu.com/',
    feeds: [
      { url: 'https://www.thehindu.com/news/national/feeder/default.rss', type: 'news' },
      { url: 'https://www.thehindu.com/news/international/feeder/default.rss', type: 'news' },
      { url: 'https://www.thehindu.com/business/Economy/feeder/default.rss', type: 'news' },
      { url: 'https://www.thehindu.com/sci-tech/science/feeder/default.rss', type: 'news' },
      { url: 'https://www.thehindu.com/sci-tech/energy-and-environment/feeder/default.rss', type: 'news' },
      { url: 'https://www.thehindu.com/opinion/editorial/feeder/default.rss', type: 'editorial' },
      { url: 'https://www.thehindu.com/opinion/lead/feeder/default.rss', type: 'editorial' },
      { url: 'https://www.thehindu.com/opinion/op-ed/feeder/default.rss', type: 'editorial' },
      { url: 'https://www.thehindu.com/news/national/explainer/feeder/default.rss', type: 'explained' },
    ],
    skip: [/\/sport\//, /\/entertainment\//, /\/life-and-style\//, /\/cities\//, /\/children\//],
  },
  IE: {
    name: 'Indian Express',
    home: 'https://indianexpress.com/',
    feeds: [
      { url: 'https://indianexpress.com/section/explained/feed/', type: 'explained' },
      { url: 'https://indianexpress.com/section/opinion/editorials/feed/', type: 'editorial' },
      { url: 'https://indianexpress.com/section/opinion/columns/feed/', type: 'editorial' },
      { url: 'https://indianexpress.com/section/india/feed/', type: 'news' },
      { url: 'https://indianexpress.com/section/business/economy/feed/', type: 'news' },
    ],
    skip: [/\/sports\//, /\/entertainment\//, /\/lifestyle\//, /\/cities\//, /\/trending\//, /\/photos\//, /\/videos\//],
  },
  PIB: {
    name: 'PIB',
    home: 'https://www.pib.gov.in/',
    feeds: [
      { url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', type: 'news' },
    ],
    skip: [/condolence/i, /greets/i, /wishes/i],
  },
};

// How many reports to keep for one edition (ranked by relevance).
export const MAX_PER_EDITION = Number(process.env.MAX_PER_EDITION || 25);
export const DO_NOT_MISS_COUNT = Number(process.env.DO_NOT_MISS_COUNT || 8);
