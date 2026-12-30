import type { Association, Entity, Organization } from './types'

// The boxscore uses a few codes missing from CelesTrak's separate source key.
// Restrict these to named payloads for which mission documentation corroborates
// the ISO code. Never fall back to interpreting an arbitrary source as ISO.
interface DocumentedSource extends Association {
  country: Entity
  pattern: RegExp
}

const iso = {
  label: 'UN Statistics · Country codes',
  url: 'https://unstats.un.org/unsd/methodology/m49',
}
const boxscore = { label: 'CelesTrak · Boxscore', url: 'https://celestrak.org/satcat/boxscore.php' }
const kosice: Organization = {
  id: 'tuke',
  name: 'Technical University of Košice',
  kind: 'organization',
}

function documented(
  code: string,
  country: string,
  pattern: RegExp,
  organization: Organization,
  label: string,
  url: string,
): DocumentedSource {
  return {
    country: { id: code, name: country, kind: 'country' },
    pattern,
    organization,
    organizationRole: 'mission',
    evidence: 'family',
    note: 'The code is absent from the SATCAT source key. Mission documentation and the ISO code agree on the country.',
    lineage: null,
    sources: [{ label, url }, iso, boxscore],
  }
}

const exceptions = [
  documented(
    'KWT',
    'Kuwait',
    /^KUWAITSAT-1$/,
    { id: 'kuwait-university', name: 'Kuwait University', kind: 'organization' },
    'Kuwait University · KuwaitSat-1',
    'https://www.ku.edu.kw/media-center/news/announcements/kuw290561',
  ),
  documented(
    'KWT',
    'Kuwait',
    /^QMR-KWT-2(?: \(RS\d+S\))?$/,
    { id: 'orbital-space', name: 'Orbital Space', kind: 'company' },
    'Orbital Space · Moon of Kuwait',
    'https://www.orbital-space.com/missions.html',
  ),
  documented(
    'SVK',
    'Slovakia',
    /^GRBBETA$/,
    kosice,
    'Technical University of Košice · GRBBeta',
    'https://grbbeta.tuke.sk/',
  ),
  documented(
    'SVK',
    'Slovakia',
    /^MARINA$/,
    kosice,
    'Spacemanic · MARINA',
    'https://spacemanic.com/announcing-marina-the-5th-slovak-satellite/',
  ),
  documented(
    'JOR',
    'Jordan',
    /^JY1SAT(?: \(JO-97\))?$/,
    { id: 'just', name: 'Jordan University of Science and Technology', kind: 'organization' },
    'AMSAT · JY1Sat',
    'https://www.amsat.org/two-way-satellites/jo-97/',
  ),
]

export function corroborate(code: string, name: string) {
  return exceptions.find((item) => item.country.id === code && item.pattern.test(name))
}
