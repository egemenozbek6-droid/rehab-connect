import type { Prepared } from '../types'

export const MAX_IMAGE_EDGE = 1600
export const MAX_VIDEO_BYTES = 60 * 1024 * 1024
export const MAX_VIDEO_SECONDS = 60
export const MAX_ATTACHMENTS = 6

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Görsel işlenemedi'))), 'image/jpeg', quality)
  })
}

function drawScaled(source: CanvasImageSource, w: number, h: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(w, h))
  const width = Math.max(1, Math.round(w * scale))
  const height = Math.max(1, Math.round(h * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Görsel işlenemedi')
  ctx.drawImage(source, 0, 0, width, height)
  return { canvas, width, height }
}

async function prepareImage(file: File): Promise<Prepared> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error(`"${file.name}" okunamadı. JPG, PNG veya WebP kullanın (iPhone'da HEIC yerine "En Uyumlu" ayarı).`)
  }
  const main = drawScaled(bitmap, bitmap.width, bitmap.height, MAX_IMAGE_EDGE)
  const thumb = drawScaled(bitmap, bitmap.width, bitmap.height, 360)
  bitmap.close()
  const blob = await canvasToBlob(main.canvas, 0.82)
  const thumbBlob = await canvasToBlob(thumb.canvas, 0.7)
  return {
    kind: 'image',
    blob,
    thumb: thumbBlob,
    name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
    mime: 'image/jpeg',
    size: blob.size,
    width: main.width,
    height: main.height,
    previewUrl: URL.createObjectURL(thumbBlob),
  }
}

function prepareVideo(file: File): Promise<Prepared> {
  if (file.size > MAX_VIDEO_BYTES) {
    return Promise.reject(new Error(`"${file.name}" ${Math.round(file.size / 1024 / 1024)} MB. Video en fazla ${MAX_VIDEO_BYTES / 1024 / 1024} MB olabilir.`))
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    const fail = (message: string) => {
      URL.revokeObjectURL(url)
      reject(new Error(message))
    }
    video.onerror = () => fail(`"${file.name}" videosu okunamadı. MP4 (H.264) formatını deneyin.`)
    video.onloadedmetadata = () => {
      if (!Number.isFinite(video.duration) || video.duration > MAX_VIDEO_SECONDS + 0.5) {
        fail(`"${file.name}" ${Math.round(video.duration)} sn. Video en fazla ${MAX_VIDEO_SECONDS} saniye olabilir.`)
        return
      }
      video.currentTime = Math.min(0.2, video.duration / 2)
    }
    video.onseeked = async () => {
      let thumb: Blob | null = null
      try {
        const { canvas } = drawScaled(video, video.videoWidth, video.videoHeight, 360)
        thumb = await canvasToBlob(canvas, 0.7)
      } catch {
        thumb = null
      }
      resolve({
        kind: 'video',
        blob: file,
        thumb,
        name: file.name,
        mime: file.type || 'video/mp4',
        size: file.size,
        width: video.videoWidth,
        height: video.videoHeight,
        duration: video.duration,
        previewUrl: thumb ? URL.createObjectURL(thumb) : url,
      })
      if (thumb) URL.revokeObjectURL(url)
    }
    video.src = url
  })
}

export function prepareFile(file: File): Promise<Prepared> {
  if (file.type.startsWith('image/')) return prepareImage(file)
  if (file.type.startsWith('video/')) return prepareVideo(file)
  return Promise.reject(new Error(`"${file.name}" desteklenmiyor. Yalnızca fotoğraf veya video seçebilirsiniz.`))
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
