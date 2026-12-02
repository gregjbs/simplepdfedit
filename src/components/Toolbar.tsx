import { PencilControls } from './PencilControls'
import { SignaturePicker } from './SignaturePicker'
import { TextControls } from './TextControls'
import type { SignatureImage } from '../lib/image'
import type { PencilOptions, TextOptions, Tool } from '../types'
import './Toolbar.css'

export type ToolbarProps = {
  tool: Tool
  onToolChange: (tool: Tool) => void
  pencil: PencilOptions
  onPencilChange: (options: PencilOptions) => void
  text: TextOptions
  onTextChange: (options: TextOptions) => void
  onSignatureSelect: (image: SignatureImage) => void
  canUndo: boolean
  canClear: boolean
  exporting: boolean
  exportError: string | null
  onUndo: () => void
  onClearPage: () => void
  onExport: () => void
}

/**
 * Barre d'outils de l'éditeur : choix de l'outil, réglages contextuels,
 * historique et export.
 */
export function Toolbar({
  tool,
  onToolChange,
  pencil,
  onPencilChange,
  text,
  onTextChange,
  onSignatureSelect,
  canUndo,
  canClear,
  exporting,
  exportError,
  onUndo,
  onClearPage,
  onExport,
}: ToolbarProps) {
  return (
    <>
      <div
        className="toolbar"
        role="toolbar"
        aria-label="Outils d'annotation"
        data-testid="toolbar"
      >
        <div className="toolbar__group" role="group" aria-label="Outil actif">
          <button
            type="button"
            className="button toolbar__tool"
            aria-pressed={tool === 'pencil'}
            onClick={() => onToolChange('pencil')}
          >
            Crayon
          </button>
          <button
            type="button"
            className="button toolbar__tool"
            aria-pressed={tool === 'signature'}
            onClick={() => onToolChange('signature')}
          >
            Signature
          </button>
          <button
            type="button"
            className="button toolbar__tool"
            aria-pressed={tool === 'text'}
            onClick={() => onToolChange('text')}
          >
            Texte
          </button>
        </div>

        {tool === 'pencil' ? (
          <PencilControls options={pencil} onChange={onPencilChange} />
        ) : null}

        {tool === 'text' ? (
          <TextControls
            size={text.size}
            color={text.color}
            onChange={onTextChange}
          />
        ) : null}

        <SignaturePicker onSelect={onSignatureSelect} />

        <span className="toolbar__spacer" />

        <button
          type="button"
          className="button"
          onClick={onUndo}
          disabled={!canUndo}
        >
          Annuler
        </button>
        <button
          type="button"
          className="button"
          onClick={onClearPage}
          disabled={!canClear}
        >
          Effacer la page
        </button>
        <button
          type="button"
          className="button primary"
          onClick={onExport}
          disabled={exporting}
        >
          {exporting ? 'Export en cours…' : 'Télécharger'}
        </button>
      </div>

      {exportError ? (
        <p className="toolbar__error" role="alert">
          {exportError}
        </p>
      ) : null}
    </>
  )
}

export default Toolbar
