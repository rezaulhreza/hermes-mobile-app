/**
 * What the "…" menu and the details sheet do with one chat. Both call the
 * same `act`, so an action works the same from either place.
 */

import { useCallback } from 'react'
import { Alert, Platform, Share } from 'react-native'

import type { ChatMenuId } from '@/core/chat-header'
import { faultWords } from '@/core/format'
import type { SessionRow } from '@/core/sessions'
import { setConversationTitle } from '@/store/chat'
import { branchSession, deleteSession, exportSession, exportSessionText, markSessionUnread, updateSession } from '@/store/sessions'

/** A place of the chat screen that an action opens. The screen owns these views. */
export type ChatPlace = 'model' | 'side' | 'plan' | 'screen' | 'profile'

export interface ChatActionsInput {
  sessionId: string | null
  /** The chat as a row of the session list. Null while the chat is not open yet. */
  row: SessionRow | null
  onBack: () => void
  onOpen: (place: ChatPlace) => void
  onBranched: (storedId: string) => void
  /** Android has no text prompt: the screen shows its own field. */
  onRenameField: () => void
}

function fault(title: string) {
  return (error: unknown) => Alert.alert(title, faultWords(error))
}

export function renameChat(row: SessionRow, sessionId: string | null, title: string): Promise<void> {
  const clean = title.trim()

  if (!clean || clean === row.title?.trim()) {
    return Promise.resolve()
  }

  return updateSession(row, { title: clean }).then(() => {
    if (sessionId) {
      setConversationTitle(sessionId, clean)
    }
  })
}

export function useChatActions({ sessionId, row, onBack, onOpen, onBranched, onRenameField }: ChatActionsInput): (id: ChatMenuId) => void {
  return useCallback(
    (id: ChatMenuId) => {
      switch (id) {
        case 'side':
        case 'plan':
        case 'screen':
          return onOpen(id)
      }

      if (!row) {
        return
      }

      switch (id) {
        case 'pin':
          return void updateSession(row, { pinned: !row.pinned }).catch(fault('Could not change the pin'))

        case 'rename':
          if (Platform.OS !== 'ios') {
            return onRenameField()
          }

          return Alert.prompt(
            'Rename chat',
            undefined,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Save', isPreferred: true, onPress: (text?: string) => void renameChat(row, sessionId, text ?? '').catch(fault('Could not rename the chat')) }
            ],
            'plain-text',
            row.title?.trim() ?? ''
          )

        case 'unread':
          // Back to the list, where the chat now shows as unread.
          onBack()

          return void markSessionUnread(row).catch(fault('Could not mark the chat as unread'))

        case 'branch':
          return void branchSession(row).then(onBranched, fault('Could not branch the chat'))

        case 'export-markdown':
        case 'export-json':
          return void (id === 'export-json' ? exportSession(row) : exportSessionText(row))
            // The share sheet takes a file address on iOS only. Android gets the address as text.
            .then(uri => Share.share(Platform.OS === 'ios' ? { url: uri } : { message: uri }))
            .catch(fault('Could not export the chat'))

        case 'archive':
          return void updateSession(row, { archived: !row.archived }).then(() => {
            // An archived chat leaves the list: leave it too. One that came back from the archive stays open.
            if (!row.archived) {
              onBack()
            }
          }, fault('Could not archive the chat'))

        case 'delete':
          return Alert.alert('Delete this chat?', 'The chat and all its messages are deleted. You cannot undo this.', [
            { text: 'Keep it', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => void deleteSession(row).then(onBack, fault('Could not delete the chat')) }
          ])
      }
    },
    [sessionId, row, onBack, onOpen, onBranched, onRenameField]
  )
}
