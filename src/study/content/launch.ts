import type { Lesson } from '../lessons'

export const launch: Lesson[] = [
  {
    id: 'rocket',
    chapter: 'launch',
    title: 'From liftoff to orbit',
    summary:
      'Getting high enough is only half the challenge. A payload also needs enough sideways speed to stay up.',
    pages: [9, 12],
    keywords: [
      'staging',
      'thrust',
      'propellant',
      'fuel',
      'oxidizer',
      'nozzle',
      'booster',
      'fairing',
      'guidance',
      'suborbital',
    ],
    sections: [
      {
        title: 'Push on the exhaust',
        text: 'A chemical rocket carries fuel and an oxidizer. The engine sends hot gas backward through a nozzle. Its momentum gives the rocket a forward push, even in a vacuum.',
      },
      {
        title: 'Shed mass and turn',
        text: 'Guidance steers the climb toward horizontal flight. Discarding spent stages saves the next engine from accelerating empty tanks. A payload fairing protects a satellite through dense air and can separate once the air thins.',
      },
    ],
    activity: {
      action: 'filters',
      label: 'Isolate rocket bodies',
      text: 'Filter by rocket body. An upper stage can reach orbit alongside its payload. Why might a first stage from the same flight be missing?',
    },
    quiz: {
      question:
        'A rocket rises above the atmosphere and falls straight back. What did it lack for orbit?',
      choices: ['A second payload fairing', 'More time above the clouds', 'Enough sideways velocity'],
      answer: 2,
      explanation:
        'A suborbital flight can reach space. Orbital insertion also requires a path that keeps missing Earth on the way down.',
    },
    related: ['orbit', 'vehicles', 'debris'],
    sources: [
      {
        title: 'NASA Glenn · Rocket parts',
        url: 'https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-parts/',
      },
      {
        title: 'NASA Glenn · Propulsion systems',
        url: 'https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/propulsion-system/',
      },
    ],
  },
  {
    id: 'vehicles',
    chapter: 'launch',
    title: 'Which rocket flew?',
    summary:
      'Match the launcher to its job. A mission, its rocket and its spacecraft can have three different names.',
    pages: [12, 13, 14],
    keywords: [
      'Artemis I',
      'Orion',
      'Ariane 6',
      'SLS',
      'Falcon 9',
      'Dragon',
      'launch vehicles',
      'history',
    ],
    sections: [
      {
        title: 'Read a launch headline',
        text: 'For NASA’s Artemis I mission in November 2022, the Space Launch System (SLS) rocket launched the uncrewed Orion spacecraft. Its upper stage gave Orion the extra speed to leave Earth orbit for the Moon.',
      },
      {
        title: 'Check the date on a fleet list',
        text: 'The 2019 guide captured plans as well as flown vehicles. Europe’s Ariane 6 first flew in July 2024. For another pairing, Falcon 9 is a launcher and Dragon is a spacecraft it can carry.',
      },
    ],
    activity: {
      action: 'catalog',
      label: 'Read catalog names',
      text: 'Look for an object name ending in R/B, a common abbreviation for rocket body. Compare its type with that of a payload.',
    },
    quiz: {
      question: 'What was Orion’s role on Artemis I?',
      choices: [
        'The launch vehicle',
        'The spacecraft sent toward the Moon',
        'The name of the launch site',
      ],
      answer: 1,
      explanation:
        'SLS provided the launch. Orion continued on the lunar journey after separating from the upper stage.',
    },
    related: ['rocket', 'spacecraft', 'sectors'],
    sources: [
      {
        title: 'NASA · Artemis I flight timeline',
        url: 'https://www.nasa.gov/reference/artemis-i-mission-timeline/',
      },
      {
        title: 'ESA · Ariane 6 first flight',
        url: 'https://www.esa.int/Enabling_Support/Space_Transportation/Ariane/Europe_s_new_Ariane_6_rocket_powers_into_space',
      },
      {
        title: 'NASA · Commercial crew and cargo',
        url: 'https://www.nasa.gov/missions/station/iss-research/nasas-commercial-partners-deliver-cargo-crew-for-station-science/',
      },
    ],
  },
  {
    id: 'spacecraft',
    chapter: 'launch',
    title: 'What comes home?',
    summary:
      'A crew capsule, a service module and a cargo vehicle each have a different job on the return trip.',
    pages: [12, 14],
    keywords: [
      'Orion',
      'Dragon',
      'Cygnus',
      'capsule',
      'abort',
      'heat shield',
      'reentry',
      're-entry',
      'cargo',
      'service module',
    ],
    sections: [
      {
        title: 'Protect the crew',
        text: 'On Orion, a launch abort system can pull the crew module away during an early emergency. The service module supports flight with power and propulsion. Only the crew module is designed to return through the atmosphere under a heat shield.',
      },
      {
        title: 'Sort the return cargo',
        text: 'A cargo Dragon capsule can bring station experiments back for analysis. A departing Cygnus freighter can carry waste into a planned destructive reentry. Both deliver supplies, yet a researcher must choose carefully for the trip home.',
      },
    ],
    activity: {
      action: 'iss',
      label: 'Visit the station',
      text: 'Imagine bringing a freighter alongside the station. Why would the crew need its velocity to match the ISS as closely as its position?',
    },
    quiz: {
      question: 'A frozen sample needs to come back intact from the ISS. Which plan works?',
      choices: [
        'Book a return on cargo Dragon',
        'Load a departing Cygnus for disposal',
        'Attach it to a spent launcher stage',
      ],
      answer: 0,
      explanation:
        'A returning Dragon capsule protects cargo during reentry and lands for recovery. A Cygnus disposal flight ends in atmospheric breakup.',
    },
    related: ['hardware', 'vehicles', 'partners'],
    sources: [
      {
        title: 'NASA · Orion spacecraft',
        url: 'https://www.nasa.gov/learning-resources/for-kids-and-students/what-is-orion/',
      },
      {
        title: 'NASA · Dragon science return',
        url: 'https://www.nasa.gov/blogs/spacestation/2020/01/07/dragon-splashes-down-in-pacific-returning-science-and-cargo/',
      },
      {
        title: 'NASA · Cygnus disposal flight',
        url: 'https://www.nasa.gov/blogs/spacestation/2023/04/21/robotic-arm-releases-cygnus-space-freighter-from-station/',
      },
    ],
  },
]
