import type { AttributionSource, Entity, Organization, OrganizationKind } from './types'

export const sourceCodes: AttributionSource = {
  label: 'CelesTrak · SATCAT source codes',
  url: 'https://celestrak.org/satcat/sources.php',
}

// The SATCAT source vocabulary is neither ISO 3166 nor a set of launch locations.
// Keep historical groups and the non-territorial codes out of country guesses.
const countries = {
  ALG: 'Algeria',
  ANG: 'Angola',
  ARGN: 'Argentina',
  ARM: 'Armenia',
  ASRA: 'Austria',
  AUS: 'Australia',
  AZER: 'Azerbaijan',
  BEL: 'Belgium',
  BELA: 'Belarus',
  BERM: 'Bermuda',
  BGD: 'Bangladesh',
  BHR: 'Bahrain',
  BHUT: 'Bhutan',
  BOL: 'Bolivia',
  BRAZ: 'Brazil',
  BUL: 'Bulgaria',
  BWA: 'Botswana',
  CA: 'Canada',
  CHLE: 'Chile',
  COL: 'Colombia',
  CRI: 'Costa Rica',
  DEN: 'Denmark',
  DJI: 'Djibouti',
  ECU: 'Ecuador',
  EGYP: 'Egypt',
  EST: 'Estonia',
  ETH: 'Ethiopia',
  FIN: 'Finland',
  FR: 'France',
  GER: 'Germany',
  GHA: 'Ghana',
  GREC: 'Greece',
  GUAT: 'Guatemala',
  HRV: 'Croatia',
  HUN: 'Hungary',
  IND: 'India',
  INDO: 'Indonesia',
  IRAN: 'Iran',
  IRAQ: 'Iraq',
  IRL: 'Ireland',
  ISRA: 'Israel',
  IT: 'Italy',
  JPN: 'Japan',
  KAZ: 'Kazakhstan',
  KEN: 'Kenya',
  LAOS: 'Laos',
  LKA: 'Sri Lanka',
  LTU: 'Lithuania',
  LUXE: 'Luxembourg',
  MA: 'Morocco',
  MALA: 'Malaysia',
  MCO: 'Monaco',
  MDA: 'Moldova',
  MEX: 'Mexico',
  MMR: 'Myanmar',
  MNE: 'Montenegro',
  MNG: 'Mongolia',
  MUS: 'Mauritius',
  NETH: 'Netherlands',
  NIG: 'Nigeria',
  NKOR: 'North Korea',
  NOR: 'Norway',
  NPL: 'Nepal',
  NZ: 'New Zealand',
  PAKI: 'Pakistan',
  PERU: 'Peru',
  POL: 'Poland',
  POR: 'Portugal',
  PRC: 'China',
  PRY: 'Paraguay',
  QAT: 'Qatar',
  ROC: 'Taiwan',
  ROM: 'Romania',
  RP: 'Philippines',
  RWA: 'Rwanda',
  SAFR: 'South Africa',
  SAUD: 'Saudi Arabia',
  SDN: 'Sudan',
  SEN: 'Senegal',
  SING: 'Singapore',
  SKOR: 'South Korea',
  SLB: 'Solomon Islands',
  SPN: 'Spain',
  SVN: 'Slovenia',
  SWED: 'Sweden',
  SWTZ: 'Switzerland',
  THAI: 'Thailand',
  TUN: 'Tunisia',
  TURK: 'Türkiye',
  UAE: 'United Arab Emirates',
  UK: 'United Kingdom',
  UKR: 'Ukraine',
  URY: 'Uruguay',
  US: 'United States',
  VAT: 'Vatican City',
  VENZ: 'Venezuela',
  VTNM: 'Vietnam',
  ZWE: 'Zimbabwe',
}

const entities = new Map<string, Entity>()
const associations = new Map<string, Organization>()
for (const [id, name] of Object.entries(countries)) entities.set(id, { id, name, kind: 'country' })
entities.set('CIS', { id: 'CIS', name: 'CIS / former USSR', kind: 'historical' })
entities.set('CZCH', { id: 'CZCH', name: 'Czechia / former Czechoslovakia', kind: 'historical' })

function register(kind: OrganizationKind, entries: Record<string, [string, string]>) {
  for (const [code, [id, name]] of Object.entries(entries)) {
    entities.set(code, { id: code, name, kind })
    associations.set(code, { id, name, kind })
  }
}

register('joint', {
  CHBZ: ['chbz', 'China / Brazil'],
  CHTU: ['chtu', 'China / Türkiye'],
  FGER: ['fger', 'France / Germany'],
  FRIT: ['frit', 'France / Italy'],
  GRSA: ['grsa', 'Greece / Saudi Arabia'],
  ISS: ['iss', 'ISS partnership'],
  PRES: ['pres', 'China / ESA'],
  SGJP: ['sgjp', 'Singapore / Japan'],
  STCT: ['stct', 'Singapore / Taiwan'],
  TMMC: ['tmmc', 'Turkmenistan / Monaco'],
  USBZ: ['usbz', 'United States / Brazil'],
})
register('agency', {
  ESA: ['esa', 'European Space Agency'],
  ESRO: ['esro', 'ESRO (historical)'],
  ISRO: ['isro', 'ISRO'],
})
register('organization', {
  AB: ['arabsat', 'Arabsat'],
  EUME: ['eumetsat', 'EUMETSAT'],
  EUTE: ['eute', 'EUTELSAT (catalog)'],
  IM: ['im', 'Inmarsat (catalog)'],
  ITSO: ['itso', 'Intelsat (catalog)'],
  NATO: ['nato', 'NATO'],
})
register('company', {
  ABS: ['abs', 'ABS'],
  AC: ['asiasat', 'AsiaSat'],
  GLOB: ['globalstar', 'Globalstar'],
  IRID: ['iridium', 'Iridium'],
  NICO: ['nico', 'New ICO'],
  O3B: ['o3b', 'O3b Networks'],
  ORB: ['orbcomm', 'ORBCOMM'],
  RASC: ['rascomstar', 'RascomStar'],
  SEAL: ['sea-launch', 'Sea Launch'],
  SES: ['ses', 'SES'],
})

export function catalogSource(code: string): Entity | null {
  if (!code || /^(?:UNKNOWN|UNK|TBD|NONE|N\/A|\?|-)$/.test(code)) return null
  return entities.get(code) ?? { id: code, name: `Unrecognized code · ${code}`, kind: 'unknown' }
}

export function catalogOrganization(code: string): Organization | undefined {
  return associations.get(code)
}
