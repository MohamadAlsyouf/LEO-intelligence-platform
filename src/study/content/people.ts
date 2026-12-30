import type { Lesson } from '../lessons'

export const people: Lesson[] = [
  {
    id: 'sectors',
    chapter: 'people',
    title: 'Who buys a trip to orbit?',
    summary:
      'One flight can serve a public mission, support a private business and depend on a network of suppliers.',
    pages: [2, 13, 14],
    keywords: [
      'space economy',
      'industry',
      'business',
      'jobs',
      'workforce',
      'civil',
      'commercial',
      'national security',
      'commercial crew',
    ],
    sections: [
      {
        title: 'Separate customer from operator',
        text: 'Civil agencies pursue public goals such as science. National security users need capabilities such as secure communications. Companies can sell services to either. In Commercial Crew, NASA buys transportation to the ISS from industry.',
      },
      {
        title: 'Follow the money back to Earth',
        text: 'The space economy includes ground antennas, launch services, navigation receivers and satellite broadcasting. A count of orbiting objects misses much of this work. Compare economic estimates only after checking the year, geography and activities counted.',
      },
    ],
    activity: {
      action: 'rankings',
      label: 'Read catalog rankings',
      text: 'Look at the unit behind a ranking. Could you infer revenue, national spending or workforce size from the number of catalog entries?',
    },
    quiz: {
      question: 'NASA buys an astronaut flight from a private provider. Which description fits?',
      choices: [
        'A civil customer buys a commercial service',
        'The provider becomes a federal agency',
        'The flight automatically becomes military',
      ],
      answer: 0,
      explanation:
        'The customer and the operator play different roles. The same mission can span civil and commercial space.',
    },
    related: ['agencies', 'vehicles', 'policy'],
    sources: [
      {
        title: 'BEA · Measuring the space economy',
        url: 'https://www.bea.gov/data/special-topics/space-economy',
      },
      {
        title: 'NASA · Commercial Crew Program',
        url: 'https://www.nasa.gov/learning-resources/for-kids-and-students/what-is-the-commercial-crew-program/',
      },
    ],
  },
  {
    id: 'agencies',
    chapter: 'people',
    title: 'Who runs the mission?',
    summary: 'Building a satellite, operating it and using its data can be three separate jobs.',
    pages: [3, 4],
    keywords: [
      'US agencies',
      'government',
      'military',
      'intelligence',
      'security',
      'history',
      'NOAA',
      'NASA',
      'Air Force Space Command',
      'weather',
    ],
    sections: [
      {
        title: 'A weather partnership',
        text: 'For the GOES-R weather satellites, NASA manages spacecraft and instrument development and launch services. NOAA operates the satellites. Forecasters use the observations to track storms and warn people on the ground.',
      },
      {
        title: 'A name changed in 2019',
        text: 'The guide names Air Force Space Command. In December 2019 its units formed the foundation of the U.S. Space Force, a military service that prepares forces. U.S. Space Command directs operations using forces from multiple services.',
      },
    ],
    activity: {
      action: 'rankings',
      label: 'Explore owner codes',
      text: 'Pick a catalog owner code. List three roles it might leave unclear, such as builder, operator and end user.',
    },
    quiz: {
      question: 'Who operates the U.S. GOES-R weather satellites after handover?',
      choices: ['The FAA', 'U.S. Space Command', 'NOAA'],
      answer: 2,
      explanation:
        'NOAA operates the weather satellites. NASA contributes spacecraft development and launch expertise.',
    },
    related: ['imaging', 'sectors', 'partners'],
    sources: [
      {
        title: 'NASA · NOAA’s GOES-U mission',
        url: 'https://science.nasa.gov/blogs/goes/2024/06/25/goes-u-weather-satellite-mission-overview/',
      },
      {
        title: 'GAO · Space Command and Space Force roles (PDF)',
        url: 'https://www.gao.gov/assets/gao-22-106055.pdf#page=13',
      },
    ],
  },
  {
    id: 'partners',
    chapter: 'people',
    title: 'A station built in pieces',
    summary:
      'The International Space Station appears as one object in orbit. Follow the hardware and five agency partners emerge.',
    pages: [3, 7, 14],
    keywords: [
      'international cooperation',
      'Roscosmos',
      'Kibo',
      'Kibō',
      'Columbus',
      'Canadarm2',
      'India',
      'Chandrayaan-3',
      'Moon',
      'history',
    ],
    sections: [
      {
        title: 'Walk between laboratories',
        text: 'NASA, Roscosmos, ESA, JAXA and the Canadian Space Agency share the ISS program. A crew member can move from Europe’s Columbus laboratory to Japan’s Kibo. Outside, Canada’s Canadarm2 helps handle visiting cargo vehicles.',
      },
      {
        title: 'Look beyond the station',
        text: 'The ISS partnership is one collaboration among many space programs. In August 2023, India’s ISRO landed Chandrayaan-3’s Vikram lander at high southern lunar latitude. Its Pragyan rover explored the nearby surface.',
      },
    ],
    activity: {
      action: 'iss',
      label: 'Find the ISS',
      text: 'Look at the station’s single catalog entry. If you wanted to credit the makers of a robotic arm and two laboratories, what information would you still need?',
    },
    quiz: {
      question: 'An astronaut runs an experiment inside Kibo. Which partner supplied that laboratory?',
      choices: ['Canada’s CSA', 'Japan’s JAXA', 'Europe’s ESA'],
      answer: 1,
      explanation:
        'Japan contributed Kibo. Canada contributed Canadarm2 and the European Space Agency contributed Columbus.',
    },
    related: ['agencies', 'spacecraft', 'registration'],
    sources: [
      {
        title: 'NASA · ISS partners',
        url: 'https://www.nasa.gov/international-space-station-frequently-asked-questions/',
      },
      {
        title: 'NASA · Station assembly elements',
        url: 'https://www.nasa.gov/international-space-station/international-space-station-assembly-elements/',
      },
      {
        title: 'ISRO · Chandrayaan-3 science',
        url: 'https://www.isro.gov.in/ISRO_EN/Release_of_Chandrayaan-3_science_data_to_the_Scientific_Community.html',
      },
    ],
  },
]
