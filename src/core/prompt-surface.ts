/**
 * The `prompt.submit` fields that say where the user spoke. A Hermes host accepts only the
 * HUD (`hud`) and a Live voice call (`voice-live`) as a surface; any other value is
 * `invalid_params`. An ordinary chat sends no surface at all. `voice_context` is valid
 * only with `voice-live`.
 */
export function promptSurface(voiceContext?: string): { surface?: 'voice-live'; voice_context?: string } {
  return voiceContext ? { surface: 'voice-live', voice_context: voiceContext } : {}
}
