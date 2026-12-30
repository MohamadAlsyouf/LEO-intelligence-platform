import type { Lesson } from '../lessons'

export const missions: Lesson[] = [
  {
    id: 'hardware',
    chapter: 'missions',
    title: 'Inside a satellite',
    summary:
      'A space telescope needs a camera. It also needs a whole spacecraft to take one steady picture.',
    pages: [10],
    keywords: [
      'bus',
      'payload',
      'solar panels',
      'battery',
      'thermal',
      'attitude control',
      'telemetry',
      'instruments',
      'antennas',
    ],
    sections: [
      {
        title: 'Give the payload a home',
        text: 'The payload does the mission’s work. A camera might image Earth or a telescope might study stars. The supporting spacecraft bus holds the hardware, supplies power, manages heat and handles commands and data.',
      },
      {
        title: 'Keep the target in view',
        text: 'Attitude describes which way a spacecraft points. Sensors measure its orientation and devices such as reaction wheels turn it. During an eclipse, batteries can power the camera while the solar panels are in shadow.',
      },
    ],
    activity: {
      action: 'layers',
      label: 'Explore object types',
      text: 'Compare the symbols for a payload and a rocket body. The icons show broad classes. They cannot tell you the exact shape, pointing direction or battery charge.',
    },
    quiz: {
      question:
        'A telescope follows its predicted orbit but points away from its target. Which system would you check first?',
      choices: ['Orbit determination', 'Thermal insulation', 'Attitude control'],
      answer: 2,
      explanation:
        'The telescope is in the expected place. Attitude control handles its orientation, which determines where the camera looks.',
    },
    related: ['imaging', 'communications', 'spacecraft'],
    sources: [
      {
        title: 'NASA · Spacecraft platforms',
        url: 'https://www.nasa.gov/smallsat-institute/sst-soa/platforms/',
      },
      {
        title: 'NASA · Webb’s spacecraft bus',
        url: 'https://science.nasa.gov/mission/webb/spacecraft-bus/',
      },
    ],
  },
  {
    id: 'imaging',
    chapter: 'missions',
    title: 'One storm, two views',
    summary: 'Would you watch a hurricane from one spot or map the floodwater it leaves behind?',
    pages: [9, 10],
    keywords: [
      'remote sensing',
      'Earth observation',
      'weather',
      'GOES',
      'Landsat',
      'revisit time',
      'reconnaissance',
      'resolution',
    ],
    sections: [
      {
        title: 'Keep watching the clouds',
        text: 'A GOES weather satellite keeps a broad region in view from GEO. Repeated scans turn the movement of clouds into a time sequence, helping forecasters follow a storm as it builds.',
      },
      {
        title: 'Return for a closer look',
        text: 'Landsat 8 flies about 705 km up. Its instruments measure reflected light and emitted heat. Landsat 9 follows a matching cycle offset by eight days. Clouds can still hide the ground on a scheduled pass.',
      },
    ],
    activity: {
      action: 'geo',
      label: 'Find a steady viewpoint',
      text: 'Imagine a camera on a GEO satellite. Which part of Earth would stay in view? Why would it struggle to see either pole?',
    },
    quiz: {
      question:
        'A forecaster wants to follow one storm over the Caribbean every few minutes. Which view helps most?',
      choices: [
        'A GEO view of the Americas',
        'A single Landsat ground track',
        'A polar crossing once a day',
      ],
      answer: 0,
      explanation:
        'The fixed view keeps the storm within the instrument’s reach between scans. A passing camera soon moves out of range.',
    },
    related: ['geo', 'sso', 'agencies'],
    sources: [
      { title: 'NASA · GOES weather satellites', url: 'https://science.nasa.gov/mission/goes/' },
      { title: 'NASA · Landsat 8', url: 'https://science.nasa.gov/mission/landsat-8/' },
      { title: 'NASA · Landsat 9', url: 'https://science.nasa.gov/mission/landsat-9/' },
    ],
  },
  {
    id: 'communications',
    chapter: 'missions',
    title: 'Follow a radio message',
    summary: 'Two ground stations can talk across an ocean if both can reach the same satellite.',
    pages: [9, 10],
    keywords: [
      'uplink',
      'downlink',
      'transponder',
      'broadcast',
      'internet',
      'latency',
      'relay',
      'antenna',
    ],
    sections: [
      {
        title: 'Take the long way around',
        text: 'A ground antenna sends an uplink. A simple satellite transponder receives the signal, shifts its frequency, amplifies it and sends a downlink. Both ground stations need a clear path to the relay.',
      },
      {
        title: 'Count the delay',
        text: 'One ground-to-GEO-to-ground hop covers at least about 71,600 km. Even at light speed, that takes roughly 0.24 seconds. A reply over the same route doubles the travel time before any processing delays.',
      },
    ],
    activity: {
      action: 'altitude',
      label: 'Compare signal distances',
      text: 'Compare a low satellite with GEO height. Which gives the shorter radio path directly overhead? Which can stay in sight of a fixed dish?',
    },
    quiz: {
      question:
        'A message takes 0.24 seconds through a relay. About how much flight time does a message and immediate reply take by the same route?',
      choices: ['0.12 seconds', '0.48 seconds', '0.24 seconds'],
      answer: 1,
      explanation:
        'The message and reply each travel up and back down. Two hops at 0.24 seconds each add up to nearly half a second.',
    },
    related: ['leo', 'geo', 'ground'],
    sources: [
      {
        title: 'ESA · Satellite telecommunications',
        url: 'https://www.esa.int/articles/about-telecommunications',
      },
      {
        title: 'NASA · Tracking and Data Relay Satellites',
        url: 'https://www.nasa.gov/missions/tdrs/tracking-and-data-relay-satellite-tdrs-generations-of-spacecraft/',
      },
    ],
  },
  {
    id: 'navigation',
    chapter: 'missions',
    title: 'Where am I? Ask a clock',
    summary:
      'A GPS receiver turns signal travel times into a position and a correction to its own clock.',
    pages: [9, 10],
    keywords: [
      'trilateration',
      'timing',
      'pseudorange',
      'GNSS',
      'GPS',
      'PNT',
      'atomic clocks',
      'Galileo',
    ],
    sections: [
      {
        title: 'Measure with light',
        text: 'A satellite broadcasts timing and orbit information. Multiply the apparent travel time by light speed to estimate distance. An error of just one microsecond corresponds to about 300 meters of range error.',
      },
      {
        title: 'Solve four puzzles at once',
        text: 'A typical standalone receiver needs four well-placed satellites. It estimates three position coordinates and its clock offset together. The receiver can do this silently, without sending a request back to space.',
      },
    ],
    activity: {
      action: 'meo',
      label: 'Look for navigation orbits',
      text: 'Look for several orbital planes at similar heights. Picture a receiver on Earth trying to collect signals from widely separated directions.',
    },
    quiz: {
      question:
        'What fourth unknown does a standalone GPS receiver usually solve alongside its three coordinates?',
      choices: ['The speed of light', 'The mass of Earth', 'Its own clock offset'],
      answer: 2,
      explanation:
        'A small clock error shifts all the apparent distances together. Another independent signal lets the receiver estimate that shared offset.',
    },
    related: ['meo', 'weather', 'ground'],
    sources: [
      { title: 'GPS.gov · Trilateration', url: 'https://www.gps.gov/trilateration' },
      { title: 'GPS.gov · GPS and telling time', url: 'https://www.gps.gov/gps-and-telling-time' },
    ],
  },
  {
    id: 'ground',
    chapter: 'missions',
    title: 'Will I see the pass?',
    summary:
      'A pass prediction tells you where to look. Sunlight, sky brightness and the local horizon decide what you might see.',
    pages: [9, 10, 11],
    keywords: [
      'observer',
      'azimuth',
      'elevation',
      'eclipse',
      'rise',
      'set',
      'peak',
      'visibility',
      'horizon',
      'ISS',
    ],
    sections: [
      {
        title: 'Read the sky like a compass',
        text: 'Azimuth is measured clockwise from north. East is 90°. Elevation starts at 0° on a level horizon and reaches 90° straight up. A higher minimum elevation cuts out more of each shallow pass.',
      },
      {
        title: 'Check both sides of twilight',
        text: 'After sunset you can stand in darkness while a high satellite still catches sunlight. For a bright visual pass, look for a sunlit spacecraft against a dark sky. Clouds, buildings and faint reflections can spoil the view.',
      },
    ],
    activity: {
      action: 'ground',
      label: 'Try a pass prediction',
      text: 'Use the same observer and satellite twice. Raise the minimum elevation from 10° to 30°. Which low passes or portions of a pass disappear?',
    },
    quiz: {
      question: 'A predicted pass peaks at 24°. What happens with a 30° minimum elevation?',
      choices: ['The pass is excluded', 'Only its peak is listed', 'Its peak shifts up to 30°'],
      answer: 0,
      explanation:
        'Even at its highest point the object falls below the chosen cutoff. Changing the cutoff changes the list while the orbit stays the same.',
    },
    related: ['orbit', 'tracking', 'communications'],
    sources: [
      {
        title: 'NASA · Spot the Station questions',
        url: 'https://www.nasa.gov/missions/station/spot-the-station-frequently-asked-questions/',
      },
    ],
  },
]
