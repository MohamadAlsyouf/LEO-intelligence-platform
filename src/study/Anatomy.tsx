import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useId, useState } from 'react'
import './anatomy.css'

type Vehicle = 'satellite' | 'rocket'
type Part = {
  name: string
  detail: string
  // Leader points run from the fixed-size control to the part in drawing coordinates.
  line: [number, number][]
  outline: string
}

const components: Record<Vehicle, Part[]> = {
  satellite: [
    {
      name: 'Solar arrays',
      detail:
        'Solar cells turn sunlight into electricity. Batteries store some of that energy for the trip through Earth’s shadow.',
      line: [
        [77, 28],
        [77, 87],
        [110, 120],
        [110, 150],
      ],
      outline: 'M31 128l162-24.3 14.44 76-162 24.3z M351 80l162-24.3 14.44 76-162 24.3z',
    },
    {
      name: 'Dish antenna',
      detail:
        'The dish directs a narrow radio beam toward a ground station. Accurate pointing helps the receiver collect the signal.',
      line: [
        [297, 28],
        [269, 28],
        [238, 59],
      ],
      outline: 'M185 64C179 49 246 19 253 34Q255 66 230 74Q208 80 185 64Z',
    },
    {
      name: 'Thermal blanket',
      detail:
        'Layers of reflective film slow the transfer of heat by radiation. This helps protect the electronics as sunlight changes.',
      line: [
        [453, 28],
        [352, 28],
        [300, 80],
      ],
      outline: 'M207 83L305 69L334 90L237 104L237 190L207 169Z',
    },
    {
      name: 'Flight computer',
      detail:
        'The computer turns commands into tasks. It can schedule an exposure and store the image until the next radio contact.',
      line: [
        [114, 232],
        [161, 232],
        [205, 188],
        [205, 151],
        [231, 125],
        [261, 125],
      ],
      outline: 'M243 109L284 103V139L243 145Z',
    },
    {
      name: 'Reaction wheel',
      detail:
        'Speeding up a wheel turns the spacecraft the other way. Small adjustments help the camera hold its aim.',
      line: [
        [281, 232],
        [281, 203],
        [263, 185],
        [263, 164],
      ],
      outline: 'M245 164a18 18 0 1 0 36 0a18 18 0 1 0-36 0',
    },
    {
      name: 'Camera payload',
      detail:
        'The camera does the mission’s work. The spacecraft bus supports it with power, pointing, communications and a protective structure.',
      line: [
        [450, 232],
        [389, 232],
        [330, 173],
        [330, 139],
      ],
      outline: 'M286 123Q288 96 311 99L339 112Q357 120 354 144Q351 169 326 167L299 154Q285 146 286 123Z',
    },
  ],
  rocket: [
    {
      name: 'Payload fairing',
      detail:
        'A lightweight shell shields the spacecraft during the climb through dense air. It can split away once the atmosphere thins.',
      line: [
        [59, 28],
        [59, 65],
        [80, 86],
      ],
      outline:
        'M27 130Q58 81 107 81H148L166 91V169L148 179H107Q58 179 27 130Z M61 130Q81 96 110 96H143V164H110Q81 164 61 130Z',
    },
    {
      name: 'Spacecraft payload',
      detail:
        'The satellite rides on an adapter with its panels folded. A separation mechanism releases it once the rocket reaches the planned path.',
      line: [
        [128, 232],
        [128, 199],
        [109, 180],
        [109, 137],
      ],
      outline: 'M83 117L97 108H134V152H97L83 143Z',
    },
    {
      name: 'Upper stage',
      detail:
        'After the lower stage separates, this smaller stage fires. It can build the sideways speed the payload needs to stay in orbit.',
      line: [
        [234, 28],
        [234, 73],
        [254, 93],
        [254, 130],
      ],
      outline: 'M166 91H281V169H166Z',
    },
    {
      name: 'Oxidizer tank',
      detail:
        'The rocket carries its own oxidizer, such as liquid oxygen. That lets its engine burn fuel in the vacuum of space.',
      line: [
        [323, 232],
        [323, 195],
        [350, 168],
        [350, 136],
      ],
      outline: 'M326 101H367C399 101 399 159 367 159H326C294 159 294 101 326 101Z',
    },
    {
      name: 'Fuel tank',
      detail:
        'Fuel travels through a separate feed line. The engine combines it with oxidizer in the combustion chamber to produce hot gas.',
      line: [
        [434, 28],
        [434, 77],
        [429, 82],
        [429, 125],
      ],
      outline: 'M417 101H447C477 101 477 159 447 159H417C387 159 387 101 417 101Z',
    },
    {
      name: 'Engine nozzle',
      detail:
        'The bell lets hot gas expand and accelerate as it leaves the engine. Sending mass backward pushes the rocket forward.',
      line: [
        [501, 232],
        [501, 187],
        [518, 170],
        [518, 150],
      ],
      outline:
        'M499 104Q506 96 533 92V130Q506 126 499 118Z M499 142Q506 134 533 130V168Q506 164 499 156Z',
    },
  ],
}

type Paint = (key: string) => string

function Materials({ id }: { id: string }) {
  const metals = {
    silver: ['#8091a4', '#eff6fa', '#c6d3dd', '#78899b', '#3f536b', '#8496a8'],
    steel: ['#283541', '#96acc0', '#506378', '#303f54', '#151d26', '#54677b'],
    gold: ['#9c541e', '#ffe59a', '#dfa644', '#bb6f20', '#753910', '#d18d36'],
    oxygen: ['#407591', '#d5f2ff', '#80caeb', '#438db5', '#184169', '#347497'],
    fuel: ['#227b6b', '#b3fff0', 'var(--accent)', '#27a58c', '#145343', '#25937e'],
  }
  return (
    <defs>
      {Object.entries(metals).map(([name, colors]) => (
        <linearGradient key={name} id={`${id}-${name}`} x2="0" y2="1">
          {colors.map((color, i) => (
            <stop key={color} offset={i / 5} stopColor={color} />
          ))}
        </linearGradient>
      ))}
      <radialGradient id={`${id}-glass`} cx=".34" cy=".3" r=".76">
        <stop stopColor="#6ad7ff" />
        <stop offset=".18" stopColor="#2a7ab6" />
        <stop offset=".52" stopColor="#0e305b" />
        <stop offset=".83" stopColor="#030917" />
        <stop offset="1" stopColor="#29548c" />
      </radialGradient>
      <pattern id={`${id}-foil`} width="28" height="23" patternUnits="userSpaceOnUse">
        <path fill="#d89732" d="M0 0H28V23H0Z" />
        <path fill="#ffdb77" d="M0 0L17 6L7 10ZM16 16L28 10V20ZM2 20L9 23H0Z" />
        <path fill="#a46018" d="M7 10L17 6L22 13ZM0 0V17L7 10ZM13 23L16 16L28 23Z" />
        <path fill="#824414" d="M22 13L28 4V10ZM7 10L16 16L2 20Z" />
        <path
          fill="none"
          stroke="#fff1af"
          strokeWidth=".75"
          d="M0 17L7 10L17 6L19 0M16 16L22 13L28 10M2 20L13 23"
        />
      </pattern>
      <pattern id={`${id}-cells`} width="9" height="8" patternUnits="userSpaceOnUse">
        <path fill="#123e80" stroke="#9bbbdc" strokeWidth=".55" d="M0 1L1 0H8L9 1V7L8 8H1L0 7Z" />
        <path stroke="#608cc4" strokeWidth=".5" d="M3 0V8M6 0V8" />
      </pattern>
      <pattern id={`${id}-grid`} width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="9" cy="9" r=".86" fill="#677f96" opacity=".32" />
      </pattern>
    </defs>
  )
}

function SolarWing({ paint }: { paint: Paint }) {
  return (
    <g>
      <rect width="162" height="76" fill="#111f30" stroke="#c3cad2" strokeWidth="1.5" />
      {[0, 54, 108].map((x) => (
        <g key={x} transform={`translate(${x + 2} 2)`}>
          <rect width="50" height="72" fill={paint('cells')} stroke="#d0d8df" strokeWidth=".7" />
          <path stroke="#a49a7e" strokeWidth=".9" d="M25 0V72M0 36H50" />
          <path fill="#91caff" opacity=".16" d="M0 0H50V8L0 44Z" />
          <path fill="#051936" opacity=".36" d="M50 28V72H0V64Z" />
        </g>
      ))}
      {[54, 108].map((x) => (
        <path key={x} stroke="#eabc70" strokeWidth="5" d={`M${x} 5v6m0 54v6`} />
      ))}
    </g>
  )
}

function Satellite({ paint }: { paint: Paint }) {
  return (
    <g strokeLinejoin="round">
      <path d="M174 146L384 114" stroke="#162331" strokeWidth="19" />
      <path d="M174 146L384 114" stroke="#b7c4cb" strokeWidth="12" />
      <path d="M174 149L384 117" stroke="#455566" strokeWidth="7" />
      <path d="M174 142L384 110" stroke="#f2f7f9" strokeWidth="2.5" />
      <g transform="matrix(1 -.15 .19 1 31 128)">
        <SolarWing paint={paint} />
      </g>
      <g transform="matrix(1 -.15 .19 1 351 80)">
        <SolarWing paint={paint} />
      </g>
      <path fill={paint('foil')} stroke="#e0b05e" d="M207 83L305 69L334 90L237 104V190L207 169Z" />
      <path fill="#4d270a" opacity=".4" d="M207 83L237 104V190L207 169Z" />
      <path
        fill="none"
        stroke="#ffe394"
        strokeWidth="1.6"
        d="M208 84L237 104L334 90M253 76L282 97M208 146L237 167"
      />
      <path stroke="#adb9c3" strokeWidth="8" d="M208 141L211 157" />
      <path stroke="#b78b45" strokeWidth="9" d="M343 109L346 125" />
      <g transform="matrix(1 -.145 0 1 237 104)">
        <rect width="97" height="86" fill="#111d28" stroke="#c6d4df" strokeWidth="3" />
        <path stroke="#83909b" strokeWidth="2" d="M49 1V85M2 43H96" />
        <path stroke="#c6a565" d="M2 1H95V84H2Z" strokeWidth="1" strokeDasharray="1 5" fill="none" />
        <rect x="7" y="6" width="39" height="34" fill="#596b79" />
        {[7, 15, 23, 31].map((y) => (
          <g key={y} transform={`translate(8 ${y})`}>
            <rect width="37" height="6" fill={paint('silver')} />
            <path stroke="#263544" strokeWidth="3.6" d="M4 3H24" strokeDasharray="4 1" />
            <path stroke="#e5ad48" strokeWidth="3.6" d="M27 3H35" strokeDasharray="1 1" />
          </g>
        ))}
        <rect x="7" y="46" width="38" height="34" rx="4" fill="#576677" />
        <circle cx="26" cy="64" r="17" fill={paint('steel')} stroke="#d9e4f1" />
        <circle cx="26" cy="64" r="12" fill="#182535" stroke="#abbccf" strokeWidth="3" />
        <path stroke="#8394a0" strokeWidth="3" d="M26 53V75M15 64H37" />
        <circle cx="26" cy="64" r="5" fill={paint('gold')} />
        <path
          stroke="#c68537"
          strokeWidth="2"
          fill="none"
          d="M47 9H56V71Q56 79 63 79H84M44 64H53V75Q53 82 61 82H85"
        />
        <path stroke="#a1acb8" strokeWidth="10" d="M64 71H91" strokeDasharray="3 1" />
      </g>
      <g transform="rotate(-24 219 49)">
        <path fill={paint('steel')} d="M214 69H225L228 90H211Z" />
        <rect x="207" y="84" width="25" height="5" rx="2" fill={paint('gold')} />
        <path fill={paint('silver')} stroke="#8a9aaa" d="M182 49Q189 74 219 76Q249 74 256 49Z" />
        <ellipse
          cx="219"
          cy="49"
          rx="37"
          ry="13"
          fill={paint('steel')}
          stroke="#e6f5ff"
          strokeWidth="2"
        />
        <path stroke="#d4e0ed" strokeWidth="1.5" fill="none" d="M184 49L219 22L254 49M219 22V60" />
        <rect x="214" y="16" width="10" height="11" rx="2" fill={paint('gold')} stroke="#f7d28c" />
      </g>
      <path
        fill={paint('silver')}
        stroke="#b9c3c8"
        d="M311 99Q285 97 286 123T299 154L326 167L339 112Z"
      />
      <path
        fill="none"
        stroke="#4b5c70"
        strokeWidth="4"
        d="M318 102C293 99 285 146 306 157M324 105C300 104 291 150 312 160"
      />
      <ellipse
        cx="330"
        cy="139"
        rx="24"
        ry="28"
        fill={paint('steel')}
        stroke="#c1cedd"
        strokeWidth="2"
      />
      <ellipse cx="330" cy="139" rx="19" ry="23" fill="#091528" stroke="#8c9bae" strokeWidth="1.4" />
      <ellipse cx="330" cy="139" rx="15" ry="19" fill={paint('glass')} stroke="#5788af" />
      <path fill="none" stroke="#b4ecff" strokeWidth="2" d="M320 130Q326 120 333 125" />
      <ellipse cx="334" cy="147" rx="4" ry="6" fill="#815fcb" opacity=".4" />
    </g>
  )
}

function EngineBell({ paint }: { paint: Paint }) {
  return (
    <g>
      <path
        fill={paint('steel')}
        stroke="#9ba9b5"
        d="M0 0H11V7Q17 13 23 11Q32 2 57 0V38Q32 36 23 27Q17 25 11 31V38H0Z"
      />
      <path
        fill="none"
        stroke="#9daebe"
        strokeWidth="1.4"
        d="M14 9V29M21 11V27M28 8V30M36 5V33M46 2V36M55 0V38"
      />
      <path fill="none" stroke="#f1c279" strokeWidth="2" d="M6 5H14V11H21V27H14V33H6" />
      <path fill="none" stroke="#141f2c" strokeWidth="3" d="M2 11H10M2 27H10" />
      <ellipse cx="57" cy="19" rx="2" ry="19" fill="#07111d" stroke="#95a4b1" />
    </g>
  )
}

function Rocket({ paint }: { paint: Paint }) {
  return (
    <g strokeLinejoin="round">
      <path
        fill={paint('silver')}
        stroke="#b7c4d1"
        d="M27 130Q58 81 107 81H148L166 91V169L148 179H107Q58 179 27 130Z"
      />
      <path fill="none" stroke="#566578" strokeWidth="2" d="M52 101Q45 130 52 159M148 81V179" />
      <path
        fill={paint('steel')}
        stroke="#f8d999"
        strokeWidth="2"
        d="M61 130Q81 96 110 96H143V164H110Q81 164 61 130Z"
      />
      <path
        fill="none"
        stroke="#a8b8c6"
        strokeWidth="1.1"
        d="M74 113Q82 129 74 147M91 101V159M110 96V164M128 96V164"
      />
      <path fill="#111c2a" stroke="#d1dde5" strokeWidth="1.5" d="M129 114L143 102V158L129 146Z" />
      <rect x="93" y="110" width="40" height="40" fill={paint('foil')} stroke="#e8c772" />
      <path fill={paint('silver')} d="M81 120H99V140H81Z" />
      <path fill={paint('cells')} stroke="#a9c2e0" d="M95 107H132V119H95ZM95 141H132V153H95Z" />
      <path stroke="#a6c7e7" strokeWidth="2" d="M81 117V143" />
      <path fill={paint('silver')} stroke="#adbcca" d="M166 91H481V169H166Z" />
      <path
        fill="#172333"
        stroke="#f6dfa4"
        strokeWidth="1.7"
        d="M171 98H276V162H171ZM297 98H476V162H297Z"
      />
      <path fill={paint('steel')} d="M173 101H226V159H173Z" />
      <rect x="175" y="102" width="28" height="56" rx="12" fill={paint('oxygen')} />
      <rect x="205" y="102" width="19" height="56" rx="9" fill={paint('fuel')} />
      <path stroke="#c7d7e7" d="M174 130H225M176 111H223M176 149H223" />
      <path
        stroke="#748492"
        strokeWidth="2"
        fill="none"
        d="M228 100L242 160L256 100L270 160M228 160L242 100L256 160L270 100"
      />
      <g transform="translate(224 108) scale(.82 1.16)">
        <EngineBell paint={paint} />
      </g>
      <rect x="281" y="91" width="11" height="78" fill={paint('steel')} />
      <path stroke="#ffc669" strokeWidth="1.6" d="M283 92V168M290 92V168" />
      <path
        fill={paint('oxygen')}
        stroke="#95dbff"
        d="M326 101H367C399 101 399 159 367 159H326C294 159 294 101 326 101Z"
      />
      <path
        fill={paint('fuel')}
        stroke="var(--accent-soft)"
        d="M417 101H447C477 101 477 159 447 159H417C387 159 387 101 417 101Z"
      />
      <path
        fill="none"
        stroke="#172232"
        opacity=".52"
        strokeWidth="1.6"
        d="M326 101Q316 130 326 159M367 101Q357 130 367 159M417 101Q408 130 417 159M447 101Q438 130 447 159"
      />
      <path
        fill="none"
        stroke="#d7ebfb"
        strokeWidth="1.3"
        d="M331 101V159M372 102V158M421 101V159M451 102V158"
      />
      <path fill="none" stroke="#abdcf3" strokeWidth="3" d="M391 130H393V100H472V113H481" />
      <path fill="none" stroke="var(--accent)" strokeWidth="3" d="M470 130H474V148H481" />
      <path stroke="#1c2836" d="M162 90V170M168 91V169M295 92V168M478 92V168" />
      <path
        stroke="#202c3c"
        strokeWidth="1.8"
        strokeDasharray="1.3 5"
        d="M167 94H480M167 166H480M151 84V176"
      />
      <g transform="translate(476 92)">
        <EngineBell paint={paint} />
      </g>
      <g transform="translate(476 130)">
        <EngineBell paint={paint} />
      </g>
    </g>
  )
}

function Locator({ vehicle }: { vehicle: Vehicle }) {
  const id = useId()
  const [active, setActive] = useState(0)
  const parts = components[vehicle]
  const selected = parts[active]
  const paint = (key: string) => `url(#${id}-${key})`
  const step = (by: number) => setActive((from) => (from + by + parts.length) % parts.length)
  return (
    <figure
      aria-label={vehicle === 'satellite' ? 'Satellite component locator' : 'Launch vehicle cutaway'}
    >
      <div className="ga-stage">
        <div className="ga-plate">
          <svg aria-hidden="true" viewBox="0 0 560 260" fill="none">
            <Materials id={id} />
            <rect width="560" height="260" fill={paint('grid')} />
            <path stroke="#31465c" strokeWidth="1" strokeDasharray="3 6" d="M0 130H560" />
            <path
              stroke="#4b6276"
              strokeWidth="1.3"
              d="M6 18V6H18M542 6H554V18M6 242V254H18M542 254H554V242"
            />
            {vehicle === 'satellite' ? <Satellite paint={paint} /> : <Rocket paint={paint} />}
            <path
              d={selected.outline}
              fill="var(--accent)"
              fillOpacity=".12"
              fillRule="evenodd"
              stroke="var(--accent)"
              strokeWidth="1.7"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
            {parts.map(({ name, line }, index) => {
              const [x, y] = line[line.length - 1]
              const chosen = active === index
              return (
                <g key={name} strokeLinejoin="round" color={chosen ? 'var(--accent)' : '#a6dafa'}>
                  <polyline
                    points={line.join(' ')}
                    stroke="#04080fcc"
                    strokeWidth="3.4"
                    vectorEffect="non-scaling-stroke"
                  />
                  <polyline
                    points={line.join(' ')}
                    stroke="currentColor"
                    strokeWidth={chosen ? 1.75 : 1}
                    vectorEffect="non-scaling-stroke"
                  />
                  {chosen && <circle cx={x} cy={y} r="10" stroke="currentColor" strokeWidth="1.5" />}
                  <circle
                    cx={x}
                    cy={y}
                    r={chosen ? 5 : 4}
                    fill="currentColor"
                    stroke="#07121d"
                    strokeWidth="1.8"
                  />
                </g>
              )
            })}
          </svg>
          {parts.map(({ name, line }, index) => (
            <button
              key={name}
              type="button"
              className="ga-pin"
              title={name}
              aria-label={`${index + 1}. ${name}`}
              aria-pressed={index === active}
              onClick={() => setActive(index)}
              style={{ left: `${(line[0][0] * 100) / 560}%`, top: `${(line[0][1] * 100) / 260}%` }}
            >
              <span>{index + 1}</span>
            </button>
          ))}
        </div>
      </div>
      <figcaption>
        <div className="ga-description" aria-live="polite" aria-atomic="true">
          <span className="ga-index">
            0{active + 1} / 0{parts.length}
          </span>
          <strong>{selected.name}</strong>
          <span className="ga-detail">{selected.detail}</span>
        </div>
        <div className="ga-step">
          <button type="button" aria-label="Previous component" onClick={() => step(-1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next component" onClick={() => step(1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </figcaption>
    </figure>
  )
}

export function Anatomy({ vehicle }: { vehicle: Vehicle }) {
  return (
    <div className="guide-anatomy">
      <Locator key={vehicle} vehicle={vehicle} />
    </div>
  )
}
