import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOT_PDF_ERROR } from '../lib/pdfRender'
import { usePdfDocument } from './usePdfDocument'

const getDocumentMock = vi.hoisted(() => vi.fn())

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: getDocumentMock,
}))

const PDF_BYTES = new Uint8Array([
  0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
])

type FakePageOptions = {
  widthPt?: number
  heightPt?: number
  rotation?: number
}

function makeFakePage({
  widthPt = 595.28,
  heightPt = 841.89,
  rotation = 0,
}: FakePageOptions = {}) {
  const getViewport = vi.fn(({ scale }: { scale: number }) => ({
    width: widthPt * scale,
    height: heightPt * scale,
  }))
  const render = vi.fn(() => ({
    promise: Promise.resolve(),
    cancel: vi.fn(),
  }))

  return { rotate: rotation, getViewport, render }
}

function makeFakeDoc(
  pages: ReturnType<typeof makeFakePage>[] = [makeFakePage()],
) {
  return {
    numPages: pages.length,
    getPage: vi.fn(async (pageNumber: number) => pages[pageNumber - 1]),
  }
}

function makeFakeTask(promise: Promise<unknown>) {
  return {
    promise,
    destroy: vi.fn().mockResolvedValue(undefined),
  }
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makePdfFile(name = 'document.pdf') {
  const file = new File([PDF_BYTES], name, { type: 'application/pdf' })
  Object.defineProperty(file, 'arrayBuffer', {
    configurable: true,
    value: vi.fn(async () => PDF_BYTES.slice().buffer),
  })
  return file
}

function makeTextFile(name = 'notes.txt') {
  const file = new File(['pas un pdf'], name, { type: 'text/plain' })
  Object.defineProperty(file, 'arrayBuffer', {
    configurable: true,
    value: vi.fn(async () => new TextEncoder().encode('pas un pdf').buffer),
  })
  return file
}

beforeEach(() => {
  getDocumentMock.mockReset()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('usePdfDocument — octets et métadonnées', () => {
  it('conserve les octets originaux et transmet une copie distincte à pdf.js', async () => {
    const doc = makeFakeDoc()
    const task = makeFakeTask(Promise.resolve(doc))
    getDocumentMock.mockReturnValueOnce(task)

    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile())
    })

    expect(result.current.status).toBe('ready')
    expect(result.current.bytes).not.toBeNull()
    expect(Array.from(result.current.bytes!)).toEqual(Array.from(PDF_BYTES))

    expect(getDocumentMock).toHaveBeenCalledTimes(1)
    const sent = getDocumentMock.mock.calls[0][0] as { data: Uint8Array }

    expect(sent.data).toBeInstanceOf(Uint8Array)
    expect(Array.from(sent.data)).toEqual(Array.from(PDF_BYTES))
    expect(sent.data).not.toBe(result.current.bytes)
    expect(sent.data.buffer).not.toBe(result.current.bytes!.buffer)
  })

  it('lit les dimensions non pivotées et normalise la rotation', async () => {
    const firstPage = makeFakePage({
      widthPt: 300,
      heightPt: 500,
      rotation: 90,
    })
    const secondPage = makeFakePage({
      widthPt: 600,
      heightPt: 400,
      rotation: -90,
    })
    const doc = makeFakeDoc([firstPage, secondPage])
    getDocumentMock.mockReturnValueOnce(makeFakeTask(Promise.resolve(doc)))

    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile())
    })

    expect(result.current.pages).toEqual([
      { index: 0, widthPt: 300, heightPt: 500, rotation: 90 },
      { index: 1, widthPt: 600, heightPt: 400, rotation: 270 },
    ])
    expect(firstPage.getViewport).toHaveBeenCalledWith({
      scale: 1,
      rotation: 0,
    })
    expect(secondPage.getViewport).toHaveBeenCalledWith({
      scale: 1,
      rotation: 0,
    })
    expect(doc.getPage).toHaveBeenNthCalledWith(1, 1)
    expect(doc.getPage).toHaveBeenNthCalledWith(2, 2)
  })
})

describe('usePdfDocument — cycle de vie', () => {
  it('détruit la tâche au reset', async () => {
    const task = makeFakeTask(Promise.resolve(makeFakeDoc()))
    getDocumentMock.mockReturnValueOnce(task)

    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile())
    })
    expect(task.destroy).not.toHaveBeenCalled()

    act(() => {
      result.current.reset()
    })

    expect(task.destroy).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('idle')
    expect(result.current.doc).toBeNull()
  })

  it('détruit la tâche au démontage', async () => {
    const task = makeFakeTask(Promise.resolve(makeFakeDoc()))
    getDocumentMock.mockReturnValueOnce(task)

    const { result, unmount } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile())
    })

    unmount()

    await waitFor(() => expect(task.destroy).toHaveBeenCalledTimes(1))
  })

  it('détruit la tâche précédente à l’ouverture d’un nouveau fichier', async () => {
    const firstTask = makeFakeTask(Promise.resolve(makeFakeDoc()))
    const secondDoc = makeFakeDoc([makeFakePage({ widthPt: 400 })])
    const secondTask = makeFakeTask(Promise.resolve(secondDoc))
    getDocumentMock
      .mockReturnValueOnce(firstTask)
      .mockReturnValueOnce(secondTask)

    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile('premier.pdf'))
    })

    await act(async () => {
      await result.current.openFile(makePdfFile('second.pdf'))
    })

    expect(firstTask.destroy).toHaveBeenCalledTimes(1)
    expect(result.current.doc).toBe(secondDoc)
    expect(result.current.pages).toHaveLength(1)
  })

  it('ignore la résolution tardive d’une ancienne tâche', async () => {
    const firstDeferred = deferred<ReturnType<typeof makeFakeDoc>>()
    const firstTask = makeFakeTask(firstDeferred.promise)
    const secondDoc = makeFakeDoc([makeFakePage()])
    const secondTask = makeFakeTask(Promise.resolve(secondDoc))
    getDocumentMock
      .mockReturnValueOnce(firstTask)
      .mockReturnValueOnce(secondTask)

    const { result } = renderHook(() => usePdfDocument())
    let firstOpen!: Promise<void>

    act(() => {
      firstOpen = result.current.openFile(makePdfFile('lent.pdf'))
    })
    await waitFor(() => expect(getDocumentMock).toHaveBeenCalledTimes(1))

    await act(async () => {
      await result.current.openFile(makePdfFile('rapide.pdf'))
    })
    expect(result.current.doc).toBe(secondDoc)

    const lateDoc = makeFakeDoc([
      makeFakePage(),
      makeFakePage(),
      makeFakePage(),
    ])
    await act(async () => {
      firstDeferred.resolve(lateDoc)
      await firstOpen
    })

    expect(result.current.doc).toBe(secondDoc)
    expect(result.current.pages).toHaveLength(1)
    expect(result.current.status).toBe('ready')
  })
})

describe('usePdfDocument — erreurs de chargement', () => {
  it('refuse un fichier qui n’est pas un PDF sans appeler getDocument', async () => {
    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makeTextFile())
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error).toBe(NOT_PDF_ERROR)
    expect(getDocumentMock).not.toHaveBeenCalled()
  })

  it('affiche un message pour un PDF invalide', async () => {
    const task = makeFakeTask(
      Promise.reject({ name: 'InvalidPDFException', message: 'Invalid PDF' }),
    )
    getDocumentMock.mockReturnValueOnce(task)

    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile())
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error).toMatch(/pas un PDF valide/i)
    expect(result.current.doc).toBeNull()
    expect(task.destroy).toHaveBeenCalled()
  })

  it('affiche un message pour un PDF protégé par mot de passe', async () => {
    const task = makeFakeTask(
      Promise.reject({ name: 'PasswordException', message: 'Password required' }),
    )
    getDocumentMock.mockReturnValueOnce(task)

    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile())
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error).toMatch(/protégé par mot de passe/i)
    expect(task.destroy).toHaveBeenCalled()
  })
})

describe('usePdfDocument — drop invalide non destructif', () => {
  it('en état ready, conserve le document et signale l’erreur', async () => {
    const doc = makeFakeDoc([makeFakePage()])
    const task = makeFakeTask(Promise.resolve(doc))
    getDocumentMock.mockReturnValueOnce(task)

    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makePdfFile())
    })

    const bytesBefore = result.current.bytes
    const pagesBefore = result.current.pages

    await act(async () => {
      await result.current.openFile(makeTextFile('invalide.txt'))
    })

    expect(result.current.status).toBe('ready')
    expect(result.current.doc).toBe(doc)
    expect(result.current.bytes).toBe(bytesBefore)
    expect(result.current.pages).toBe(pagesBefore)
    expect(result.current.error).toBe(NOT_PDF_ERROR)
    expect(task.destroy).not.toHaveBeenCalled()
    expect(getDocumentMock).toHaveBeenCalledTimes(1)
  })

  it('en état idle, passe en erreur', async () => {
    const { result } = renderHook(() => usePdfDocument())

    await act(async () => {
      await result.current.openFile(makeTextFile())
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error).toBe(NOT_PDF_ERROR)
    expect(result.current.doc).toBeNull()
    expect(getDocumentMock).not.toHaveBeenCalled()
  })

  it('en état loading, ignore le fichier sans annuler le chargement', async () => {
    const pending = deferred<ReturnType<typeof makeFakeDoc>>()
    const task = makeFakeTask(pending.promise)
    getDocumentMock.mockReturnValueOnce(task)

    const { result } = renderHook(() => usePdfDocument())
    let opening!: Promise<void>

    act(() => {
      opening = result.current.openFile(makePdfFile('lent.pdf'))
    })
    await waitFor(() => expect(getDocumentMock).toHaveBeenCalledTimes(1))
    expect(result.current.status).toBe('loading')

    await act(async () => {
      await result.current.openFile(makeTextFile('invalide.txt'))
    })

    expect(result.current.status).toBe('loading')
    expect(task.destroy).not.toHaveBeenCalled()
    expect(getDocumentMock).toHaveBeenCalledTimes(1)

    const doc = makeFakeDoc()
    await act(async () => {
      pending.resolve(doc)
      await opening
    })

    expect(result.current.status).toBe('ready')
    expect(result.current.doc).toBe(doc)
    expect(result.current.error).toBeNull()
  })
})
