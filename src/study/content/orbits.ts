import type { Lesson } from '../lessons'

const earthOrbits = {
  title: 'NASA · Catalog of Earth satellite orbits',
  url: 'https://science.nasa.gov/earth/earth-observatory/catalog-of-earth-satellite-orbits/',
}
const families = {
  title: 'ESA · Types of orbits',
  url: 'https://www.esa.int/articles/about-us/directorates/space-transportation/types-of-orbits',
}
const kepler = {
  title: 'NASA · Orbits and Kepler’s laws',
  url: 'https://science.nasa.gov/solar-system/orbits-and-keplers-laws/',
}

// The synchronous lesson has two examples, each with its own atlas filter.
export const geoActivity: Lesson['activity'] = {
  action: 'geo',
  label: 'Explore GEO',
  text: 'Choose a geostationary satellite and inspect its ground track. How far does it move from one point on the equator?',
}

export const orbits: Lesson[] = [
  {
    id: 'orbit',
    chapter: 'orbits',
    title: 'How to fall around Earth',
    summary:
      'A satellite falls continuously. Its sideways motion keeps the curving surface out of reach.',
    pages: [9],
    keywords: ['gravity', 'free fall', 'Kepler', 'velocity', 'ellipse', 'orbital mechanics'],
    sections: [
      {
        title: 'Float inside a falling room',
        text: 'Release a pencil inside the International Space Station. The pencil, the crew and the station all accelerate toward Earth together. That shared free fall makes the pencil appear to float.',
      },
      {
        title: 'Read the shape',
        text: 'In a simple orbital model, Earth’s center sits at one focus of an ellipse. The satellite moves fastest at perigee, its closest point, and slowest at apogee, its farthest point.',
      },
      {
        title: 'Cross a boundary',
        text: 'A point on a map shows where the object is now. LEO to GEO uses the whole orbit to name its altitude range. Crossing means that perigee and apogee straddle a boundary. High means even the low point is above geostationary altitude. Unknown means the available elements do not support a classification.',
      },
      {
        title: 'Combine the labels',
        text: 'One satellite can fly low, pass near the poles and keep a consistent local solar time. It can carry several tags at once. LEO describes height, Polar describes tilt and SSO describes timing.',
      },
    ],
    activity: {
      action: 'iss',
      label: 'Inspect the ISS',
      text: 'Compare perigee and apogee. A small gap relative to the distance from Earth’s center means a nearly circular orbit.',
    },
    quiz: {
      question: 'Why can an astronaut let go of a pencil and see it hover?',
      choices: [
        'Gravity ends below the station',
        'Both fall together around Earth',
        'The station spins to cancel gravity',
      ],
      answer: 1,
      explanation:
        'Gravity bends both paths by nearly the same amount. The pencil barely moves relative to the astronaut.',
    },
    related: ['leo', 'heo', 'rocket'],
    sources: [
      kepler,
      {
        title: 'NASA · Microgravity',
        url: 'https://www.nasa.gov/learning-resources/for-kids-and-students/what-is-microgravity-2/',
      },
    ],
  },
  {
    id: 'leo',
    chapter: 'orbits',
    title: 'LEO · Close and quick',
    summary: 'In low Earth orbit, the view changes fast. A camera gets a close look and then moves on.',
    pages: [9, 10],
    keywords: ['2000 km', '2,000 km', 'space station', 'constellation', 'latency', 'coverage'],
    sections: [
      {
        title: 'A short lap',
        text: 'LEO generally extends up to about 2,000 km above Earth. Near 400 km, a circular orbit takes about 93 minutes. That gives a crew roughly 16 trips around the planet each day.',
      },
      {
        title: 'Trade distance for coverage',
        text: 'A short radio path cuts signal travel time. Each low satellite sees a smaller patch of Earth than a high one, so continuous regional service can require many satellites taking turns.',
      },
    ],
    activity: {
      action: 'leo',
      label: 'Explore LEO',
      text: 'Pick a low, nearly circular orbit. Divide 1,440 minutes by its period to estimate how many laps it makes in one day.',
    },
    quiz: {
      question: 'A satellite takes 96 minutes per lap. About how many laps fit in a day?',
      choices: ['15', '24', '10'],
      answer: 0,
      explanation:
        'A day has 24 × 60 = 1,440 minutes. Dividing by 96 gives 15 laps. Earth turns underneath each one.',
    },
    related: ['meo', 'communications', 'weather'],
    sources: [families, earthOrbits],
  },
  {
    id: 'meo',
    chapter: 'orbits',
    title: 'MEO · A wider view',
    summary:
      'Navigation satellites use the middle ground between rapid low passes and a day-long orbit.',
    pages: [9, 10],
    keywords: ['GPS', '20,200 km', 'navigation satellites', 'semisynchronous', 'semi-synchronous'],
    sections: [
      {
        title: 'Look between two bands',
        text: 'Medium Earth orbit spans the region above LEO and below geostationary altitude. A higher circular orbit has a longer path and a lower orbital speed. Both lengthen the lap.',
      },
      {
        title: 'The GPS example',
        text: 'GPS satellites fly about 20,200 km up and circle Earth twice per sidereal day. Several orbital planes let a receiver see satellites in different directions at once.',
      },
    ],
    activity: {
      action: 'meo',
      label: 'Explore MEO',
      text: 'Look for a period near 718 minutes. Compare it with a low satellite’s period. Which completes more laps during a workday?',
    },
    quiz: {
      question: 'A nearly circular orbit takes about 12 hours. Which is the closest match?',
      choices: [
        'A low space station',
        'A geostationary weather satellite',
        'A GPS navigation satellite',
      ],
      answer: 2,
      explanation:
        'GPS satellites take just under half a day per orbit. A low station takes about 1½ hours and a geostationary satellite nearly 24.',
    },
    related: ['navigation', 'leo', 'geo'],
    sources: [families, { title: 'GPS.gov · Space segment', url: 'https://www.gps.gov/space-segment' }],
  },
  {
    id: 'geo',
    chapter: 'orbits',
    title: 'GSO and GEO · Keeping time',
    summary:
      'Matching Earth’s spin sets the period. Staying above one longitude also takes the right shape and tilt.',
    pages: [9, 10],
    keywords: ['35,786 km', 'sidereal day', 'equator', 'equatorial', 'longitude', 'weather'],
    sections: [
      {
        title: 'Match the clock',
        text: 'A geosynchronous orbit (GSO) takes one sidereal day, about 23 hours 56 minutes. That is one Earth turn relative to distant stars. An inclined GSO can trace a figure eight on the map.',
      },
      {
        title: 'Hold a spot in the sky',
        text: 'An ideal geostationary orbit (GEO) is circular, equatorial and eastbound, about 35,786 km up. A rooftop dish can stay aimed in one direction. Real spacecraft make small corrections to stay near their assigned slots.',
      },
    ],
    activity: {
      action: 'gso',
      label: 'Explore GSO',
      text: 'Find an object with a period near 1,436 minutes. Check its inclination. Would a fixed antenna see it drift north and south?',
    },
    quiz: {
      question: 'An orbit takes one sidereal day and tilts 12° to the equator. What fits?',
      choices: ['Geosynchronous only', 'Geosynchronous and geostationary', 'Geostationary only'],
      answer: 0,
      explanation:
        'The period qualifies it for GSO. A 12° tilt carries it above and below the equator, ruling out a fixed point overhead.',
    },
    related: ['communications', 'imaging', 'heo'],
    sources: [earthOrbits, families],
  },
  {
    id: 'polar',
    chapter: 'orbits',
    title: 'Polar · Let Earth turn',
    summary: 'Fly nearly north to south and the spinning Earth brings new terrain beneath the sensor.',
    pages: [9],
    keywords: ['inclination', 'latitude', 'coverage', 'mapping', 'retrograde', '90 degrees'],
    sections: [
      {
        title: 'Tilt the plane',
        text: 'Inclination measures orbital tilt relative to the equator. An orbit at 90° passes over both poles. A near-polar orbit at 98° is retrograde and its centerline reaches about 82° latitude.',
      },
      {
        title: 'Build a map in strips',
        text: 'A sensor can see to either side of the ground track. This strip is its swath. As Earth rotates between laps, successive swaths can fill in gaps across the globe.',
      },
    ],
    activity: {
      action: 'polar',
      label: 'Explore polar orbits',
      text: 'Choose a near-polar satellite and inspect its ground track. Compare the northern reach with the ISS at roughly 52° inclination.',
    },
    quiz: {
      question: 'Why does a polar camera often see a new strip of land on the next lap?',
      choices: [
        'Its orbit grows by one swath',
        'Earth rotates below the orbit',
        'Its inclination reverses each lap',
      ],
      answer: 1,
      explanation:
        'Earth carries the terrain eastward while the satellite circles in nearly the same plane. The next track falls farther west on the map.',
    },
    related: ['sso', 'imaging', 'ground'],
    sources: [families, earthOrbits],
  },
  {
    id: 'sso',
    chapter: 'orbits',
    title: 'SSO · Chase the light',
    summary:
      'For a fair comparison of two images, try to catch the landscape at the same local solar time.',
    pages: [9, 10],
    keywords: [
      'sun synchronous',
      'sunsynchronous',
      'precession',
      'Landsat',
      'repeat cycle',
      'illumination',
      'equator crossing',
    ],
    sections: [
      {
        title: 'Use Earth’s bulge',
        text: 'Earth bulges at the equator. Its uneven pull slowly turns an orbit’s plane. At a carefully chosen height and tilt, the plane turns about one degree per day, keeping pace with Earth’s journey around the Sun.',
      },
      {
        title: 'Two different clocks',
        text: 'In a Sun-synchronous orbit, crossings of the equator in the same direction occur at nearly the same local solar time. Returning to the same patch of ground can take days. Landsat 8 repeats its track every 16 days.',
      },
    ],
    activity: {
      action: 'sso',
      label: 'Explore SSO candidates',
      text: 'Check the inclination and height of two candidates. Near-polar tilt is a clue. Confirming Sun synchronism requires checking how the plane turns over time.',
    },
    quiz: {
      question: 'What does Sun synchronism help keep consistent on matching passes?',
      choices: [
        'The calendar date of each image',
        'The longitude below the satellite',
        'The local solar time of observation',
      ],
      answer: 2,
      explanation:
        'The orbital plane turns with the Sun’s apparent yearly motion. Similar lighting helps reveal changes on the ground, though seasons still matter.',
    },
    related: ['polar', 'imaging', 'weather'],
    sources: [
      earthOrbits,
      { title: 'NASA · Landsat 8', url: 'https://science.nasa.gov/mission/landsat-8/' },
    ],
  },
  {
    id: 'heo',
    chapter: 'orbits',
    title: 'HEO · A long look north',
    summary: 'An elongated orbit can keep a satellite in view for hours over high latitudes.',
    pages: [9],
    keywords: ['Molniya', 'eccentric', 'dwell time', 'apsides', 'apogee', 'perigee', '63.4 degrees'],
    sections: [
      {
        title: 'Spend time near apogee',
        text: 'Here HEO means highly elliptical orbit. Imagine marking a position every ten minutes. The marks crowd together near apogee, where the spacecraft moves slowly, and spread apart near perigee.',
      },
      {
        title: 'Serve high latitudes',
        text: 'A Molniya orbit takes about 12 hours and tilts about 63.4°. With apogee over the Northern Hemisphere, it offers long views of places where a geostationary satellite sits low on the horizon.',
      },
      {
        title: 'Transfer to GEO',
        text: 'A geostationary transfer orbit (GTO) uses a long ellipse for a different purpose. A rocket delivers the payload to a low perigee and a high apogee. Near apogee, the spacecraft can fire its engine to raise perigee.',
      },
    ],
    activity: {
      action: 'heo',
      label: 'Explore elliptical orbits',
      text: 'Compare an object’s current altitude with its perigee and apogee. Would one altitude measurement tell you how far it travels from Earth?',
    },
    quiz: {
      question: 'Where would equally timed position marks bunch up on an elliptical orbit?',
      choices: ['Near perigee', 'Near apogee', 'At each equator crossing'],
      answer: 1,
      explanation:
        'Kepler’s second law gives equal swept areas in equal times. Farther from Earth the radius is larger, so the spacecraft covers a shorter arc.',
    },
    related: ['orbit', 'geo', 'communications'],
    sources: [earthOrbits, kepler, families],
  },
]
