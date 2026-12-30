import type { Association, AttributionSource, Entity, ObjectIdentity, Organization } from './types'

export const iridium: Organization = { id: 'iridium', name: 'Iridium', kind: 'company' }
export const spacex: Organization = { id: 'spacex', name: 'SpaceX', kind: 'company' }

const collision = {
  label: 'NASA · Iridium 33 and Cosmos 2251 collision',
  url: 'https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=456',
}
const collisionNote =
  'The two spacecraft collided on 10 February 2009. The fragment name identifies its parent. It assigns no fault.'

interface Fragment<Name extends RegExp | string = RegExp> extends Association {
  name: Name
  code: string
  parentDesignator: string
  readonly fragmentParent: Entity & { readonly kind: 'spacecraft' }
}

const noaa: Organization = { id: 'noaa', name: 'NOAA', kind: 'agency' }
const dmsp = {
  organization: { id: 'dod', name: 'U.S. Department of Defense', kind: 'agency' },
  source: {
    label: 'NOAA · Defense Meteorological Satellite Program',
    url: 'https://www.aev.class.noaa.gov/search/DMSP',
  },
} as const

// NASA's history gives both parent identifiers. The PDF page is offset from
// the printed page number, so each source jumps to the actual event record.
function documentedFragment(
  name: RegExp,
  code: string,
  parentDesignator: string,
  id: string,
  parent: string,
  event: string,
  page: number,
  note: string,
  agency?: { organization: Organization; source: AttributionSource },
): Fragment {
  const sources = [
    {
      label: `NASA · ${parent} debris history`,
      url: `https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=${page}`,
    },
  ]
  if (agency) sources.push(agency.source)
  return {
    name,
    code,
    parentDesignator,
    fragmentParent: { id, name: parent, kind: 'spacecraft' },
    lineage: `${parent} · ${event}`,
    organization: agency?.organization ?? null,
    organizationRole: agency ? 'parent' : null,
    evidence: 'lineage',
    note,
    sources,
  }
}

// Require BOTH the catalog fragment name and its parent launch. Thousands of
// unrelated objects can share a launch designator or the same breakup event.
const fragments: Fragment[] = [
  documentedFragment(
    /^NOAA 16 DEB(?:RIS)?$/,
    'US',
    '2000-055A',
    '26536',
    'NOAA 16',
    '2015 breakup',
    482,
    'NOAA retired this polar weather satellite in 2014. It broke up on 25 November 2015. The agency link describes the original mission.',
    {
      organization: noaa,
      source: {
        label: 'NOAA · NOAA-16 retirement',
        url: 'https://www.noaa.gov/media-release/noaa-retires-noaa-16-polar-satellite',
      },
    },
  ),
  documentedFragment(
    /^NOAA 17 DEB(?:RIS)?$/,
    'US',
    '2002-032A',
    '27453',
    'NOAA 17',
    '2021 breakup',
    488,
    'NOAA retired this polar weather satellite in 2013. It broke up on 10 March 2021. The agency link describes the original mission.',
    {
      organization: noaa,
      source: {
        label: 'NOAA · NOAA-17 retirement',
        url: 'https://www.noaa.gov/noaa-retires-polar-orbiting-satellite',
      },
    },
  ),
  documentedFragment(
    /^COSMOS 1275 DEB(?:RIS)?$/,
    'CIS',
    '1981-053A',
    '12504',
    'Cosmos 1275',
    '1981 breakup',
    222,
    'The name and launch identify the Parus satellite that broke up on 24 July 1981, just 50 days after launch.',
  ),
  documentedFragment(
    /^COSMOS 970 DEB(?:RIS)?$/,
    'CIS',
    '1977-121A',
    '10531',
    'Cosmos 970',
    '1977 breakup',
    180,
    'The fragment name and launch identify Cosmos 970. NASA records its breakup on 21 December 1977, the day it launched.',
  ),
  documentedFragment(
    /^DMSP 5D-2 F13 DEB(?:RIS)?$/,
    'US',
    '1995-015A',
    '23533',
    'DMSP F13',
    '2015 breakup',
    442,
    'USA 109 broke up on 3 February 2015. The agency link describes its original weather mission under the Defense Meteorological Satellite Program.',
    dmsp,
  ),
  documentedFragment(
    /^DMSP 5D-2 F11 DEB(?:RIS)?$/,
    'US',
    '1991-082A',
    '21798',
    'DMSP F11',
    '2004 breakup',
    394,
    'USA 73 broke up on 15 April 2004 after retirement. The agency link describes its original weather mission under the Defense Meteorological Satellite Program.',
    dmsp,
  ),
  documentedFragment(
    /^OPS 4682 DEB(?:RIS)?$/,
    'US',
    '1965-027A',
    '1314',
    'OPS 4682',
    'Multiple debris releases',
    614,
    'NASA records repeated debris releases from the SNAPSHOT spacecraft starting in November 1979. The individual release remains uncertain.',
  ),
  documentedFragment(
    /^NIMBUS 2 DEB(?:RIS)?$/,
    'US',
    '1966-040A',
    '2173',
    'Nimbus 2',
    'Multiple debris releases',
    621,
    'NASA recorded debris from Nimbus 2 starting in November 1997. Multiple release events make the date of a particular fragment uncertain.',
    {
      organization: { id: 'nasa', name: 'NASA', kind: 'agency' },
      source: {
        label: 'NASA · The Nimbus Earth observation program',
        url: 'https://science.nasa.gov/earth/earth-observatory/the-legacy-of-nimbus-84542/',
      },
    },
  ),
  {
    name: /^IRIDIUM 33 DEB(?:RIS)?$/,
    code: 'US',
    parentDesignator: '1997-051C',
    fragmentParent: { id: '24946', name: 'Iridium 33', kind: 'spacecraft' },
    lineage: 'Iridium 33 · 2009 collision with Cosmos 2251',
    organization: iridium,
    organizationRole: 'parent',
    evidence: 'lineage',
    note: collisionNote,
    sources: [collision],
  },
  {
    name: /^(?:COSMOS|KOSMOS) 2251 DEB(?:RIS)?$/,
    code: 'CIS',
    parentDesignator: '1993-036A',
    fragmentParent: { id: '22675', name: 'Cosmos 2251', kind: 'spacecraft' },
    lineage: 'Cosmos 2251 · 2009 collision with Iridium 33',
    organization: null,
    organizationRole: null,
    evidence: 'lineage',
    note: collisionNote,
    sources: [collision],
  },
  {
    name: /^(?:COSMOS|KOSMOS) 1408 DEB(?:RIS)?$/,
    code: 'CIS',
    parentDesignator: '1982-092A',
    fragmentParent: { id: '13552', name: 'Cosmos 1408', kind: 'spacecraft' },
    lineage: 'Cosmos 1408 · 2021 breakup',
    organization: null,
    organizationRole: null,
    evidence: 'lineage',
    note: 'Both the fragment name and launch point to the satellite destroyed in the 15 November 2021 test.',
    sources: [
      {
        label: 'NASA · Cosmos 1408 fragmentation',
        url: 'https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=244',
      },
    ],
  },
  {
    name: /^(?:FENGYUN|FY)[ -]?1C DEB(?:RIS)?$/,
    code: 'PRC',
    parentDesignator: '1999-025A',
    fragmentParent: { id: '25730', name: 'Fengyun 1C', kind: 'spacecraft' },
    lineage: 'Fengyun 1C · 2007 breakup',
    organization: null,
    organizationRole: null,
    evidence: 'lineage',
    note: 'Both the fragment name and launch point to the weather satellite destroyed on 11 January 2007.',
    sources: [
      {
        label: 'NASA · Fengyun 1C fragmentation',
        url: 'https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=472',
      },
      {
        label: 'ESA · Space debris FAQ',
        url: 'https://www.esa.int/articles/space-debris-faq-frequently-asked-questions',
      },
    ],
  },
]

// These launches each have one SATCAT payload. The directory explicitly names
// its debris with the same parent name and owner. Keep the list closed, since
// other launches can have several payloads or similarly named rocket bodies.
function catalogParent(parent: string, id: string, designator: string, code: string): Fragment<string> {
  return {
    name: `${parent.toUpperCase()} DEB`,
    code,
    parentDesignator: designator,
    fragmentParent: { id, name: parent, kind: 'spacecraft' },
    lineage: `${parent} · cataloged debris`,
    organization: null,
    organizationRole: null,
    evidence: 'lineage',
    note: `The fragment name, source code and launch match SATCAT payload ${designator} (NORAD ${id}). These fields leave the cause and date of the debris release open.`,
    sources: [{ label: `CelesTrak · SATCAT payload ${id}`, url: 'https://celestrak.org/satcat/' }],
  }
}

const catalogParents = [
  catalogParent('Yaogan-50 02', '68196', '2026-051A', 'PRC'),
  catalogParent('Cosmos 1823', '17535', '1987-020A', 'CIS'),
  catalogParent('Cosmos 839', '9011', '1976-067A', 'CIS'),
  catalogParent('Cosmos 1375', '13259', '1982-055A', 'CIS'),
  catalogParent('Cosmos 886', '9634', '1976-126A', 'CIS'),
  catalogParent('Meteor 2-17', '18820', '1988-005A', 'CIS'),
  catalogParent('Meteor 2-8', '13113', '1982-025A', 'CIS'),
  catalogParent('Meteor 2-5', '11605', '1979-095A', 'CIS'),
  catalogParent('Cosmos 397', '4964', '1971-015A', 'CIS'),
  catalogParent('Cosmos 249', '3504', '1968-091A', 'CIS'),
  catalogParent('Cosmos 252', '3530', '1968-097A', 'CIS'),
  catalogParent('Meteor 2-11', '15099', '1984-072A', 'CIS'),
  catalogParent('USA 32', '19460', '1988-078A', 'US'),
  catalogParent('Meteor 2-7', '12456', '1981-043A', 'CIS'),
  catalogParent('Cosmos 374', '4594', '1970-089A', 'CIS'),
  catalogParent('Satcom 3', '11635', '1979-101A', 'US'),
  catalogParent('Cosmos 375', '4598', '1970-091A', 'CIS'),
  catalogParent('Resurs O1', '23342', '1994-074A', 'CIS'),
  catalogParent('Cosmos 2421', '29247', '2006-026A', 'CIS'),
  catalogParent('Solwind', '11278', '1979-017A', 'US'),
  catalogParent('Cosmos 844', '9046', '1976-072A', 'CIS'),
  catalogParent('Cosmos 554', '6432', '1973-021A', 'CIS'),
  catalogParent('Cosmos 1813', '17297', '1987-004A', 'CIS'),
  catalogParent('Cosmos 1461', '14064', '1983-044A', 'CIS'),
  catalogParent('USA 193', '29651', '2006-057A', 'US'),
]

const parentIds = new Set([...fragments, ...catalogParents].map((item) => item.fragmentParent.id))
const catalogByLaunch = new Map(catalogParents.map((item) => [item.parentDesignator.slice(0, 8), item]))

interface Vehicle extends Association {
  name: RegExp | string
  code: string
  years?: [number, number]
}

function vehicle(
  name: RegExp | string,
  code: string,
  organization: Organization | null,
  lineage: string,
  note: string,
  ...sources: AttributionSource[]
): Vehicle {
  return {
    name,
    code,
    organization,
    organizationRole: organization ? 'vehicle' : null,
    evidence: 'lineage',
    lineage,
    note,
    sources,
  }
}

const isro: Organization = { id: 'isro', name: 'ISRO', kind: 'agency' }
const ula: Organization = { id: 'ula', name: 'United Launch Alliance', kind: 'company' }
const rocketLab: Organization = { id: 'rocket-lab', name: 'Rocket Lab', kind: 'company' }
const electron = { label: 'Rocket Lab · Electron', url: 'https://rocketlabcorp.com/launch/electron/' }
const eelv = {
  label: 'ULA · Atlas V and Delta IV development',
  url: 'https://www.ulalaunch.com/about/news-detail/2012/06/21/united-launch-alliance-launches-50th-successful-commercially-developed-atlas-v-and-delta-iv-rocket',
}
const transition = {
  label: 'ULA · Start of operations',
  url: 'https://www.ulalaunch.com/about/news-detail/2006/12/01/united-launch-alliance-begins-operations',
}
const deltaHistory = {
  label: 'Boeing · Delta family history',
  url: 'https://www.boeing.com/content/dam/boeing/v2/company/history/pdf/Boeing_Products.pdf#page=183',
}

// The Soviet designations describe families and can span several designs
// and manufacturers. A suffix in parentheses is part of the catalog name.
const slCodes = {
  label: 'NASA History · Launch vehicle designations, table V',
  url: 'https://www.nasa.gov/wp-content/uploads/static/history/SP-4408pt2.pdf#page=418',
}
function sovietFamily(name: RegExp | string, family: string, note: string) {
  return vehicle(name, 'CIS', null, `${family} · rocket stage`, note, slCodes)
}

const calt: Organization = {
  id: 'calt',
  name: 'China Academy of Launch Vehicle Technology',
  kind: 'organization',
}
const sast: Organization = {
  id: 'sast',
  name: 'Shanghai Academy of Spaceflight Technology',
  kind: 'organization',
}
function longMarch(models: string[], developer: Organization, source: AttributionSource) {
  return models.map((model) =>
    vehicle(
      `CZ-${model} R/B`,
      'PRC',
      developer,
      `Long March ${model} · rocket stage`,
      'CZ stands for Chang Zheng, or Long March. This association identifies the design organization for this rocket family.',
      source,
    ),
  )
}

// The launch designator supplies only a year. Never assign a 2006 launch to
// either side of the December transition on the basis of its year alone.
function usLaunchProgram(
  name: RegExp,
  lineage: string,
  developer: Organization,
  source: AttributionSource,
  lastYear = Infinity,
): Vehicle[] {
  const family = vehicle(
    name,
    'US',
    null,
    lineage,
    'The vehicle family is known. The launch year does not establish which company handled this flight.',
    source,
    eelv,
    transition,
  )
  return [
    {
      ...family,
      years: [2002, 2005],
      organization: developer,
      organizationRole: 'vehicle',
      note: `${developer.name} developed this rocket family. Its launch predates the formation of United Launch Alliance.`,
    },
    {
      ...family,
      years: [2007, lastYear],
      organization: ula,
      organizationRole: 'vehicle',
      note: 'This launch followed the transfer of the Atlas and Delta programs to United Launch Alliance in December 2006. The link is to the launch program.',
    },
    family,
  ]
}

const stages: Vehicle[] = [
  sovietFamily(
    'SL-3 R/B',
    'R-7 family',
    'SL-3 covers several R-7 derivatives, including Vostok and Vostok-M. The catalog name alone leaves the exact version open.',
  ),
  sovietFamily(
    /^SL-6 R\/B(?:\([12]\))?$/,
    'Molniya family',
    'The SL-6 designation covers Molniya and Molniya-M launchers. The stage name alone does not distinguish the two.',
  ),
  sovietFamily(
    'SL-8 R/B',
    'Kosmos family',
    'SL-8 is a launch vehicle designation that includes Kosmos-1, Kosmos-3 and Kosmos-3M. Many unrelated spacecraft also carry the Kosmos name.',
  ),
  sovietFamily(
    'SL-12 R/B(2)',
    'Proton family',
    'NASA lists SL-12 as a Proton launch configuration. The catalog name alone cannot establish the exact upper stage version.',
  ),
  vehicle(
    'SL-12 R/B(AUX MOTOR)',
    'CIS',
    null,
    'Proton · auxiliary motor',
    'Proton upper stages used small motors to settle propellant before engine restarts. These motors could separate and remain in orbit.',
    {
      label: 'NASA · Proton auxiliary motors',
      url: 'https://orbitaldebris.jsc.nasa.gov/Quarterly-News/pdfs/ODQNv20i3.pdf#page=1',
    },
  ),
  sovietFamily(
    'SL-14 R/B',
    'Tsiklon-3',
    'SL-14 identifies the Tsiklon-3 launch vehicle. The designation alone gives no information about payload ownership.',
  ),
  sovietFamily(
    'SL-16 R/B',
    'Zenit family',
    'NASA lists SL-16 as a Zenit launch vehicle. The historical catalog code spans more than one modern state.',
  ),
  ...longMarch(['2C', '2F', '3', '3A', '3B', '3C'], calt, {
    label: 'China Great Wall Industry Corporation · CALT vehicle families',
    url: 'https://www.cgwic.com/Partner/index.html',
  }),
  ...longMarch(['2D'], sast, {
    label: 'CNSA · Long March 2D',
    url: 'https://www.cnsa.gov.cn/english/n6465652/n6465653/c6841752/content.html',
  }),
  ...longMarch(['4B'], sast, {
    label: 'CNSA · Long March 4B',
    url: 'https://www.cnsa.gov.cn/english/n6465652/n6465653/c6478753/content.html',
  }),
  ...longMarch(['4C'], sast, {
    label: 'CNSA · Long March 4C',
    url: 'https://www.cnsa.gov.cn/english/n6465652/n6465653/c6649456/content.html',
  }),
  ...longMarch(['6', '6A'], sast, {
    label: 'CASC · Long March 6 and 6A (Chinese)',
    url: 'https://m.spacechina.com/n2014789/n2014809/c1963583/content.html',
  }),
  vehicle(
    /^H-2A R\/B(?:\(2\))?$/,
    'JPN',
    null,
    'H-IIA · rocket stage',
    'Launch services transferred to Mitsubishi Heavy Industries in 2007. JAXA retained launch safety responsibilities. The family name alone cannot distinguish those roles.',
    { label: 'JAXA · H-IIA launch program', url: 'https://global.jaxa.jp/projects/rockets/h2a/' },
  ),
  vehicle(
    /^DELTA 1 R\/B(?:\([12]\))?$/,
    'US',
    null,
    'Delta · early rocket family',
    'The original Delta family evolved over several decades. This catalog name does not resolve the exact configuration or manufacturer.',
    deltaHistory,
  ),
  vehicle(
    /^DELTA 2 R\/B(?:\([12]\))?$/,
    'US',
    null,
    'Delta II · rocket stage',
    'Delta II first flew in 1989. The Delta program passed to United Launch Alliance in 2006, so the family name alone cannot establish the launch provider.',
    deltaHistory,
    transition,
  ),
  vehicle(
    /^ARIANE [123] R\/B$/,
    'FR',
    null,
    'Ariane · early rocket family',
    'Ariane 1, 2 and 3 were related European launchers. Ariane 3 added strap-on boosters to carry heavier payloads.',
    {
      label: 'ESA · Ariane 1, 2 and 3',
      url: 'https://www.esa.int/Enabling_Support/Space_Transportation/Ariane_1_2_32',
    },
  ),
  vehicle(
    /^ARIANE (?:40|42[LP]|44L?P|44L)(?:\+3?)? R\/B$/,
    'FR',
    null,
    'Ariane 4 · rocket stage',
    'Ariane 4 flew in six configurations. The digits and letters in the launcher name describe the number and type of strap-on boosters.',
    {
      label: 'ESA · Ariane 4 configurations',
      url: 'https://www.esa.int/articles/about-us/directorates/space-transportation/ariane-4',
    },
  ),
  vehicle(
    /^ARIANE 5 R\/B$/,
    'FR',
    { id: 'arianespace', name: 'Arianespace', kind: 'company' },
    'Ariane 5 · rocket stage',
    'Arianespace provided launch services for the European Ariane 5 program. A launch provider can carry many different operators’ spacecraft.',
    {
      label: 'Arianespace · Final Ariane 5 flight',
      url: 'https://newsroom.arianespace.com/a-franco-german-success-for-the-final-ariane-5-mission/?lang=eng',
    },
    {
      label: 'ESA · Ariane 5 program',
      url: 'https://www.esa.int/articles/about-us/directorates/space-transportation/launch-vehicles/ariane-5',
    },
  ),
  ...usLaunchProgram(
    /^ATLAS 5 CENTAUR R\/B$/,
    'Atlas V Centaur · upper stage',
    { id: 'lockheed-martin', name: 'Lockheed Martin', kind: 'company' },
    { label: 'ULA · Atlas V and Centaur', url: 'https://www.ulalaunch.com/rockets/atlas-v' },
  ),
  ...usLaunchProgram(
    /^DELTA 4H? R\/B$/,
    'Delta IV · rocket stage',
    { id: 'boeing', name: 'Boeing', kind: 'company' },
    {
      label: 'ULA · Final Delta IV launch',
      url: 'https://blog.ulalaunch.com/blog/marking-the-end-of-an-era-united-launch-alliance-successfully-launches-final-delta-iv-heavy-rocket',
    },
    2024,
  ),
  vehicle(
    /^ELECTRON KICK STAGE R\/B$/,
    'US',
    rocketLab,
    'Electron Kick Stage · orbital delivery stage',
    'Rocket Lab’s Kick Stage places small satellites into their target orbits after separating from Electron’s second stage.',
    electron,
  ),
  vehicle(
    /^ELECTRON R\/B$/,
    'US',
    rocketLab,
    'Electron · rocket stage',
    'Rocket Lab provides the Electron launcher. This entry does not specify a Kick Stage.',
    electron,
  ),
  vehicle(
    /^PSLV R\/B$/,
    'IND',
    isro,
    'PSLV · rocket stage',
    'ISRO’s Polar Satellite Launch Vehicle has four stages. The final stage, PS4, places payloads in their intended orbits.',
    { label: 'ISRO · PSLV', url: 'https://www.isro.gov.in/ISRO_EN/PSLV_CON.html' },
  ),
  vehicle(
    /^GSLV R\/B$/,
    'IND',
    isro,
    'GSLV · rocket stage',
    'The catalog name identifies ISRO’s Geosynchronous Satellite Launch Vehicle family. The stage supplier varies across versions.',
    { label: 'ISRO · GSLV', url: 'https://www.isro.gov.in/GSLV_CON.html' },
  ),
  vehicle(
    /^BREEZE[ -]M R\/B$/,
    'CIS',
    { id: 'khrunichev', name: 'Khrunichev Space Center', kind: 'organization' },
    'Breeze-M · upper stage',
    'Khrunichev built the Breeze-M upper stage. This identifies the stage independently of any spacecraft it delivered.',
    {
      label: 'International Launch Services · Breeze-M history',
      url: 'https://www.ilslaunch.com/ils-and-khrunichev-mark-the-15-year-anniversary-of-successful-flight-of-proton-m-breeze-m/',
    },
  ),
  vehicle(
    /^BREEZE-KM R\/B$/,
    'CIS',
    null,
    'Breeze-KM · upper stage',
    'The Rockot launch system paired the Breeze-KM upper stage with two stages adapted from an SS-19 missile.',
    {
      label: 'ESA · Rockot and Breeze-KM',
      url: 'https://www.esa.int/articles/about-us/directorates/earth-observation-programmes/futureeo/cryosat/cryosat-launch-will-be-blast-from-the-cold-war-past',
    },
  ),
  vehicle(
    /^FALCON HEAVY R\/B$/,
    'US',
    spacex,
    'Falcon Heavy · rocket stage',
    'SpaceX provides Falcon Heavy launch services. This identifies the rocket independently of its payload.',
    {
      label: 'SpaceX · Falcon launch vehicles',
      url: 'https://www.spacex.com/assets/media/falcon-users-guide-2025-05-09.pdf#page=17',
    },
  ),
  {
    name: /^MINOTAUR (?:IV|4) R\/B$/,
    code: 'US',
    organization: { id: 'northrop-grumman', name: 'Northrop Grumman', kind: 'company' },
    organizationRole: 'vehicle',
    evidence: 'lineage',
    lineage: 'Minotaur IV · rocket stage',
    note: 'Northrop Grumman provides Minotaur IV launch services. This association is with the launch vehicle.',
    sources: [
      {
        label: 'Northrop Grumman · Minotaur IV guide',
        url: 'https://www.northropgrumman.com/wp-content/uploads/Minotaur-IV-VI-User-Guide.pdf',
      },
    ],
  },
  {
    name: /^FREGAT(?:-M|-MT|-SB)? R\/B$/,
    code: 'CIS',
    organization: { id: 'lavochkin', name: 'Lavochkin Association', kind: 'company' },
    organizationRole: 'vehicle',
    evidence: 'lineage',
    lineage: 'Fregat · upper stage',
    note: 'Lavochkin developed the Fregat family. This identifies the upper stage independently of its payload.',
    sources: [
      {
        label: 'Arianespace · Soyuz user guide',
        url: 'https://courses.edx.org/asset-v1%3ADelftX%2BAEASM1x%2B1T2023%2Btype%40asset%2Bblock/Soyuz-Users-Manual-March-2012.pdf#page=31',
      },
      {
        label: 'Lavochkin · Fregat upper stages',
        url: 'https://www.laspace.ru/en/activities/products/sredstva-vyvedeniya/razgonnye-bloki-fregat-/',
      },
    ],
  },
  {
    name: /^FALCON[ -]9 R\/B$/,
    code: 'US',
    organization: spacex,
    organizationRole: 'vehicle',
    evidence: 'lineage',
    lineage: 'Falcon 9 · rocket stage',
    note: 'SpaceX developed the Falcon 9. Payloads on the same flight may belong to other organizations.',
    sources: [{ label: 'SpaceX · Falcon 9', url: 'https://www.spacex.com/vehicles/falcon-9/' }],
  },
]

export function lineage(entry: ObjectIdentity, name: string, code: string): Association | undefined {
  if (entry.category === 'Rocket body') {
    if (!code) return
    const launch = entry.designator?.trim().toUpperCase()
    const year = launch && /^\d{4}-\d{3}[A-Z]{1,3}$/.test(launch) ? Number(launch.slice(0, 4)) : 0
    return stages.find(
      (stage) =>
        stage.code === code &&
        (typeof stage.name === 'string' ? stage.name === name : stage.name.test(name)) &&
        (!stage.years || (year >= stage.years[0] && year <= stage.years[1])),
    )
  }
  if (entry.category !== 'Debris') return
  const piece = entry.designator?.trim().toUpperCase()
  if (!piece || !/^\d{4}-\d{3}[A-Z]{1,3}$/.test(piece)) return
  // A known parent cannot also be a cataloged fragment.
  if (parentIds.has(entry.id)) return
  const launch = piece.slice(0, 8)
  const parent = catalogByLaunch.get(launch)
  // Without independent event documentation, require a source code and the
  // literal SATCAT name. No optional spelling, missing owner or trailing '*'.
  if (parent && parent.name === name && parent.code === code && piece !== parent.parentDesignator)
    return parent
  return fragments.find(
    (fragment) =>
      (!code || code === fragment.code) &&
      fragment.name.test(name) &&
      piece !== fragment.parentDesignator &&
      launch === fragment.parentDesignator.slice(0, 8),
  )
}
