import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SignatureImage } from '../lib/image'
import SignaturePicker from './SignaturePicker'

vi.mock('../lib/image', () => ({
  fileToSignatureImage: vi.fn(),
}))

import { fileToSignatureImage } from '../lib/image'

const mockedFileToSignatureImage = vi.mocked(fileToSignatureImage)

const IMAGE: SignatureImage = {
  dataUrl: 'data:image/png;base64,AAAA',
  width: 400,
  height: 100,
}

function makeFile(name = 'signature.png'): File {
  return new File(['contenu'], name, { type: 'image/png' })
}

beforeEach(() => {
  mockedFileToSignatureImage.mockReset()
})

afterEach(cleanup)

describe('SignaturePicker', () => {
  it('expose un contrôle fichier nommé « Ajouter une signature »', () => {
    render(<SignaturePicker onSelect={vi.fn()} />)

    const input = screen.getByLabelText('Ajouter une signature')
    expect(input).toHaveAttribute('type', 'file')
    expect(input).toHaveAttribute('accept', 'image/png,image/jpeg')
    expect(input).toHaveAttribute('data-testid', 'signature-input')
  })

  it('convertit le fichier choisi puis transmet l’image au parent', async () => {
    const onSelect = vi.fn()
    mockedFileToSignatureImage.mockResolvedValue(IMAGE)
    render(<SignaturePicker onSelect={onSelect} />)

    const input = screen.getByTestId('signature-input') as HTMLInputElement
    const file = makeFile()
    await userEvent.upload(input, file)

    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(IMAGE))
    expect(mockedFileToSignatureImage).toHaveBeenCalledWith(file)
    expect(input.value).toBe('')
  })

  it('affiche une alerte lisible quand l’image est refusée', async () => {
    const onSelect = vi.fn()
    mockedFileToSignatureImage.mockRejectedValue(new Error("Format d'image non supporté"))
    render(<SignaturePicker onSelect={onSelect} />)

    const input = screen.getByTestId('signature-input') as HTMLInputElement
    await userEvent.upload(input, makeFile('document.pdf'))

    expect(await screen.findByRole('alert')).toHaveTextContent("Format d'image non supporté")
    expect(onSelect).not.toHaveBeenCalled()
    expect(input.value).toBe('')
  })

  it('réinitialise l’input pour permettre de choisir deux fois le même fichier', async () => {
    const onSelect = vi.fn()
    mockedFileToSignatureImage.mockResolvedValue(IMAGE)
    render(<SignaturePicker onSelect={onSelect} />)

    const input = screen.getByTestId('signature-input') as HTMLInputElement
    const file = makeFile()

    await userEvent.upload(input, file)
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(1))
    expect(input.value).toBe('')

    await userEvent.upload(input, file)
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(2))
  })
})
