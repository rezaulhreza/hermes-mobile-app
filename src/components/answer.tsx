import { useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { SentAttachment } from '@/core/attachments'
import { answerFiles } from '@/core/host-files'
import { streamChunks } from '@/core/stream-chunks'
import type { TextPart } from '@/core/mentions'
import { hostFilesThatExist } from '@/store/preview'
import { space } from '@/theme/tokens'

import type { ViewerTarget } from './attachment-viewer'
import { SentAttachments } from './attachments'
import { Markdown } from './markdown'

/**
 * The words of the agent. A file on the host that the words name shows under
 * them as a picture or a file row, because a host path opens nothing on a
 * phone. The text is read for paths only when it is complete.
 *
 * A streaming answer keeps the same pieces when it ends: drawn again as one
 * piece, the whole answer mounted again and its height jumped.
 */
export function Answer({ text, streaming, onOpen, mentions }: { text: string; streaming: boolean; onOpen: (target: ViewerTarget) => void; /** Splits the words into plain text and the mentions that reach a bot: a group chat gives it. */ mentions?: (text: string) => readonly TextPart[] }) {
  // This row streamed while on screen: it stays in pieces after the end, so nothing mounts again.
  const [streamed] = useState(streaming)
  const shown = useMemo(() => (streaming ? { text, files: [] } : answerFiles(text)), [streaming, text])
  // A row shows only for a file that is on the host: the agent can name a path it never wrote.
  const [files, setFiles] = useState<SentAttachment[]>([])

  useEffect(() => {
    if (!shown.files.length) {
      return
    }

    let cancelled = false

    hostFilesThatExist(shown.files)
      .then(found => !cancelled && setFiles(found))
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [shown.files])

  const words = streamed ? <PiecesMarkdown mentions={mentions} text={shown.text} /> : <Markdown mentions={mentions} text={shown.text} />

  if (!shown.files.length || !files.length) {
    return words
  }

  return (
    <View style={styles.files}>
      {words}
      <SentAttachments items={files} onOpen={index => onOpen({ items: files, index })} />
    </View>
  )
}

/**
 * An answer in pieces (see `streamChunks`). A finished piece keeps its text, so its memoised Markdown
 * is not parsed or drawn again; only the last piece changes. The gap is the one between blocks. One
 * piece is drawn in the same view as many, so the first piece is kept when the second comes.
 */
function PiecesMarkdown({ text, mentions }: { text: string; mentions?: (text: string) => readonly TextPart[] }) {
  const chunks = useMemo(() => streamChunks(text), [text])

  return (
    <View style={styles.chunks}>
      {chunks.map((chunk, index) => (
        <Markdown key={index} mentions={mentions} text={chunk} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  files: { gap: space.sm },
  chunks: { gap: space.md }
})
