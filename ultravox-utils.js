import 'dotenv/config';

// Configuration
const ULTRAVOX_API_KEY = process.env.ULTRAVOX_API_KEY;
const ULTRAVOX_API_URL = 'https://api.ultravox.ai/api';

// Twilio can connect a call only to a wss:// URL without a query string. URL repairs some
// wrong addresses, for example one without a host, so the address must stay the same.
function isStreamUrl(url) {
    try {
        return typeof url === 'string' && url.startsWith('wss://') && !/[?#]/.test(url) && new URL(url).href === url;
    } catch {
        return false;
    }
}

// Create Ultravox call and get its ID and join URL. Throws if the API doesn't return both.
export async function createUltravoxCall(callConfig) {
    const response = await fetch(`${ULTRAVOX_API_URL}/calls`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': ULTRAVOX_API_KEY
        },
        body: JSON.stringify(callConfig),
        redirect: 'error', // A redirect would send the API key and TOOLS_SECRET to another address.
        // Twilio waits 15 seconds for our answer to an incoming call.
        signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok) {
        await response.body?.cancel().catch(() => {}); // Closes the connection
        // The error text can repeat our settings, and TOOLS_SECRET is one of them, so don't log it.
        // To find a wrong setting, log response.text() while TOOLS_SECRET has a test value.
        throw new Error(`Ultravox API error: ${response.status}`);
    }

    const { callId, joinUrl } = (await response.json().catch(() => null)) ?? {};
    if (typeof callId !== 'string' || !callId.trim() || !isStreamUrl(joinUrl)) {
        throw new Error('Ultravox API error: the response has no valid callId and joinUrl');
    }
    return { callId, joinUrl };
}

export async function getCallTranscript(callId) {
  let allMessages = [];
  let nextCursor = null;

  try {
    // Keep fetching until we have all messages
    do {
      const url = `${ULTRAVOX_API_URL}/calls/${encodeURIComponent(callId)}/messages${nextCursor ? `?cursor=${nextCursor}` : ''}`;
      
      const response = await fetch(url, {
        redirect: 'error', // A redirect would send the API key to another address.
        headers: {
          'X-API-Key': ULTRAVOX_API_KEY,
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      // Add the current page of results to our collection
      allMessages = allMessages.concat(data.results);

      // Update the cursor for the next iteration
      nextCursor = data.next ? new URL(data.next).searchParams.get('cursor') : null;

    } while (nextCursor);

    return allMessages;

  } catch (error) {
    console.error('Error fetching Ultravox messages:', error.message);
    throw error;
  }
}
