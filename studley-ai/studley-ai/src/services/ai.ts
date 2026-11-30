import { getSupabaseClient } from '../lib/supabase'

export type TutorMessage = {
  role: 'user' | 'assistant'
  content: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function responseError(response: Response): Promise<Error> {
  let message = `AI Tutor request failed (HTTP ${response.status}).`
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && typeof body.error === 'string') message = body.error
  } catch {
    if (response.statusText) message = response.statusText
  }
  return new Error(message)
}

export async function askTutor(
  messages: TutorMessage[],
  onDelta: (content: string) => void,
): Promise<string> {
  const client = getSupabaseClient()
  const { data: sessionData, error: sessionError } = await client.auth.getSession()

  if (sessionError) throw new Error(sessionError.message)
  if (!sessionData.session) throw new Error('Sign in to use the AI Tutor.')

  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 60_000)

  try {
    const response = await fetch('/api/ai-chat', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionData.session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages, stream: true }),
      signal: controller.signal,
    })

    if (!response.ok) throw await responseError(response)
    if (!response.body) throw new Error('The AI service did not open a response stream.')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let pending = ''
    let reply = ''
    let finished = false

    function processLine(line: string) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) return

      const data = trimmed.slice(5).trim()
      if (data === '[DONE]') {
        finished = true
        return
      }

      let payload: unknown
      try {
        payload = JSON.parse(data)
      } catch (error) {
        throw new Error('The AI service sent an invalid response chunk.', { cause: error })
      }

      if (!isRecord(payload) || !Array.isArray(payload.choices) || !isRecord(payload.choices[0])) {
        throw new Error('The AI service sent an invalid response chunk.')
      }
      const delta = payload.choices[0].delta
      if (isRecord(delta) && typeof delta.content === 'string') {
        reply += delta.content
        onDelta(delta.content)
      }
    }

    try {
      while (!finished) {
        const { value, done } = await reader.read()
        if (done) break
        pending += decoder.decode(value, { stream: true })
        const lines = pending.split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) processLine(line)
      }
      pending += decoder.decode()
      if (!finished && pending.trim()) processLine(pending)
    } finally {
      reader.releaseLock()
    }

    if (!reply.trim()) throw new Error('The AI service returned an empty response. Please try again.')
    return reply.trim()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('The AI Tutor took too long to respond. Please try again.', { cause: error })
    }
    throw error
  } finally {
    window.clearTimeout(timeout)
  }
}
