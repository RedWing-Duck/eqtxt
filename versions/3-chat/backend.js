/**
 * PURPOSEFULLY BLANK.
 *
 * sendToModel is the only place a model would be called.
 * It has no URL, no API key, and it does not read ~/.codex or any auth store.
 *
 * A later hook can call Codex CLI, a Grok API, an OpenAI API, or something else.
 * The archived desktop hookup is described in archive/desktop-chat/README.md.
 * Until that exists, this function only reports that nothing is connected.
 *
 * The page reads window.eqtxtSendToModel. Replace this function to connect a model.
 *
 * A connector receives { text, latex, system }. Send system as the system prompt
 * (or first instruction) to the model, followed by text as the user message.
 *
 * @param {{ text: string, latex: string[], system: string }} _message
 * @returns {Promise<{ connected: false, text: string }>}
 */
window.eqtxtSendToModel = async function sendToModel(_message) {
  return {
    connected: false,
    text: "Not connected. No model backend is configured.",
  };
};
