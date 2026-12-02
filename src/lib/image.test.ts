import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clampNormalizedRect,
  fileToSignatureImage,
  makeSignature,
  type SignatureImage,
} from './image'

const PNG_DATA_URL = 'data:image/png;base64,AAAA'

function makeFile(name: string, type: string): File {
  return new File(['contenu'], name, { type })
}

/** Remplace le canvas 2D et `toDataURL` (jsdom ne les implémente pas). */
function stubCanvas(): {
  drawImage: ReturnType<typeof vi.fn>
  toDataURL: ReturnType<typeof vi.spyOn>
  canvases: HTMLCanvasElement[]
} {
  const drawImage = vi.fn()
  const canvases: HTMLCanvasElement[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    canvases.push(this)
    return { drawImage } as unknown as CanvasRenderingContext2D
  })
  const toDataURL = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockImplementation(() => PNG_DATA_URL)
  return { drawImage, toDataURL, canvases }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('fileToSignatureImage', () => {
  it('rejette un fichier dont le format n’est pas supporté', async () => {
    await expect(fileToSignatureImage(makeFile('doc.pdf', 'application/pdf'))).rejects.toThrow(
      "Format d'image non supporté",
    )
    await expect(fileToSignatureImage(makeFile('photo.webp', 'image/webp'))).rejects.toThrow(
      "Format d'image non supporté",
    )
  })

  it('accepte une extension png/jpeg en repli quand le MIME est absent', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 300, height: 150, close: vi.fn() }),
    )
    stubCanvas()

    const fromExtension = await fileToSignatureImage(makeFile('signature.PNG', ''))
    expect(fromExtension.width).toBe(300)
    expect(fromExtension.height).toBe(150)
    expect(fromExtension.dataUrl).toBe(PNG_DATA_URL)
  })

  it('décode via createImageBitmap et produit un PNG aux dimensions naturelles', async () => {
    const bitmap = { width: 300, height: 150, close: vi.fn() }
    const createImageBitmap = vi.fn().mockResolvedValue(bitmap)
    vi.stubGlobal('createImageBitmap', createImageBitmap)
    const { drawImage, toDataURL, canvases } = stubCanvas()
    const file = makeFile('signature.jpg', 'image/jpeg')

    const result = await fileToSignatureImage(file)

    expect(createImageBitmap).toHaveBeenCalledWith(file)
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 300, 150)
    expect(toDataURL).toHaveBeenCalledWith('image/png')
    expect(canvases[0].width).toBe(300)
    expect(canvases[0].height).toBe(150)
    expect(result).toEqual({ dataUrl: PNG_DATA_URL, width: 300, height: 150 })
    expect(bitmap.close).toHaveBeenCalled()
  })

  it('réduit le plus grand côté à 1600 px sans déformer le ratio', async () => {
    const bitmap = { width: 4000, height: 3000, close: vi.fn() }
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
    const { drawImage, canvases } = stubCanvas()

    const result = await fileToSignatureImage(makeFile('grande.jpg', 'image/jpeg'))

    expect(canvases[0].width).toBe(1600)
    expect(canvases[0].height).toBe(1200)
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 1200)
    expect(result).toEqual({ dataUrl: PNG_DATA_URL, width: 1600, height: 1200 })
  })

  it('traduit une erreur de décodage en message lisible', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('boom')))
    stubCanvas()

    await expect(
      fileToSignatureImage(makeFile('cassee.png', 'image/png')),
    ).rejects.toThrow("Impossible de lire l'image")
  })

  it('se rabat sur HTMLImageElement et révoque l’URL objet', async () => {
    vi.stubGlobal('createImageBitmap', undefined)
    const { drawImage } = stubCanvas()

    const createObjectURL = vi.fn(() => 'blob:signature')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

    class FakeImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 120
      naturalHeight = 60

      set src(_value: string) {
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', FakeImage)

    const result = await fileToSignatureImage(makeFile('signature.png', 'image/png'))

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:signature')
    expect(drawImage).toHaveBeenCalledWith(expect.any(FakeImage), 0, 0, 120, 60)
    expect(result).toEqual({ dataUrl: PNG_DATA_URL, width: 120, height: 60 })
  })
})

describe('makeSignature', () => {
  const landscape: SignatureImage = {
    dataUrl: PNG_DATA_URL,
    width: 400,
    height: 100,
  }

  const A4_WIDTH = 595.28
  const A4_HEIGHT = 841.89
  const A4_ASPECT = A4_WIDTH / A4_HEIGHT
  const ROTATED_A4_ASPECT = A4_HEIGHT / A4_WIDTH

  function displayedRatio(signature: { w: number; h: number }, pageAspect: number) {
    return (signature.w * pageAspect) / signature.h
  }

  it('centre une signature de 25 % de largeur en conservant le ratio', () => {
    const signature = makeSignature(landscape, 1)

    expect(signature.dataUrl).toBe(PNG_DATA_URL)
    expect(signature.w).toBe(0.25)
    expect(signature.h).toBeCloseTo(0.0625)
    expect(signature.x).toBeCloseTo(0.375)
    expect(signature.y).toBeCloseTo(0.46875)
    expect(signature.id).not.toBe('')
  })

  it('conserve le ratio affiché sur une page A4 portrait', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 480, height: 180 },
      A4_ASPECT,
    )

    expect(signature.w).toBeCloseTo(0.25)
    expect(signature.h).toBeCloseTo(0.0662883512)
    expect(signature.x).toBeCloseTo(0.375)
    expect(signature.y).toBeCloseTo(0.4668558244)
    expect(displayedRatio(signature, A4_ASPECT)).toBeCloseTo(480 / 180)
  })

  it('conserve le ratio affiché sur une page A4 tournée de 90°', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 480, height: 180 },
      ROTATED_A4_ASPECT,
    )

    expect(signature.w).toBeCloseTo(0.25)
    expect(signature.h).toBeCloseTo(0.1325883408)
    expect(signature.y).toBeCloseTo(0.4337058296)
    expect(displayedRatio(signature, ROTATED_A4_ASPECT)).toBeCloseTo(480 / 180)
  })

  it('reproduit l’ancien calcul sur une page carrée', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 480, height: 180 },
      1,
    )

    expect(signature.w).toBe(0.25)
    expect(signature.h).toBeCloseTo(0.09375)
    expect(displayedRatio(signature, 1)).toBeCloseTo(480 / 180)
  })

  it('conserve le ratio affiché pour une image portrait sur A4', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 480, height: 960 },
      A4_ASPECT,
    )

    expect(signature.w).toBeCloseTo(0.25)
    expect(signature.h).toBeCloseTo(0.3535378731)
    expect(displayedRatio(signature, A4_ASPECT)).toBeCloseTo(480 / 960)
  })

  it('conserve le ratio affiché pour des aspects de page 0,5 / 1 / 2', () => {
    for (const pageAspect of [0.5, 1, 2]) {
      const signature = makeSignature(
        { dataUrl: PNG_DATA_URL, width: 480, height: 180 },
        pageAspect,
      )
      const ratio = displayedRatio(signature, pageAspect)
      expect(ratio).toBeCloseTo(480 / 180)
    }
  })

  it('plafonne la hauteur à 0,4 en réduisant la largeur proportionnellement', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 100, height: 400 },
      1,
    )

    expect(signature.h).toBeCloseTo(0.4)
    expect(signature.w).toBeCloseTo(0.1)
    expect(signature.x).toBeCloseTo(0.45)
    expect(signature.y).toBeCloseTo(0.3)
    expect(displayedRatio(signature, 1)).toBeCloseTo(100 / 400)
  })

  it('conserve le ratio affiché en plafonnant une image haute sur A4', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 480, height: 1920 },
      A4_ASPECT,
    )

    expect(signature.h).toBeCloseTo(0.4)
    expect(signature.w).toBeCloseTo(0.1414275635)
    expect(displayedRatio(signature, A4_ASPECT)).toBeCloseTo(480 / 1920)
  })

  it('garantit une hauteur minimale de 0,05 pour une image très large', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 1200, height: 200 },
      1,
    )

    expect(signature.h).toBeCloseTo(0.05)
    expect(signature.w).toBeCloseTo(0.3)
    expect(signature.x).toBeCloseTo(0.35)
    expect(signature.y).toBeCloseTo(0.475)
    expect(displayedRatio(signature, 1)).toBeCloseTo(1200 / 200)
  })

  it('borne à 1 la largeur d’une image extrêmement large (ratio prioritaire)', () => {
    const signature = makeSignature(
      { dataUrl: PNG_DATA_URL, width: 4000, height: 100 },
      1,
    )

    expect(signature.w).toBe(1)
    expect(signature.h).toBeCloseTo(0.025)
    expect(signature.x).toBeCloseTo(0)
    expect(signature.y).toBeCloseTo(0.4875)
    expect(displayedRatio(signature, 1)).toBeCloseTo(4000 / 100)
  })

  it.each([0, -1, Number.NaN])(
    'rejette un aspect de page invalide (%s)',
    (pageAspect) => {
      expect(() => makeSignature(landscape, pageAspect)).toThrow()
    },
  )

  it('génère un identifiant distinct à chaque appel', () => {
    expect(makeSignature(landscape, 1).id).not.toBe(makeSignature(landscape, 1).id)
  })
})

describe('clampNormalizedRect', () => {
  it('laisse intact un rectangle déjà dans la page', () => {
    const rect = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
    expect(clampNormalizedRect(rect)).toEqual(rect)
  })

  it('borne les positions négatives et débordantes', () => {
    expect(clampNormalizedRect({ x: -0.5, y: -2, w: 0.2, h: 0.1 })).toEqual({
      x: 0,
      y: 0,
      w: 0.2,
      h: 0.1,
    })
    expect(clampNormalizedRect({ x: 0.95, y: 1.5, w: 0.2, h: 0.1 })).toEqual({
      x: 0.8,
      y: 0.9,
      w: 0.2,
      h: 0.1,
    })
  })

  it('plafonne une taille supérieure à 1 et ne descend pas sous 0', () => {
    expect(clampNormalizedRect({ x: 0.2, y: 0.2, w: 2, h: 3 })).toEqual({
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    })
    expect(clampNormalizedRect({ x: 0.2, y: 0.2, w: -0.1, h: -1 })).toEqual({
      x: 0.2,
      y: 0.2,
      w: 0,
      h: 0,
    })
  })
})
