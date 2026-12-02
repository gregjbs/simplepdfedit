import {
  PENCIL_COLORS,
  PENCIL_WIDTHS,
  type PencilOptions,
} from '../types'
import './PencilControls.css'

export type PencilControlsProps = {
  options: PencilOptions
  onChange: (options: PencilOptions) => void
}

const COLOR_NAMES = ['noire', 'bleue', 'rouge'] as const

/** Diamètre de l'aperçu d'épaisseur, en pixels CSS. */
const WIDTH_PREVIEWS: Record<number, number> = {
  1: 4,
  2: 6,
  4: 10,
}

export function PencilControls({ options, onChange }: PencilControlsProps) {
  return (
    <div className="pencil-controls" role="group" aria-label="Réglages du crayon">
      <div className="pencil-controls__group" role="group" aria-label="Couleur">
        {PENCIL_COLORS.map((color, index) => {
          const name = COLOR_NAMES[index]
          const selected = options.color === color
          return (
            <button
              key={color}
              type="button"
              className={
                selected
                  ? 'pencil-controls__swatch pencil-controls__swatch--selected'
                  : 'pencil-controls__swatch'
              }
              style={{ backgroundColor: color }}
              aria-label={`Couleur ${name}`}
              aria-pressed={selected}
              title={`Couleur ${name}`}
              onClick={() => onChange({ ...options, color })}
            />
          )
        })}
      </div>

      <div className="pencil-controls__group" role="group" aria-label="Épaisseur">
        {PENCIL_WIDTHS.map((width) => {
          const selected = options.width === width
          return (
            <button
              key={width}
              type="button"
              className={
                selected
                  ? 'pencil-controls__width pencil-controls__width--selected'
                  : 'pencil-controls__width'
              }
              aria-label={`Épaisseur ${width}`}
              aria-pressed={selected}
              title={`Épaisseur ${width}`}
              onClick={() => onChange({ ...options, width })}
            >
              <span
                className="pencil-controls__width-dot"
                style={{
                  width: WIDTH_PREVIEWS[width],
                  height: WIDTH_PREVIEWS[width],
                }}
                aria-hidden="true"
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}
