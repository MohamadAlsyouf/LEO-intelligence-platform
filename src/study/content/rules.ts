import type { Lesson } from '../lessons'

export const rules: Lesson[] = [
  {
    id: 'policy',
    chapter: 'rules',
    title: 'From policy to permission',
    summary:
      'In the United States, setting a goal, funding a program and licensing a flight are separate decisions.',
    pages: [4, 5, 6],
    keywords: [
      'law',
      'legislation',
      'regulation',
      'Congress',
      'executive',
      'authorization',
      'appropriation',
      'licensing',
      'Title 51',
      'SPD-3',
      'export controls',
    ],
    sections: [
      {
        title: 'Set a direction',
        text: 'A presidential directive can set priorities. In 2018, Space Policy Directive 3 addressed space traffic management. Congress can establish programs through authorization laws and make funds available through appropriations.',
      },
      {
        title: 'Follow a law into practice',
        text: 'Chapter 509 of Title 51 in the U.S. Code covers commercial space launches. It gives the transportation secretary licensing authority. The FAA’s commercial space office handles that work within the Department of Transportation.',
      },
      {
        title: 'Split a mission into activities',
        text: 'Consider a commercial imaging mission. The FAA oversees commercial launch and reentry licensing. NOAA reviews private remote sensing systems under its jurisdiction. A radio link can involve FCC licensing. The relevant rules depend on the activity.',
      },
    ],
    activity: {
      action: 'catalog',
      label: 'Choose a payload',
      text: 'Imagine launching that payload for an imaging company. Sort the work into launch, Earth imaging and radio operations. Which questions would go to different agencies?',
    },
    quiz: {
      question: 'Which U.S. agency handles commercial launch vehicle operator licensing?',
      choices: ['NOAA', 'The FCC', 'The FAA'],
      answer: 2,
      explanation:
        'The FAA regulates commercial launches and reentries. A payload’s imaging and radio operations raise separate regulatory questions.',
    },
    related: ['sectors', 'agencies', 'treaty'],
    sources: [
      {
        title: 'GAO · Authorization and appropriations',
        url: 'https://www.gao.gov/products/gao-25-107294',
      },
      {
        title: 'Commerce · Space traffic policy in 2018',
        url: 'https://space.commerce.gov/president-signs-space-traffic-management-policy/',
      },
      { title: 'FAA · Launch licenses and permits', url: 'https://www.faa.gov/space/licenses' },
      {
        title: 'U.S. Code · Commercial space launches',
        url: 'https://uscode.house.gov/us/usc/t51/subtitleV-chapter509.html',
      },
      {
        title: 'NOAA · Remote sensing licensing',
        url: 'https://space.commerce.gov/regulations/commercial-remote-sensing-regulatory-affairs/licensing/',
      },
    ],
  },
  {
    id: 'treaty',
    chapter: 'rules',
    title: 'Who is responsible in space?',
    summary:
      'The 1967 Outer Space Treaty connects private flights, national responsibilities and freedom to explore.',
    pages: [8],
    keywords: [
      'international law',
      'United Nations',
      'UN',
      'Article VI',
      'Article II',
      'Article VIII',
      'ownership',
      'sovereignty',
      'outer space treaty',
      'supervision',
    ],
    sections: [
      {
        title: 'A lander and its landing site',
        text: 'Under Article II a country cannot claim lunar territory by landing there. Article VIII preserves ownership of the hardware sent into space. Owning a lander and claiming the terrain beneath it are different legal questions.',
      },
      {
        title: 'Follow a private mission',
        text: 'Article VI makes states that are parties to the treaty internationally responsible for their national space activities. For a private mission, the appropriate state must authorize the activity and supervise it as it continues.',
      },
    ],
    activity: {
      action: 'rankings',
      label: 'Examine ownership labels',
      text: 'Find an owner code. What other evidence would you need to identify the operator and the state supervising a particular mission?',
    },
    quiz: {
      question:
        'A private company runs a national space activity covered by Article VI. What must the appropriate state party do?',
      choices: [
        'Take ownership of the spacecraft',
        'Authorize and continuously supervise it',
        'Claim the territory it passes over',
      ],
      answer: 1,
      explanation:
        'Article VI requires authorization and continuing supervision for nongovernmental activity. The company can retain its spacecraft.',
    },
    related: ['registration', 'policy', 'partners'],
    sources: [
      {
        title: 'UN Treaty Series · Outer Space Treaty (PDF)',
        url: 'https://treaties.un.org/doc/Publication/UNTS/Volume%20610/volume-610-I-8843-English.pdf',
      },
      {
        title: 'UN · Outer Space Treaty record',
        url: 'https://treaties.un.org/pages/showdetails.aspx?objid=0800000280128cbd',
      },
    ],
  },
  {
    id: 'registration',
    chapter: 'rules',
    title: 'A register and a tracking catalog',
    summary:
      'A UN registration records a space object’s identity and purpose. An orbital catalog helps predict where to find it.',
    pages: [8, 11],
    keywords: [
      'launching state',
      'international law',
      'registration convention',
      'liability convention',
      'rescue agreement',
      'Moon Agreement',
      'treaties',
      'identifier',
      'space object',
    ],
    sections: [
      {
        title: 'Identify the object',
        text: 'Under the Registration Convention the state of registry provides the UN with information including the launch date, general function and basic orbital parameters. Those include inclination, nodal period, apogee and perigee. Predicting a pass needs more detailed, updated data.',
      },
      {
        title: 'Ask where damage occurred',
        text: 'Under the Liability Convention a launching state generally faces absolute liability for damage on Earth’s surface or to aircraft in flight. For damage in orbit to another launching state’s space object, fault matters.',
      },
      {
        title: 'Two more agreements',
        text: 'The Rescue Agreement covers helping spacecraft personnel and returning recovered objects. The Moon Agreement addresses lunar activities and resources. For each treaty, check which states are parties before applying its rules.',
      },
    ],
    activity: {
      action: 'catalog',
      label: 'Compare identifiers',
      text: 'Open a record and compare its NORAD number, international designator and owner code where available. Which identifies a catalog entry, and which links pieces of a launch?',
    },
    quiz: {
      question:
        'Which detail belongs among the orbital parameters reported under the Registration Convention?',
      choices: ['Inclination', 'The next pass over your town', 'Today’s camera pointing angle'],
      answer: 0,
      explanation:
        'Inclination describes the orbital plane. A local pass depends on observer and time. Camera pointing describes attitude.',
    },
    related: ['treaty', 'tracking', 'debris'],
    sources: [
      {
        title: 'UN Treaty Series · Registration Convention (PDF)',
        url: 'https://treaties.un.org/doc/Publication/UNTS/Volume%201023/volume-1023-I-15020-English.pdf',
      },
      {
        title: 'UN Treaty Series · Liability Convention (PDF)',
        url: 'https://treaties.un.org/untc/Pages/doc/Publication/UNTS/Volume%20961/volume-961-I-13810-English.pdf',
      },
      {
        title: 'UN · Rescue Agreement',
        url: 'https://treaties.un.org/Pages/showDetails.aspx?objid=080000028012504f',
      },
      {
        title: 'UN · Moon Agreement',
        url: 'https://treaties.un.org/pages/showDetails.aspx?clang=_en&objid=080000028003b946',
      },
    ],
  },
]
