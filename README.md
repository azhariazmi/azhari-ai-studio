# Universe AI Studio

An AI-powered creative workspace for turning ideas and reference images into production-oriented storyboards, detailed text prompts, structured JSON, descriptions and hashtags.

## Stack
- Mobile-first static HTML/CSS/JavaScript frontend
- Vercel Serverless Function at `/api/generate`
- OpenAI Responses API with Structured Outputs
- OpenAI API key is stored server-side in Vercel environment variables

## Deploy to Vercel
1. Import this GitHub repository into Vercel.
2. In **Project Settings → Environment Variables**, add `OPENAI_API_KEY`.
3. Optionally add `OPENAI_MODEL` (defaults to `gpt-4.1-mini`).
4. Redeploy after saving environment variables.
5. Open the deployment URL and generate a small test project.

## V1 features
- Project title and creative brief
- Up to four reference images from device or HTTPS image URLs
- Browser speech recognition where supported
- Aspect ratio, visual style, scene count, target AI tool and output language selectors
- Connected scene prompts with continuity notes
- Universal storyboard JSON, social description and hashtags
- Copy and download JSON/TXT outputs

## Important limitations
- V1 generates text prompts and structured storyboard data; it does not generate final video, scene images or thumbnails.
- Browser voice input depends on browser support and microphone permissions.
- The JSON is a universal interchange format. External tools may require their own prompt format; use the generated text prompts or adapt the JSON accordingly.
- Before public paid access, add authentication, rate limiting, moderation, usage/cost controls and persistent project storage.
- Never place `OPENAI_API_KEY` in frontend code or commit it to GitHub.
