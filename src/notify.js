import { ntfyTopic } from './config.js';

/**
 * Send a push notification via ntfy.sh.
 * Priority: keep/trade = high (4), vendor = low (2), default = 3.
 */
export async function notify(title, body, decision) {
  if (!ntfyTopic) {
    console.log('[notify] No NTFY_TOPIC configured — skipping notification');
    return;
  }

  const priority = (decision === 'keep' || decision === 'trade') ? '4' : decision === 'vendor' ? '2' : '3';
  const url = `https://ntfy.sh/${ntfyTopic}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Title: title,
          Priority: priority,
          Tags: decision || 'clipboard',
        },
        body,
      });
      if (res.ok) {
        console.log(`[notify] Sent (priority ${priority}): ${title}`);
        return;
      }
      console.error(`[notify] HTTP ${res.status} on attempt ${attempt + 1}`);
    } catch (err) {
      console.error(`[notify] Error on attempt ${attempt + 1}: ${err.message}`);
    }
  }
  console.error('[notify] Failed after 2 attempts');
}
