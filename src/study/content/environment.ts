import type { Lesson } from '../lessons'

export const environment: Lesson[] = [
  {
    id: 'tracking',
    chapter: 'environment',
    title: 'From a sighting to a track',
    summary:
      'A moving marker is a prediction. To understand it, check when the orbit was measured and how the position was calculated.',
    pages: [11],
    keywords: [
      'catalog',
      'CelesTrak',
      'space surveillance',
      'radar',
      'optical',
      'epoch',
      'propagation',
      'conjunction',
      'uncertainty',
    ],
    sections: [
      {
        title: 'Start with observations',
        text: 'Radar and optical telescopes collect sightings. Analysts fit an orbit to the measurements. For public GP data, LEO to GEO uses the SGP4 model to estimate a position at the time on the clock.',
      },
      {
        title: 'Check the timestamp',
        text: 'The epoch is the reference time for the orbital elements. A recent download can contain older elements. Predictions can drift as you move away from epoch, especially after a maneuver or a change in drag.',
      },
    ],
    activity: {
      action: 'sources',
      label: 'Check the source and epoch',
      text: 'Look for the catalog source and its range of epochs. Is this a public snapshot, a historical example or a simulated population?',
    },
    quiz: {
      question:
        'You download a catalog today. One set of elements has an epoch two days ago. What does that mean?',
      choices: [
        'The object launched two days ago',
        'Its orbit model refers to that earlier time',
        'A new measurement was made today',
      ],
      answer: 1,
      explanation:
        'The epoch anchors the orbit model. Download time only describes when the file arrived.',
    },
    related: ['debris', 'weather', 'registration'],
    sources: [
      {
        title: 'CelesTrak · GP data formats',
        url: 'https://celestrak.org/NORAD/documentation/gp-data-formats.php',
      },
      {
        title: 'NASA · Predicting close approaches',
        url: 'https://www.nasa.gov/cara/step-1-conjunction-event-prediction/',
      },
    ],
  },
  {
    id: 'debris',
    chapter: 'environment',
    title: 'Small fragments, fast encounters',
    summary:
      'At orbital speeds a small fragment can do serious damage. The catalog shows only part of the hazard.',
    pages: [11],
    keywords: [
      'space junk',
      'orbital debris',
      'fragmentation',
      'collision risk',
      'relative velocity',
      'conjunction',
      'mitigation',
      'passivation',
      'Iridium 33',
      'Cosmos 2251',
      'Fengyun 1C',
    ],
    sections: [
      {
        title: 'Look beyond the debris filter',
        text: 'Defunct spacecraft, spent stages and fragments all contribute to space debris. A catalog may keep intact objects in their original classes. Many tiny fragments evade routine tracking. Draining stored energy in retired hardware can prevent new breakups.',
      },
      {
        title: 'One collision, two parents',
        text: 'Iridium 33 and Cosmos 2251 collided in 2009. Pieces from each spacecraft keep links to their own launch. Compare them with fragments of Fengyun 1C, a weather satellite destroyed in 2007. A count today depends on what survived, what can be tracked and which groups you loaded.',
      },
      {
        title: 'Do two tracks really meet?',
        text: 'Two crossing lines on a map may be kilometers apart vertically or minutes apart in time. Assessing a close approach takes three-dimensional predictions for the same instant and information about their uncertainty.',
      },
    ],
    activity: {
      action: 'debris',
      label: 'Show cataloged debris',
      text: 'Inspect a fragment and its orbit. Name two reasons the filtered total could be lower than the amount of debris actually in orbit.',
    },
    quiz: {
      question: 'Two ground tracks cross at the same map point. What can you conclude?',
      choices: [
        'A collision is imminent',
        'Both objects are at the same height',
        'Their paths cross in projection',
      ],
      answer: 2,
      explanation:
        'A ground track leaves out altitude. The two objects may also pass that point at different times. A map alone cannot give collision probability.',
    },
    related: ['tracking', 'rocket', 'treaty'],
    sources: [
      {
        title: 'NASA · Sources of orbital debris',
        url: 'https://orbitaldebris.jsc.nasa.gov/faq/',
      },
      {
        title: 'ESA · Space debris questions',
        url: 'https://www.esa.int/articles/space-debris-faq-frequently-asked-questions',
      },
      {
        title: 'NASA · Close approach risk assessment',
        url: 'https://www.nasa.gov/cara/step-2-close-approach-risk-assessment/',
      },
    ],
  },
  {
    id: 'weather',
    chapter: 'environment',
    title: 'When the Sun stirs the air',
    summary:
      'A storm on the Sun can change the thin air around a low satellite and distort a navigation signal.',
    pages: [10, 11],
    keywords: [
      'space weather',
      'solar cycle',
      'solar storm',
      'geomagnetic',
      'thermosphere',
      'ionosphere',
      'NOAA',
      'SWPC',
      'GPS',
    ],
    sections: [
      {
        title: 'Turn up the drag',
        text: 'Solar activity can heat and expand the upper atmosphere. More gas at a given low orbital altitude increases drag. As a satellite loses orbital energy, its orbit shrinks and predicted pass times can shift.',
      },
      {
        title: 'Follow the signal',
        text: 'Changes in the ionosphere can disturb GPS radio signals. Solar activity rises and falls on a roughly 11-year cycle, but individual storms need observations and forecasts. A solar-cycle description from 2019 belongs to that date.',
      },
    ],
    activity: {
      action: 'altitude',
      label: 'Find the lowest orbits',
      text: 'Compare two altitude bands. If the satellites had similar shapes and masses, which group would generally encounter denser air?',
    },
    quiz: {
      question: 'A storm heats the upper atmosphere. What can happen to a satellite at 400 km?',
      choices: [
        'Denser air increases drag',
        'The air disappears from that height',
        'Its mass increases with solar activity',
      ],
      answer: 0,
      explanation:
        'Heating expands the atmosphere upward. The satellite can meet more gas at the same height and lose orbital energy faster.',
    },
    related: ['leo', 'navigation', 'tracking'],
    sources: [
      { title: 'NOAA · Satellite drag', url: 'https://www.swpc.noaa.gov/impacts/satellite-drag' },
      {
        title: 'NOAA · Space weather and GPS',
        url: 'https://www.swpc.noaa.gov/impacts/space-weather-and-gps-systems',
      },
      { title: 'NASA · The solar cycle', url: 'https://spaceplace.nasa.gov/solar-cycles/en/' },
    ],
  },
]
