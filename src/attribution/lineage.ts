import type { Association, Entity, ObjectIdentity, Organization } from './types'

export const iridium: Organization = { id: 'iridium', name: 'Iridium', kind: 'company' }
export const spacex: Organization = { id: 'spacex', name: 'SpaceX', kind: 'company' }

const collision = {
  label: 'NASA · Iridium 33 and Cosmos 2251 collision',
  url: 'https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=456',
}
const collisionNote =
  'The two spacecraft collided on 10 February 2009. The fragment name identifies its parent. It assigns no fault.'

interface Fragment extends Association {
  name: RegExp
  code: string
  parentDesignator: string
  readonly fragmentParent: Entity & { readonly kind: 'spacecraft' }
}

// Require BOTH the catalog fragment name and its parent launch. Thousands of
// unrelated objects can share a launch designator or the same breakup event.
const fragments: Fragment[] = [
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

interface Vehicle extends Association {
  name: RegExp
  code: string
}

const stages: Vehicle[] = [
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
    name: /^FALCON 9 R\/B$/,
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
    return stages.find((stage) => stage.code === code && stage.name.test(name))
  }
  if (entry.category !== 'Debris') return
  const piece = entry.designator?.trim().toUpperCase()
  if (!piece || !/^\d{4}-\d{3}[A-Z]{1,3}$/.test(piece)) return
  // Neither participant in a collision can also be a cataloged fragment.
  if (fragments.some((fragment) => entry.id === fragment.fragmentParent.id)) return
  return fragments.find(
    (fragment) =>
      (!code || code === fragment.code) &&
      fragment.name.test(name) &&
      piece !== fragment.parentDesignator &&
      piece.slice(0, 8) === fragment.parentDesignator.slice(0, 8),
  )
}
