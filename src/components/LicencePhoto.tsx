import { useEffect, useState } from 'react'
import { Camera, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'

/**
 * Photos of licences and registrations. They go to a private bucket that only
 * the seller and the Local Root team can open, and the team deletes them once
 * checked (supabase/migrations/*_licence_photos.sql).
 */
export const DOCS_BUCKET = 'seller-documents'

/** Shrinks the photo and saves it as a fresh JPEG, which also drops camera metadata (EXIF, GPS). */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale)
  c.height = Math.round(img.height * scale)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  img.close()
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('That photo couldn’t be read'))), 'image/jpeg', 0.85))
}

/** A short-lived link to a private photo, for showing it. */
function useSignedUrl(path: string | null, skip = false) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!path || skip) return
    let live = true
    supabase.storage
      .from(DOCS_BUCKET)
      .createSignedUrl(path, 600)
      .then(({ data }) => live && setUrl(data?.signedUrl ?? null))
    return () => {
      live = false
    }
  }, [path, skip])
  return path && !skip ? url : null
}

/** "Add a photo" for one licence or registration: take it with the camera or pick it from the phone. */
export function LicencePhoto({ userId, path, onChange, what }: { userId: string; path: string | null; onChange: (path: string | null) => void; what: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The photo just picked, shown from the phone; an earlier one is fetched from the bucket.
  const [local, setLocal] = useState<{ path: string; url: string } | null>(null)
  const preview = local && local.path === path ? local.url : null
  const remote = useSignedUrl(path, Boolean(preview))
  useEffect(() => () => (local ? URL.revokeObjectURL(local.url) : undefined), [local])

  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const blob = await shrink(file)
      const name = `${userId}/${crypto.randomUUID()}.jpg`
      const { error: e } = await supabase.storage.from(DOCS_BUCKET).upload(name, blob, { contentType: 'image/jpeg' })
      if (e) throw e
      if (path) await supabase.storage.from(DOCS_BUCKET).remove([path]) // the one it replaces
      setLocal({ path: name, url: URL.createObjectURL(blob) })
      onChange(name)
    } catch {
      setError('The photo didn’t save. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!path) return
    setBusy(true)
    await supabase.storage.from(DOCS_BUCKET).remove([path])
    setBusy(false)
    onChange(null)
  }

  if (path)
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-2">
        {preview || remote ? (
          <img src={preview ?? remote!} alt={`Your photo of the ${what}`} className="size-14 flex-none rounded-lg object-cover" />
        ) : (
          <span className="size-14 flex-none rounded-lg bg-line" />
        )}
        <div className="min-w-0 flex-1">
          <b className="text-[14px]">Photo added</b>
          <div className="small">Only you and the team see it. Deleted once checked.</div>
        </div>
        <button type="button" className="btn alt sm w-auto! flex-none" onClick={remove} disabled={busy} aria-label={`Remove the photo of the ${what}`}>
          <X /> Remove
        </button>
      </div>
    )

  return (
    <div className="flex flex-col gap-1">
      <label className={`btn alt sm w-fit! cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
        <Camera /> {busy ? 'Saving the photo…' : `Add a photo of it`}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            pick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      {error && <span className="need">{error}</span>}
    </div>
  )
}

/** For the team: the photo, opening full size in a new tab. */
export function LicencePhotoThumb({ path, what }: { path: string; what: string }) {
  const url = useSignedUrl(path)
  if (!url) return <span className="small">Photo loading…</span>
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-block w-fit">
      <img src={url} alt={`Photo of the ${what}`} className="h-24 w-auto max-w-full rounded-lg border border-line object-cover" />
    </a>
  )
}
