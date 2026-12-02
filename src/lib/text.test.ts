import { describe, expect, it } from 'vitest'
import { sanitizeTextForPdf, splitTextLines } from './text'

describe('splitTextLines', () => {
  it('découpe sur les retours à la ligne', () => {
    expect(splitTextLines('Première\nDeuxième\nTroisième')).toEqual([
      'Première',
      'Deuxième',
      'Troisième',
    ])
  })

  it('accepte les fins de ligne Windows et anciennes', () => {
    expect(splitTextLines('a\r\nb\rc')).toEqual(['a', 'b', 'c'])
  })

  it('conserve les lignes vides, y compris les lignes d’espaces', () => {
    expect(splitTextLines('a\n\n  \nb')).toEqual(['a', '', '  ', 'b'])
    expect(splitTextLines('')).toEqual([''])
    expect(splitTextLines('\n\n')).toEqual(['', '', ''])
  })

  it('conserve les espaces internes et en bordure d’une ligne non vide', () => {
    expect(splitTextLines('  a  b  \n c ')).toEqual(['  a  b  ', ' c '])
  })
})

describe('sanitizeTextForPdf', () => {
  it('conserve l’ASCII et les accents français', () => {
    const text = 'ÀéèêëîïôöùûüçÇœŒÿŸ – “guillemets” …'
    expect(sanitizeTextForPdf(text)).toBe(text)
  })

  it('conserve les caractères WinAnsi usuels', () => {
    expect(sanitizeTextForPdf('€ •’“”–—™')).toBe('€ •’“”–—™')
  })

  it('remplace les emoji et les caractères CJK par ?', () => {
    expect(sanitizeTextForPdf('Salut 😀')).toBe('Salut ?')
    expect(sanitizeTextForPdf('你好')).toBe('??')
    expect(sanitizeTextForPdf('a👍b')).toBe('a?b')
  })

  it('remplace les caractères de contrôle par ?', () => {
    expect(sanitizeTextForPdf('a\u0000b\tc')).toBe('a?b?c')
    expect(sanitizeTextForPdf('a\nb')).toBe('a?b')
  })

  it('laisse une chaîne vide inchangée', () => {
    expect(sanitizeTextForPdf('')).toBe('')
  })
})
