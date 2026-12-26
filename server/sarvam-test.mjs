import fs from 'node:fs';
import { SarvamAIClient } from 'sarvamai';

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error('Missing SARVAM_API_KEY. Run with: node --env-file=../.env sarvam-test.mjs');
  process.exit(1);
}

const audioPath = process.argv[2] ?? 'sarvam-test.wav';
if (!fs.existsSync(audioPath)) {
  console.error(`Audio file not found: ${audioPath}`);
  process.exit(1);
}

const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });

const response = await client.speechToText.transcribe({
  file: fs.createReadStream(audioPath),
  model: 'saaras:v4',
  mode: 'transcribe',
  language_code: 'unknown', // Auto-detects Tamil, English, or code-mixed speech
});

console.log('Response:', response);
