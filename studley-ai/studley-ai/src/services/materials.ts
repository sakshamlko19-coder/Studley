import type { SupabaseClient, User } from '@supabase/supabase-js'
import { getSupabasePublicConfig } from '../lib/supabase'
import type { LocalMaterial } from '../lib/localMaterials'

export type CloudMaterial = LocalMaterial & {
  storage: 'cloud'
  storagePath: string
}

export type MaterialUploadProgress = (percent: number) => void

const bucketName = 'study-materials'
const maxFileSize = 50 * 1024 * 1024
const fileTypes: Record<string, { mimeType: string; kind: LocalMaterial['kind'] }> = {
  pdf: { mimeType: 'application/pdf', kind: 'document' },
  ppt: { mimeType: 'application/vnd.ms-powerpoint', kind: 'document' },
  pptx: { mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'document' },
  doc: { mimeType: 'application/msword', kind: 'document' },
  docx: { mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'document' },
  txt: { mimeType: 'text/plain', kind: 'document' },
  jpg: { mimeType: 'image/jpeg', kind: 'image' },
  jpeg: { mimeType: 'image/jpeg', kind: 'image' },
  png: { mimeType: 'image/png', kind: 'image' },
  mp3: { mimeType: 'audio/mpeg', kind: 'audio' },
  wav: { mimeType: 'audio/wav', kind: 'audio' },
  mp4: { mimeType: 'video/mp4', kind: 'video' },
}

function getFileType(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  const fileType = fileTypes[extension]
  if (!fileType) {
    throw new Error('Choose a PDF, PPT/PPTX, DOC/DOCX, TXT, JPG/PNG, MP3/WAV, or MP4 file.')
  }
  if (file.size === 0 || file.size > maxFileSize) {
    throw new Error(file.size === 0 ? 'This file is empty.' : 'Files must be 50 MB or smaller.')
  }
  if (file.type && file.type !== fileType.mimeType && file.type !== 'application/octet-stream') {
    throw new Error('The selected file type does not match its file extension.')
  }
  return { extension, ...fileType }
}

export function validateStudyMaterial(file: File): void {
  getFileType(file)
}

function uploadObject(
  client: SupabaseClient,
  path: string,
  file: File,
  mimeType: string,
  onProgress: MaterialUploadProgress,
) {
  return client.auth.getSession().then(({ data, error }) => {
    if (error) throw error
    if (!data.session) throw new Error('Sign in before uploading files to cloud storage.')

    return new Promise<void>((resolve, reject) => {
    const config = getSupabasePublicConfig()
    const request = new XMLHttpRequest()
    const encodedPath = path.split('/').map(encodeURIComponent).join('/')
    request.open('POST', `${config.url}/storage/v1/object/${bucketName}/${encodedPath}`)
    request.setRequestHeader('apikey', config.key)
    request.setRequestHeader('Authorization', `Bearer ${data.session.access_token}`)
    request.setRequestHeader('Content-Type', mimeType)
    request.setRequestHeader('x-upsert', 'false')
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    })
    request.addEventListener('load', () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100)
        resolve()
        return
      }

      let message = `Cloud upload failed with status ${request.status}.`
      try {
        const response: unknown = JSON.parse(request.responseText)
        if (typeof response === 'object' && response !== null && 'message' in response && typeof response.message === 'string') {
          message = response.message
        }
      } catch {
        if (request.statusText) message = request.statusText
      }
      reject(new Error(message))
    })
    request.addEventListener('error', () => reject(new Error('A network error interrupted the cloud upload.')))
    request.addEventListener('abort', () => reject(new Error('The cloud upload was cancelled.')))
    request.send(file)
    })
  })
}

export async function uploadCloudMaterial(
  client: SupabaseClient,
  user: User,
  file: File,
  onProgress: MaterialUploadProgress,
): Promise<CloudMaterial> {
  const { extension, mimeType, kind } = getFileType(file)
  const storagePath = `${user.id}/${crypto.randomUUID()}.${extension}`

  await uploadObject(client, storagePath, file, mimeType, onProgress)

  const { data, error } = await client
    .from('study_materials')
    .insert({
      user_id: user.id,
      title: file.name,
      original_filename: file.name,
      storage_path: storagePath,
      mime_type: mimeType,
      size_bytes: file.size,
    })
    .select('id, created_at')
    .single()

  if (error) {
    const { error: cleanupError } = await client.storage.from(bucketName).remove([storagePath])
    if (cleanupError) {
      throw new Error(`${error.message} The uploaded file could not be cleaned up: ${cleanupError.message}`)
    }
    throw error
  }

  return {
    id: data.id,
    name: file.name,
    size: file.size,
    type: mimeType,
    kind,
    addedAt: data.created_at,
    storage: 'cloud',
    storagePath,
  }
}

export async function listCloudMaterials(
  client: SupabaseClient,
  userId: string,
): Promise<CloudMaterial[]> {
  const [materialsResult, storageResult] = await Promise.all([
    client
      .from('study_materials')
      .select('id, original_filename, mime_type, size_bytes, storage_path, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    client.storage.from(bucketName).list(userId, { limit: 1 }),
  ])

  if (materialsResult.error) throw materialsResult.error
  if (storageResult.error) throw storageResult.error

  return (materialsResult.data ?? []).map((material) => {
    const extension = material.original_filename.split('.').pop()?.toLowerCase() ?? ''
    const fileType = fileTypes[extension]
    if (!fileType) throw new Error(`Unsupported file type found in cloud library: ${material.original_filename}`)
    return {
      id: material.id,
      name: material.original_filename,
      size: Number(material.size_bytes),
      type: material.mime_type,
      kind: fileType.kind,
      addedAt: material.created_at,
      storage: 'cloud' as const,
      storagePath: material.storage_path,
    }
  })
}

export async function deleteCloudMaterial(
  client: SupabaseClient,
  userId: string,
  material: CloudMaterial,
): Promise<void> {
  if (!material.storagePath.startsWith(`${userId}/`)) {
    throw new Error('This file does not belong to the signed-in account.')
  }

  const { error: storageError } = await client.storage.from(bucketName).remove([material.storagePath])
  if (storageError) throw storageError

  const { error } = await client
    .from('study_materials')
    .delete()
    .eq('id', material.id)
    .eq('user_id', userId)

  if (error) throw new Error(`The cloud file was removed, but its library record could not be deleted: ${error.message}`)
}

export async function downloadCloudMaterial(
  client: SupabaseClient,
  material: CloudMaterial,
): Promise<Blob> {
  const { data, error } = await client.storage.from(bucketName).download(material.storagePath)
  if (error) throw error
  return data
}
