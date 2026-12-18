/**
 * Sample data for a development build with no host: a workspace that only
 * lives in memory, and bots, chats, requests and schedules to fill the
 * screens. `scripts/drive.mjs 'h.sample()'` loads it, so a screen can be
 * checked in the Simulator without signing in. `h.toolChat()` opens a chat
 * with many tool calls. Not in a release bundle.
 */

import type { Bot } from '@/core/bots'
import type { Schedule } from '@/core/cron'
import type { AgentRequest } from '@/core/requests'
import type { SessionRow } from '@/core/sessions'
import type { GatewayEvent } from '@/core/gateway/gateway-events'
import type { TranscriptMessage } from '@/core/gateway/gateway-contract.generated'
import { reduceTranscript, transcriptFromHistory, withOlderHistory } from '@/core/transcript'
import { $bots, $rooms } from '@/store/bots'
import { $conversations } from '@/store/chat'
import { openChat } from '@/store/pane'
import { $routineRuns, $schedules } from '@/store/cron'
import { $requests } from '@/store/requests'
import { $liveSessions, $sessions, $sessionWork } from '@/store/sessions'
import { $workspaces } from '@/store/workspaces'

const bot = (name: string, title: string, more: Partial<Bot>): Bot => ({
  name,
  title,
  description: '',
  model: '',
  isDefault: name === 'default',
  look: null,
  chatId: null,
  chatRoot: null,
  chatCount: 0,
  preview: '',
  lastActive: 0,
  working: false,
  skillCount: 0,
  hasAvatar: false,
  section: null,
  pinned: false,
  hidden: false,
  groups: [],
  formerNames: [],
  ...more
})

function schedule(id: string, name: string, profile: string, when: string, more: Partial<Schedule>): Schedule {
  return {
    id,
    name,
    prompt: name,
    when,
    state: 'scheduled',
    nextRunAt: null,
    lastRunAt: null,
    failed: false,
    lastError: '',
    deliver: profile === 'default' ? 'local' : `bot-chat:${profile}`,
    profile,
    scriptOnly: false,
    home: '',
    running: false,
    cancelled: null,
    catchUp: null,
    ...more
  }
}

/** `big`: 100 agents with 20 chats each, to measure the Agents list. */
export async function loadSample(size?: 'big'): Promise<string> {
  $workspaces.set({
    activeId: 'sample',
    workspaces: [{ id: 'sample', kind: 'other', label: 'Sample host', baseUrl: 'https://h.example', username: 'me', password: '', headers: {} }]
  })
  // The switch of workspace empties every list first.
  await new Promise(resolve => setTimeout(resolve, 400))

  const now = Date.now()
  const s = now / 1000
  const ago = (minutes: number) => s - minutes * 60
  const today = (hour: number, minute = 0) => new Date(new Date(now).setHours(hour, minute, 0, 0)).getTime()

  $bots.set([
    bot('default', 'Hermes', { look: { shape: 'squircle', color: '#8b5cf6' }, lastActive: ago(2), chatId: 'own-default', preview: 'Three meetings today. One clash at 14:00.', working: true }),
    bot('ops', 'Ops', { look: { shape: 'hexagon', color: 'hsl(150 68% 58%)' }, lastActive: ago(6) }),
    bot('researcher', 'Researcher', { look: { shape: 'cloud', color: 'hsl(210 68% 58%)' }, lastActive: ago(20) }),
    bot('writer', 'Writer', { look: { shape: 'drop', color: 'hsl(30 68% 58%)' }, lastActive: ago(60 * 24 * 3) })
  ])

  const row = (id: string, title: string, profile: string | null, minutes: number, preview: string, more: Partial<SessionRow> = {}): SessionRow => ({
    id,
    title,
    profile,
    is_default_profile: profile === null,
    last_active: ago(minutes),
    preview,
    ...more
  })

  $sessions.set([
    row('brief', 'Morning brief', null, 2, 'Three meetings today. One clash at 14:00.', { unread: true }),
    row('lisbon', 'Flight to Lisbon', null, 60, 'Window seat held. Pay before 18:00.'),
    row('tax', 'Tax return documents', null, 60 * 30, 'I found 11 of the 12 receipts.'),
    row('deploy', 'Deploy to production', 'ops', 6, 'Waiting for your approval to run migrate.', { unread: true }),
    row('backup', 'Nightly backup', 'ops', 60 * 40, 'Backup finished. 2.1 GB, no errors.'),
    row('ev', 'Home EV charger options', 'researcher', 20, 'Shortlist of three, with install costs.', { unread: true }),
    row('db', 'Postgres or SQLite', 'researcher', 60 * 22, 'Postgres, for the reasons below.'),
    ...Array.from({ length: 4 }, (_, index) => row(`r${index}`, `Reading list ${index + 1}`, 'researcher', 60 * 48 + index * 60, 'Five papers, summed up.')),
    row('launch', 'Launch post', 'writer', 60 * 24 * 3, 'Draft two is shorter, as you asked.'),
    row('news', 'December newsletter', 'writer', 60 * 24 * 4, 'Ready for review.'),
    row('taxq', 'Tax return questions', null, 60 * 24 * 280, 'I found two receipts that do not match.', { unread: true })
  ])

  if (size === 'big') {
    const looks = ['squircle', 'hexagon', 'cloud', 'drop'] as const
    const many = Array.from({ length: 96 }, (_, index) =>
      bot(`agent${index}`, `Agent ${index + 1}`, { look: { shape: looks[index % 4], color: `hsl(${(index * 37) % 360} 60% 58%)` }, lastActive: ago(30 + index * 45) })
    )

    $bots.set([...($bots.get() ?? []), ...many])
    $sessions.set([
      ...$sessions.get(),
      ...many.flatMap((agent, a) =>
        Array.from({ length: 20 }, (_, c) =>
          row(`${agent.name}-${c}`, `${agent.title}: task ${c + 1}`, agent.name, 30 + a * 45 + c * 300, `Step ${c + 1} done. Next: check the results.`, { unread: (a + c) % 9 === 0 })
        )
      )
    ])
  }

  $liveSessions.set({ brief: 'working', deploy: 'waiting', ev: 'working' })
  $sessionWork.set({ lisbon: { subagents: 0, background: 1 } })
  $rooms.set([])

  $requests.set([
    { id: 'approve', sessionId: 'deploy', kind: 'approval', command: 'php artisan migrate --force', description: 'Run the database migration on production', choices: ['once', 'session', 'always', 'deny'], smartDenied: false },
    { id: 'budget', sessionId: 'ev', kind: 'clarify', questions: [{ qid: 'q', question: 'Which budget for the home charger?', choices: ['Under £800', 'Under £1,200'], multiSelect: false }] }
  ] as AgentRequest[])

  $schedules.set([
    schedule('price', 'Price watch: Lisbon flights', 'researcher', 'every 180m', { failed: true, lastError: 'The site refused the request.', lastRunAt: today(10), nextRunAt: today(16) }),
    schedule('sync', 'Calendar sync', 'default', 'every 30m', { running: true, lastRunAt: now - 60_000, nextRunAt: now + 29 * 60_000 }),
    schedule('brief', 'Morning brief', 'default', '0 7 * * *', { lastRunAt: today(7), nextRunAt: today(7) + 86_400_000 }),
    schedule('inbox', 'Inbox triage', 'default', '0 9 * * 1-5', { lastRunAt: today(9), nextRunAt: today(9) + 86_400_000 }),
    schedule('spend', 'Daily spend summary', 'default', '0 18 * * *', { deliver: 'telegram', nextRunAt: today(18) }),
    schedule('backup', 'Nightly backup', 'ops', '0 2 * * *', { lastRunAt: today(2), nextRunAt: today(2) + 86_400_000 }),
    schedule('draft', 'Newsletter first draft', 'writer', '0 8 * * 1', { state: 'paused' })
  ])

  // The runs of two routines, as the host lists them: newest first, one in flight.
  const run = (id: string, title: string, minutesAgo: number, minutes: number, result: 'done' | 'failed' | 'stopped' | 'ended' | 'running') => ({
    id,
    title,
    hasChat: !id.startsWith('cron_output:'),
    at: now - minutesAgo * 60_000,
    endedAt: result === 'running' ? null : now - (minutesAgo - minutes) * 60_000,
    result
  })

  $routineRuns.set({
    'researcher:price': [
      run('price-4', 'The site refused the request.', 220, 1, 'failed'),
      run('price-3', 'Lisbon from £142 return, down £18 since this morning.', 400, 3, 'done'),
      run('price-2', 'No change in price.', 580, 2, 'done'),
      run('cron_output:price:2026-12-14_01-00-00', 'Stopped by you.', 760, 1, 'stopped'),
      run('price-1', 'First run: the cheapest fare is £160.', 1600, 4, 'ended')
    ],
    'default:sync': [run('sync-9', 'Reading your calendars', 1, 0, 'running'), run('sync-8', 'Two new events, no clash.', 31, 1, 'done'), run('sync-7', 'No change.', 61, 1, 'done')]
  })

  return 'sample loaded'
}

// A real chat: a tool that printed a lot, and a long answer with a table and a long code block.
const BIG_OUTPUT = Array.from({ length: 3000 }, (_, index) => `line ${index}: ${'x'.repeat(60)}`).join('\n')
const LONG_ANSWER = [
  '## Findings',
  ...Array.from({ length: 30 }, (_, index) => `Paragraph ${index}: the **loader** calls \`fetchRow\` for each id, then [the cache](https://example.com) keeps it. ${'More words to read here. '.repeat(8)}`),
  '| Module | Calls | Time |',
  '|---|---:|---:|',
  ...Array.from({ length: 20 }, (_, index) => `| m${index}.ts | ${index * 3} | ${index * 12} ms |`),
  '```ts',
  ...Array.from({ length: 200 }, (_, index) => `export const value${index} = await load('${index}') // keep ${index}`),
  '```'
].join('\n\n')

const call = (id: string, name: string, args: Record<string, unknown>, content: unknown): TranscriptMessage => ({
  role: 'tool',
  name,
  tool_call_id: id,
  args,
  context: typeof args.command === 'string' ? args.command : typeof args.path === 'string' ? args.path : '',
  content: JSON.stringify(content)
})

/**
 * A chat with many tool calls, to see them fold into groups. With `stream`,
 * a new turn then runs a call every 0.7 s, as a live host sends them.
 */
export async function loadToolChat(stream = false, turns = 0, heavy = false): Promise<string> {
  const ok = (output: string) => ({ output, exit_code: 0, error: null })
  const built = performance.now()
  const files = ['src/core/transcript.ts', 'src/core/tools.ts', 'src/app/chat/[id].tsx', 'src/store/chat.ts', 'docs/CONTRIBUTING.md']
  const history: TranscriptMessage[] = [
    { role: 'user', text: 'Why do the chat tests fail on CI?' },
    ...files.map((path, index) => call(`r${index}`, 'read_file', { path }, { content: '…' })),
    call('c1', 'terminal', { command: 'npm test -- transcript' }, ok('PASS')),
    call('c2', 'terminal', { command: 'npm test -- chat' }, { output: 'FAIL src/store/chat.test.ts', exit_code: 1, error: null }),
    call('c3', 'search_files', { pattern: 'resumeSession' }, { matches: 4 }),
    { role: 'assistant', text: 'The chat store test fails: it waits for a history page the mock never sends. I will fix the mock.' },
    call('p1', 'patch', { path: 'src/store/__tests__/chat.test.ts' }, { success: true }),
    call('c4', 'terminal', { command: 'npm test -- chat' }, ok('PASS')),
    { role: 'assistant', text: 'Fixed. The mock now answers the history page, and the test passes.' },
    { role: 'user', text: 'Check the web for the release notes of Expo 57.' },
    call('w1', 'web_search', { query: 'Expo SDK 57 release notes' }, { results: 8 })
  ]
  // A long chat, to measure the first open: turns of calls and answers in Markdown before the short chat above.
  const older: TranscriptMessage[] = Array.from({ length: turns }, (_, turn) => [
    { role: 'user', text: `Step ${turn + 1}: check the module and say what to change.` },
    ...Array.from({ length: 2 + (turn % 6) }, (__, index) => call(`o${turn}.${index}`, index % 2 ? 'terminal' : 'read_file', { path: `src/m${index}.ts`, command: `npm test -- m${index}` }, ok(heavy ? BIG_OUTPUT : 'PASS'))),
    ...(heavy ? [{ role: 'assistant', text: LONG_ANSWER }] : []),
    { role: 'assistant', text: `## Step ${turn + 1}\n\nThe module **works**, with two notes:\n\n- The \`load\` call waits twice.\n- The cache never empties.\n\n\`\`\`ts\nexport function load(id: string) {\n  return cache.get(id) ?? fetchRow(id)\n}\n\`\`\`\n\nChange the cache first, then the call.` }
  ]).flat()
  history.unshift(...older)

  $conversations.setKey('sample-tools', {
    sessionId: 'sample-tools',
    storedId: 'tools',
    title: 'Fix the chat tests',
    info: { model: 'sample' },
    transcript: transcriptFromHistory(history)
  })
  const reduced = Math.round(performance.now() - built)

  openChat({ id: 'tools', title: 'Fix the chat tests', live: true })

  if (!stream) {
    return `tool chat loaded: ${history.length} messages, reduced in ${reduced} ms`
  }

  const apply = (event: { type: string; payload?: unknown }) => {
    const current = $conversations.get()['sample-tools']

    if (current) {
      $conversations.setKey('sample-tools', { ...current, transcript: reduceTranscript(current.transcript, event as GatewayEvent) })
    }
  }
  const commands = ['git status', 'npm run lint', 'npm run typecheck', 'npm test', 'git diff --stat', 'npm run build']

  apply({ type: 'message.start' })

  for (const [index, command] of commands.entries()) {
    await new Promise(resolve => setTimeout(resolve, 700))
    apply({ type: 'tool.start', payload: { tool_id: `s${index}`, name: 'terminal', preview: command, args: { command } } })
    await new Promise(resolve => setTimeout(resolve, 700))
    apply({ type: 'tool.complete', payload: { tool_id: `s${index}`, name: 'terminal', duration_s: 0.7, result: index === 2 ? { output: 'error TS2322', exit_code: 2 } : ok('done') } })
  }

  apply({ type: 'message.delta', payload: { text: 'All checks ran. The type check failed once.' } })
  apply({ type: 'message.complete', payload: { status: 'complete' } })

  return 'tool chat streamed'
}

/**
 * A page of older history comes for an open chat as `loadOlderHistory` adds
 * one from a host: the spinner shows, the page waits `ms`, then the rows go
 * in above the oldest row. The page ends in tool calls, as a page cut in the
 * middle of a turn does.
 */
export async function olderPage(sessionId = 'sample-tools', ms = 500): Promise<string> {
  const current = $conversations.get()[sessionId]

  if (!current) {
    return 'no chat'
  }

  const history = current.history ?? { offset: 40, oldestId: null, more: true, loading: false }

  $conversations.setKey(sessionId, { ...current, history: { ...history, loading: true } })
  await new Promise(resolve => setTimeout(resolve, ms))

  const page: TranscriptMessage[] = Array.from({ length: 4 }, (_, turn) => [
    { role: 'user' as const, text: `Older question ${history.offset + turn}` },
    { role: 'assistant' as const, text: `## Older answer ${history.offset + turn}\n\n${LONG_ANSWER.slice(0, 900)}` },
    call(`p${history.offset}.${turn}`, 'terminal', { command: 'npm test' }, { output: 'PASS', exit_code: 0, error: null })
  ]).flat()
  const latest = $conversations.get()[sessionId]

  if (latest) {
    $conversations.setKey(sessionId, { ...latest, transcript: withOlderHistory(latest.transcript, page, history.offset), history: { ...history, offset: history.offset + page.length, loading: false } })
  }

  return `older page: ${page.length} messages`
}
