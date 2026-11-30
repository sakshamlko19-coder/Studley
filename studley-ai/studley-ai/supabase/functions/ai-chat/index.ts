import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function validateMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return null

  const messages: ChatMessage[] = []
  let totalCharacters = 0

  for (const item of value) {
    if (
      !isRecord(item) ||
      (item.role !== 'user' && item.role !== 'assistant') ||
      typeof item.content !== 'string'
    ) {
      return null
    }

    const content = item.content.trim()
    if (!content || content.length > 4000) return null
    totalCharacters += content.length
    if (totalCharacters > 12000) return null

    messages.push({ role: item.role, content })
  }

  if (messages[messages.length - 1].role !== 'user') return null
  return messages
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to send a tutor message.' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const groqApiKey = Deno.env.get('GROQ_API_KEY')

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    console.error('Supabase function environment is incomplete.')
    return jsonResponse({ error: 'The AI service is not configured correctly.' }, 503)
  }

  if (!groqApiKey) {
    console.error('GROQ_API_KEY is not configured.')
    return jsonResponse({ error: 'The Groq API key has not been configured on the server.' }, 503)
  }

  const authorization = request.headers.get('Authorization')
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) return jsonResponse({ error: 'Sign in to use the AI Tutor.' }, 401)

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken)

  if (userError || !userData.user) {
    return jsonResponse({ error: 'Your session is invalid or expired. Please sign in again.' }, 401)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'Send a valid JSON request.' }, 400)
  }

  const messages = isRecord(body) ? validateMessages(body.messages) : null
  if (!messages) {
    return jsonResponse({ error: 'Send 1–20 valid messages, with a final question of up to 4,000 characters.' }, 400)
  }
  const stream = isRecord(body) && body.stream === true

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: tutorUnlock, error: unlockError } = await serviceClient
    .from('ai_feature_unlocks')
    .select('feature_key')
    .eq('user_id', userData.user.id)
    .eq('feature_key', 'ai_tutor')
    .maybeSingle()

  if (unlockError) {
    console.error('AI Tutor access check failed:', unlockError.message)
    return jsonResponse({ error: 'Could not verify AI Tutor access. Apply the Rupeeya wallet migration and try again.' }, 503)
  }
  if (!tutorUnlock) {
    return jsonResponse({ error: 'Unlock permanent AI Tutor access for 30 Rupeeya in the Rupeeya shop before chatting.' }, 403)
  }

  const { data: allowed, error: rateLimitError } = await serviceClient.rpc(
    'consume_ai_chat_rate_limit',
    { p_user_id: userData.user.id },
  )

  if (rateLimitError) {
    console.error('AI chat rate limit check failed:', rateLimitError.message)
    return jsonResponse({
      error: 'The AI service could not verify its request limit. Check that the Supabase database is reachable and that the AI rate-limit migration has been applied.',
    }, 503)
  }
  if (allowed !== true) {
    return jsonResponse({ error: 'You have reached the limit of 20 tutor messages per minute. Please try again shortly.' }, 429)
  }

  let groqResponse: Response
  try {
    groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: Deno.env.get('GROQ_MODEL') ?? 'openai/gpt-oss-20b',
        messages: [
          {
            role: 'system',
            content: 'You are Studley AI, a concise study tutor. Answer directly in a few clear sentences, using simple language. Expand only when asked. If unsure, say so. Never claim to have read materials not included here.',
          },
          ...messages.slice(-8),
        ],
        max_completion_tokens: 600,
        reasoning_effort: 'low',
        stream,
      }),
    })
  } catch (error) {
    console.error('Could not reach Groq:', error)
    return jsonResponse({ error: 'Could not reach Groq. Please try again.' }, 502)
  }

  if (!groqResponse.ok) {
    console.error('Groq returned HTTP', groqResponse.status)
    if (groqResponse.status === 429) {
      return jsonResponse({ error: 'Groq is busy right now. Please try again shortly.' }, 429)
    }
    if (groqResponse.status === 401 || groqResponse.status === 403) {
      return jsonResponse({
        error: 'Groq rejected the server API key. Check that the GROQ_API_KEY secret is valid and active in Supabase Edge Function Secrets, then redeploy ai-chat.',
      }, 502)
    }
    if (groqResponse.status === 400 || groqResponse.status === 404) {
      return jsonResponse({
        error: 'Groq rejected the model or request settings. Check the GROQ_MODEL secret is an active model available to your Groq account, or remove it to use the default model, then redeploy ai-chat.',
      }, 502)
    }
    return jsonResponse({ error: 'Groq could not complete the request. Check the server API configuration and try again.' }, 502)
  }

  if (stream) {
    if (!groqResponse.body) {
      return jsonResponse({ error: 'Groq did not return a response stream.' }, 502)
    }
    return new Response(groqResponse.body, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  }

  let groqBody: unknown
  try {
    groqBody = await groqResponse.json()
  } catch {
    return jsonResponse({ error: 'Groq returned an invalid response.' }, 502)
  }

  if (
    !isRecord(groqBody) ||
    !Array.isArray(groqBody.choices) ||
    !isRecord(groqBody.choices[0]) ||
    !isRecord(groqBody.choices[0].message) ||
    typeof groqBody.choices[0].message.content !== 'string' ||
    !groqBody.choices[0].message.content.trim()
  ) {
    return jsonResponse({ error: 'Groq returned an invalid response.' }, 502)
  }

  return jsonResponse({ reply: groqBody.choices[0].message.content.trim() })
})
