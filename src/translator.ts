import type { ChatSender, SendChatOptions } from './twitch/types.js';

interface AzureDetectItem {
  language?: string;
}

interface AzureTranslateItem {
  detectedLanguage?: { language?: string };
  translations?: Array<{ text?: string }>;
}

const endpoint = 'https://api.cognitive.microsofttranslator.com';

export async function detectLanguage(message: string): Promise<string> {
  const response = await fetch(`${endpoint}/detect?api-version=3.0`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': process.env.AZURE_SUB_KEY ?? '',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([{ text: message }])
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`Detect request failed: ${response.status} ${response.statusText} ${bodyText}`);
  }

  const data = (await response.json()) as AzureDetectItem[];
  return data[0]?.language ?? '';
}

export async function translateMessage(
  sender: ChatSender,
  message: string,
  channelName: string,
  translateTo: string,
  options?: SendChatOptions
): Promise<void> {
  const response = await fetch(`${endpoint}/translate?api-version=3.0&to=${encodeURIComponent(translateTo)}`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': process.env.AZURE_SUB_KEY ?? '',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([{ text: message }])
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`Translate request failed: ${response.status} ${response.statusText} ${bodyText}`);
  }

  const data = (await response.json()) as AzureTranslateItem[];

  const translatedText = data[0]?.translations?.[0]?.text;
  const detectedLang = data[0]?.detectedLanguage?.language;

  if (!translatedText || message === translatedText) return;

  await sender.say(channelName, `/me [${detectedLang}->${translateTo}]: ${translatedText}`, options);
}
