// Use the catalog's reference object for each station. Docked modules and
// visiting spacecraft can share its elements without being separate stations.
// https://celestrak.org/Norad/elements/table.php?FORMAT=tle&GROUP=stations
export const iss = {
  id: '25544',
  designator: '1998-067A',
  name: 'ISS',
  title: 'International Space Station · Zarya',
}
export const tiangong = {
  id: '48274',
  designator: '2021-035A',
  name: 'Tiangong',
  title: 'China’s Tiangong space station · Tianhe',
}
export const stations = [iss, tiangong]
export const stationById = new Map(stations.map((station) => [station.id, station]))
