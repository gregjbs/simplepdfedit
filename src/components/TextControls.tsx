import { PENCIL_COLORS, TEXT_SIZES } from '../types'
import './TextControls.css'

export type TextControlsProps = {
  size: number
  color: string
  onChange: (next: { size: number; color: string }) => void
}

const COLOR_NAMES = ['noire', 'bleue', 'rouge'] as const

/** Réglages de la zone de texte : taille en points et couleur. */
export function TextControls({ size, color, onChange }: TextControlsProps) {
  return (
    <div className="text-controls" role="group" aria-label="Réglages du texte">
      <div className="text-controls__group" role="group" aria-label="Taille">
        {TEXT_SIZES.map((value) => {
          const selected = size === value
          return (
            <button
              key={value}
              type="button"
              className={
                selected
                  ? 'text-controls__size text-controls__size--selected'
                  : 'text-controls__size'
              }
              aria-label={`Taille ${value}`}
              aria-pressed={selected}
              title={`Taille ${value}`}
              onClick={() => onChange({ size: value, color })}
            >
              {value}
            </button>
          )
        })}
      </div>

      <div className="text-controls__group" role="group" aria-label="Couleur">
        {PENCIL_COLORS.map((value, index) => {
          const name = COLOR_NAMES[index]
          const selected = color === value
          return (
            <button
              key={value}
              type="button"
              className={
                selected
                  ? 'text-controls__swatch text-controls__swatch--selected'
                  : 'text-controls__swatch'
              }
              style={{ backgroundColor: value }}
              aria-label={`Couleur ${name}`}
              aria-pressed={selected}
              title={`Couleur ${name}`}
              onClick={() => onChange({ size, color: value })}
            />
          )
        })}
      </div>
    </div>
  )
}

export default TextControls
