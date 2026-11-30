import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const serverDirectory = fileURLToPath(new URL('.', import.meta.url))
const projectDirectory = resolve(serverDirectory, '..')
const distDirectory = resolve(projectDirectory, 'dist')
const port = Number(process.env.PORT ?? 3001)
const openRouterApiKey = process.env.OPENROUTER_API_KEY
const groqApiKey = process.env.GROQ_API_KEY
const aiProvider = process.env.AI_PROVIDER ?? (openRouterApiKey ? 'openrouter' : 'groq')
const aiApiKey = aiProvider === 'openrouter' ? openRouterApiKey : groqApiKey
const aiModel = aiProvider === 'openrouter'
  ? process.env.OPENROUTER_MODEL
  : process.env.GROQ_MODEL ?? 'openai/gpt-oss-20b'
const aiApiUrl = aiProvider === 'openrouter'
  ? 'https://openrouter.ai/api/v1/chat/completions'
  : 'https://api.groq.com/openai/v1/chat/completions'
const maxRequestBytes = 64 * 1024
const maxTranscriptBytes = 5 * 1024 * 1024

const requiredEnvironment = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
]
const missingEnvironment = requiredEnvironment.filter((name) => !process.env[name])

if (!['openrouter', 'groq'].includes(aiProvider)) {
  console.error('AI_PROVIDER must be either "openrouter" or "groq".')
  process.exit(1)
}

if (!aiApiKey) {
  missingEnvironment.push(aiProvider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'GROQ_API_KEY')
}
if (aiProvider === 'openrouter' && !aiModel) {
  missingEnvironment.push('OPENROUTER_MODEL')
}

if (missingEnvironment.length > 0) {
  console.error(`Missing server environment values: ${missingEnvironment.join(', ')}`)
  console.error('Copy .env.server.example to .env.server and fill it in locally.')
  process.exit(1)
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be a valid TCP port.')
  process.exit(1)
}

const userClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const serviceClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

function sendJson(response, status, body) {
  if (response.headersSent || response.destroyed) return
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(body))
}

function validateMessages(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return null

  const messages = []
  let totalCharacters = 0

  for (const item of value) {
    if (
      typeof item !== 'object' ||
      item === null ||
      !['user', 'assistant'].includes(item.role) ||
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

  return messages.at(-1)?.role === 'user' ? messages : null
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers['content-length'] ?? 0)
  if (contentLength > maxRequestBytes) {
    const error = new Error('The request is too large.')
    error.status = 413
    throw error
  }

  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes > maxRequestBytes) {
      const error = new Error('The request is too large.')
      error.status = 413
      throw error
    }
    chunks.push(chunk)
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    throw new Error('Send a valid JSON request.', { cause: error })
  }
}

async function readResponseText(response, maxBytes) {
  if (!response.body) {
    const error = new Error('The response did not contain a body.')
    error.status = 502
    throw error
  }

  const reader = response.body.getReader()
  const chunks = []
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel()
        const error = new Error('The downloaded caption transcript is larger than 5 MB.')
        error.status = 413
        throw error
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }

  return Buffer.concat(chunks).toString('utf8')
}

async function handleTutor(request, response) {
  if (request.method !== 'POST') {
    sendJson(response, 405, { error: 'Use POST to send a tutor message.' })
    return
  }

  const authorization = request.headers.authorization
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) {
    sendJson(response, 401, { error: 'Sign in to use the AI Tutor.' })
    return
  }

  const { data: userData, error: authError } = await userClient.auth.getUser(token)
  if (authError || !userData.user) {
    sendJson(response, 401, { error: 'Your session is invalid or expired. Please sign in again.' })
    return
  }

  let body
  try {
    body = await readJsonBody(request)
  } catch (error) {
    sendJson(response, error.status ?? 400, { error: error.message })
    return
  }

  const messages = validateMessages(body?.messages)
  if (!messages) {
    sendJson(response, 400, {
      error: 'Send 1–20 valid messages, with a final question of up to 4,000 characters.',
    })
    return
  }

  const { data: tutorUnlock, error: unlockError } = await serviceClient
    .from('ai_feature_unlocks')
    .select('feature_key')
    .eq('user_id', userData.user.id)
    .eq('feature_key', 'ai_tutor')
    .maybeSingle()

  if (unlockError) {
    console.error('AI Tutor unlock check failed:', unlockError.message)
    sendJson(response, 503, {
      error: 'Could not verify AI Tutor access. Apply the Rupeeya wallet migration in Supabase.',
    })
    return
  }
  if (!tutorUnlock) {
    sendJson(response, 403, {
      error: 'Unlock permanent AI Tutor access for 30 Rupeeya in the Rupeeya shop before chatting.',
    })
    return
  }

  const { data: allowed, error: rateLimitError } = await serviceClient.rpc(
    'consume_ai_chat_rate_limit',
    { p_user_id: userData.user.id },
  )

  if (rateLimitError) {
    console.error('AI chat rate limit check failed:', rateLimitError.message)
    sendJson(response, 503, {
      error: 'The AI service could not verify its request limit. Apply the AI chat rate-limit migration in Supabase.',
    })
    return
  }
  if (allowed !== true) {
    sendJson(response, 429, {
      error: 'You have reached the limit of 20 tutor messages per minute. Please try again shortly.',
    })
    return
  }

  let aiResponse
  try {
    aiResponse = await fetch(aiApiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${aiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: aiModel,
        messages: [
          {
            role: 'system',
            content: 'You are Studley AI, a concise study tutor. Answer directly in a few clear sentences, using simple language. Expand only when asked. If unsure, say so. Never claim to have read materials not included here.',
          },
          ...messages.slice(-8),
        ],
        ...(aiProvider === 'openrouter'
          ? { max_tokens: 600 }
          : { max_completion_tokens: 600, reasoning_effort: 'low' }),
        stream: true,
      }),
      signal: AbortSignal.timeout(55_000),
    })
  } catch (error) {
    console.error(`Could not reach ${aiProvider}:`, error.message)
    sendJson(response, 502, {
      error: error.name === 'TimeoutError'
        ? `${aiProvider === 'openrouter' ? 'OpenRouter' : 'Groq'} took too long to respond. Please try again.`
        : `Could not reach ${aiProvider === 'openrouter' ? 'OpenRouter' : 'Groq'}. Check the server network and try again.`,
    })
    return
  }

  if (!aiResponse.ok) {
    console.error(`${aiProvider} returned HTTP`, aiResponse.status)
    if (aiResponse.status === 429) {
      sendJson(response, 429, { error: `${aiProvider === 'openrouter' ? 'OpenRouter' : 'Groq'} is busy or rate-limited right now. Please try again shortly.` })
    } else if (aiResponse.status === 402 && aiProvider === 'openrouter') {
      sendJson(response, 502, { error: 'OpenRouter has no available credits for this request. Check your account balance or select a free model.' })
    } else if ([401, 403].includes(aiResponse.status)) {
      sendJson(response, 502, {
        error: `The ${aiProvider === 'openrouter' ? 'OpenRouter' : 'Groq'} API key was rejected. Check ${aiProvider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'GROQ_API_KEY'} in .env.server.`,
      })
    } else if ([400, 404].includes(aiResponse.status)) {
      sendJson(response, 502, {
        error: `The ${aiProvider === 'openrouter' ? 'OpenRouter' : 'Groq'} model or request was rejected. Check ${aiProvider === 'openrouter' ? 'OPENROUTER_MODEL' : 'GROQ_MODEL'} in .env.server.`,
      })
    } else {
      sendJson(response, 502, { error: `${aiProvider === 'openrouter' ? 'OpenRouter' : 'Groq'} could not complete the request. Check the server configuration.` })
    }
    return
  }

  if (!aiResponse.body) {
    sendJson(response, 502, { error: `${aiProvider === 'openrouter' ? 'OpenRouter' : 'Groq'} did not return a response stream.` })
    return
  }

  response.writeHead(200, {
    'Cache-Control': 'no-cache, no-transform',
    'Content-Type': 'text/event-stream; charset=utf-8',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
  })

  try {
    for await (const chunk of aiResponse.body) {
      if (response.destroyed) return
      if (!response.write(Buffer.from(chunk))) {
        await new Promise((resolveDrain, reject) => {
          response.once('drain', resolveDrain)
          response.once('error', reject)
          response.once('close', resolveDrain)
        })
      }
    }
    if (!response.destroyed) response.end()
  } catch (error) {
    console.error('Tutor response stream failed:', error.message)
    if (!response.destroyed) response.destroy(error)
  }
}

function getYouTubeVideoId(value) {
  if (typeof value !== 'string' || value.length > 2048) return null

  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null

  const host = url.hostname.toLowerCase()
  let videoId = null
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    videoId = url.pathname.split('/').filter(Boolean)[0]
  } else if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com'
  ) {
    if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v')
    } else {
      videoId = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null
    }
  }

  return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null
}

function parseWebVtt(value) {
  const lines = value.replace(/^\uFEFF/, '').split(/\r?\n/)
  const transcriptLines = []
  let skippingBlock = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      skippingBlock = false
      continue
    }
    if (/^(NOTE|STYLE|REGION)(?:\s|$)/.test(line)) {
      skippingBlock = true
      continue
    }
    if (skippingBlock || line === 'WEBVTT' || line.startsWith('WEBVTT ') ||
        /^\d+$/.test(line) || /^(?:\d{2}:)?\d{2}:\d{2}[.,]\d{3}\s+-->/.test(line)) {
      continue
    }

    const text = line
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim()
    if (text && transcriptLines.at(-1) !== text) transcriptLines.push(text)
  }

  return transcriptLines.join('\n')
}

async function handleYouTubeTranscript(request, response) {
  if (request.method !== 'POST') {
    sendJson(response, 405, { error: 'Use POST to import YouTube captions.' })
    return
  }

  const authorization = request.headers.authorization
  const appToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!appToken) {
    sendJson(response, 401, { error: 'Sign in before importing YouTube captions.' })
    return
  }

  const { data: userData, error: authError } = await userClient.auth.getUser(appToken)
  if (authError || !userData.user) {
    sendJson(response, 401, { error: 'Your session is invalid or expired. Please sign in again.' })
    return
  }

  let body
  try {
    body = await readJsonBody(request)
  } catch (error) {
    sendJson(response, error.status ?? 400, { error: error.message })
    return
  }

  const videoId = getYouTubeVideoId(body?.url)
  if (!videoId) {
    sendJson(response, 400, { error: 'Enter a valid HTTPS YouTube video, Shorts, or youtu.be URL.' })
    return
  }
  if (typeof body?.googleAccessToken !== 'string' || body.googleAccessToken.length < 20 ||
      body.googleAccessToken.length > 4096) {
    sendJson(response, 400, { error: 'Connect Google with YouTube captions access, then try again.' })
    return
  }

  let googleUserResponse
  try {
    googleUserResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${body.googleAccessToken}` },
      signal: AbortSignal.timeout(15_000),
    })
  } catch (error) {
    console.error('Could not verify Google account for caption import:', error.message)
    sendJson(response, 502, { error: 'Could not reach Google to verify the connected account. Try again.' })
    return
  }
  if (!googleUserResponse.ok) {
    sendJson(response, 401, { error: 'Google access expired. Reconnect Google and grant YouTube captions access.' })
    return
  }

  let googleUser
  try {
    googleUser = await googleUserResponse.json()
  } catch {
    sendJson(response, 502, { error: 'Google returned an invalid account response.' })
    return
  }
  const linkedGoogleIdentity = userData.user.identities?.find((identity) =>
    identity.provider === 'google' &&
    (identity.provider_id === googleUser.sub || identity.identity_data?.sub === googleUser.sub),
  )
  if (!linkedGoogleIdentity) {
    sendJson(response, 403, { error: 'Connect this Google account to your Studley profile before importing captions.' })
    return
  }

  const googleHeaders = { Authorization: `Bearer ${body.googleAccessToken}` }
  const captionsUrl = new URL('https://www.googleapis.com/youtube/v3/captions')
  captionsUrl.searchParams.set('part', 'snippet')
  captionsUrl.searchParams.set('videoId', videoId)

  let captionsResponse
  try {
    captionsResponse = await fetch(captionsUrl, {
      headers: googleHeaders,
      signal: AbortSignal.timeout(20_000),
    })
  } catch (error) {
    console.error('Could not list YouTube caption tracks:', error.message)
    sendJson(response, 502, { error: 'Could not reach YouTube to list captions. Try again.' })
    return
  }
  if (!captionsResponse.ok) {
    if (captionsResponse.status === 401) {
      sendJson(response, 401, { error: 'Google access expired. Reconnect Google and grant YouTube captions access.' })
    } else if (captionsResponse.status === 403) {
      sendJson(response, 403, { error: 'Google denied YouTube caption access. Confirm YouTube Data API v3 is enabled and this account can manage the video.' })
    } else {
      console.error('YouTube caption listing returned HTTP', captionsResponse.status)
      sendJson(response, 502, { error: 'YouTube could not list captions for this video.' })
    }
    return
  }

  let captionsData
  try {
    captionsData = await captionsResponse.json()
  } catch {
    sendJson(response, 502, { error: 'YouTube returned an invalid caption-track response.' })
    return
  }
  const captionTracks = Array.isArray(captionsData.items)
    ? captionsData.items.filter((track) => track?.id && track.snippet?.language && !track.snippet.isDraft)
    : []
  if (captionTracks.length === 0) {
    sendJson(response, 404, { error: 'No downloadable captions were found. The video must have captions and your Google account must be able to manage it.' })
    return
  }

  const selectedTrack = captionTracks.find((track) => track.snippet.isDefault) ??
    captionTracks.find((track) => track.snippet.language.toLowerCase().startsWith('en')) ??
    captionTracks[0]
  const downloadUrl = new URL(`https://www.googleapis.com/youtube/v3/captions/${encodeURIComponent(selectedTrack.id)}`)
  downloadUrl.searchParams.set('tfmt', 'vtt')

  let downloadResponse
  try {
    downloadResponse = await fetch(downloadUrl, {
      headers: googleHeaders,
      signal: AbortSignal.timeout(30_000),
    })
  } catch (error) {
    console.error('Could not download YouTube captions:', error.message)
    sendJson(response, 502, { error: 'Could not reach YouTube to download captions. Try again.' })
    return
  }
  if (!downloadResponse.ok) {
    if (downloadResponse.status === 401) {
      sendJson(response, 401, { error: 'Google access expired. Reconnect Google and grant YouTube captions access.' })
    } else if (downloadResponse.status === 403) {
      sendJson(response, 403, { error: 'YouTube declined the caption download. Your Google account must have permission to edit this video.' })
    } else if (downloadResponse.status === 404) {
      sendJson(response, 404, { error: 'The selected caption track is no longer available.' })
    } else {
      console.error('YouTube caption download returned HTTP', downloadResponse.status)
      sendJson(response, 502, { error: 'YouTube could not download this caption track.' })
    }
    return
  }

  let captionBody
  try {
    captionBody = await readResponseText(downloadResponse, maxTranscriptBytes)
  } catch (error) {
    console.error('Could not read YouTube caption response:', error.message)
    sendJson(response, error.status ?? 502, { error: error.status === 413 ? error.message : 'Could not read the downloaded YouTube captions.' })
    return
  }
  const transcript = parseWebVtt(captionBody)
  if (!transcript) {
    sendJson(response, 422, { error: 'The downloaded caption track did not contain readable text.' })
    return
  }

  let title = 'YouTube video'
  try {
    const videoUrl = new URL('https://www.googleapis.com/youtube/v3/videos')
    videoUrl.searchParams.set('part', 'snippet')
    videoUrl.searchParams.set('id', videoId)
    const videoResponse = await fetch(videoUrl, {
      headers: googleHeaders,
      signal: AbortSignal.timeout(15_000),
    })
    if (videoResponse.ok) {
      const videoData = await videoResponse.json()
      if (typeof videoData.items?.[0]?.snippet?.title === 'string') {
        title = videoData.items[0].snippet.title
      }
    }
  } catch {
    console.warn('Could not load optional YouTube video title metadata.')
  }

  sendJson(response, 200, {
    title,
    transcript,
    language: selectedTrack.snippet.language,
    videoId,
  })
}

function serveFrontend(request, response) {
  if (!existsSync(distDirectory)) {
    sendJson(response, 503, {
      error: 'Frontend build is missing. Run npm.cmd run build before starting the production server.',
    })
    return
  }

  let pathname
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
  } catch {
    sendJson(response, 400, { error: 'Invalid URL path.' })
    return
  }

  const requestedPath = pathname === '/' ? 'index.html' : pathname.slice(1)
  const filePath = resolve(distDirectory, requestedPath)
  if (filePath !== distDirectory && !filePath.startsWith(`${distDirectory}${sep}`)) {
    sendJson(response, 403, { error: 'Path is not allowed.' })
    return
  }

  const resolvedPath = existsSync(filePath) && statSync(filePath).isFile()
    ? filePath
    : resolve(distDirectory, 'index.html')
  if (!existsSync(resolvedPath)) {
    sendJson(response, 404, { error: 'Frontend file was not found.' })
    return
  }

  response.writeHead(200, {
    'Cache-Control': resolvedPath.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600',
    'Content-Type': mimeTypes[extname(resolvedPath).toLowerCase()] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  })
  createReadStream(resolvedPath).pipe(response)
}

const server = createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname

  if (pathname === '/api/health') {
    sendJson(response, 200, { status: 'ok' })
    return
  }

  if (pathname === '/api/ai-chat') {
    void handleTutor(request, response).catch((error) => {
      console.error('AI Tutor request failed:', error.message)
      sendJson(response, 500, { error: 'The Node.js AI service encountered an unexpected error.' })
    })
    return
  }

  if (pathname === '/api/youtube/transcript') {
    void handleYouTubeTranscript(request, response).catch((error) => {
      console.error('YouTube caption import failed:', error.message)
      sendJson(response, 500, { error: 'The YouTube caption service encountered an unexpected error.' })
    })
    return
  }

  if (pathname.startsWith('/api/')) {
    sendJson(response, 404, { error: 'API route not found.' })
    return
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendJson(response, 405, { error: 'Use GET to load the frontend.' })
    return
  }

  serveFrontend(request, response)
})

server.listen(port, '0.0.0.0', () => {
  console.log(`Studley AI Node.js server listening on http://localhost:${port}`)
})
