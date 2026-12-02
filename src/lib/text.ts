/**
 * Utilitaires de texte partagés entre l'interface et l'export PDF.
 *
 * Le rendu écran utilise une police système (Helvetica), tandis que
 * l'export embarque la police standard Helvetica de `pdf-lib`, limitée à
 * l'encodage WinAnsi (cp1252). Les caractères hors de cet encodage doivent
 * donc être remplacés avant l'écriture.
 */

/**
 * Codepoints Unicode supplémentaires de cp1252 (plage 0x80–0x9F), qui ne
 * correspondent pas aux caractères de contrôle de même numéro.
 */
const WIN_ANSI_EXTRAS = new Set([
  0x20ac, // €
  0x201a, // ‚
  0x0192, // ƒ
  0x201e, // „
  0x2026, // …
  0x2020, // †
  0x2021, // ‡
  0x02c6, // ˆ
  0x2030, // ‰
  0x0160, // Š
  0x2039, // ‹
  0x0152, // Œ
  0x017d, // Ž
  0x2018, // ‘
  0x2019, // ’
  0x201c, // “
  0x201d, // ”
  0x2022, // •
  0x2013, // –
  0x2014, // —
  0x02dc, // ˜
  0x2122, // ™
  0x0161, // š
  0x203a, // ›
  0x0153, // œ
  0x017e, // ž
  0x0178, // Ÿ
])

function isWinAnsiCodePoint(codePoint: number): boolean {
  // ASCII imprimable, Latin-1 (hors contrôles) et caractères cp1252 étendus.
  if (codePoint >= 0x20 && codePoint <= 0x7e) return true
  if (codePoint >= 0xa0 && codePoint <= 0xff) return true
  return WIN_ANSI_EXTRAS.has(codePoint)
}

/**
 * Remplace les caractères non encodables en WinAnsi (emoji, CJK, contrôles)
 * par `?`, afin que `pdf-lib` ne lève jamais pendant l'export.
 */
export function sanitizeTextForPdf(text: string): string {
  let result = ''
  for (const char of text) {
    const codePoint = char.codePointAt(0)
    result +=
      codePoint !== undefined && isWinAnsiCodePoint(codePoint) ? char : '?'
  }
  return result
}

/**
 * Découpe un texte multiligne sur `\n`, `\r\n` ou `\r`, en ignorant les
 * lignes vides ou composées uniquement d'espaces. Les espaces internes et
 * de bordure d'une ligne non vide sont conservés.
 */
export function splitTextLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim().length > 0)
}
