import { useState, type ChangeEvent } from 'react'
import { fileToSignatureImage, type SignatureImage } from '../lib/image'
import './SignaturePicker.css'

export type SignaturePickerProps = {
  onSelect: (image: SignatureImage) => void
}

/**
 * Contrôle d'import d'une signature (PNG/JPG). L'image est normalisée en PNG
 * transparent avant d'être transmise au parent.
 */
export function SignaturePicker({ onSelect }: SignaturePickerProps) {
  const [error, setError] = useState<string | null>(null)

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return

    setError(null)
    try {
      const image = await fileToSignatureImage(file)
      onSelect(image)
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Impossible de lire l'image",
      )
    } finally {
      // Permet de re-choisir le même fichier (l'événement change ne se
      // déclencherait pas si la valeur restait identique).
      input.value = ''
    }
  }

  return (
    <div className="signature-picker">
      <label className="signature-picker__label">
        <span>Ajouter une signature</span>
        <input
          className="signature-picker__input"
          type="file"
          accept="image/png,image/jpeg"
          data-testid="signature-input"
          onChange={handleChange}
        />
      </label>

      {error && (
        <p className="signature-picker__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export default SignaturePicker
