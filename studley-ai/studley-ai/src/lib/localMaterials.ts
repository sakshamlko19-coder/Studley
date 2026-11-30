export type LocalMaterial = {
  id: string
  name: string
  size: number
  type: string
  kind: 'document' | 'image' | 'audio' | 'video'
  addedAt: string
}

type StoredMaterial = {
  material: LocalMaterial
  file: Blob
}

const databaseName = 'studley-ai-local-library'
const storeName = 'materials'

function openDatabase(): Promise<IDBDatabase> {
  if (!('indexedDB' in window)) {
    return Promise.reject(new Error('This browser does not support local file storage.'))
  }

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(databaseName, 1)

    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: 'material.id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open the local library.'))
    request.onblocked = () => reject(new Error('The local library is busy in another browser tab.'))
  })
}

function materialKind(file: File): LocalMaterial['kind'] {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('audio/')) return 'audio'
  if (file.type.startsWith('video/')) return 'video'
  return 'document'
}

export async function listLocalMaterials(): Promise<LocalMaterial[]> {
  const database = await openDatabase()

  try {
    const materials = await new Promise<LocalMaterial[]>((resolve, reject) => {
      const transaction = database.transaction(storeName, 'readonly')
      const request = transaction.objectStore(storeName).getAll()
      request.onsuccess = () => {
        const records = request.result as StoredMaterial[]
        resolve(records.map(({ material }) => material).sort((a, b) => b.addedAt.localeCompare(a.addedAt)))
      }
      request.onerror = () => reject(request.error ?? new Error('Could not read the local library.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Reading the local library was interrupted.'))
    })
    return materials
  } finally {
    database.close()
  }
}

export async function saveLocalMaterials(files: File[]): Promise<LocalMaterial[]> {
  const database = await openDatabase()

  try {
    const materials = files.map((file) => {
      const material: LocalMaterial = {
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        type: file.type,
        kind: materialKind(file),
        addedAt: new Date().toISOString(),
      }
      return { material, file }
    })

    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(storeName, 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not save the selected files.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Saving the selected files was interrupted.'))
      const store = transaction.objectStore(storeName)
      materials.forEach((record) => store.put(record))
    })

    return materials.map(({ material }) => material)
  } finally {
    database.close()
  }
}

export async function getLocalMaterialFile(id: string): Promise<Blob> {
  const database = await openDatabase()

  try {
    return await new Promise<Blob>((resolve, reject) => {
      const transaction = database.transaction(storeName, 'readonly')
      const request = transaction.objectStore(storeName).get(id)
      request.onsuccess = () => {
        const record = request.result as StoredMaterial | undefined
        if (!record) {
          reject(new Error('This file is no longer available in the local library.'))
          return
        }
        resolve(record.file)
      }
      request.onerror = () => reject(request.error ?? new Error('Could not open the selected file.'))
    })
  } finally {
    database.close()
  }
}

export async function deleteLocalMaterial(id: string): Promise<void> {
  const database = await openDatabase()

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(storeName, 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not remove the selected file.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Removing the selected file was interrupted.'))
      transaction.objectStore(storeName).delete(id)
    })
  } finally {
    database.close()
  }
}
