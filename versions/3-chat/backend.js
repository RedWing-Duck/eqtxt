/**
 * Replace window.eqtxtSendToModel to connect a model.
 * Send system as the system prompt, followed by text as the user message.
 * @param {{ text: string, latex: string[], system: string }} _message
 * @returns {Promise<{ connected: false, text: string }>}
 */
window.eqtxtSendToModel = async function sendToModel(_message) {
  return {
    connected: false,
    text: "Not connected. No model backend is configured.",
  };
};
