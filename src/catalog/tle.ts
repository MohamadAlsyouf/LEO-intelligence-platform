// Fixed columns and the NORAD modulo-10 check. Only legacy, decimal-ID TLEs
// are supported. GP ingestion never converts elements into this format.
export function validateTLE(line1: string, line2: string): void {
  for (const [i, line] of [line1, line2].entries()) {
    if (
      typeof line !== 'string' ||
      line.length !== 69 ||
      !line.startsWith(i === 0 ? '1 ' : '2 ') ||
      !/^[ 0-9A-Z.+-]+$/.test(line) ||
      !/^ *\d+$/.test(line.slice(2, 7)) ||
      Number(line.slice(2, 7)) === 0 ||
      !/\d/.test(line[68])
    ) {
      throw new Error('Invalid fixed-width TLE')
    }
    let sum = 0
    for (let n = 0; n < 68; n++) {
      const digit = line.charCodeAt(n) - 48
      if (digit >= 0 && digit <= 9) sum += digit
      else if (line[n] === '-') sum++
    }
    if (sum % 10 !== Number(line[68])) throw new Error('Invalid TLE checksum')
  }
  if (line1.slice(2, 7) !== line2.slice(2, 7)) throw new Error('Mismatched TLE identity')
}
