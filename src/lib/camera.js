// Camera helpers. Frames are captured un-mirrored: the selfie preview is
// flipped with CSS only, so text in captured frames always reads correctly.

export async function openCamera(videoEl, facingMode = 'environment') {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  })
  videoEl.srcObject = stream
  await videoEl.play().catch(() => {})
  return stream
}

export function closeCamera(videoEl) {
  const stream = videoEl?.srcObject
  stream?.getTracks().forEach((t) => t.stop())
  if (videoEl) videoEl.srcObject = null
}

const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null

// Returns base64 JPEG (no data: prefix), scaled so the long edge is <= maxSize.
export function captureJpeg(videoEl, maxSize = 1024, quality = 0.75) {
  if (!videoEl || !videoEl.videoWidth) return null
  const { videoWidth: w, videoHeight: h } = videoEl
  const scale = Math.min(1, maxSize / Math.max(w, h))
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality).split(',')[1]
}
