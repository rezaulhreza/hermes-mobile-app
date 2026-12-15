import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router } from 'expo-router'
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { Button, Card } from '@/components/ui'
import { HermesApi } from '@/core/api'
import type { Workspace } from '@/core/workspaces'
import { $linkState } from '@/store/link'
import { $preferences, type AppearanceChoice, setPreference } from '@/store/preferences'
import { $push, type PushState, unregisterPush } from '@/store/push'
import { forgetCached } from '@/store/cache'
import { $workspaces, forgetWorkspace, switchWorkspace } from '@/store/workspaces'
import { radius, space, TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { TAB_BAR_CLEARANCE } from './_layout'

/** What the Notifications row says for each answer of the system. */
const PUSH_TEXT: Record<PushState['permission'], (push: PushState) => string> = {
  unknown: () => 'Checked when the workspace connects',
  undetermined: () => 'Not asked yet',
  denied: () => 'Off. Turn them on in the Settings app.',
  unavailable: () => 'This build has no notifications',
  granted: push => (push.error ? `On, but this host did not take the phone: ${push.error}` : push.registered ? 'On. Hermes tells you when it needs you.' : 'On. Not registered with this host yet.')
}

const APPEARANCES: readonly { value: AppearanceChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }
]

export default function Settings() {
  const t = useTheme()
  const { appearance } = useStore($preferences)
  const { workspaces, activeId } = useStore($workspaces)
  const linkState = useStore($linkState)
  const push = useStore($push)

  const signOut = (workspace: Workspace) =>
    Alert.alert(`Sign out of ${workspace.label}?`, 'This removes the workspace and its password from this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          // Revoke on the backend first: a session cookie left alive still
          // grants access to the machine. The local removal happens either way.
          const backend = new HermesApi(workspace)

          // While the cookie still works: this phone must get no notification of a host it left.
          await unregisterPush(backend, workspace.id)
          await backend.signOut()
          await forgetWorkspace(workspace.id)
          forgetCached(workspace.id)
        }
      }
    ])

  return (
    <SafeAreaView edges={['top']} style={[styles.fill, { backgroundColor: t.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[type.title, { color: t.ink }]}>Settings</Text>

        <Text style={[type.small, styles.section, { color: t.muted }]}>For the agent</Text>
        <Card style={styles.card}>
          <Pressable
            accessibilityHint="Every bot, its sections and group chats, and a new bot"
            accessibilityLabel="Bots"
            accessibilityRole="button"
            onPress={() => router.push('/bots')}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="users" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Bots</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                Every bot, its sections and group chats, and a new bot
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="The tasks of the bots, in columns"
            accessibilityLabel="Board"
            accessibilityRole="button"
            onPress={() => router.push('/kanban')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="columns" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Board</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                The tasks of the bots, in columns
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="The logins, cards and addresses Hermes may use in its own browser"
            accessibilityLabel="Logins and cards"
            accessibilityRole="button"
            onPress={() => router.push('/vault')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="key" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Logins and cards</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                What Hermes signs in and pays with in its own browser
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="Connect a model provider and choose the default model"
            accessibilityLabel="Providers and models"
            accessibilityRole="button"
            onPress={() => router.push('/providers')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="cpu" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Providers and models</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                What your agent thinks with, and the default model
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="The secrets of your Hermes host"
            accessibilityLabel="API keys"
            accessibilityRole="button"
            onPress={() => router.push('/keys')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="lock" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>API keys</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                Keys for tools and services, on your Hermes host
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="What each bot can do: its skills, tools, MCP servers and plugins"
            accessibilityLabel="Skills and tools"
            accessibilityRole="button"
            onPress={() => router.push('/capabilities')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="tool" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Skills and tools</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                What each bot can do, bot by bot
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="Linear, Notion and the other apps a bot can use after one sign-in"
            accessibilityLabel="Connected apps"
            accessibilityRole="button"
            onPress={() => router.push('/connectors')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="grid" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Connected apps</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                Linear, Notion and more, after one sign-in
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="How you talk with your agent: Live voice and the wake word"
            accessibilityLabel="Voice"
            accessibilityRole="button"
            onPress={() => router.push('/voice')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="mic" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Voice</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                Live voice and the wake word
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="The state of Hermes, its usage, its logs and its care"
            accessibilityLabel="The host"
            accessibilityRole="button"
            onPress={() => router.push('/ops')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="activity" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>The host</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                State, usage, background work, logs, care
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
          <Pressable
            accessibilityHint="The models of small jobs, your own endpoints, and the kind of memory"
            accessibilityLabel="Helper models and memory"
            accessibilityRole="button"
            onPress={() => router.push('/host')}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="sliders" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Helper models and memory</Text>
              <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                Models for small jobs, your own endpoints, memory
              </Text>
            </View>
            <Feather color={t.muted} name="chevron-right" size={20} />
          </Pressable>
        </Card>

        <Text style={[type.small, styles.section, { color: t.muted }]}>App</Text>
        <Card style={styles.card}>
          <View style={styles.row}>
            <Feather color={t.muted} name="sun" size={20} />
            <Text style={[type.label, styles.fill, { color: t.ink }]}>Appearance</Text>
            <View style={[styles.choices, { backgroundColor: t.soft }]}>
              {APPEARANCES.map(choice => {
                const on = appearance === choice.value

                return (
                  <Pressable
                    accessibilityLabel={`Appearance: ${choice.label}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    key={choice.value}
                    onPress={() => setPreference('appearance', choice.value)}
                    style={[styles.choice, on && { backgroundColor: t.paper }]}
                  >
                    <Text style={[type.small, { color: on ? t.ink : t.muted, fontWeight: '600' }]}>{choice.label}</Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
          <Pressable
            accessibilityHint="Opens the notification settings of this app"
            accessibilityLabel="Notifications"
            accessibilityRole="button"
            onPress={() => void Linking.openSettings()}
            style={({ pressed }) => [styles.row, { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="bell" size={20} />
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.ink }]}>Notifications</Text>
              <Text numberOfLines={2} style={[type.small, { color: push.error ? t.red : t.muted }]}>
                {PUSH_TEXT[push.permission](push)}
              </Text>
            </View>
            <Feather color={t.muted} name="external-link" size={18} />
          </Pressable>
        </Card>

        <Text style={[type.small, styles.section, { color: t.muted }]}>Workspaces</Text>
        <Card style={styles.card}>
          {workspaces.map((workspace, index) => {
            const active = workspace.id === activeId

            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                key={workspace.id}
                onLongPress={() => signOut(workspace)}
                onPress={() => void switchWorkspace(workspace.id)}
                style={[styles.row, index > 0 && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}
              >
                <View style={styles.fill}>
                  <Text style={[type.label, { color: t.ink }]}>{workspace.label}</Text>
                  <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                    {workspace.username} · {workspace.baseUrl.replace(/^https?:\/\//, '')}
                    {active ? ` · ${linkState}` : ''}
                  </Text>
                </View>
                {active ? <Feather color={t.accent} name="check" size={20} /> : null}
                <Pressable accessibilityLabel={`Sign out of ${workspace.label}`} hitSlop={10} onPress={() => signOut(workspace)}>
                  <Feather color={t.muted} name="log-out" size={18} />
                </Pressable>
              </Pressable>
            )
          })}
        </Card>
        <Button icon="plus" label="Add a workspace" onPress={() => router.push('/sign-in')} />
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', padding: 3, borderRadius: radius.md },
  choice: { minHeight: 32, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: radius.md - 3 },
  fill: { flex: 1 },
  content: {
    padding: space.lg,
    gap: space.md,
    paddingBottom: TAB_BAR_CLEARANCE,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center'
  },
  section: { fontWeight: '700', marginTop: space.md },
  card: { padding: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH + 16, paddingHorizontal: space.lg }
})
