import type { NormalizedRect, Signature } from '../types'
import { clamp01 } from './coords'

export type SignatureImage = {
  dataUrl: string
  width: number
  height: number
}

const SUPPORTED_MIME_TYPES = new Set(['image/png', 'image/jpeg'])
const SUPPORTED_EXTENSION = /\.(png|jpe?g)$/i
const MAX_IMAGE_DIMENSION = 1600

type DecodedImage = {
  source: CanvasImageSource
  width: number
  height: number
  release?: () => void
}

function isSupportedFile(file: File): boolean {
  const mime = file.type.toLowerCase()
  return SUPPORTED_MIME_TYPES.has(mime) || SUPPORTED_EXTENSION.test(file.name)
}

/**
 * Valide et convertit un fichier image en PNG (data URL), dimensions
 * naturelles. La transparence du PNG d'origine est conservée.
 */
export async function fileToSignatureImage(file: File): Promise<SignatureImage> {
  if (!isSupportedFile(file)) {
    throw new Error("Format d'image non supporté")
  }

  let decoded: DecodedImage
  try {
    decoded = await decodeImage(file)
  } catch {
    throw new Error("Impossible de lire l'image")
  }

  try {
    return encodePng(decoded)
  } catch {
    throw new Error("Impossible de lire l'image")
  } finally {
    decoded.release?.()
  }
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close?.(),
    }
  }
  return decodeWithImageElement(file)
}

function decodeWithImageElement(file: File): Promise<DecodedImage> {
  const objectUrl = URL.createObjectURL(file)

  return new Promise<DecodedImage>((resolve, reject) => {
    const image = new Image()

    image.onload = () => {
      resolve({
        source: image,
        width: image.naturalWidth || image.width,
        height: image.naturalHeight || image.height,
      })
    }
    image.onerror = () => reject(new Error("Impossible de lire l'image"))
    image.src = objectUrl
  }).finally(() => {
    URL.revokeObjectURL(objectUrl)
  })
}

function encodePng(decoded: DecodedImage): SignatureImage {
  const { source, width, height } = decoded
  if (!(width > 0) || !(height > 0)) {
    throw new Error('Dimensions d’image invalides')
  }

  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(width, height))
  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight

  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Canvas 2D indisponible')
  }

  context.drawImage(source, 0, 0, targetWidth, targetHeight)

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: targetWidth,
    height: targetHeight,
  }
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `sig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Crée une Signature centrée sur la page, largeur par défaut 25 %, ratio
 * natif conservé. `displayedPageAspect` est le rapport largeur/hauteur de la
 * page telle qu'affichée (rotation comprise) : il est indispensable pour que
 * la signature ne soit pas déformée sur une page non carrée.
 *
 * La hauteur est bornée entre 5 % et 40 %. Si la largeur dépasse 1, le ratio
 * affiché est prioritaire : w = 1 puis h = aspectPage × (imgH / imgW).
 */
export function makeSignature(
  image: SignatureImage,
  displayedPageAspect: number,
): Signature {
  if (!(image.width > 0) || !(image.height > 0)) {
    throw new Error('Dimensions d’image invalides')
  }
  if (!(displayedPageAspect > 0) || !Number.isFinite(displayedPageAspect)) {
    throw new Error('Aspect de page invalide')
  }

  // h / w pour une signature non déformée dans l'espace normalisé.
  const normalizedImageRatio =
    displayedPageAspect * (image.height / image.width)

  let w = 0.25
  let h = w * normalizedImageRatio

  if (h > 0.4) {
    h = 0.4
    w = h / normalizedImageRatio
  } else if (h < 0.05) {
    h = 0.05
    w = h / normalizedImageRatio
  }

  if (w > 1) {
    // Ratio prioritaire sur la largeur maximale.
    w = 1
    h = normalizedImageRatio
    if (h > 1) h = 1
  }

  return {
    id: createId(),
    dataUrl: image.dataUrl,
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  }
}

/**
 * Ramène un rectangle normalisé dans [0, 1] en conservant sa taille si
 * possible. La taille est plafonnée à 1 et ne descend jamais sous 0.
 */
export function clampNormalizedRect(rect: NormalizedRect): NormalizedRect {
  const w = clamp01(rect.w)
  const h = clamp01(rect.h)

  return {
    x: Math.min(clamp01(rect.x), 1 - w),
    y: Math.min(clamp01(rect.y), 1 - h),
    w,
    h,
  }
}
