# Universe AI Studio — Deployment guide

## Vercel setup
1. Import the Universe AI Studio GitHub repository into Vercel.
2. Add `OPENAI_API_KEY` in Project Settings → Environment Variables.
3. Optionally set `OPENAI_MODEL` (default: `gpt-4.1-mini`).
4. Redeploy after adding environment variables.

## Security
- Never commit the OpenAI API key.
- Keep all OpenAI requests inside the server-side API route.
- Add rate limiting, moderation, authentication and usage limits before public paid launch.

## V1 scope
The initial frontend supports project briefs, multiple image references, aspect ratio/style/platform selectors, storyboard scene prompts, JSON, descriptions and hashtags. Image and thumbnail generation are planned follow-up features.
