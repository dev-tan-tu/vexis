// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext, useContext } from 'react'
import { Image } from '../../icons'
import { leafName } from '../../lib/uniqueSuffix'
import { isAbsolutePath } from '../../lib/viewerPath'
import { classifyMdUrl } from './fileLink'
import { openTargetProps } from './openTarget'
import { useLocalImage } from './useLocalImage'
import { useT } from '../../../i18n'

export interface ImageHost {
  open: (e: { metaKey: boolean; ctrlKey: boolean }, path: string) => void
  resolve: (path: string) => string
}
export const OpenImageContext = createContext<ImageHost | null>(null)

function imagePath(src: string, host: ImageHost | null): string | undefined {
  const target = classifyMdUrl(src)
  const file = target.kind === 'file' ? (host?.resolve(target.path) ?? target.path) : undefined
  return file && isAbsolutePath(file) ? file : undefined
}

export function MdImage({ src = '', alt }: { src?: string | undefined; alt?: string | undefined }) {
  const t = useT()
  const host = useContext(OpenImageContext)
  const path = imagePath(src, host)
  const url = useLocalImage(path)

  const name = alt || (path && leafName(path)) || src
  if (!path) {
    if (/^https?:\/\//i.test(src)) {
      return <img className="md-img" src={src} alt={name} loading="lazy" />
    }
    return src ? (
      <a href={src} target="_blank" rel="noreferrer">
        {name}
      </a>
    ) : (
      <>{alt}</>
    )
  }
  if (url === undefined) return null
  if (!url)
    return (
      <span className="img-ref" data-tip={t('thread.image.cantShow', { path })}>
        <Image /> {name}
      </span>
    )
  return (
    <img
      className={host ? 'md-img zoom' : 'md-img'}
      src={url}
      alt={name}
      {...(host ? openTargetProps(name, (e) => host.open(e, path)) : {})}
      onClick={host ? (e) => host.open(e, path) : undefined}
    />
  )
}
