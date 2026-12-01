// UPSC taxonomy used by the classifier, the GS pages and the syllabus page.
// subject -> { paper, group, topic (gs_topics slug), kw: keywords for the heuristic classifier }

export const GROUPS = {
  GS1: ['Art and Culture', 'History', 'Society', 'Geography'],
  GS2: ['Polity', 'Governance', 'Social Justice', 'IR'],
  GS3: ['Economy', 'Agriculture', 'S&T', 'Envt. & DM', 'Internal Security'],
  GS4: ['Ethics'],
};

export const SUBJECTS = {
  'Indian Heritage and Culture': { paper: 'GS1', group: 'Art and Culture', topic: 'gs1-art-and-culture', kw: ['heritage', 'temple', 'antiquit', 'dance', 'monument', 'unesco', 'museum', 'manuscript', 'archaeolog', 'sculpture', 'festival'] },
  'Freedom Struggle': { paper: 'GS1', group: 'History', topic: 'gs1-freedom-struggle', kw: ['freedom struggle', 'gandhi', 'colonial', 'british raj', 'revolt', 'ulgulan', 'nationalist', 'independence movement'] },
  'Indian Society': { paper: 'GS1', group: 'Society', topic: 'gs1-society', kw: ['caste', 'census', 'urbanisation', 'urbanization', 'women', 'population', 'migration', 'family', 'tribal community'] },
  'Physical Geography': { paper: 'GS1', group: 'Geography', topic: 'gs1-geography', kw: ['earthquake', 'cyclone', 'monsoon', 'glacier', 'volcano', 'river', 'himalaya', 'landslide', 'ocean current'] },

  'Indian Constitution': { paper: 'GS2', group: 'Polity', topic: 'gs2-constitution-and-rights', kw: ['article 21', 'article 14', 'fundamental right', 'constitution', 'supreme court', 'high court', 'bench', 'judgment', 'undertrial', 'bail'] },
  'Federal Structure': { paper: 'GS2', group: 'Polity', topic: 'gs2-federalism', kw: ['centre-state', 'governor', 'federal', 'assembly resolution', 'state government', 'gst council', 'finance commission'] },
  'Representation of People Act': { paper: 'GS2', group: 'Polity', topic: 'gs2-elections', kw: ['election commission', 'delimitation', 'electoral', 'voter', 'bypoll', 'lok sabha seats', 'evm'] },
  'Parliament and State Legislatures': { paper: 'GS2', group: 'Polity', topic: 'gs2-parliament', kw: ['parliament', 'lok sabha', 'rajya sabha', 'bill', 'speaker', 'winter session', 'standing committee'] },
  'Statutory and Regulatory Bodies': { paper: 'GS2', group: 'Polity', topic: 'gs2-statutory-bodies', kw: ['authority', 'tribunal', 'regulator', 'sebi', 'fssai', 'trai', 'nhrc', 'commission', 'adjudicating', 'pmla', 'cci'] },
  'Government Policies and Schemes': { paper: 'GS2', group: 'Governance', topic: 'gs2-policies', kw: ['scheme', 'yojana', 'mission', 'policy', 'launched', 'ministry', 'leave', 'welfare'] },
  'Health and Education': { paper: 'GS2', group: 'Social Justice', topic: 'gs2-health-education', kw: ['health', 'nutrition', 'vaccine', 'disease', 'hospital', 'school', 'education', 'university', 'anaemia', 'deficien', 'who'] },
  'Vulnerable Sections': { paper: 'GS2', group: 'Social Justice', topic: 'gs2-vulnerable-sections', kw: ['disabilit', 'scheduled caste', 'scheduled tribe', 'minorit', 'children', 'elderly', 'transgender', 'manual scaveng'] },
  'India and Neighbourhood': { paper: 'GS2', group: 'IR', topic: 'gs2-neighbourhood', kw: ['nepal', 'bangladesh', 'sri lanka', 'pakistan', 'bhutan', 'maldives', 'myanmar', 'afghanistan', 'china border'] },
  'Bilateral and Global Groupings': { paper: 'GS2', group: 'IR', topic: 'gs2-groupings', kw: ['bilateral', 'summit', 'brics', 'quad', 'g20', 'sco', 'asean', 'conclave', 'tariff', 'us ', 'russia', 'eu '] },
  'International Institutions': { paper: 'GS2', group: 'IR', topic: 'gs2-institutions', kw: ['united nations', 'icj', 'imf', 'world bank', 'wto', 'unsc', 'unga', 'who '] },

  'Indian Economy': { paper: 'GS3', group: 'Economy', topic: 'gs3-economy', kw: ['gdp', 'inflation', 'fdi', 'rbi', 'repo', 'exports', 'imports', 'trade deficit', 'growth', 'rupee', 'investment'] },
  'Government Budgeting': { paper: 'GS3', group: 'Economy', topic: 'gs3-budgeting', kw: ['fiscal', 'budget', 'deficit', 'cash transfer', 'subsid', 'tax', 'revenue', 'expenditure'] },
  'Infrastructure': { paper: 'GS3', group: 'Economy', topic: 'gs3-infrastructure', kw: ['dam', 'port', 'shipping', 'hydrogen', 'renewable energy', 'electricity', 'power grid', 'electrolys', 'railway', 'highway', 'airport', 'power plant', 'hydro', 'logistics'] },
  'Agriculture and Cropping': { paper: 'GS3', group: 'Agriculture', topic: 'gs3-agriculture', kw: ['agricultur', 'farmer', 'crop', 'kharif', 'rabi', 'msp', 'fertili', 'irrigation', 'foodgrain'] },
  'Science and Technology': { paper: 'GS3', group: 'S&T', topic: 'gs3-science', kw: ['scientist', 'research', 'study', 'solar', 'particle', 'quantum', 'genome', 'telescope'] },
  'IT and Computers': { paper: 'GS3', group: 'S&T', topic: 'gs3-it-ai', kw: ['artificial intelligence', ' ai ', 'foundation model', 'semiconductor', 'digital', 'cyber', 'data centre', 'llm'] },
  'Space Technology': { paper: 'GS3', group: 'S&T', topic: 'gs3-space', kw: ['isro', 'satellite', 'launch vehicle', 'gaganyaan', 'orbit', 'rocket', 'space'] },
  'Biodiversity': { paper: 'GS3', group: 'Envt. & DM', topic: 'gs3-biodiversity', kw: ['species', 'wildlife', 'tiger', 'coral', 'mangrove', 'turtle', 'coastal regulation', 'wetland', 'reef', 'biodiversity', 'butterfly', 'forest', 'sanctuary', 'national park', 'endangered'] },
  'Climate Change': { paper: 'GS3', group: 'Envt. & DM', topic: 'gs3-climate', kw: ['climate', 'cop', 'emission', 'carbon', 'net zero', 'heatwave', 'unfccc'] },
  'Pollution and EIA': { paper: 'GS3', group: 'Envt. & DM', topic: 'gs3-pollution', kw: ['pollution', 'air quality', 'aqi', 'ncap', 'effluent', 'plastic', 'environment impact'] },
  'Disaster Management': { paper: 'GS3', group: 'Envt. & DM', topic: 'gs3-disaster', kw: ['disaster', 'flood', 'ndma', 'relief', 'drought'] },
  'Internal Security': { paper: 'GS3', group: 'Internal Security', topic: 'gs3-internal-security', kw: ['naxal', 'lwe', 'terror', 'insurgen', 'militan', 'nia', 'security forces'] },
  'Border Security': { paper: 'GS3', group: 'Internal Security', topic: 'gs3-border', kw: ['border', 'bsf', 'lac', 'loc', 'infiltration', 'border roads'] },
  'Money Laundering': { paper: 'GS3', group: 'Internal Security', topic: 'gs3-money-laundering', kw: ['money laundering', 'enforcement directorate', 'hawala', 'proceeds of crime'] },
  'Ethics and Integrity': { paper: 'GS4', group: 'Ethics', topic: 'gs4-ethics', kw: ['ethic', 'integrity', 'probity', 'conscience', 'corruption'] },
};

export const GS_TOPICS = Object.entries(SUBJECTS).reduce((acc, [subject, s]) => {
  if (!acc.find((t) => t.slug === s.topic)) acc.push({ slug: s.topic, paper: s.paper, theme: s.group, name: subject });
  return acc;
}, []);

// Condensed Mains syllabus: each point is cut at its commas into tags.
export const SYLLABUS = {
  GS1: {
    title: 'Indian Heritage and Culture, History and Geography of the World and Society',
    points: [
      'Indian Culture – Art Forms, Literature and Architecture from ancient to modern times',
      'Modern Indian History, Historical Personalities, Modern History Issues',
      'Freedom Struggle',
      'Post-independence Consolidation',
      'Industrial Revolution, World Wars, Redrawal of Boundaries, Colonization, Decolonization',
      'Indian Society, Diversity of India',
      'Role of Women, Population, Poverty, Urbanization',
      'Globalization',
      'Social Empowerment, Communalism, Regionalism & Secularism',
      'Physical Geography',
      'Natural Resources, Location of Industries',
      'Earthquakes, Tsunami, Volcanic activity, Cyclones',
    ],
  },
  GS2: {
    title: 'Governance, Constitution, Polity, Social Justice and International relations',
    points: [
      'Indian Constitution, Historical Underpinnings, Amendments, Basic Structure',
      'Federal Structure, Devolution of Powers and Finances',
      'Separation of Powers, Dispute Redressal Mechanisms',
      'Parliament and State Legislatures',
      'Executive and Judiciary, Pressure Groups',
      'Representation of People Act',
      'Constitutional Bodies',
      'Statutory and Regulatory Bodies, Quasi-judicial Bodies',
      'Government Policies and Schemes',
      'Development Processes, NGOs, SHGs',
      'Vulnerable Sections',
      'Health and Education, Human Resources',
      'Poverty and Hunger',
      'Governance, Transparency and Accountability, E-governance',
      'Role of Civil Services',
      'India and Neighbourhood',
      'Bilateral and Global Groupings',
      'Indian Diaspora',
      'International Institutions',
    ],
  },
  GS3: {
    title: 'Technology, Economic Development, Bio-diversity, Environment, Security and Disaster Management',
    points: [
      'Indian Economy, Planning, Mobilization of Resources, Growth',
      'Inclusive Growth',
      'Government Budgeting',
      'Agriculture and Cropping, Irrigation, Food Processing',
      'Land Reforms',
      'Liberalization and Industry',
      'Infrastructure',
      'Investment Models',
      'Science and Technology, IT and Computers, Space Technology, Biotechnology',
      'Intellectual Property Rights',
      'Biodiversity, Climate Change, Pollution and EIA, Environmental Conservation',
      'Disaster Management',
      'Internal Security, Extremism',
      'Cyber Security, Money Laundering',
      'Border Security, Organized Crime',
      'Security Forces',
    ],
  },
  GS4: {
    title: 'Ethics, Integrity and Aptitude',
    points: [
      'Ethics and Human Interface',
      'Attitude, Aptitude',
      'Emotional Intelligence',
      'Moral Thinkers',
      'Public Service Values, Probity in Governance',
      'Ethics and Integrity, Case Studies',
    ],
  },
};

export const slugify = (s) => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function syllabusTags() {
  const out = [];
  for (const [paper, p] of Object.entries(SYLLABUS)) {
    p.points.forEach((pt, i) => {
      const clean = pt.replace(/^[^–]*–\s*/, (m) => m); // keep as is
      for (const raw of clean.split(/,| – /)) {
        const name = raw.trim();
        if (name) out.push({ paper, point: i, name, slug: `${paper.toLowerCase()}-${slugify(name)}` });
      }
    });
  }
  return out;
}

export function classify(text) {
  const t = ' ' + text.toLowerCase() + ' ';
  let best = null, bestScore = 0;
  for (const [subject, s] of Object.entries(SUBJECTS)) {
    let score = 0;
    for (const k of s.kw) {
      const n = t.split(k).length - 1;
      score += n * (k.length > 6 ? 2 : 1);
    }
    if (score > bestScore) { bestScore = score; best = subject; }
  }
  best = best || 'Government Policies and Schemes';
  return { subject: best, ...SUBJECTS[best] };
}

export function tagsFor(subject, text) {
  const t = text.toLowerCase();
  const tags = syllabusTags();
  const picked = tags.filter((tg) => tg.name.toLowerCase() === subject.toLowerCase());
  for (const tg of tags) {
    if (picked.length >= 4) break;
    const w = tg.name.toLowerCase().replace(/&/g, 'and');
    if (w.length > 5 && t.includes(w.split(' ')[0]) && t.includes(w) && !picked.includes(tg)) picked.push(tg);
  }
  return picked.map((p) => p.slug);
}

// Prelims "in the news" categories
export const IN_NEWS_KINDS = {
  place: 'Places',
  species: 'Species and environment',
  scheme: 'Schemes and missions',
  body: 'Institutions',
  report: 'Reports and indices',
  law: 'Constitution and law',
  term: 'Science and tech terms',
};
