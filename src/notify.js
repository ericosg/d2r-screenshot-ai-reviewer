import { ntfyTopic } from './config.js';
import { log } from './log.js';

// Emoji + short tag per decision
const TAGS = {
  keep:   { emoji: '✅', tag: 'white_check_mark', label: 'KEEP' },
  trade:  { emoji: '💰', tag: 'moneybag',         label: 'TRADE' },
  vendor: { emoji: '🗑️', tag: 'wastebasket',      label: 'VENDOR' },
  unsure: { emoji: '❓', tag: 'question',          label: 'UNSURE' },
  other:  { emoji: '📋', tag: 'clipboard',         label: 'OTHER' },
};

/**
 * Send a compact push notification via ntfy.sh.
 * Title: "[DECISION] Item Name"
 * Body: one-line reason
 */
export async function notify(itemName, reason, decision) {
  if (!ntfyTopic) {
    log.step('⚠ No NTFY_TOPIC configured — skipping notification');
    return;
  }

  const info = TAGS[decision] || TAGS.other;
  const priority = (decision === 'keep' || decision === 'trade') ? '4' : decision === 'vendor' ? '2' : '3';
  // HTTP headers only support Latin-1 — no emoji in Title
  const title = `[${info.label}] ${itemName}`;
  const body = reason || 'No details';

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`https://ntfy.sh/${ntfyTopic}`, {
        method: 'POST',
        headers: {
          Title: title,
          Priority: priority,
          Tags: info.tag,
        },
        body,
      });
      if (res.ok) {
        log.step(`📨 Notification sent (${info.label}, priority ${priority})`);
        return;
      }
      log.error(`Notification HTTP ${res.status} (attempt ${attempt + 1})`);
    } catch (err) {
      log.error(`Notification failed (attempt ${attempt + 1}): ${err.message}`);
    }
  }
  log.error('Notification failed after 2 attempts');
}
