import type { SupabaseClient } from '@supabase/supabase-js'

export type RupeeyaChallenge = {
  id: string
  title: string
  targetMinutes: number
  rewardRupeeya: number
  createdAt: string
  completedAt: string | null
}

export type FocusSession = {
  id: string
  mode: 'stopwatch' | 'timer'
  targetMinutes: number | null
  challengeId: string | null
  startedAt: string
}

export type RupeeyaSnapshot = {
  balance: number
  challenges: RupeeyaChallenge[]
  unlockedFeatures: Set<string>
  activeSession: FocusSession | null
}

export type FocusCompletion = {
  awardedRupeeya: number
  balance: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseChallenge(value: unknown): RupeeyaChallenge {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.target_minutes !== 'number' ||
    typeof value.reward_rupeeya !== 'number' ||
    typeof value.created_at !== 'string' ||
    (value.completed_at !== null && typeof value.completed_at !== 'string')
  ) {
    throw new Error('Supabase returned an invalid challenge record.')
  }
  return {
    id: value.id,
    title: value.title,
    targetMinutes: value.target_minutes,
    rewardRupeeya: value.reward_rupeeya,
    createdAt: value.created_at,
    completedAt: value.completed_at,
  }
}

function parseFocusSession(value: unknown): FocusSession | null {
  if (value === null) return null
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    (value.mode !== 'stopwatch' && value.mode !== 'timer') ||
    (value.target_minutes !== null && typeof value.target_minutes !== 'number') ||
    (value.challenge_id !== null && typeof value.challenge_id !== 'string') ||
    typeof value.started_at !== 'string'
  ) {
    throw new Error('Supabase returned an invalid focus session.')
  }
  return {
    id: value.id,
    mode: value.mode,
    targetMinutes: value.target_minutes,
    challengeId: value.challenge_id,
    startedAt: value.started_at,
  }
}

export async function loadRupeeyaSnapshot(
  client: SupabaseClient,
  userId: string,
): Promise<RupeeyaSnapshot> {
  const [balanceResult, challengesResult, unlocksResult, sessionResult] = await Promise.all([
    client.rpc('get_rupeeya_balance'),
    client
      .from('study_challenges')
      .select('id, title, target_minutes, reward_rupeeya, created_at, completed_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    client.from('ai_feature_unlocks').select('feature_key').eq('user_id', userId),
    client
      .from('study_focus_sessions')
      .select('id, mode, target_minutes, challenge_id, started_at')
      .eq('user_id', userId)
      .eq('status', 'running')
      .maybeSingle(),
  ])

  if (balanceResult.error) throw balanceResult.error
  if (challengesResult.error) throw challengesResult.error
  if (unlocksResult.error) throw unlocksResult.error
  if (sessionResult.error) throw sessionResult.error
  if (typeof balanceResult.data !== 'number' || balanceResult.data < 0) {
    throw new Error('Supabase returned an invalid Rupeeya balance.')
  }

  const unlockedFeatures = new Set<string>()
  for (const unlock of unlocksResult.data ?? []) {
    if (!isRecord(unlock) || typeof unlock.feature_key !== 'string') {
      throw new Error('Supabase returned an invalid AI feature unlock.')
    }
    unlockedFeatures.add(unlock.feature_key)
  }

  return {
    balance: balanceResult.data,
    challenges: (challengesResult.data ?? []).map(parseChallenge),
    unlockedFeatures,
    activeSession: parseFocusSession(sessionResult.data),
  }
}

export async function createRupeeyaChallenge(
  client: SupabaseClient,
  title: string,
  targetMinutes: number,
): Promise<void> {
  const { error } = await client.rpc('create_study_challenge', {
    p_title: title,
    p_target_minutes: targetMinutes,
  })
  if (error) throw error
}

export async function startFocusSession(
  client: SupabaseClient,
  mode: 'stopwatch' | 'timer',
  targetMinutes: number | null,
  challengeId: string | null = null,
): Promise<FocusSession> {
  const { data: sessionId, error } = await client.rpc('start_focus_session', {
    p_mode: mode,
    p_target_minutes: targetMinutes,
    p_challenge_id: challengeId,
  })
  if (error) throw error
  if (typeof sessionId !== 'string') throw new Error('Could not start the focus session.')

  const { data, error: queryError } = await client
    .from('study_focus_sessions')
    .select('id, mode, target_minutes, challenge_id, started_at')
    .eq('id', sessionId)
    .single()
  if (queryError) throw queryError
  const session = parseFocusSession(data)
  if (!session) throw new Error('Supabase did not return the started focus session.')
  return session
}

export async function completeFocusSession(
  client: SupabaseClient,
  sessionId: string,
): Promise<FocusCompletion> {
  const { data, error } = await client.rpc('complete_focus_session', {
    p_session_id: sessionId,
  })
  if (error) throw error
  if (
    !isRecord(data) ||
    typeof data.awarded_rupeeya !== 'number' ||
    typeof data.balance !== 'number'
  ) {
    throw new Error('Supabase returned an invalid focus reward.')
  }
  return { awardedRupeeya: data.awarded_rupeeya, balance: data.balance }
}

export async function cancelFocusSession(
  client: SupabaseClient,
  sessionId: string,
): Promise<void> {
  const { error } = await client.rpc('cancel_focus_session', {
    p_session_id: sessionId,
  })
  if (error) throw error
}

export async function purchaseAiFeature(
  client: SupabaseClient,
  featureKey: 'ai_tutor',
): Promise<{ balance: number; alreadyUnlocked: boolean }> {
  const { data, error } = await client.rpc('purchase_ai_feature', {
    p_feature_key: featureKey,
  })
  if (error) throw error
  if (
    !isRecord(data) ||
    typeof data.balance !== 'number' ||
    typeof data.already_unlocked !== 'boolean'
  ) {
    throw new Error('Supabase returned an invalid purchase result.')
  }
  return { balance: data.balance, alreadyUnlocked: data.already_unlocked }
}
