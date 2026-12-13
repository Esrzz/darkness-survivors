import type { SoundId } from '../lib/audio'

/** Anota un sonido para que la pantalla lo reproduzca (con tope, por si nadie vacía la lista). El motor no toca el audio. */
export function sound(game: { sounds: SoundId[] }, id: SoundId): void {
  if (game.sounds.length < 64) game.sounds.push(id)
}
