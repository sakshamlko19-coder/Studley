import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent, ReactNode } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BookMarked,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  CircleHelp,
  Clock3,
  Coins,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Flame,
  FolderOpen,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  Library,
  Lightbulb,
  Link2,
  ListChecks,
  LockKeyhole,
  LogOut,
  Menu,
  Mic2,
  Moon,
  MoreHorizontal,
  Network,
  Plus,
  Play,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  Timer,
  Trophy,
  Upload,
  X,
  Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import AuthScreen from './components/auth/AuthScreen'
import type { AuthView } from './components/auth/AuthScreen'
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabase'
import {
  deleteLocalMaterial,
  getLocalMaterialFile,
  listLocalMaterials,
  saveLocalMaterials,
} from './lib/localMaterials'
import type { LocalMaterial } from './lib/localMaterials'
import { askTutor } from './services/ai'
import type { TutorMessage } from './services/ai'
import {
  deleteCloudMaterial,
  downloadCloudMaterial,
  listCloudMaterials,
  uploadCloudMaterial,
  validateStudyMaterial,
} from './services/materials'
import type { CloudMaterial } from './services/materials'
import {
  cancelFocusSession,
  completeFocusSession,
  createRupeeyaChallenge,
  loadRupeeyaSnapshot,
  purchaseAiFeature,
  startFocusSession,
} from './services/rupeeya'
import type { FocusSession, RupeeyaChallenge } from './services/rupeeya'

type PageId =
  | 'dashboard'
  | 'library'
  | 'tutor'
  | 'flashcards'
  | 'quizzes'
  | 'notes'
  | 'mindmaps'
  | 'podcasts'
  | 'analytics'
  | 'challenges'
  | 'settings'

type Material = LocalMaterial | CloudMaterial

type NoteDraft = {
  title: string
  body: string
}

type NavItem = {
  id: PageId
  label: string
  icon: LucideIcon
}

const navigation: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'library', label: 'My Library', icon: Library },
  { id: 'tutor', label: 'AI Tutor', icon: Brain },
  { id: 'flashcards', label: 'Flashcards', icon: BookMarked },
  { id: 'quizzes', label: 'Quizzes & Tests', icon: ListChecks },
  { id: 'notes', label: 'AI Notes', icon: FileText },
  { id: 'mindmaps', label: 'Mind Maps', icon: Network },
  { id: 'podcasts', label: 'AI Podcasts', icon: Headphones },
  { id: 'analytics', label: 'Analytics', icon: Activity },
  { id: 'challenges', label: 'Focus & Rupeeya', icon: Timer },
  { id: 'settings', label: 'Settings', icon: Settings },
]

const pageDescriptions: Record<PageId, string> = {
  dashboard: 'Your personal space to learn, create, and make progress.',
  library: 'All your study materials, in one thoughtful space.',
  tutor: 'Get clear explanations and work through tricky ideas.',
  flashcards: 'Build recall with focused, bite-sized review.',
  quizzes: 'Check your understanding with practice questions.',
  notes: 'Turn study material into clear, useful notes.',
  mindmaps: 'See how the ideas you are learning connect.',
  podcasts: 'Take your study material with you, in audio.',
  analytics: 'A calmer view of your learning rhythm over time.',
  challenges: 'Focus with a timer, complete challenges, and earn Rupeeya.',
  settings: 'Make your study space feel like yours.',
}

const sampleCards = [
  {
    front: 'What is the core idea behind active recall?',
    back: 'Retrieving information from memory strengthens learning more effectively than simply rereading it.',
  },
  {
    front: 'What does spaced repetition help improve?',
    back: 'Long-term retention, by revisiting information at gradually increasing intervals.',
  },
  {
    front: 'What is one benefit of interleaved practice?',
    back: 'It helps you recognize which strategy or concept fits a particular problem.',
  },
]

const quizChoices = [
  'Re-reading the same page several times',
  'Trying to retrieve an idea before checking your notes',
  'Highlighting every sentence in a chapter',
  'Studying for one long session without a break',
]

function readSavedTheme(): boolean {
  try {
    return window.localStorage.getItem('studley-theme') === 'dark'
  } catch {
    return false
  }
}

function readSavedNote(): NoteDraft {
  try {
    const saved = window.sessionStorage.getItem('studley-note')
    if (!saved) return { title: '', body: '' }
    const parsed: unknown = JSON.parse(saved)
    if (!isRecord(parsed)) return { title: '', body: '' }
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      body: typeof parsed.body === 'string' ? parsed.body : '',
    }
  } catch {
    return { title: '', body: '' }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function fileIcon(kind: Material['kind']): LucideIcon {
  if (kind === 'image') return FileImage
  if (kind === 'audio') return FileAudio
  if (kind === 'video') return FileVideo
  return FileText
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':')
}

function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard')
  const [darkMode, setDarkMode] = useState(readSavedTheme)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [materials, setMaterials] = useState<Material[]>([])
  const [materialsLoading, setMaterialsLoading] = useState(true)
  const [cloudLibraryStatus, setCloudLibraryStatus] = useState<'local' | 'loading' | 'ready' | 'fallback'>('local')
  const [uploadingName, setUploadingName] = useState('')
  const [uploadProgress, setUploadProgress] = useState(0)
  const [search, setSearch] = useState('')
  const [flashcardIndex, setFlashcardIndex] = useState(0)
  const [flashcardFlipped, setFlashcardFlipped] = useState(false)
  const [selectedQuizChoice, setSelectedQuizChoice] = useState<number | null>(null)
  const [noteDraft, setNoteDraft] = useState(() => readSavedNote().body)
  const [noteTitle, setNoteTitle] = useState(() => readSavedNote().title)
  const [noteSaved, setNoteSaved] = useState(false)
  const [noteSaveError, setNoteSaveError] = useState(false)
  const [tutorUser, setTutorUser] = useState<User | null>(null)
  const [authInitialized, setAuthInitialized] = useState(!isSupabaseConfigured)
  const [authSessionError, setAuthSessionError] = useState('')
  const [authView, setAuthView] = useState<AuthView>('sign-in')
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [profileError, setProfileError] = useState(false)
  const [profileSaving, setProfileSaving] = useState(false)
  const [rupeeyaBalance, setRupeeyaBalance] = useState<number | null>(null)
  const [rupeeyaChallenges, setRupeeyaChallenges] = useState<RupeeyaChallenge[]>([])
  const [unlockedFeatures, setUnlockedFeatures] = useState<Set<string>>(() => new Set())
  const [activeFocusSession, setActiveFocusSession] = useState<FocusSession | null>(null)
  const [rupeeyaLoading, setRupeeyaLoading] = useState(isSupabaseConfigured)
  const [rupeeyaError, setRupeeyaError] = useState('')
  const [focusNow, setFocusNow] = useState(Date.now())
  const [timerMode, setTimerMode] = useState<'stopwatch' | 'timer'>('timer')
  const [timerMinutes, setTimerMinutes] = useState(30)
  const [challengeTitle, setChallengeTitle] = useState('')
  const [challengeMinutes, setChallengeMinutes] = useState(30)
  const [challengeSaving, setChallengeSaving] = useState(false)
  const [focusBusy, setFocusBusy] = useState(false)
  const [focusMessage, setFocusMessage] = useState('')
  const [focusMessageError, setFocusMessageError] = useState(false)
  const [purchaseBusy, setPurchaseBusy] = useState(false)
  const [tutorMessages, setTutorMessages] = useState<TutorMessage[]>([])
  const [tutorDraft, setTutorDraft] = useState('')
  const [tutorLoading, setTutorLoading] = useState(false)
  const [tutorError, setTutorError] = useState('')
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [youtubeAccessToken, setYoutubeAccessToken] = useState<string | null>(null)
  const [youtubeBusy, setYoutubeBusy] = useState(false)
  const [youtubeMessage, setYoutubeMessage] = useState('')
  const [youtubeMessageError, setYoutubeMessageError] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')
  const [uploadError, setUploadError] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const supabaseClient = useMemo(
    () => isSupabaseConfigured ? getSupabaseClient() : null,
    [],
  )

  const visibleMaterials = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return materials
    return materials.filter((material) => material.name.toLowerCase().includes(query))
  }, [materials, search])

  const currentPage = navigation.find((item) => item.id === activePage) ?? navigation[0]

  const refreshRupeeya = useCallback(async () => {
    if (!supabaseClient || !tutorUser) return
    setRupeeyaLoading(true)
    setRupeeyaBalance(null)
    setRupeeyaChallenges([])
    setUnlockedFeatures(new Set())
    try {
      const snapshot = await loadRupeeyaSnapshot(supabaseClient, tutorUser.id)
      setRupeeyaBalance(snapshot.balance)
      setRupeeyaChallenges(snapshot.challenges)
      setUnlockedFeatures(snapshot.unlockedFeatures)
      setActiveFocusSession(snapshot.activeSession)
      if (snapshot.activeSession) setFocusNow(Date.now())
      setRupeeyaError('')
    } catch (error) {
      setRupeeyaBalance(null)
      setRupeeyaChallenges([])
      setUnlockedFeatures(new Set())
      setActiveFocusSession(null)
      setRupeeyaError(error instanceof Error ? error.message : 'Could not load your Rupeeya wallet.')
    } finally {
      setRupeeyaLoading(false)
    }
  }, [supabaseClient, tutorUser])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void refreshRupeeya(), 0)
    return () => window.clearTimeout(timeoutId)
  }, [refreshRupeeya])

  useEffect(() => {
    if (!activeFocusSession) return
    const intervalId = window.setInterval(() => setFocusNow(Date.now()), 500)
    return () => window.clearInterval(intervalId)
  }, [activeFocusSession])

  useEffect(() => {
    function handleSearchShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
      if (event.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearch('')
        searchInputRef.current?.blur()
      }
    }

    window.addEventListener('keydown', handleSearchShortcut)
    return () => window.removeEventListener('keydown', handleSearchShortcut)
  }, [])

  useEffect(() => {
    let active = true

    async function loadMaterials() {
      let localMaterials: LocalMaterial[] = []
      let cloudMaterials: CloudMaterial[] = []
      let localError = ''
      let cloudError = ''

      try {
        localMaterials = await listLocalMaterials()
      } catch (error) {
        localError = error instanceof Error ? error.message : 'Could not load local files.'
      }

      if (supabaseClient && tutorUser) {
        setCloudLibraryStatus('loading')
        try {
          cloudMaterials = await listCloudMaterials(supabaseClient, tutorUser.id)
        } catch (error) {
          cloudError = error instanceof Error ? error.message : 'Cloud library could not be loaded.'
        }
      } else {
        setCloudLibraryStatus('local')
      }

      if (!active) return
      setMaterials([...cloudMaterials, ...localMaterials])
      if (localError || cloudError) {
        setUploadMessage([
          localError,
          cloudError ? `Cloud library unavailable: ${cloudError}. Showing files stored on this device.` : '',
        ].filter(Boolean).join(' '))
        setUploadError(Boolean(localError))
      }
      if (supabaseClient && tutorUser) {
        setCloudLibraryStatus(cloudError ? 'fallback' : 'ready')
      } else {
        setCloudLibraryStatus('local')
      }
      setMaterialsLoading(false)
    }

    void loadMaterials()
    return () => {
      active = false
    }
  }, [supabaseClient, tutorUser])

  useEffect(() => {
    if (!supabaseClient) return

    let active = true
    supabaseClient.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setAuthSessionError(error.message)
        }
        setMaterialsLoading(Boolean(data.session))
        setCloudLibraryStatus(data.session ? 'loading' : 'local')
        setTutorUser(data.session?.user ?? null)
        if (data.session?.provider_token) setYoutubeAccessToken(data.session.provider_token)
        setAuthInitialized(true)
      })
      .catch((error: unknown) => {
        if (!active) return
        setAuthSessionError(error instanceof Error ? error.message : 'Could not check your sign-in session.')
        setAuthInitialized(true)
      })

    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((event, session) => {
      setMaterialsLoading(Boolean(session))
      setCloudLibraryStatus(session ? 'loading' : 'local')
      setTutorUser(session?.user ?? null)
      if (session?.provider_token) setYoutubeAccessToken(session.provider_token)
      if (event === 'SIGNED_IN') {
        setAuthSessionError('')
        setYoutubeAccessToken(session?.provider_token ?? null)
      }
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false)
        setYoutubeAccessToken(null)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [supabaseClient])

  useEffect(() => {
    if (!supabaseClient || !tutorUser) return

    const client = supabaseClient
    const user = tutorUser
    let active = true
    async function loadProfile() {
      try {
        const { data, error } = await client.from('profiles')
          .select('display_name')
          .eq('id', user.id)
          .maybeSingle()
        if (!active) return
        if (error) {
          setProfileMessage(error.message)
          setProfileError(true)
          return
        }
        setProfileName(data?.display_name ?? String(user.user_metadata.display_name ?? ''))
      } catch (error) {
        if (!active) return
        setProfileMessage(error instanceof Error ? error.message : 'Could not load your profile.')
        setProfileError(true)
      }
    }

    void loadProfile()

    return () => {
      active = false
    }
  }, [supabaseClient, tutorUser])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [tutorMessages, tutorLoading])

  function navigateTo(page: PageId) {
    setActivePage(page)
    setMobileMenuOpen(false)
    setSearch('')
  }

  function toggleTheme() {
    applyTheme(!darkMode)
  }

  function applyTheme(next: boolean) {
    setDarkMode(next)
    try {
      window.localStorage.setItem('studley-theme', next ? 'dark' : 'light')
    } catch {
      // The theme still works for this session when browser storage is unavailable.
    }
  }

  async function beginFocus(mode: 'stopwatch' | 'timer', targetMinutes: number | null, challengeId: string | null = null) {
    if (!supabaseClient || !tutorUser) {
      setFocusMessage('Sign in and apply the Rupeeya migration to start a reward-tracked session.')
      setFocusMessageError(true)
      return
    }
    if (activeFocusSession || focusBusy) return

    setFocusBusy(true)
    setFocusMessage('')
    setFocusMessageError(false)
    try {
      const session = await startFocusSession(supabaseClient, mode, targetMinutes, challengeId)
      setActiveFocusSession(session)
      setFocusNow(Date.now())
      setFocusMessage(challengeId ? 'Challenge timer started. Keep this focus session running until the countdown ends.' : 'Focus session started.')
    } catch (error) {
      setFocusMessage(error instanceof Error ? error.message : 'Could not start the focus session.')
      setFocusMessageError(true)
      await refreshRupeeya()
    } finally {
      setFocusBusy(false)
    }
  }

  async function finishFocus() {
    if (!supabaseClient || !activeFocusSession || focusBusy) return
    setFocusBusy(true)
    setFocusMessage('')
    setFocusMessageError(false)
    try {
      const result = await completeFocusSession(supabaseClient, activeFocusSession.id)
      setRupeeyaBalance(result.balance)
      setActiveFocusSession(null)
      setFocusMessage(result.awardedRupeeya > 0
        ? `Session complete — you earned ${result.awardedRupeeya} Rupeeya.`
        : 'Session saved. Complete a full 30-minute block to earn Rupeeya.')
      await refreshRupeeya()
    } catch (error) {
      setFocusMessage(error instanceof Error ? error.message : 'Could not complete the focus session.')
      setFocusMessageError(true)
      await refreshRupeeya()
    } finally {
      setFocusBusy(false)
    }
  }

  async function discardFocus() {
    if (!supabaseClient || !activeFocusSession || focusBusy) return
    setFocusBusy(true)
    setFocusMessage('')
    setFocusMessageError(false)
    try {
      await cancelFocusSession(supabaseClient, activeFocusSession.id)
      setActiveFocusSession(null)
      setFocusMessage('Focus session discarded. No Rupeeya was earned.')
      await refreshRupeeya()
    } catch (error) {
      setFocusMessage(error instanceof Error ? error.message : 'Could not discard the focus session.')
      setFocusMessageError(true)
      await refreshRupeeya()
    } finally {
      setFocusBusy(false)
    }
  }

  async function handleCreateChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabaseClient || !tutorUser || challengeSaving) return
    setChallengeSaving(true)
    setFocusMessage('')
    setFocusMessageError(false)
    try {
      await createRupeeyaChallenge(supabaseClient, challengeTitle.trim(), challengeMinutes)
      setChallengeTitle('')
      setFocusMessage('Challenge created. Complete its full timer to earn the displayed Rupeeya.')
      await refreshRupeeya()
    } catch (error) {
      setFocusMessage(error instanceof Error ? error.message : 'Could not create the challenge.')
      setFocusMessageError(true)
    } finally {
      setChallengeSaving(false)
    }
  }

  async function unlockTutor() {
    if (!supabaseClient || purchaseBusy || unlockedFeatures.has('ai_tutor')) return
    setPurchaseBusy(true)
    setFocusMessage('')
    setFocusMessageError(false)
    try {
      const result = await purchaseAiFeature(supabaseClient, 'ai_tutor')
      setRupeeyaBalance(result.balance)
      setUnlockedFeatures((current) => new Set(current).add('ai_tutor'))
      setFocusMessage(result.alreadyUnlocked
        ? 'AI Tutor access is already unlocked for your account.'
        : 'AI Tutor permanently unlocked for 30 Rupeeya.')
      await refreshRupeeya()
    } catch (error) {
      setFocusMessage(error instanceof Error ? error.message : 'Could not unlock AI Tutor.')
      setFocusMessageError(true)
    } finally {
      setPurchaseBusy(false)
    }
  }

  async function addFiles(files: FileList | File[]): Promise<boolean> {
    const accepted = Array.from(files)
    if (accepted.length === 0 || uploadingName) return false
    setUploadMessage('')
    setUploadError(false)
    const client = supabaseClient
    const user = tutorUser
    const cloudSaved: string[] = []
    const localSaved: string[] = []
    const localFallbacks: string[] = []
    const failures: string[] = []

    for (const file of accepted) {
      setUploadingName(file.name)
      setUploadProgress(0)
      try {
        validateStudyMaterial(file)
        if (client && user) {
          try {
            const cloudMaterial = await uploadCloudMaterial(
              client,
              user,
              file,
              setUploadProgress,
            )
            setMaterials((current) => [cloudMaterial, ...current])
            setCloudLibraryStatus('ready')
            cloudSaved.push(file.name)
            continue
          } catch (error) {
            const reason = error instanceof Error ? error.message : 'Cloud upload failed.'
            setCloudLibraryStatus('fallback')
            const [localMaterial] = await saveLocalMaterials([file])
            setMaterials((current) => [localMaterial, ...current])
            localSaved.push(file.name)
            localFallbacks.push(`${file.name}: cloud upload failed (${reason}); saved on this device instead.`)
            continue
          }
        }

        const [localMaterial] = await saveLocalMaterials([file])
        setMaterials((current) => [localMaterial, ...current])
        localSaved.push(file.name)
      } catch (error) {
        failures.push(`${file.name}: ${error instanceof Error ? error.message : 'Could not save this file.'}`)
      }
    }

    const messages = [
      cloudSaved.length ? `${cloudSaved.length} file${cloudSaved.length === 1 ? '' : 's'} uploaded to your private cloud library.` : '',
      localSaved.length ? `${localSaved.length} file${localSaved.length === 1 ? '' : 's'} saved on this device.` : '',
      ...localFallbacks,
      ...failures,
    ].filter(Boolean)
    setUploadMessage(messages.join(' '))
    setUploadError(failures.length > 0)
    setUploadingName('')
    setUploadProgress(0)
    return failures.length === 0
  }

  async function connectYouTubeAccount() {
    if (!supabaseClient || !tutorUser || youtubeBusy) return
    setYoutubeBusy(true)
    setYoutubeMessage('')
    setYoutubeMessageError(false)
    const linkedGoogleIdentity = tutorUser.identities?.some((identity) => identity.provider === 'google')

    try {
      const options = {
        scopes: 'openid email profile https://www.googleapis.com/auth/youtube.force-ssl',
        redirectTo: window.location.origin,
        queryParams: { access_type: 'offline', prompt: 'consent' },
      }
      const result = linkedGoogleIdentity
        ? await supabaseClient.auth.signInWithOAuth({ provider: 'google', options })
        : await supabaseClient.auth.linkIdentity({ provider: 'google', options })
      if (result.error) throw result.error
      if (result.data.url) window.location.assign(result.data.url)
      else throw new Error('Google did not provide an authorization URL. Check the Supabase Google provider setup.')
    } catch (error) {
      setYoutubeMessage(error instanceof Error ? error.message : 'Could not connect your Google account.')
      setYoutubeMessageError(true)
      setYoutubeBusy(false)
    }
  }

  async function handleYouTubeImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabaseClient || !tutorUser) {
      setYoutubeMessage('Sign in before importing captions.')
      setYoutubeMessageError(true)
      return
    }
    if (!youtubeAccessToken) {
      setYoutubeMessage('Connect or reconnect Google with YouTube captions access before importing.')
      setYoutubeMessageError(true)
      return
    }
    if (!youtubeUrl.trim() || youtubeBusy || uploadingName) return

    setYoutubeBusy(true)
    setYoutubeMessage('')
    setYoutubeMessageError(false)
    try {
      const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession()
      if (sessionError) throw sessionError
      if (!sessionData.session) throw new Error('Your sign-in session expired. Sign in again before importing.')

      const response = await fetch('/api/youtube/transcript', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: youtubeUrl.trim(), googleAccessToken: youtubeAccessToken }),
      })
      const result: unknown = await response.json()
      if (!response.ok) {
        const message = typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
          ? result.error
          : 'YouTube captions could not be imported.'
        throw new Error(message)
      }
      if (
        typeof result !== 'object' ||
        result === null ||
        !('title' in result) ||
        typeof result.title !== 'string' ||
        !('transcript' in result) ||
        typeof result.transcript !== 'string' ||
        !result.transcript.trim()
      ) {
        throw new Error('The captions service returned an empty transcript.')
      }

      const safeTitle = result.title
        .split('')
        .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127 && !'<>:"/\\|?*'.includes(character))
        .join('')
        .trim()
        .slice(0, 100) || 'YouTube video'
      const transcriptFile = new File([result.transcript], `${safeTitle} - transcript.txt`, { type: 'text/plain' })
      const saved = await addFiles([transcriptFile])
      if (!saved) throw new Error('The transcript was retrieved but could not be saved to your library.')
      setYoutubeUrl('')
      setYoutubeMessage(`Transcript imported from “${result.title}” and saved to your library.`)
    } catch (error) {
      setYoutubeMessage(error instanceof Error ? error.message : 'Could not import YouTube captions.')
      setYoutubeMessageError(true)
    } finally {
      setYoutubeBusy(false)
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.currentTarget.files) addFiles(event.currentTarget.files)
    event.currentTarget.value = ''
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (!uploadingName && event.dataTransfer.files.length > 0) void addFiles(event.dataTransfer.files)
  }

  function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      window.sessionStorage.setItem('studley-note', JSON.stringify({ title: noteTitle, body: noteDraft }))
      setNoteSaved(true)
      setNoteSaveError(false)
    } catch {
      setNoteSaved(false)
      setNoteSaveError(true)
    }
  }

  async function handleTutorSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = tutorDraft.trim()
    if (!content || tutorLoading || !tutorUser || !unlockedFeatures.has('ai_tutor')) return

    if (content.length > 4000) {
      setTutorError('Please keep each message under 4,000 characters.')
      return
    }

    const nextMessages: TutorMessage[] = [...tutorMessages, { role: 'user', content }]
    setTutorMessages(nextMessages)
    setTutorDraft('')
    setTutorError('')
    setTutorLoading(true)

    try {
      await askTutor(nextMessages.slice(-8), (delta) => {
        setTutorMessages((current) => {
          const lastMessage = current[current.length - 1]
          if (lastMessage?.role === 'assistant') {
            return [
              ...current.slice(0, -1),
              { ...lastMessage, content: lastMessage.content + delta },
            ]
          }
          return [...current, { role: 'assistant', content: delta }]
        })
      })
    } catch (error) {
      setTutorError(error instanceof Error ? error.message : 'Could not get an AI response.')
    } finally {
      setTutorLoading(false)
    }
  }

  async function handleTutorSignOut() {
    if (!supabaseClient) return
    const { error } = await supabaseClient.auth.signOut()
    if (error) {
      setTutorError(error.message)
      setProfileMessage(error.message)
      setProfileError(true)
      return
    }
    setTutorMessages([])
    setTutorError('')
    setProfileMessage('')
    setProfileError(false)
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabaseClient || !tutorUser) return
    setProfileSaving(true)
    setProfileMessage('')
    setProfileError(false)

    try {
      const { error } = await supabaseClient
        .from('profiles')
        .update({ display_name: profileName.trim() })
        .eq('id', tutorUser.id)
      if (error) throw error
      setProfileMessage('Your profile was updated.')
    } catch (error) {
      setProfileMessage(error instanceof Error ? error.message : 'Could not save your profile.')
      setProfileError(true)
    } finally {
      setProfileSaving(false)
    }
  }

  function renderDashboard() {
    return (
      <>
        <section className="welcome-section">
          <div>
            <div className="eyebrow"><Sparkles size={13} /> YOUR LEARNING SPACE</div>
            <h1>Welcome to your <span>study space</span> <span className="wave">✦</span></h1>
            <p>A little progress each day adds up to something wonderful.</p>
          </div>
          <button className="primary-button" onClick={() => navigateTo('library')}>
            <Plus size={16} /> Add study material
          </button>
        </section>

        <section className="hero-card">
          <div className="hero-content">
            <span className="hero-pill"><Sparkles size={12} /> YOUR AI STUDY COMPANION</span>
            <h2>Make room for<br />a little <span>aha.</span></h2>
            <p>Bring your learning materials together. Your AI-powered study tools are ready when your backend is connected.</p>
            <button className="hero-button" onClick={() => navigateTo('library')}>
              Explore your library <ArrowRight size={14} />
            </button>
          </div>
          <div className="hero-art" aria-hidden="true">
            <span className="orbit" />
            <span className="orbit orbit-two" />
            <span className="brain-icon"><Brain size={60} strokeWidth={1.4} /></span>
            <Sparkles className="spark spark-one" size={22} />
            <Sparkles className="spark spark-two" size={16} />
            <span className="floating-chip chip-one"><BookOpen size={14} /> Learn at your pace</span>
            <span className="floating-chip chip-two"><Zap size={14} /> Made for curiosity</span>
          </div>
        </section>

        <section className="stats-grid" aria-label="Study statistics">
          <StatCard icon={FolderOpen} label="Library materials" value={String(materials.length)} detail={materials.some((material) => 'storage' in material && material.storage === 'cloud') ? 'Cloud and local files' : 'Stored on this device'} trend="neutral" />
          <StatCard icon={Clock3} label="Study time" value="—" detail="Tracking not connected" trend="neutral" />
          <StatCard icon={Flame} label="Study streak" value="—" detail="No study data available" trend="neutral" />
          <StatCard icon={GraduationCap} label="Sessions completed" value="—" detail="Tracking not connected" trend="neutral" />
        </section>

        <section className="section-block">
          <SectionHeading title="A good place to start" subtitle="Pick up where your curiosity takes you." />
          <div className="actions-grid">
            <ActionCard icon={Upload} title="Add materials" detail="Choose a file from this device" onClick={() => navigateTo('library')} />
            <ActionCard icon={Brain} title="Ask your tutor" detail="Unlock permanent access for 30 Rupeeya" onClick={() => navigateTo('tutor')} />
            <ActionCard icon={BookMarked} title="Study flashcards" detail="Explore an interactive sample deck" onClick={() => navigateTo('flashcards')} />
            <ActionCard icon={ListChecks} title="Try a quiz" detail="Preview a sample practice question" onClick={() => navigateTo('quizzes')} />
          </div>
        </section>

        <div className="dashboard-lower">
          <section className="section-block lower-section">
            <SectionHeading title="Recent materials" subtitle="Files selected on this device." action="Open library" onAction={() => navigateTo('library')} />
            <MaterialList materials={visibleMaterials.slice(0, 3)} onRemove={removeMaterial} onDownload={downloadMaterial} />
          </section>
          <section className="section-block lower-section">
            <SectionHeading title="Your learning rhythm" subtitle="A gentle look at the week ahead." />
            <ProgressPanel />
          </section>
        </div>
        <div className="dashboard-lower activity-row">
          <section className="section-block lower-section">
            <SectionHeading title="Study streak" subtitle="Small steps count." />
            <StreakPanel />
          </section>
          <section className="section-block lower-section">
            <SectionHeading title="Recent activity" subtitle="Your activity will appear here." />
            <ActivityPanel materials={materials.slice(0, 2)} />
          </section>
        </div>
      </>
    )
  }

  async function removeMaterial(id: string) {
    try {
      const material = materials.find((item) => item.id === id)
      if (!material) throw new Error('This file is no longer in the library.')
      if ('storage' in material && material.storage === 'cloud') {
        if (!supabaseClient || !tutorUser) throw new Error('Sign in to remove files from your cloud library.')
        await deleteCloudMaterial(supabaseClient, tutorUser.id, material)
      } else {
        await deleteLocalMaterial(id)
      }
      setMaterials((current) => current.filter((material) => material.id !== id))
      setUploadMessage('The file was removed from your library.')
      setUploadError(false)
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : 'Could not remove the file from your library.')
      setUploadError(true)
    }
  }

  async function downloadMaterial(material: Material) {
    try {
      let blob: Blob
      if ('storage' in material && material.storage === 'cloud') {
        if (!supabaseClient || !tutorUser) throw new Error('Sign in to download files from your cloud library.')
        blob = await downloadCloudMaterial(supabaseClient, material)
      } else {
        blob = await getLocalMaterialFile(material.id)
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = material.name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : 'Could not open the local file.')
      setUploadError(true)
    }
  }

  function renderLibrary() {
    const cloudReady = cloudLibraryStatus === 'ready'
    return (
      <div className="inner-page">
        <PageTitle title="My Library" subtitle={cloudReady ? 'Cloud-saved files and device-only items in one place.' : 'Files stay on this device unless cloud storage is available.'} action={
          <button className="primary-button" disabled={Boolean(uploadingName)} onClick={() => fileInputRef.current?.click()}><Plus size={16} /> Select files</button>
        } />
        <div className="privacy-banner"><ShieldCheck size={18} /><div><strong>{cloudReady ? 'Private cloud library connected' : cloudLibraryStatus === 'loading' ? 'Checking cloud storage…' : 'Stored on this device'}</strong><span>{cloudReady ? 'Uploads use your private Supabase bucket. If an upload fails, the app reports the issue and tries local storage instead.' : 'Cloud storage is unavailable, so files are saved in this browser’s local database only.'}</span></div></div>
        <div
          className={`upload-zone ${uploadingName ? 'uploading' : ''}`}
          onDragOver={(event) => { if (!uploadingName) event.preventDefault() }}
          onDrop={handleDrop}
          onClick={() => { if (!uploadingName) fileInputRef.current?.click() }}
          onKeyDown={(event) => { if (!uploadingName && (event.key === 'Enter' || event.key === ' ')) fileInputRef.current?.click() }}
          role="button"
          tabIndex={uploadingName ? -1 : 0}
          aria-disabled={Boolean(uploadingName)}
          aria-label="Choose or drop study materials"
        >
          <div className="upload-icon"><Upload size={23} /></div>
          <strong>{uploadingName ? `Uploading ${uploadingName}` : 'Drop your study materials here'}</strong>
          <span>PDF, PPT, DOC, images, audio, or video</span>
          {!uploadingName && <span className="upload-browse">Choose files from your device</span>}
          {uploadingName ? <div className="upload-progress"><progress max="100" value={uploadProgress} aria-label={`Upload progress: ${uploadProgress}%`} /><small>{uploadProgress}%</small></div> : <small>PDF, PPT/PPTX, DOC/DOCX, TXT, JPG/PNG, MP3/WAV, MP4 · max 50 MB each</small>}
        </div>
        <input ref={fileInputRef} className="visually-hidden" type="file" multiple disabled={Boolean(uploadingName)} accept=".pdf,.ppt,.pptx,.doc,.docx,.txt,.png,.jpg,.jpeg,.mp3,.wav,.mp4" onChange={handleFileChange} />
        {uploadMessage && <p className={`inline-notice ${uploadError ? 'inline-error' : ''}`} role={uploadError ? 'alert' : 'status'}>{uploadError ? <CircleHelp size={14} /> : <Check size={14} />}{uploadMessage}</p>}
        <div className="section-block">
          <SectionHeading title="Your materials" subtitle={`${materials.length} ${materials.length === 1 ? 'file' : 'files'} · ${cloudReady ? 'private cloud and local' : 'local device storage'}`} />
          {materialsLoading ? <div className="materials-list empty-materials">Loading your local files…</div> : <MaterialList materials={visibleMaterials} onRemove={removeMaterial} onDownload={downloadMaterial} emptyTitle={search ? 'No matching materials' : 'Your library is ready when you are'} />}
        </div>
        <div className="section-block youtube-panel">
          <div className="youtube-mark"><Link2 size={18} /></div>
          <div className="youtube-copy"><strong>Import YouTube captions</strong><span>Only videos your connected Google account can manage are supported. Captions are saved as a text file in your library.</span></div>
          <div className="youtube-actions">
            {supabaseClient && tutorUser && <button type="button" className="secondary-button" disabled={youtubeBusy} onClick={() => void connectYouTubeAccount()}>{youtubeBusy ? 'Connecting…' : youtubeAccessToken ? 'Reconnect Google' : 'Connect Google'}</button>}
            <form className="youtube-form" onSubmit={(event) => void handleYouTubeImport(event)}>
              <input aria-label="YouTube URL" type="url" required placeholder="Paste a YouTube URL" value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} />
              <button type="submit" className="secondary-button" disabled={!supabaseClient || !tutorUser || youtubeBusy || Boolean(uploadingName)}>{youtubeBusy ? 'Working…' : 'Import captions'}</button>
            </form>
          </div>
          {youtubeMessage && <p className={`inline-notice ${youtubeMessageError ? 'inline-error' : ''}`} role={youtubeMessageError ? 'alert' : 'status'}>{youtubeMessageError ? <CircleHelp size={14} /> : <Check size={14} />}{youtubeMessage}</p>}
        </div>
      </div>
    )
  }

  function renderTutor() {
    return (
      <div className="inner-page">
        <PageTitle title="AI Tutor" subtitle={pageDescriptions.tutor} />
        <div className="tutor-layout">
          <aside className="tutor-context panel">
            <div className="action-icon"><Brain size={20} /></div>
            <h3>A tutor that meets you where you are.</h3>
            <p>Ask a question, share a concept, or work through a problem step by step.</p>
            <div className="integration-note"><LockKeyhole size={15} /><span>Powered by your configured OpenRouter or Groq provider through Node.js. The API key stays on the server.</span></div>
            <div className="tutor-limit-note">20 messages per minute per signed-in account. Messages are sent to Groq; library files are not attached. Chat history stays in this page session.</div>
          </aside>
          <section className="chat-panel panel">
            <div className="chat-heading"><span className={`online-dot ${supabaseClient && tutorUser ? 'connected' : ''}`} /><div><strong>Your study session</strong><small>{!supabaseClient ? 'Supabase setup needed' : tutorUser ? `Signed in as ${tutorUser.email ?? 'student'}` : 'Sign in to start chatting'}</small></div>{tutorUser && <button className="chat-signout" onClick={() => void handleTutorSignOut()}><LogOut size={13} /> Sign out</button>}<span className="preview-tag">GROQ AI</span></div>
            {!supabaseClient ? (
              <div className="chat-setup">
                <span className="chat-illustration"><LockKeyhole size={24} /></span>
                <h3>Connect your Supabase project</h3>
                <p>Set up Supabase for sign-in and the Node.js backend for secure AI requests.</p>
                <div className="setup-checklist"><span>1. Configure the public Supabase URL and publishable key in <code>.env.local</code>.</span><span>2. Configure server-only Supabase and OpenRouter or Groq keys in <code>.env.server</code>.</span><span>3. Run <code>npm.cmd run server:dev</code> and <code>npm.cmd run dev</code> in two terminals.</span></div>
              </div>
            ) : rupeeyaLoading ? (
              <div className="chat-empty"><span className="chat-illustration"><Coins size={24} /></span><h3>Checking your Rupeeya access…</h3></div>
            ) : rupeeyaError ? (
              <div className="chat-setup">
                <span className="chat-illustration"><LockKeyhole size={24} /></span>
                <h3>Rupeeya wallet setup is needed</h3>
                <p>{rupeeyaError}</p>
                <button className="primary-button" onClick={() => navigateTo('challenges')}>Open Rupeeya wallet</button>
              </div>
            ) : !unlockedFeatures.has('ai_tutor') ? (
              <div className="tutor-paywall">
                <span className="chat-illustration"><Brain size={24} /></span>
                <h3>Unlock your AI Tutor</h3>
                <p>Get permanent access to AI Tutor chat for <strong>30 Rupeeya</strong>. Earn Rupeeya by completing 30-minute focus sessions.</p>
                <button className="primary-button" onClick={() => navigateTo('challenges')}><Coins size={16} /> Earn or spend Rupeeya</button>
              </div>
            ) : (
              <>
                <div className="chat-messages" aria-live="polite">
                  {tutorMessages.length === 0 ? <div className="chat-empty"><span className="chat-illustration"><Sparkles size={25} /></span><h3>Curiosity looks good on you.</h3><p>Ask a question and your configured AI provider will help you reason through it. Your chat stays in this page session.</p></div> : tutorMessages.map((message, index) => <article className={`chat-message ${message.role}`} key={`${index}-${message.role}`}><span className="message-author">{message.role === 'user' ? 'You' : 'Studley AI'}</span><p>{message.content}</p></article>)}
                  {tutorLoading && <div className="chat-thinking" role="status"><span className="typing-indicator" /> AI is thinking…</div>}
                  <div ref={chatEndRef} />
                </div>
                {tutorMessages.length === 0 && <div className="suggestion-list"><span>Try asking</span><button type="button" onClick={() => setTutorDraft('Explain a difficult concept in simple terms.')}>Explain a difficult concept</button><button type="button" onClick={() => setTutorDraft('Help me work through a practice problem step by step.')}>Work through a practice problem</button></div>}
                {tutorError && <p className="tutor-error" role="alert">{tutorError}</p>}
                <form className="chat-composer" onSubmit={handleTutorSend}><textarea aria-label="Message your AI tutor" placeholder="Ask a study question..." value={tutorDraft} maxLength={4000} onChange={(event) => setTutorDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} disabled={tutorLoading} /><button type="submit" aria-label="Send message" disabled={tutorLoading || !tutorDraft.trim()}><Send size={17} /></button></form>
                <small className="composer-caption">Enter to send · Shift + Enter for a new line · up to 4,000 characters</small>
              </>
            )}
          </section>
        </div>
      </div>
    )
  }

  function renderFlashcards() {
    const card = sampleCards[flashcardIndex]
    return (
      <div className="inner-page">
        <PageTitle title="Flashcards" subtitle="Build durable recall, one idea at a time." />
        <div className="preview-callout"><Sparkles size={16} /><span>This is an interactive sample deck. Cards are examples, not generated from your materials.</span></div>
        <div className="study-toolbar"><div><span className="eyebrow">SAMPLE DECK</span><h2>Study smarter, gently.</h2></div><span className="progress-label">{flashcardIndex + 1} <span>/</span> {sampleCards.length}</span></div>
        <button className={`flashcard ${flashcardFlipped ? 'is-flipped' : ''}`} onClick={() => setFlashcardFlipped((flipped) => !flipped)} aria-label={flashcardFlipped ? 'Show flashcard question' : 'Reveal flashcard answer'}>
          <span className="flashcard-corner"><BookMarked size={16} /> {flashcardFlipped ? 'THE ANSWER' : 'THE QUESTION'}</span>
          <span className="flashcard-content">{flashcardFlipped ? card.back : card.front}</span>
          <span className="flashcard-hint">{flashcardFlipped ? 'Click to see the question again' : 'Click to reveal the answer'}</span>
        </button>
        <div className="study-controls">
          <button className="secondary-button" onClick={() => { setFlashcardIndex((index) => (index - 1 + sampleCards.length) % sampleCards.length); setFlashcardFlipped(false) }}><ChevronLeft size={16} /> Previous</button>
          <span className="study-dots">{sampleCards.map((sample, index) => <button key={sample.front} className={index === flashcardIndex ? 'selected' : ''} onClick={() => { setFlashcardIndex(index); setFlashcardFlipped(false) }} aria-label={`Go to card ${index + 1}`} />)}</span>
          <button className="primary-button" onClick={() => { setFlashcardIndex((index) => (index + 1) % sampleCards.length); setFlashcardFlipped(false) }}>Next card <ChevronRight size={16} /></button>
        </div>
        <p className="below-note">Connect a backend to create flashcards from your own study materials.</p>
      </div>
    )
  }

  function renderQuizzes() {
    return (
      <div className="inner-page">
        <PageTitle title="Quizzes & Tests" subtitle="A little practice can make a big difference." />
        <div className="preview-callout"><Sparkles size={16} /><span>Sample question only. This preview is not a generated or scored test.</span></div>
        <section className="quiz-panel panel">
          <div className="quiz-top"><span className="quiz-label"><ListChecks size={15} /> SAMPLE PRACTICE</span><span className="quiz-count">Question 1 of 1</span></div>
          <h2>Which study habit best supports active recall?</h2>
          <p>Choose the answer that feels right. This sample is for interaction preview only.</p>
          <div className="quiz-options">{quizChoices.map((choice, index) => <button key={choice} className={`quiz-option ${selectedQuizChoice === index ? (index === 1 ? 'correct' : 'incorrect') : ''}`} onClick={() => setSelectedQuizChoice(index)}><span className="choice-letter">{String.fromCharCode(65 + index)}</span>{choice}{selectedQuizChoice === index && index === 1 && <Check size={17} />}</button>)}</div>
          {selectedQuizChoice !== null && <div className={`quiz-feedback ${selectedQuizChoice === 1 ? 'good' : 'try-again'}`} role="status">{selectedQuizChoice === 1 ? 'That’s it — retrieval practice is the heart of active recall.' : 'Not quite. Active recall means trying to bring information to mind before looking.'}</div>}
          <div className="quiz-footer"><span>Sample interaction · no score is saved</span><button className="secondary-button" onClick={() => setSelectedQuizChoice(null)}>Reset answer</button></div>
        </section>
        <p className="below-note">Question generation and saved results require a configured AI and storage backend.</p>
      </div>
    )
  }

  function renderNotes() {
    return (
      <div className="inner-page">
        <PageTitle title="AI Notes" subtitle="Keep your thinking clear, connected, and easy to revisit." />
        <div className="preview-callout"><FileText size={16} /><span>Write a local draft below. AI summarization is not connected.</span></div>
        <div className="notes-layout">
          <aside className="notes-side panel"><div className="notes-side-icon"><Lightbulb size={19} /></div><h3>Your notes, your words.</h3><p>Save a draft in this browser tab. It is not sent to a server.</p><div className="note-feature"><Check size={15} /> Edit freely</div><div className="note-feature"><Check size={15} /> Saved to this tab only</div><div className="integration-note"><LockKeyhole size={15} /><span>AI-generated summaries need a backend connection.</span></div></aside>
          <form className="notes-editor panel" onSubmit={saveNote}>
            <div className="editor-top"><span className="document-chip"><FileText size={14} /> {noteTitle || 'Untitled note'}</span><span className="local-tag">LOCAL DRAFT</span></div>
            <input className="note-title-input" aria-label="Note title" placeholder="Give your notes a title..." value={noteTitle} onChange={(event) => { setNoteTitle(event.target.value); setNoteSaved(false); setNoteSaveError(false) }} />
            <textarea aria-label="Write study notes" placeholder="Start writing your own notes here..." value={noteDraft} onChange={(event) => { setNoteDraft(event.target.value); setNoteSaved(false); setNoteSaveError(false) }} />
            <div className="editor-bottom"><span>{noteDraft.length} characters · not saved to a server</span><button className="primary-button" type="submit" disabled={!noteDraft.trim()}><Check size={15} /> Save draft</button></div>
            {noteSaved && <p className="draft-status" role="status">Draft saved in this browser tab only.</p>}
            {noteSaveError && <p className="draft-error" role="alert">This browser could not save the draft. Copy it somewhere safe before leaving this page.</p>}
          </form>
        </div>
      </div>
    )
  }

  function renderMindMaps() {
    return (
      <div className="inner-page">
        <PageTitle title="Mind Maps" subtitle="Make space for the bigger picture." />
        <div className="preview-callout"><Network size={16} /><span>Illustrative concept map. Your materials have not been analyzed.</span></div>
        <section className="mindmap-workspace">
          <div className="mindmap-toolbar"><div><strong>How learning sticks</strong><span>Example concept map · preview</span></div><button className="secondary-button" disabled title="Requires backend integration"><Plus size={15} /> Add concept</button></div>
          <div className="mindmap-canvas">
            <svg className="map-lines" viewBox="0 0 820 470" aria-hidden="true"><path d="M410 235 C300 200 245 125 165 115" /><path d="M410 235 C520 190 575 125 655 115" /><path d="M410 235 C300 270 245 345 165 355" /><path d="M410 235 C520 270 575 345 655 355" /></svg>
            <div className="map-node map-center"><Sparkles size={18} /><strong>Learning</strong><span>the big idea</span></div>
            <div className="map-node map-one"><Brain size={16} /><strong>Active recall</strong><span>retrieve & remember</span></div>
            <div className="map-node map-two"><Clock3 size={16} /><strong>Spacing</strong><span>revisit over time</span></div>
            <div className="map-node map-three"><BookOpen size={16} /><strong>Elaboration</strong><span>connect new ideas</span></div>
            <div className="map-node map-four"><Activity size={16} /><strong>Practice</strong><span>apply what you know</span></div>
          </div>
        </section>
        <p className="below-note">Mind maps from your study materials require backend processing.</p>
      </div>
    )
  }

  function renderPodcasts() {
    return (
      <div className="inner-page">
        <PageTitle title="AI Podcasts" subtitle="A different way to spend time with what you are learning." />
        <section className="podcast-card">
          <div className="podcast-art"><span className="podcast-orbit" /><span className="podcast-mic"><Mic2 size={43} strokeWidth={1.4} /></span><AudioLines className="podcast-wave" size={42} /></div>
          <span className="hero-pill"><Headphones size={13} /> YOUR AUDIO STUDY SPACE</span>
          <h2>Let your learning<br />find its voice.</h2>
          <p>When audio generation is connected, you’ll be able to turn your materials into a listenable lesson.</p>
          <button className="primary-button" disabled title="Requires backend integration"><Headphones size={16} /> Podcast generation unavailable</button>
          <div className="integration-note centered-note"><LockKeyhole size={15} /><span>No audio has been generated. Connect an audio generation backend to continue.</span></div>
        </section>
      </div>
    )
  }

  function renderChallenges() {
    const elapsedSeconds = activeFocusSession
      ? Math.max(0, Math.floor((focusNow - Date.parse(activeFocusSession.startedAt)) / 1000))
      : 0
    const targetSeconds = activeFocusSession?.mode === 'timer' && activeFocusSession.targetMinutes
      ? activeFocusSession.targetMinutes * 60
      : null
    const remainingSeconds = targetSeconds === null
      ? elapsedSeconds
      : Math.max(0, targetSeconds - elapsedSeconds)
    const canComplete = activeFocusSession?.mode === 'stopwatch'
      ? elapsedSeconds > 0
      : targetSeconds !== null && remainingSeconds === 0
    const timerPercent = targetSeconds
      ? Math.min(100, (elapsedSeconds / targetSeconds) * 100)
      : 0
    const activeChallenge = rupeeyaChallenges.find((challenge) => challenge.id === activeFocusSession?.challengeId)
    const sessionReward = activeChallenge
      ? activeChallenge.rewardRupeeya
      : Math.floor(elapsedSeconds / 1800) * 10
    const walletReady = Boolean(supabaseClient && tutorUser && !rupeeyaError)

    return (
      <div className="inner-page">
        <PageTitle title="Focus & Rupeeya" subtitle="Build a study habit, complete challenges, and earn Rupeeya for AI access." />
        <section className="rupeeya-summary panel">
          <div className="rupeeya-summary-icon"><Coins size={23} /></div>
          <div className="rupeeya-summary-copy"><span>YOUR BALANCE</span><strong>{rupeeyaLoading ? '…' : rupeeyaBalance ?? '—'} <small>Rupeeya</small></strong><p>Earn 10 Rupeeya for each completed 30 minutes of focus.</p></div>
          <div className="rupeeya-summary-rule"><Target size={17} /><span>Challenge rewards are calculated from duration and cannot be edited.</span></div>
        </section>

        {rupeeyaError && <div className="inline-notice inline-error rupeeya-error-notice" role="alert"><CircleHelp size={14} /><span>Wallet unavailable: {rupeeyaError} Apply the `20261116000000_rupeeya_focus_challenges.sql` migration in Supabase before earning or spending.</span><button className="text-button" onClick={() => void refreshRupeeya()}>Retry</button></div>}
        {!supabaseClient && <p className="inline-notice" role="status"><LockKeyhole size={14} />Connect Supabase and sign in to save focus sessions, challenges, balances, and purchases securely.</p>}
        {focusMessage && <p className={`inline-notice ${focusMessageError ? 'inline-error' : ''}`} role={focusMessageError ? 'alert' : 'status'}>{focusMessageError ? <CircleHelp size={14} /> : <Check size={14} />}{focusMessage}</p>}

        <div className="focus-grid">
          <section className="focus-card panel">
            <div className="focus-card-heading"><span className="focus-card-icon"><Timer size={19} /></span><div><h2>Study timer</h2><p>Track a focused session; progress is saved to your account.</p></div></div>
            <div className="timer-mode-switch" role="group" aria-label="Timer mode">
              <button type="button" className={timerMode === 'timer' ? 'selected' : ''} aria-pressed={timerMode === 'timer'} disabled={Boolean(activeFocusSession)} onClick={() => setTimerMode('timer')}>Countdown</button>
              <button type="button" className={timerMode === 'stopwatch' ? 'selected' : ''} aria-pressed={timerMode === 'stopwatch'} disabled={Boolean(activeFocusSession)} onClick={() => setTimerMode('stopwatch')}>Stopwatch</button>
            </div>
            {timerMode === 'timer' && !activeFocusSession && (
              <label className="timer-duration">Duration
                <span><input type="number" min={1} max={180} step={1} value={timerMinutes} onChange={(event) => setTimerMinutes(Math.min(180, Math.max(1, Number(event.target.value) || 1)))} /> minutes</span>
              </label>
            )}
            <div className="timer-face" aria-live="off">
              <strong>{formatDuration(activeFocusSession ? activeFocusSession.mode === 'timer' ? remainingSeconds : elapsedSeconds : timerMode === 'timer' ? timerMinutes * 60 : 0)}</strong>
              <span>{activeFocusSession ? activeChallenge ? activeChallenge.title : 'FOCUS SESSION ACTIVE' : timerMode === 'timer' ? 'READY TO FOCUS' : 'STOPWATCH READY'}</span>
            </div>
            {activeFocusSession?.mode === 'timer' && <div className="timer-progress"><span style={{ width: `${timerPercent}%` }} /></div>}
            <p className="timer-reward-hint">{activeFocusSession ? `This session can earn ${sessionReward} Rupeeya when completed.` : 'A full 30-minute block earns 10 Rupeeya. Shorter sessions are tracked but do not earn currency.'}</p>
            <div className="timer-actions">
              {activeFocusSession ? (
                <>
                  <button className="primary-button" disabled={!canComplete || focusBusy} onClick={() => void finishFocus()}><CheckCircle2 size={15} />{focusBusy ? 'Saving…' : `Complete & claim ${sessionReward}`}</button>
                  <button className="secondary-button" disabled={focusBusy} onClick={() => void discardFocus()}>Discard</button>
                </>
              ) : (
                <button className="primary-button" disabled={!walletReady || rupeeyaLoading || focusBusy} onClick={() => void beginFocus(timerMode, timerMode === 'timer' ? timerMinutes : null)}><Play size={15} />{focusBusy ? 'Starting…' : timerMode === 'timer' ? 'Start countdown' : 'Start stopwatch'}</button>
              )}
            </div>
          </section>

          <section className="focus-card panel">
            <div className="focus-card-heading"><span className="focus-card-icon"><Trophy size={19} /></span><div><h2>Create a challenge</h2><p>Set a focus goal. Complete its timer to earn the listed reward.</p></div></div>
            <form className="challenge-form" onSubmit={(event) => void handleCreateChallenge(event)}>
              <label>Challenge name<input required minLength={3} maxLength={120} value={challengeTitle} onChange={(event) => setChallengeTitle(event.target.value)} placeholder="e.g. Review biology notes" /></label>
              <label>Focus duration
                <select value={challengeMinutes} onChange={(event) => setChallengeMinutes(Number(event.target.value))}>
                  {[30, 60, 90, 120, 150, 180].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes · {(minutes / 30) * 10} Rupeeya</option>)}
                </select>
              </label>
              <button className="primary-button" type="submit" disabled={!walletReady || rupeeyaLoading || challengeSaving}><Plus size={15} />{challengeSaving ? 'Creating…' : 'Create challenge'}</button>
            </form>
            {activeFocusSession && <p className="challenge-inline-note">You can create goals now; start their timers after this focus session ends.</p>}
          </section>
        </div>

        <section className="section-block challenge-list-section">
          <SectionHeading title="Your challenges" subtitle="Each challenge can be completed once. Rewards are credited by Supabase after its timer finishes." />
          {rupeeyaChallenges.length === 0 ? (
            <div className="challenge-empty panel"><Trophy size={20} /><strong>No challenges yet</strong><span>Create your first goal above. A completed 30-minute challenge earns 10 Rupeeya.</span></div>
          ) : (
            <div className="challenge-list">
              {rupeeyaChallenges.map((challenge) => (
                <article className={`challenge-row panel ${challenge.completedAt ? 'completed' : ''}`} key={challenge.id}>
                  <span className="challenge-row-icon">{challenge.completedAt ? <CheckCircle2 size={18} /> : <Target size={18} />}</span>
                  <span className="challenge-row-copy"><strong>{challenge.title}</strong><small>{challenge.targetMinutes} minutes · {challenge.completedAt ? `Completed ${new Date(challenge.completedAt).toLocaleDateString()}` : 'Ready when you are'}</small></span>
                  <span className="challenge-reward"><Coins size={14} />{challenge.rewardRupeeya}</span>
                  <button className={challenge.completedAt ? 'secondary-button' : 'primary-button'} disabled={Boolean(challenge.completedAt) || Boolean(activeFocusSession) || !walletReady || focusBusy} onClick={() => void beginFocus('timer', challenge.targetMinutes, challenge.id)}>{challenge.completedAt ? 'Completed' : 'Start challenge'}</button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="section-block rupeeya-shop">
          <SectionHeading title="Rupeeya shop" subtitle="Use earned Rupeeya to permanently unlock AI features for your account." />
          <article className="shop-feature panel">
            <span className="shop-feature-icon"><Brain size={20} /></span>
            <div className="shop-feature-copy"><strong>AI Tutor · permanent access</strong><span>Unlock the AI-powered study tutor for your account. Other AI tools will appear here when their generation services are implemented.</span></div>
            <span className="shop-feature-price"><Coins size={15} />30</span>
            <button className="primary-button" disabled={!walletReady || rupeeyaLoading || purchaseBusy || unlockedFeatures.has('ai_tutor') || (rupeeyaBalance ?? 0) < 30} onClick={() => void unlockTutor()}>{unlockedFeatures.has('ai_tutor') ? 'Unlocked' : purchaseBusy ? 'Unlocking…' : 'Unlock forever'}</button>
          </article>
          <p className="shop-note">Rupeeya are in-app points, not cash. AI tools that are not yet connected cannot be purchased; their prices will be between 10 and 300 Rupeeya when available.</p>
        </section>
      </div>
    )
  }

  function renderAnalytics() {
    return (
      <div className="inner-page">
        <PageTitle title="Analytics" subtitle="Your learning progress, without the pressure." />
        <div className="stats-grid analytics-stats">
          <StatCard icon={Clock3} label="Time studied" value="—" detail="Tracking not connected" trend="neutral" />
          <StatCard icon={BookMarked} label="Cards reviewed" value="—" detail="No study data yet" trend="neutral" />
          <StatCard icon={ListChecks} label="Quizzes completed" value="—" detail="No study data yet" trend="neutral" />
          <StatCard icon={Flame} label="Current streak" value="—" detail="No study data yet" trend="neutral" />
        </div>
        <section className="section-block analytics-chart panel">
          <SectionHeading title="Your study activity" subtitle="Your activity will be shown here once tracking is configured." />
          <div className="empty-chart"><div className="chart-placeholder">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <div key={day} className="chart-day"><span /><small>{day}</small></div>)}</div><span className="chart-empty-message"><Activity size={18} /> Your first study session will start the story.</span></div>
        </section>
        <section className="integration-note analytics-note"><LockKeyhole size={16} /><span>Analytics need study-session tracking and a backend connection. No sample statistics are shown.</span></section>
      </div>
    )
  }

  function renderSettings() {
    return (
      <div className="inner-page">
        <PageTitle title="Settings" subtitle="A study space should feel comfortable and considered." />
        {supabaseClient && tutorUser && (
          <section className="settings-card panel">
            <div className="settings-heading"><div className="action-icon"><GraduationCap size={19} /></div><div><h2>Your account</h2><p>Manage the profile attached to your study space.</p></div></div>
            <form className="profile-settings-form" onSubmit={(event) => void saveProfile(event)}>
              <label>Display name<input value={profileName} maxLength={80} onChange={(event) => setProfileName(event.target.value)} placeholder="Your name" /></label>
              <label>Email address<input value={tutorUser.email ?? ''} readOnly aria-readonly="true" /></label>
              {profileMessage && <p className={profileError ? 'profile-feedback profile-feedback-error' : 'profile-feedback'} role={profileError ? 'alert' : 'status'}>{profileMessage}</p>}
              <div className="profile-form-actions">
                <button className="primary-button" type="submit" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'}</button>
                <button className="secondary-button" type="button" onClick={() => void handleTutorSignOut()}><LogOut size={14} /> Sign out</button>
              </div>
            </form>
          </section>
        )}
        <section className="settings-card panel">
          <div className="settings-heading"><div className="action-icon"><Sun size={19} /></div><div><h2>Appearance</h2><p>Choose the look that feels right for you.</p></div></div>
          <div className="theme-options">
            <button className={`theme-option ${!darkMode ? 'chosen' : ''}`} onClick={() => applyTheme(false)}><Sun size={18} /><span><strong>Light</strong><small>Soft and bright</small></span>{!darkMode && <Check size={16} />}</button>
              <button className={`theme-option ${darkMode ? 'chosen' : ''}`} onClick={() => applyTheme(true)}><Moon size={18} /><span><strong>Dark</strong><small>Easy on the eyes</small></span>{darkMode && <Check size={16} />}</button>
          </div>
        </section>
        <section className="settings-card panel"><div className="settings-heading"><div className="action-icon"><ShieldCheck size={19} /></div><div><h2>Your privacy</h2><p>Understand what this frontend does with your information.</p></div></div><div className="settings-info"><LockKeyhole size={16} /><span>Theme preference is saved in this browser. Files marked LOCAL stay in IndexedDB; files marked CLOUD are stored in your private Supabase bucket and database. If cloud upload fails, the app reports the failure and tries a local copy. Unsaved note drafts remain in this tab. AI Tutor messages go to your selected provider through Node.js; uploaded files are not attached, and chat history is not saved on the server. YouTube URLs and the temporary Google access token are sent to Node.js to request official captions only for videos your connected Google account can manage. Imported transcripts are saved as library files.</span></div></section>
        <section className="settings-card panel"><div className="settings-heading"><div className="action-icon"><CircleHelp size={19} /></div><div><h2>Backend integrations</h2><p>The AI Tutor and YouTube caption importer use Node.js; Supabase provides authentication and data.</p></div></div><ul className="integration-list"><li><span>AI Tutor · Node.js API + OpenRouter/Groq</span><span className="status-pill">{supabaseClient && tutorUser ? 'Account connected' : 'Setup required'}</span></li><li><span>Cloud library & account sync</span><span className="status-pill">{cloudLibraryStatus === 'ready' ? 'Connected' : supabaseClient && tutorUser ? 'Needs setup' : 'Setup required'}</span></li><li><span>YouTube caption imports · Google OAuth</span><span className="status-pill">{youtubeAccessToken ? 'Google connected' : 'Setup required'}</span></li><li><span>AI notes, generated study sets & podcasts</span><span className="status-pill">Not connected</span></li><li><span>Study analytics</span><span className="status-pill">Not connected</span></li></ul></section>
      </div>
    )
  }

  function renderActivePage() {
    switch (activePage) {
      case 'dashboard': return renderDashboard()
      case 'library': return renderLibrary()
      case 'tutor': return renderTutor()
      case 'flashcards': return renderFlashcards()
      case 'quizzes': return renderQuizzes()
      case 'notes': return renderNotes()
      case 'mindmaps': return renderMindMaps()
      case 'podcasts': return renderPodcasts()
      case 'analytics': return renderAnalytics()
      case 'challenges': return renderChallenges()
      case 'settings': return renderSettings()
    }
  }

  if (supabaseClient && !authInitialized) {
    return <main className="auth-shell" data-theme="light"><p className="auth-intro" role="status">Checking your sign-in session…</p></main>
  }

  if (supabaseClient && (!tutorUser || passwordRecovery)) {
    return (
      <AuthScreen
        client={supabaseClient}
        view={passwordRecovery ? 'reset-password' : authView}
        sessionError={authSessionError}
        onViewChange={setAuthView}
        onPasswordUpdated={() => {
          setPasswordRecovery(false)
          setAuthView('sign-in')
        }}
      />
    )
  }

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'is-collapsed' : ''}`} data-theme={darkMode ? 'dark' : 'light'}>
      {mobileMenuOpen && <button className="mobile-overlay" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation" />}
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''} ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <div className="brand-row">
          <button className="brand" onClick={() => navigateTo('dashboard')} aria-label="Studley AI home">
            <span className="brand-icon"><Sparkles size={19} strokeWidth={2.2} /></span>
            <span className="brand-wordmark">studley<span className="brand-dot">.</span><small>AI</small></span>
          </button>
          <button className="icon-button mobile-close" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><X size={17} /></button>
        </div>
        <button className="workspace-button" onClick={() => navigateTo('dashboard')} title="Personal study space">
          <span className="workspace-avatar"><GraduationCap size={17} /></span>
          <span className="workspace-info"><strong>My workspace</strong><span>Personal study space</span></span>
          <ChevronDown size={14} className="workspace-chevron" />
        </button>
        <nav className="nav-groups" aria-label="Main navigation">
          <div className="nav-group">
            <p className="nav-label">WORKSPACE</p>
            {navigation.slice(0, 2).map((item) => <NavButton key={item.id} item={item} active={activePage === item.id} collapsed={sidebarCollapsed} onClick={() => navigateTo(item.id)} />)}
          </div>
          <div className="nav-group">
            <p className="nav-label">STUDY TOOLS</p>
            {navigation.slice(2, 8).map((item) => <NavButton key={item.id} item={item} active={activePage === item.id} collapsed={sidebarCollapsed} onClick={() => navigateTo(item.id)} />)}
          </div>
          <div className="nav-group">
            <p className="nav-label">YOUR SPACE</p>
            {navigation.slice(8).map((item) => <NavButton key={item.id} item={item} active={activePage === item.id} collapsed={sidebarCollapsed} onClick={() => navigateTo(item.id)} />)}
          </div>
        </nav>
        <div className="sidebar-bottom">
          {!sidebarCollapsed && <div className="upgrade-card"><span className="upgrade-icon"><Sparkles size={16} /></span><strong>Backend status</strong><p>AI Tutor and YouTube captions use Node.js. AI Notes and other generators still need services.</p><button onClick={() => navigateTo('settings')}>See integrations <ArrowRight size={12} /></button></div>}
          <div className="profile"><span className="profile-avatar">{(profileName || tutorUser?.email || 'S').slice(0, 1).toUpperCase()}</span><span className="profile-info"><strong>{tutorUser ? profileName || 'Your study space' : 'Study space'}</strong><span>{tutorUser?.email ?? 'Local preview'}</span></span><button className="profile-more" title="Profile settings" onClick={() => navigateTo('settings')}><MoreHorizontal size={17} /></button></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu"><Menu size={18} /></button>
            <button className="icon-button collapse-button" onClick={() => setSidebarCollapsed((collapsed) => !collapsed)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{sidebarCollapsed ? <ChevronRight size={17} /> : <ChevronsLeft size={17} />}</button>
            <div className="breadcrumb"><span>Workspace</span><ChevronRight size={13} /><strong>{currentPage.label}</strong></div>
          </div>
          <div className="topbar-right">
            <label className="search-box"><Search size={15} /><input ref={searchInputRef} value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search materials" placeholder="Search materials..." /><kbd>Ctrl K</kbd></label>
            {tutorUser && <button className="rupeeya-header-badge" onClick={() => navigateTo('challenges')} title="Open Rupeeya wallet"><Coins size={15} /><span>{rupeeyaBalance ?? '—'}</span><small>Rupeeya</small></button>}
            <button className="icon-button theme-toggle" onClick={toggleTheme} aria-label={`Switch to ${darkMode ? 'light' : 'dark'} theme`} title={`Switch to ${darkMode ? 'light' : 'dark'} theme`}>{darkMode ? <Sun size={17} /> : <Moon size={17} />}</button>
            <div className="top-avatar" title={tutorUser?.email ?? 'Local preview'}>{(profileName || tutorUser?.email || 'S').slice(0, 1).toUpperCase()}</div>
          </div>
        </header>
        <div className="page-content">{renderActivePage()}</div>
        <footer className="app-footer"><span>STUDLEY AI</span><span>Learning, reimagined.</span><span className="footer-status"><span /> {supabaseClient ? cloudLibraryStatus === 'ready' ? 'Supabase account and cloud library connected' : 'Supabase account connected · some services need setup' : 'Frontend preview · no backend connected'}</span></footer>
      </main>
    </div>
  )
}

function NavButton({ item, active, collapsed, onClick }: { item: NavItem; active: boolean; collapsed: boolean; onClick: () => void }) {
  const Icon = item.icon
  return <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick} title={collapsed ? item.label : undefined} aria-current={active ? 'page' : undefined}><Icon size={17} strokeWidth={1.8} /><span>{item.label}</span></button>
}

function PageTitle({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-title-row"><div><div className="eyebrow"><Sparkles size={13} /> STUDLEY AI</div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function StatCard({ icon: Icon, label, value, detail, trend }: { icon: LucideIcon; label: string; value: string; detail: string; trend: 'up' | 'down' | 'neutral' }) {
  return <article className="stat-card"><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={16} /></span></div><strong>{value}</strong><span className="stat-detail">{trend === 'up' ? <ArrowUpRight size={12} /> : trend === 'down' ? <ArrowDownRight size={12} /> : null}{detail}</span></article>
}

function SectionHeading({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return <div className="section-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{action && <button className="text-button" onClick={onAction}>{action}<ArrowRight size={13} /></button>}</div>
}

function ActionCard({ icon: Icon, title, detail, onClick }: { icon: LucideIcon; title: string; detail: string; onClick: () => void }) {
  return <button className="action-card" onClick={onClick}><span className="action-icon"><Icon size={19} /></span><ArrowRight className="action-arrow" size={15} /><strong>{title}</strong><span>{detail}</span></button>
}

function MaterialList({ materials, onRemove, onDownload, emptyTitle = 'No materials selected yet' }: { materials: Material[]; onRemove: (id: string) => void | Promise<void>; onDownload: (material: Material) => void; emptyTitle?: string }) {
  if (materials.length === 0) return <div className="materials-list empty-materials"><FolderOpen size={21} /><strong>{emptyTitle}</strong><span>Select files from your device to see them here.</span></div>
  return <div className="materials-list">{materials.map((material) => {
    const Icon = fileIcon(material.kind)
    const cloud = 'storage' in material && material.storage === 'cloud'
    return <article className="material-row" key={material.id}><span className="material-icon"><Icon size={18} /></span><span className="material-details"><strong title={material.name}>{material.name}</strong><span>{formatBytes(material.size)} · {material.kind} · {cloud ? 'private cloud' : 'this device'}</span></span><span className={`local-tag ${cloud ? 'cloud-tag' : ''}`}>{cloud ? 'CLOUD' : 'LOCAL'}</span><button className="download-material" title={`Download ${material.name}`} aria-label={`Download ${material.name}`} onClick={() => onDownload(material)}>Download</button><button className="remove-material" title={`Remove ${material.name}`} aria-label={`Remove ${material.name}`} onClick={() => void onRemove(material.id)}><X size={15} /></button></article>
  })}</div>
}

function ProgressPanel() {
  return <div className="progress-panel"><div className="progress-empty"><span className="progress-ring"><Activity size={21} /></span><strong>Your progress starts here</strong><span>Study tracking is not connected yet.</span></div><div className="week-grid">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <div className="week-day" key={`${day}-${index}`}><span className="week-dot" /><small>{day}</small></div>)}</div></div>
}

function StreakPanel() {
  return <div className="streak-panel"><div className="streak-flame"><Flame size={25} /></div><div className="streak-number"><strong>—</strong><span>not tracked yet</span></div><p>Your study streak will appear once activity tracking is connected.</p><div className="streak-week">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span key={`${day}-${index}`}><i />{day}</span>)}</div></div>
}

function ActivityPanel({ materials }: { materials: Material[] }) {
  if (materials.length === 0) return <div className="activity-empty"><span className="activity-empty-icon"><Activity size={18} /></span><span>No activity just yet. Your learning journey will show up here.</span></div>
  return <div className="activity-list">{materials.map((material) => <div className="activity-item" key={material.id}><span className="activity-dot"><Check size={12} /></span><span><strong>Added {material.name}</strong><small>{'storage' in material && material.storage === 'cloud' ? 'Saved in private cloud storage' : 'Saved on this device'}</small></span></div>)}</div>
}

export default App
