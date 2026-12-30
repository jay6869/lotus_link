// Reporting what is wrong and blocking somebody (migrations 11 and 12). A blocked person isn't told.
// Neither side sees, writes to or books the other any more, and what was still to come between them ends.
import { must } from './hooks';
import { supabase } from './supabase';

export type Blocked = { person_id: string; label: string; created_at: string };

export const myBlocks = async () => must(await supabase.rpc('my_blocks')) as Blocked[];
export const blockPerson = async (person: string) => must(await supabase.rpc('block_person', { p_person: person }));
export const unblockPerson = async (person: string) => must(await supabase.rpc('unblock_person', { p_person: person }));
/** The other side of a medicine request: the chosen pharmacy, or the family. */
export const blockMedicine = async (request: string) => must(await supabase.rpc('block_medicine', { p_request: request }));

/** A profile somebody hasn't booked: a carer, a doctor or a pharmacy. */
export const reportListing = async (about: 'carer' | 'doctor' | 'pharmacy', id: string, reason: string) => must(await supabase.rpc('report_listing', { p_about: about, p_id: id, p_reason: reason }));
export const reportMedicine = async (request: string, reason: string) => must(await supabase.rpc('report_medicine', { p_request: request, p_reason: reason }));

/** What can be wrong with a profile in a list. */
export const PROFILE_REPORTS = ['Not who they say they are', 'Wrong or misleading details', 'Offensive words or photo', 'Asked for money in advance', 'Something else'];
