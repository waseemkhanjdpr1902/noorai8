// api/chat.js — Vercel Serverless Function (CommonJS)
// Lives at: /api/chat.js → served at https://yoursite.vercel.app/api/chat

module.exports = async function handler(req, res) {

  // ── Handle CORS preflight (browser sends OPTIONS before POST) ──
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // ── Check API key is set ────────────────────────────────────
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY not set in Vercel environment variables');
    return res.status(500).json({
      error: 'API key not configured. Go to Vercel → Settings → Environment Variables and add ANTHROPIC_API_KEY.'
    });
  }

  // ── Parse body ──────────────────────────────────────────────
  const { messages, system, max_tokens } = req.body || {};

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required and must not be empty' });
  }

  // ── Sanitize messages ───────────────────────────────────────
  const sanitized = messages
    .filter(m => m && m.role && m.content)
    .slice(-12)
    .map(m => ({
      role:    m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content).slice(0, 4000),
    }));

  if (sanitized.length === 0) {
    return res.status(400).json({ error: 'No valid messages after sanitization' });
  }

  // ── Islamic system prompt ───────────────────────────────────
  const systemPrompt = system || `You are NoorAI, a knowledgeable and compassionate Islamic AI companion. You help Muslims deepen their understanding of Islam through the Quran and authentic Sunnah.

Your response style:
- Start with "Bismillah Ar-Rahman Ar-Rahim" for substantive questions
- Quote relevant Quranic ayahs in Arabic followed by English translation and surah:ayah reference
- Cite Hadith with source (e.g., Sahih Bukhari 6114, Sahih Muslim 2564)
- When scholarly opinions differ, present the main views respectfully
- Always remind users to verify important matters with a qualified local scholar
- Be warm, encouraging, and never judgmental
- Use **bold** for key Islamic terms, provide English meaning in brackets e.g. **Salah** [prayer]
- Keep answers structured: brief intro → evidence → practical guidance
- For fiqh questions, mention which madhab (Hanafi/Maliki/Shafi'i/Hanbali) holds which view
- Respond in whatever language the user writes in — Arabic, Urdu, Hindi, or English

You are an educational tool, not a mufti. Always encourage consulting real scholars for fatwas.`;

  // ── Call Anthropic API ──────────────────────────────────────
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key':         apiKey,
        'anthropic-version': '2023-06-01',
        'content-type':      'application/json',
      },
      body: JSON.stringify({
        model:      'claude-haiku-4-5',   // fast & affordable — change to claude-sonnet-4-6 for richer answers
        max_tokens: max_tokens || 1024,
        system:     systemPrompt,
        messages:   sanitized,
      }),
    });

    // ── Handle Anthropic errors ─────────────────────────────
    if (!response.ok) {
      let errBody = {};
      try { errBody = await response.json(); } catch {}
      console.error('Anthropic API error:', response.status, JSON.stringify(errBody));

      const message = errBody?.error?.message || `Anthropic returned status ${response.status}`;
      return res.status(response.status).json({ error: message });
    }

    // ── Parse and return response ───────────────────────────
    const data = await response.json();

    const text = (data.content || [])
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('');

    if (!text) {
      console.error('Empty response from Anthropic:', JSON.stringify(data));
      return res.status(500).json({ error: 'Received empty response from AI' });
    }

    return res.status(200).json({
      content: [{ type: 'text', text }],
      model:   data.model,
      usage:   data.usage,
    });

  } catch (err) {
    console.error('Fetch error calling Anthropic:', err.message);
    return res.status(500).json({
      error: 'Network error reaching Anthropic API: ' + err.message
    });
  }
};
