# Reading orbit tags

Pick an object and ask three questions. How far does it travel from Earth? Which way is its orbit tilted? How does its motion compare with Earth and the Sun? Each tag answers one part of the picture.

A typical Earth imager can be **LEO**, **SSO**, **Polar** and **Retrograde** simultaneously. A geostationary satellite also belongs to **GSO**. Counts across tags overlap. The same tests apply to every object type, including fragments and rocket bodies. The labels alone cannot establish a mission, owner, operational status or planned maneuver.

The terms follow *The Space Briefing Book* (Space Foundation, 2019), printed pages 15–16 and 26. In particular, **HEO** describes a highly elliptical shape. LEO to GEO uses **High** for high Earth orbit to distinguish the two uses of that acronym.

## What the numbers mean

**Perigee** is the closest approach to Earth and **apogee** the most distant. LEO to GEO estimates both heights above the WGS72 equatorial radius from the catalog mean motion and eccentricity. The **period** is 1,440 minutes divided by revolutions per day. **Inclination** is the tilt of the orbit relative to the equator, measured with the direction of motion. **Eccentricity** runs from zero for a circle toward one for increasingly elongated, bound ellipses.

These properties describe an approximate mean orbit at the time of the elements. Advancing the clock changes the simulated position and height above the WGS84 ellipsoid. It leaves the tags unchanged. A fresh element set can change them. LEO to GEO applies the following limits before rounding the values for display.

### Altitude and timing

Each classified object receives one of LEO, MEO, GSO, High or Crossing. GSO takes priority for near-synchronous periods. GEO refines the GSO group.

| Tag | LEO to GEO test | What to look for |
| --- | --- | --- |
| LEO | Perigee above zero and apogee ≤ 2,000 km | The entire path fits the original low-orbit scope. The ISS is a familiar example. |
| MEO | Perigee > 2,000 km and apogee < 35,786 km, outside GSO | GPS satellites take about half a sidereal day to circle Earth. |
| GSO | Period within 2 minutes of 1,436.068 minutes | The orbital period nearly matches Earth's rotation relative to the stars. Inclination and eccentricity can cause apparent motion in the sky. |
| GEO | Period within 30 seconds of a sidereal day, inclination ≤ 0.25° and eccentricity ≤ 0.001 | An ideal geostationary path is circular, equatorial and eastward. A close fit cannot verify station keeping at a specific longitude. |
| High | Perigee > 35,786 km, outside GSO | Even the nearest point is higher than geostationary altitude. |
| Crossing | Remaining orbits outside GSO that span altitude bands | A low perigee is compatible with an apogee far above LEO. |
| Unknown | Invalid period, inclination, eccentricity or apsides, including nonpositive perigee | The mean ellipse fails a physical check. This is independent of the object's catalog type. |

The [ITU Handbook on Small Satellites, §2.3.1](https://www.itu.int/dms_pub/itu-r/opb/hdb/R-HDB-65-2023-PDF-E.pdf#page=19) defines geosynchronous motion by period and geostationary motion by additional geometric requirements. [ESA’s overview](https://www.esa.int/Enabling_Support/Space_Transportation/Types_of_orbits) gives the altitude ranges and [UNLV’s sidereal time notes](https://www.physics.unlv.edu/~jeffery/astro/celestial_sphere/sidereal_solar_time.html) give the mean sidereal day of 86,164.0905 seconds. The tolerances here are LEO to GEO study aids. Statistical catalogs and operational services can group orbits differently.

### Shape and orientation

| Tag | LEO to GEO test | What to look for |
| --- | --- | --- |
| HEO | Eccentricity ≥ 0.5 | The ratio of greatest to least distance from Earth's center is (1 + e)/(1 − e), at least three here. The object slows near apogee. |
| GTO | Prograde, perigee < 2,000 km and apogee strictly between 31,570 and 40,002 km | This resembles the path used to deliver a satellite toward GEO. A discarded upper stage can have the same geometry. |
| Molniya | Period within 20 minutes of half a sidereal day, eccentricity ≥ 0.6, inclination within 3° of 63.435°, argument of perigee within 30° of 270° | Perigee is over the Southern Hemisphere and apogee over the Northern Hemisphere. Slow motion near apogee extends the view of northern latitudes. |
| Polar | Inclination from 80° through 100° | The path passes near both poles. The guide uses a broader 30° convention. LEO to GEO follows ESA’s narrower 10° convention. |
| Retrograde | Inclination above 90° through 180° | The orbit has a westward component relative to an inertial frame centered on Earth. Exactly polar motion sits at the 90° boundary. |
| SSO | Retrograde and estimated nodal drift within 0.02° per day of the mean Sun | A candidate for consistent local solar time at equator crossings in a given direction. |

The GTO bounds come from [ESA Space Environment Statistics](https://sdup.esoc.esa.int/discosweb/statistics/). A strong Molniya match takes priority over GTO because some northern, half-day orbits meet both geometric tests. The argument of perigee measures the angle from the northbound equator crossing to perigee along the path. See [NASA’s orbital catalog](https://science.nasa.gov/earth/earth-observatory/catalog-of-earth-satellite-orbits/) and [NASA’s analysis of Molniya-class orbits](https://ntrs.nasa.gov/citations/19980005937) for the characteristic geometry. A name or an operator's intent plays no role in either test.

## Why a polar orbit can miss the SSO test

Earth bulges at the equator. Its gravity slowly turns many orbital planes. The **ascending node** is the place where an object crosses the equator heading north. The J₂ estimate predicts how quickly that direction moves east or west relative to the stars. At exactly 90° the first-order rate vanishes. Most Sun-synchronous orbits are tilted several degrees past 90° so that their northbound crossings drift east at roughly the same rate as the mean Sun.

LEO to GEO uses the [first-order J₂ model](https://ocw.mit.edu/courses/12-540-principles-of-the-global-positioning-system-spring-2012/2e7e22888dd18714ed32cbd3a592c520_MIT12_540S12_lec5.pdf#page=14) with the same WGS72 constants as the mean ellipse. In the equations below, R is 6,378.135 km, J₂ is 0.001082616, i is inclination and e is eccentricity.

~~~
a = R + (perigee height + apogee height) / 2
p = a (1 − e²)
n = 360° × 1,440 / period in minutes
nodal rate = −1.5 J₂ n (R / p)² cos(i)
~~~

The nodal rate is in degrees per day. The target is +360° per [tropical year](https://aa.usno.navy.mil/faq/leap_years), about +0.98565° per day. The tolerance of 0.02° per day would amount to about 29 minutes of local solar time drift over a year if the difference stayed constant. Exactly equatorial motion has no unique ascending node.

This estimate omits higher-order gravity effects, drag, maneuvers and other perturbations. It cannot confirm a maintained crossing time or a daily revisit to a specific spot. Objects from unrelated missions and debris can meet the same test. Try comparing two orbits at the same inclination and different altitudes. The higher orbit usually turns more slowly when the shape stays the same.

## Reproducing the checks

Run `npm test -- tests/physics/regimes.test.ts` offline. The tests use the supplied ISS check, archived Vallado inputs, a [published circular Sun-synchronous example](https://ai-solutions.com/_freeflyeruniversityguide/j2_perturbation.htm) and controlled boundary cases. For the ISS and CBERS-2 they independently recover the ascending node from SGP4 position and velocity vectors and compare one week of motion with the first-order estimate.
