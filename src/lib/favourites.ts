// Saving carers. Screens update the heart straight away, then call this; if it
// fails they put the old state back and say so.
import { errorText, supabase } from './supabase';

const inFlight = new Set<string>();

/** Returns null on success or a short message. Ignores a second tap while the first is saving. */
export async function setSaved(userId: string, providerId: string, save: boolean): Promise<string | null | 'busy'> {
  if (inFlight.has(providerId)) return 'busy';
  inFlight.add(providerId);
  try {
    const { error } = save
      ? await supabase.from('favourites').insert({ provider_id: providerId })
      : await supabase.from('favourites').delete().eq('user_id', userId).eq('provider_id', providerId);
    if (error) return save ? "Couldn't save this carer. Try again." : "Couldn't remove this carer. Try again.";
    return null;
  } catch (e) {
    return errorText(e);
  } finally {
    inFlight.delete(providerId);
  }
}
