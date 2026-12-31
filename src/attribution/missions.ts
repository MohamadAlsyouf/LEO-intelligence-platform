import { iss, tiangong } from '../catalog/stations'
import { iridium, spacex } from './lineage'
import type { Association, AttributionSource, ObjectIdentity, Organization } from './types'

interface Family {
  pattern: RegExp
  match: Association
}
const families = new Map<string, Family[]>()

/** Require a named spacecraft family, a compatible source and a payload flag.
 * The order within a code gives the common constellations a fast path. */
function family(
  codes: string,
  pattern: RegExp,
  organization: Organization,
  note: string,
  label: string,
  url: string,
  corroboration?: AttributionSource,
) {
  const sources = [{ label, url }]
  if (corroboration) sources.push(corroboration)
  const match: Association = {
    organization,
    organizationRole: 'mission',
    note,
    lineage: null,
    evidence: 'family',
    sources,
  }
  for (const code of codes.split(' ')) {
    const group = families.get(code) ?? []
    group.push({ pattern, match })
    families.set(code, group)
  }
}

const planet: Organization = { id: 'planet', name: 'Planet Labs', kind: 'company' }
const spaceForce: Organization = { id: 'ussf', name: 'U.S. Space Force', kind: 'agency' }
const noaa: Organization = { id: 'noaa', name: 'NOAA', kind: 'agency' }
const eutelsat: Organization = { id: 'eutelsat', name: 'Eutelsat', kind: 'company' }
const nasa: Organization = { id: 'nasa', name: 'NASA', kind: 'agency' }
const isro: Organization = { id: 'isro', name: 'ISRO', kind: 'agency' }
const sda: Organization = { id: 'sda', name: 'Space Development Agency', kind: 'agency' }

family(
  'US',
  /^STARLINK-\d+(?: \[DTC\])?$/,
  spacex,
  'Starlink is the SpaceX broadband constellation. Many satellites share the work as they pass overhead.',
  'SpaceX · Starlink constellation',
  'https://starlink.com/updates',
)
family(
  'UK',
  /^ONEWEB-\d+$/,
  eutelsat,
  'OneWeb is the low-orbit part of Eutelsat’s network. The UK code comes from the object catalog.',
  'Eutelsat · OneWeb',
  'https://www.eutelsat.com/satellite-network/oneweb-leo-constellation',
)
family(
  'US',
  /^KUIPER-\d+$/,
  { id: 'amazon', name: 'Amazon', kind: 'company' },
  'Project Kuiper was renamed Amazon Leo. The catalog still uses the earlier name for this broadband satellite.',
  'Amazon · Project Kuiper becomes Amazon Leo',
  'https://www.aboutamazon.com/news/amazon-leo/project-kuiper-becomes-amazon-leo',
)
family(
  'PRC',
  /^HULIANWANG DIGUI-\d+$/,
  { id: 'china-satnet', name: 'China SatNet', kind: 'company' },
  'Hulianwang Digui identifies the Guowang broadband constellation of state-owned China SatNet.',
  'Gunter’s Space Page · Hulianwang Digui',
  'https://space.skyrocket.de/doc_sdat/hwd-01.htm',
  {
    label: 'USCC · Guowang and China SatNet',
    url: 'https://www.uscc.gov/sites/default/files/2025-11/Chapter_7--The_Final_Frontier_Chinas_Ambitions_to_Dominate_Space.pdf#page=27',
  },
)
family(
  'PRC',
  /^QIANFAN-\d+$/,
  { id: 'spacesail', name: 'Shanghai SpaceSail', kind: 'company' },
  'Qianfan, also called Thousand Sails, is a low-orbit communications project based in Shanghai.',
  'Songjiang District · Qianfan and SpaceSail',
  'https://english.songjiang.gov.cn/news/3105.shtml',
  { label: 'IEEE Spectrum · Qianfan', url: 'https://spectrum.ieee.org/satellite-internet' },
)
family(
  'US',
  /^FLOCK \d+[A-Z]+-\d+$/,
  planet,
  'A Flock is a group of Planet Dove imaging satellites. Many small cameras together can revisit land frequently.',
  'Planet · PlanetScope and Dove flocks',
  'https://docs.planet.com/data/imagery/planetscope/',
)
family(
  'US LUXE GER',
  /^LEMUR-\d+(?:[ -][A-Z0-9_-]+)?$/,
  { id: 'spire', name: 'Spire Global', kind: 'company' },
  'Spire developed the LEMUR nanosatellite family. Customers can fly their own instruments on this platform.',
  'Spire · LEMUR spacecraft',
  'https://spire.com/spirepedia/lemur-satellite/',
)
family(
  'US IRID',
  /^IRIDIUM \d+$/,
  iridium,
  'The Iridium family carries mobile voice and data through a network of low-orbit satellites.',
  'Iridium · Network overview',
  'https://investor.iridium.com/download/2023_Iridium_Annual_Report.pdf#page=14',
)
family(
  'US',
  /^(?:(?:PRAETORIAN )?SDA_\d+|SDA-NG-T\d+TL-\d+)$/,
  sda,
  'SDA deploys satellites in batches called tranches. Multiple manufacturers contribute to this architecture.',
  'SDA · First Tranche 1 satellites',
  'https://www.sda.mil/space-development-agency-completes-successful-launch-of-first-tranche-1-satellites/',
  {
    label: 'KeepTrack · SDA spacecraft names',
    url: 'https://keeptrack.space/satellites/owners/space-development-agency',
  },
)
family(
  'PRC',
  /^GEESAT-\d+ \d+$/,
  { id: 'geespace', name: 'Geespace', kind: 'company' },
  'Geespace uses small satellites to connect devices in areas with little terrestrial network coverage.',
  'Geespace · GEESATCOM',
  'https://www.geespace.com/en/constellation-en/',
)
family(
  'FIN US UAE NETH POL POR BRAZ GREC SWED',
  /^ICEYE-X\d+$/,
  { id: 'iceye', name: 'ICEYE', kind: 'company' },
  'ICEYE builds radar imaging satellites, including spacecraft for customers. The family identifies the platform only.',
  'ICEYE · X-series radar imaging',
  'https://www.iceye.com/newsroom/press-releases/first-iceye-x1-radar-image-from-space-published',
  {
    label: 'ICEYE · Customer satellites',
    url: 'https://www.iceye.com/newsroom/press-releases/three-new-iceye-satellites-including-one-for-mda-chorus-successfully-launched',
  },
)
family(
  'IT',
  /^IRIDE-MS\d+-(?:HEO-\d+|EAGLET \d+-\d+)$/,
  { id: 'asi', name: 'Italian Space Agency', kind: 'agency' },
  'IRIDE is Italy’s Earth observation program. ASI and its European partners combine several sensor types.',
  'Italian Space Agency · IRIDE',
  'https://www.asi.it/en/earth-science/iride/',
)
family(
  'US',
  /^NAVSTAR \d+(?: \(USA \d+\))?$/,
  spaceForce,
  'NAVSTAR is the GPS satellite family. The U.S. Space Force operates the space and ground control segments.',
  'GPS.gov · GPS and the Space Force',
  'https://www.gps.gov/gps',
)
family(
  'US',
  /^WGS F?\d+ \(USA \d+\)$/,
  spaceForce,
  'Wideband Global SATCOM is a U.S. military communications system shared with international partners.',
  'U.S. Space Force · WGS',
  'https://www.spaceforce.mil/About-Us/Fact-Sheets/Fact-Sheet-Display/Article/2197740/wideband-global-satcom-satellite/',
)
family(
  'EUTE',
  /^EUTELSAT [A-Z0-9 -]+$/,
  eutelsat,
  'The Eutelsat fleet includes geostationary spacecraft as well as the OneWeb low-orbit constellation.',
  'Eutelsat · GEO fleet',
  'https://www.eutelsat.com/satellite-network/geo-fleet',
)
family(
  'US GLOB',
  /^GLOBALSTAR M\d+$/,
  { id: 'globalstar', name: 'Globalstar', kind: 'company' },
  'This name identifies the Globalstar family of mobile communications satellites.',
  'Globalstar · Satellite constellation',
  'https://investors.globalstar.com/news-releases/news-release-details/globalstar-announces-successful-launch-spare-satellite',
)
family(
  'FR',
  /^KINEIS-\d+[A-Z]?$/,
  { id: 'kineis', name: 'Kinéis', kind: 'company' },
  'Kinéis uses a constellation of small satellites to relay short messages from connected devices.',
  'Kinéis · Satellite network',
  'https://kineis.com/en/about-us/',
)
family(
  'IND ISRO',
  /^(?:(?:GSAT|INSAT)-\d+[A-Z]*|GSAT-N\d+ \(GSAT-\d+\))$/,
  isro,
  'The Indian source code distinguishes ISRO’s INSAT and GSAT programs from similarly named European spacecraft.',
  'ISRO · INSAT and GSAT',
  'https://www.isro.gov.in/ISRO_EN/DataCommunication.html',
)
family(
  'US',
  /^SKYSAT-(?:[AB]|C\d+)$/,
  planet,
  'Planet’s SkySat family captures detailed images of selected locations.',
  'Planet · SkySat',
  'https://docs.planet.com/data/imagery/skysat/',
)
family(
  'US',
  /^PELICAN-\d+$/,
  planet,
  'Planet’s Pelican satellites are designed to revisit requested sites for high-resolution imagery.',
  'Planet · Pelican',
  'https://docs.planet.com/data/imagery/pelican/',
)
family(
  'US',
  /^TDRS \d+$/,
  nasa,
  'NASA’s Tracking and Data Relay Satellites carry signals between spacecraft and ground stations.',
  'NASA · Tracking and Data Relay Satellites',
  'https://www.nasa.gov/mission/tracking-and-data-relay-satellites/',
)
family(
  'US',
  /^GOES \d+$/,
  noaa,
  'The NOAA and NASA GOES program monitors weather from a geostationary vantage point.',
  'NASA · GOES network',
  'https://science.nasa.gov/mission/goes/',
)
family(
  'US',
  /^NOAA \d+ \(JPSS-\d+\)$/,
  noaa,
  'NOAA and NASA use the Joint Polar Satellite System to gather global weather data for forecasts.',
  'NASA · JPSS',
  'https://science.nasa.gov/mission/jpss/',
)

family(
  'CIS',
  /^RASSVET-\d+ \d+$/,
  { id: 'bureau-1440', name: 'Bureau 1440', kind: 'company' },
  'Bureau 1440 develops the Rassvet family of low-orbit communications satellites.',
  'Bureau 1440 · Rassvet',
  'https://1440.space/news/sputniki-missii-rassvet-1-na-orbite',
)
family(
  'CIS',
  /^SITRO-AIS[ -]\d+(?: \([A-Z]+\))?$/,
  { id: 'sputnix', name: 'SPUTNIX', kind: 'company' },
  'SPUTNIX built the SITRO-AIS series to receive identification signals from ships and relay them to shore.',
  'Sitronics · SITRO-AIS spacecraft',
  'https://www.sitronics.com/news/16446',
)
family(
  'CIS',
  /^GONETS-M \d+$/,
  { id: 'gonets', name: 'Gonets Satellite System', kind: 'company' },
  'Gonets relays messages and monitoring data from fixed and mobile terminals in remote areas.',
  'Gonets · Satellite communications',
  'https://gonets.ru/upload/uf/101/wjgic24hzi8qnfn81trr7127x2og7dte.pdf#page=2',
)
family(
  'US',
  /^HAWK-\d*[ABC]$/,
  { id: 'hawkeye-360', name: 'HawkEye 360', kind: 'company' },
  'HawkEye 360 flies groups of three satellites to map radio signals observed from different positions.',
  'HawkEye 360 · Constellation',
  'https://www.he360.com/technology/',
  {
    label: 'Gunter’s Space Page · Hawk spacecraft',
    url: 'https://space.skyrocket.de/doc_sdat/hawk-2a.htm',
  },
)
family(
  'PRC',
  /^BEIDOU-\d+ (?:IGSO-|[MG])\d+$/,
  { id: 'csno', name: 'China Satellite Navigation Office', kind: 'agency' },
  'BeiDou mixes orbital regimes to provide navigation and timing. The office publishes the system’s signal standards.',
  'CSNO · BeiDou signal specification',
  'https://en.beidou.gov.cn/SYSTEMS/ICD/201806/P020180608516798097666.pdf#page=5',
)
family(
  'PRC',
  /^JILIN-0?1(?: (?:GAOFEN[ -]|KUANFU[ -])?\d+[A-Z0-9]*(?: \d+)?)?$/,
  { id: 'chang-guang', name: 'Chang Guang Satellite Technology', kind: 'company' },
  'Chang Guang developed the Jilin-1 commercial imaging constellation. The name distinguishes it from other Gaofen missions.',
  'Xinhua · Jilin-1 constellation',
  'https://english.news.cn/20230615/03ef2bfdeb324bc98da0fee361c196f2/c.html',
)
family(
  'IT',
  /^ION SCV-\d+(?: \([A-Z ]+\))?$/,
  { id: 'd-orbit', name: 'D-Orbit', kind: 'company' },
  'The ION Satellite Carrier is an orbital transfer vehicle. It can host experiments or release other satellites.',
  'D-Orbit · ION Satellite Carrier',
  'https://dorbit.space/about-us/',
)
family(
  'ARGN',
  /^NUSAT-\d+(?: \([^)]+\))?$/,
  { id: 'satellogic', name: 'Satellogic', kind: 'company' },
  'ÑuSat, also called NewSat, is an imaging family developed by Satellogic. Individual satellites may serve other owners.',
  'Gunter’s Space Page · ÑuSat',
  'https://space.skyrocket.de/doc_sdat/nusat-1.htm',
  {
    label: 'Satellogic · NewSat transfers',
    url: 'https://satellogic.com/news/press-releases/satellogic-signs-12-million-agreement-to-deliver-in-orbit-newsat-satellite-to-sovereign-defense-customer/',
  },
)
family(
  'US',
  /^TOMORROW-S\d+$/,
  { id: 'tomorrow', name: 'Tomorrow.io', kind: 'company' },
  'Microwave sounders on Tomorrow.io satellites sample the atmosphere to improve weather forecasts.',
  'Tomorrow.io · Sounder constellation',
  'https://www.tomorrow.io/blog/inside-tomorrow-ios-microwave-sounder-constellation/',
)
family(
  'JPN',
  /^QPS-SAR-\d+(?: \([A-Z-]+\))?$/,
  { id: 'iqps', name: 'iQPS', kind: 'company' },
  'QPS-SAR uses radar to image the surface even at night or through clouds.',
  'iQPS · Radar constellation',
  'https://i-qps.net/en/product/',
)
family(
  'JPN',
  /^GRUS-\d+(?:ALPHA|[A-Z])$/,
  { id: 'axelspace', name: 'Axelspace', kind: 'company' },
  'GRUS microsatellites supply imagery for the AxelGlobe Earth observation service.',
  'Axelspace · GRUS and AxelGlobe',
  'https://www.axelspace.com/assets/pdf/services/ag_catalog_en.pdf#page=18',
)
family(
  'JPN',
  /^STRIX-\d+$/,
  { id: 'synspective', name: 'Synspective', kind: 'company' },
  'The StriX series uses a foldable antenna to pack a radar instrument into a small satellite.',
  'Synspective · StriX',
  'https://www.synspective.com/satellite/satellite-strix/',
)
family(
  'US',
  /^SPACEMOBILE-\d+$/,
  { id: 'ast-spacemobile', name: 'AST SpaceMobile', kind: 'company' },
  'SpaceMobile satellites use large antennas to connect directly to ordinary mobile phones.',
  'AST SpaceMobile · BlueBird',
  'https://ast-science.com/bluebird-1-5/',
)
family(
  'CA',
  /^GHGSAT-C\d+(?: \([A-Z]+\))?$/,
  { id: 'ghgsat', name: 'GHGSat', kind: 'company' },
  'GHGSat instruments measure greenhouse gas emissions from individual sites.',
  'GHGSat · Monitoring constellation',
  'https://www.ghgsat.com/technology/satellite-constellation/',
)
family(
  'IND ISRO',
  /^IRNSS-\d+[A-Z]$/,
  isro,
  'IRNSS is the earlier name for NavIC, India’s regional satellite navigation system.',
  'ISRO · NavIC',
  'https://www.isro.gov.in/ISRO_EN/SatelliteNavigationServices.html',
)
family(
  'IND ISRO',
  /^CARTOSAT-\d+[A-Z]?$/,
  isro,
  'ISRO’s Cartosat satellites gather detailed optical imagery for mapping and planning.',
  'ISRO · Cartosat',
  'https://www.isro.gov.in/Cartosat_3.html',
)
family(
  'US',
  /^LANDSAT [89]$/,
  { id: 'landsat', name: 'USGS / NASA', kind: 'joint' },
  'The Landsat partnership records changes in land cover. USGS and NASA share responsibility for the program.',
  'USGS · Landsat',
  'https://www.usgs.gov/landsat-missions/landsat-9',
)

family(
  'PRC',
  /^CENTISPACE-\d+ S?\d+$/,
  { id: 'beijing-future-navigation', name: 'Beijing Future Navigation', kind: 'company' },
  'CentiSpace adds signals from low orbit to improve satellite navigation and positioning.',
  'Xinhua · CentiSpace developer',
  'https://english.news.cn/20261222/33d72b252621486cbc3f9c37443c6d87/c.html',
)
family(
  'PRC',
  /^TIANQI-\d+$/,
  { id: 'guodian-gaoke', name: 'Guodian Gaoke', kind: 'company' },
  'Tianqi relays messages from connected sensors and other devices through low orbit.',
  'Xinhua · Tianqi satellite network',
  'https://english.news.cn/20230905/6578c1f82dd442aca41d141794ab9cbc/c.html',
)
family(
  'CIS',
  /^(?:COSMOS|KOSMOS) \d+ \[GLONASS-(?:M|K[12]?)\]$/,
  { id: 'reshetnev', name: 'Reshetnev', kind: 'company' },
  'The explicit GLONASS label identifies a navigation spacecraft family built by Reshetnev. A Cosmos number alone is ambiguous.',
  'Reshetnev · GLONASS-M',
  'https://www.reshetnev.com/satellites/navigation/glonass-m',
  {
    label: 'Reshetnev · GLONASS-K',
    url: 'https://www.reshetnev.com/media/news/glonass-k-a-milestone-in-satnav-systems',
  },
)
family(
  'FR',
  /^BRO-\d+$/,
  { id: 'unseenlabs', name: 'Unseenlabs', kind: 'company' },
  'The BRO satellites detect radio transmissions from ships to support maritime monitoring.',
  'Unseenlabs · BRO constellation',
  'https://unseenlabs.space/wp-content/uploads/2023/11/Communique-de-presse-_-Lancement-BRO-10-et-11-reussi.pdf#page=1',
)
family(
  'TURK',
  /^CONNECTA (?:IOT-\d+|T\d+\.\d+)$/,
  { id: 'plan-s', name: 'Plan-S', kind: 'company' },
  'The Connecta family links devices to a low-orbit network for remote monitoring.',
  'Plan-S · Connecta',
  'https://plan.space/connecta/',
)
family(
  'US',
  /^YAM-\d+$/,
  { id: 'loft-orbital', name: 'Loft Orbital', kind: 'company' },
  'Loft Orbital platforms let multiple customers share spacecraft infrastructure.',
  'Loft Orbital · YAM missions',
  'https://loftorbital.com/yam-6-the-rise-of-the-virtual-mission/',
)
family(
  'PRC',
  /^FENGYUN [234][A-Z]$/,
  { id: 'nsmc', name: 'National Satellite Meteorological Center', kind: 'agency' },
  'The Fengyun weather program combines polar and geostationary views of Earth.',
  'NSMC · Fengyun satellites',
  'https://www.nsmc.org.cn/nsmc/en/satellite/index.html',
)
family(
  'CA',
  /^AETHER-\d+$/,
  { id: 'kepler', name: 'Kepler Communications', kind: 'company' },
  'Kepler’s Aether family carries data between spacecraft through a relay network.',
  'Gunter’s Space Page · Aether',
  'https://space.skyrocket.de/doc_sdat/aether-3.htm',
  {
    label: 'Kepler · Optical relays',
    url: 'https://kepler.space/kepler-successfully-launches-first-tranche-of-optical-relay-satellites/',
  },
)
family(
  'US',
  /^CAPELLA-\d+ \(ACADIA-\d+\)$/,
  { id: 'capella', name: 'Capella Space', kind: 'company' },
  'Acadia is a Capella Space radar satellite class for imaging Earth at high resolution.',
  'Capella Space · Acadia satellites',
  'https://www.capellaspace.com/resources/capella-space-reveals-first-light-imagery-from-c-21-and-c-22-catch-me-if-you-can-mission',
)
family(
  'US',
  /^WILDFIRE \d+$/,
  sda,
  'The Wildfire name belongs to the experimental transport layer of SDA’s first deployment, Tranche 0.',
  'SDA · Tranche 0',
  'https://www.sda.mil/space-development-agency-successfully-launches-tranche-0-satellites/',
  { label: 'Gunter’s Space Page · Wildfire', url: 'https://space.skyrocket.de/doc_sdat/t0tl_a_lm.htm' },
)
family(
  'US',
  /^CHECKMATE \d+$/,
  sda,
  'The Checkmate name belongs to the experimental transport layer of SDA’s first deployment, Tranche 0.',
  'SDA · Tranche 0',
  'https://www.sda.mil/space-development-agency-successfully-launches-tranche-0-satellites/',
  {
    label: 'Gunter’s Space Page · Checkmate',
    url: 'https://space.skyrocket.de/doc_sdat/t0tl_a_york.htm',
  },
)
family(
  'SPN',
  /^FOSSASAT-2E\d+(?: \(TAT-[A-Z]\))?$/,
  { id: 'fossa-systems', name: 'FOSSA Systems', kind: 'company' },
  'The FOSSASAT-2E platform hosts customer missions on small satellites called PocketQubes.',
  'FOSSA · Customer satellites',
  'https://fossa.systems/case-study-wisekey-acquires-satellites-with-fossas-dedicated-infrastructure-service/',
)
family(
  'SPN',
  /^SATELIOT_\d+$/,
  { id: 'sateliot', name: 'Sateliot', kind: 'company' },
  'Sateliot uses mobile network standards to link sensors in remote areas by satellite.',
  'Sateliot · Sensor networks',
  'https://sateliot.space/',
)
family(
  'ISRA',
  /^TEVEL2-\d+$/,
  { id: 'isa', name: 'Israel Space Agency', kind: 'agency' },
  'The Israel Space Agency funded Tevel 2, a student satellite program run by Tel Aviv University.',
  'Israel Space Agency · Tevel 2',
  'https://www.space.gov.il/en/news-space/134707',
)
family(
  'ROC',
  /^FORMOSAT 7-\d+$/,
  { id: 'formosat-7', name: 'FORMOSAT-7 partnership', kind: 'joint' },
  'Taiwan and the US collaborated on FORMOSAT-7, also called COSMIC-2, to observe the atmosphere.',
  'Taiwan Space Agency · FORMOSAT-7',
  'https://www.tasa.org.tw/en-US/missions/detail/FORMOSAT-7',
)
family(
  'GER',
  /^(?:TERRASAR|TANDEM)-X$/,
  { id: 'dlr', name: 'German Aerospace Center', kind: 'agency' },
  'DLR and Airbus collaborated on paired radar satellites that mapped the height of Earth’s terrain.',
  'DLR · TerraSAR-X',
  'https://www.dlr.de/en/research-and-transfer/projects-and-missions/terrasar-x',
  {
    label: 'DLR · TanDEM-X',
    url: 'https://www.dlr.de/en/eoc/research-transfer/topics/missions/tandem-x',
  },
)
family(
  'JPN',
  /^HIMAWARI-[89]$/,
  { id: 'jma', name: 'Japan Meteorological Agency', kind: 'agency' },
  'Himawari monitors weather across the Asia-Pacific region from geostationary orbit.',
  'JMA · Himawari-8 and Himawari-9',
  'https://www.jma.go.jp/jma/jma-eng/satellite/',
)

family(
  'SAUD',
  /^SAUDI(?:COMSAT [1-7]|SAT (?:1[ABC]|[234]|5[AB])(?: \(SO-\d+\))?)$/,
  { id: 'kacst', name: 'KACST', kind: 'organization' },
  'King Abdulaziz City for Science and Technology led research on early Saudi communications and imaging satellites.',
  'Saudipedia · KACST satellite programs',
  'https://saudipedia.com/en/list-of-the-kingdom%E2%80%99s-satellites',
)
family(
  'US',
  /^AEROCUBE \d+[A-Z]?$/,
  { id: 'aerospace', name: 'The Aerospace Corporation', kind: 'organization' },
  'AeroCube spacecraft test new technologies for small satellites in orbit.',
  'The Aerospace Corporation · AeroCube',
  'https://aerospace.org/article/brief-history-aerocubes',
)
family(
  'JPN',
  /^JCSAT-\d+[A-Z]?(?: \([A-Z0-9 -]+\))?$/,
  { id: 'jsat', name: 'SKY Perfect JSAT', kind: 'company' },
  'The JCSAT family provides satellite communications and broadcasting across the Asia-Pacific region.',
  'SKY Perfect JSAT · Fleet',
  'https://jsat.skyperfectjsat.space/en/service/satellite_fleet/jcsat_110r',
)
family(
  'US',
  /^CYGFM0?[1-8]$/,
  nasa,
  'CYGNSS measures winds over oceans by listening for satellite navigation signals reflected from the water.',
  'NASA · CYGNSS',
  'https://science.nasa.gov/mission/cygnss/',
)
family(
  'US',
  /^UMBRA-\d+$/,
  { id: 'umbra', name: 'Umbra', kind: 'company' },
  'Umbra satellites use radar to obtain detailed surface images even in darkness.',
  'Umbra · Radar constellation',
  'https://umbra.space/blog/umbra-to-launch-next-phase-of-constellation-expansion-as-newest-spacecraft-deliver-first-imagery/',
)
family(
  'US',
  /^AEHF-\d+ \(USA \d+\)$/,
  spaceForce,
  'The Advanced Extremely High Frequency system carries protected communications for the US and partner nations.',
  'U.S. Space Force · AEHF',
  'https://www.spaceforce.mil/about-us/fact-sheets/fact-sheet-display/article/2197713/advanced-extremely-high-frequency-system/',
)
family(
  'TURK',
  /^TURKSAT \d+[AB]$/,
  { id: 'turksat', name: 'Türksat', kind: 'company' },
  'Türksat uses communications satellites to carry broadband and television broadcasts.',
  'Türksat · Satellite fleet',
  'https://www.turksat.com.tr/en/satellite/satellite-fleet',
)
family(
  'IT',
  /^HERMES-[1-6]$/,
  { id: 'hermes', name: 'HERMES Pathfinder partnership', kind: 'joint' },
  'Italy’s national astrophysics institute and space agency coordinate this constellation for observing high-energy events.',
  'HERMES Pathfinder · Project partners',
  'https://www.hermes-sp.eu/?p=10746',
)
family(
  'SKOR',
  /^KOREASAT (?:[56]A?|7)(?: \(MUGUNGWHA \d+\))?$/,
  { id: 'kt-sat', name: 'KT SAT', kind: 'company' },
  'The Koreasat family provides communications and broadcast services for Korea and other parts of Asia.',
  'Thales · KT SAT satellites',
  'https://www.thalesgroup.com/sites/default/files/2025-08/CountryFactsheets_REPUBLIC%20OF%20KOREA_Korean_Aug2025_WEB.pdf#page=6',
)

for (const series of [1, 2, 3]) {
  family(
    'PRC',
    new RegExp(`^SUPERVIEW NEO-${series} [0-9]+$`),
    { id: 'siwei', name: 'China Siwei', kind: 'company' },
    'SuperView Neo combines optical and radar satellite families for commercial Earth observation.',
    `Gunter’s Space Page · SuperView Neo ${series}`,
    `https://space.skyrocket.de/doc_sdat/siwei-gaojing-${series}.htm`,
  )
}

for (const [name, description] of [
  ['Aqua', 'Aqua observes how water moves through the atmosphere, oceans, ice and land.'],
  ['SMAP', 'SMAP measures moisture near the surface of the soil.'],
  ['ICESat-2', 'ICESat-2 times laser pulses to measure changes in surface height and ice thickness.'],
  ['PACE', 'PACE studies ocean color, clouds and airborne particles.'],
  ['SDO', 'The Solar Dynamics Observatory studies changes in the Sun’s magnetic field.'],
]) {
  family(
    'US',
    new RegExp(`^${name.toUpperCase()}$`),
    nasa,
    description,
    `NASA · ${name}`,
    `https://science.nasa.gov/mission/${name.toLowerCase()}/`,
  )
}

const hubble: Association = {
  evidence: 'identity',
  organization: { id: 'hubble', name: 'NASA / ESA', kind: 'joint' },
  organizationRole: 'mission',
  lineage: null,
  note: 'The Hubble Space Telescope is a joint NASA and ESA observatory. Its orbit places it above the atmosphere.',
  sources: [
    {
      label: 'NASA · Hubble identifiers',
      url: 'https://pds.nasa.gov/data/hst-j-wfpc2-3-sl9-impact-v1.0/sl9_0006/document/hstdesc.htm',
    },
    {
      label: 'ESA · Hubble',
      url: 'https://www.esa.int/missions/about-us/directorates/science/hubble-overview',
    },
  ],
}

const issMission: Association = {
  evidence: 'identity',
  organization: { id: 'iss', name: 'ISS partnership', kind: 'joint' },
  organizationRole: 'mission',
  lineage: null,
  note: 'NASA, Roscosmos, ESA, JAXA and the Canadian Space Agency assembled the station together.',
  sources: [
    {
      label: 'NASA · ISS partnership',
      url: 'https://www.nasa.gov/international-space-station/space-station-facts-and-figures/',
    },
  ],
}

const tiangongMission: Association = {
  evidence: 'identity',
  organization: { id: 'cmsa', name: 'China Manned Space Agency', kind: 'agency' },
  organizationRole: 'mission',
  lineage: null,
  note: 'Tianhe is the core module of China’s Tiangong space station. The catalog uses its orbit to track the assembled station.',
  sources: [
    {
      label: 'China Manned Space Agency · Tiangong and Tianhe',
      url: 'https://en.cmse.gov.cn/news/201310/t20131031_44562.html',
    },
    {
      label: 'CelesTrak · Space stations',
      url: 'https://celestrak.org/Norad/elements/table.php?FORMAT=tle&GROUP=stations',
    },
  ],
}

export function mission(entry: ObjectIdentity, name: string, code: string): Association | undefined {
  if (entry.category !== 'Payload' && entry.category !== 'Unknown') return
  if (
    entry.id === iss.id &&
    entry.designator === iss.designator &&
    (!code || code === 'ISS') &&
    /^(?:ISS(?: \(ZARYA\))?|INTERNATIONAL SPACE STATION)$/.test(name)
  ) {
    return issMission
  }
  if (
    entry.id === tiangong.id &&
    entry.designator === tiangong.designator &&
    (!code || code === 'PRC') &&
    /^(?:CSS(?: \(TIANHE(?:-1)?\))?|TIANGONG|TIANHE(?:-1)?|CHINA SPACE STATION)$/.test(name)
  ) {
    return tiangongMission
  }
  if (
    entry.id === '20580' &&
    entry.designator === '1990-037B' &&
    (!code || code === 'US') &&
    /^(?:HST|HUBBLE SPACE TELESCOPE)$/.test(name)
  ) {
    return hubble
  }
  if (entry.category !== 'Payload' || /\b(?:DEB|DEBRIS|OBJECT|R\/B)\b/.test(name)) return
  return families.get(code)?.find((family) => family.pattern.test(name))?.match
}
