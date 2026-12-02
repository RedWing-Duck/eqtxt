/**
 * PURPOSEFULLY BLANK.
 *
 * sendToModel is the only place a model would be called.
 * It has no URL, no API key, and it does not read ~/.codex or any auth store.
 *
 * A later hook can call Codex CLI, a Grok API, an OpenAI API, or something else.
 * Until that exists, this function only reports that nothing is connected.
 *
 * @param {{ text: string, latex: string[] }} _message
 * @returns {Promise<{ connected: false, text: string }>}
 */
export async function sendToModel(_message) {
  return {
    connected: false,
    text: "Not connected. No model backend is configured.",
  };
}
