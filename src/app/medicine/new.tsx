import { Image } from 'expo-image';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { LocationPicker, type Place } from '@/components/location-picker';
import { Press } from '@/components/motion';
import { PharmaciesSoon } from '@/components/pharmacies-soon';
import { MedicineList, RoundIcon } from '@/components/pharmacy-cards';
import { PhotoButtons } from '@/components/photo-buttons';
import {
  BackNext,
  Banner,
  Button,
  Card,
  Checkbox,
  Chips,
  ErrorState,
  ErrorText,
  Field,
  Group,
  IconButton,
  KeyValue,
  Loading,
  Row,
  Screen,
  Sign,
  StepHeader,
  T,
  TextLink,
  useReveal,
  type InputRef,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { DISTRICTS, nearestDistrict, placeText } from '@/lib/care';
import { hasContactDetails } from '@/lib/contact';
import { doctorVisit } from '@/lib/doctors';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { must, useData } from '@/lib/hooks';
import { tr, trf } from '@/lib/i18n';
import {
  amountText,
  countStep,
  FORMS,
  medicineName,
  medicineRequest,
  NEEDS,
  needText,
  pharmaciesInReach,
  pharmacy,
  usePharmaciesSoon,
  usualCount,
  type Medicine,
  type MedicineForm,
  type MedicineRequest,
  type Need,
  type Pharmacy,
} from '@/lib/pharmacy';
import { errorText, supabase } from '@/lib/supabase';
import { removeFiles, uploadPrivateFile, type PickedFile } from '@/lib/upload';
import { colors } from '@/theme';

const MOST = 10;
/** The database raises the same sentence. */
const NO_CONTACTS = 'Please leave out phone numbers, emails and chat apps. The pharmacy you choose gets your number.';

/** A medicine while it is typed: the count is still text, so the box can be empty for a moment. */
type Typed = { name: string; strength: string; form: MedicineForm; count: string };
const EMPTY: Typed = { name: '', strength: '', form: 'tablet', count: String(usualCount('tablet')) };
const typed = (m: Medicine): Typed => ({ ...m, count: String(m.count) });

/** What someone has filled in so far. Kept until the request is sent (src/lib/draft.ts). */
type Draft = { step: number; items: Medicine[]; editing: number | null; now: Typed; hasRx: boolean | null; need: Need; note: string; place: Place };
type Key = 'name' | 'count' | 'rx' | 'note' | 'place' | 'consent';
type Errors = Partial<Record<Key, string>>;

type Params = { like?: string; only?: string; visit?: string };
type Start = { from: MedicineRequest | null; only: Pharmacy | null; notes: string };

/**
 * Asks the pharmacies nearby for medicines. ?like=<id> starts from an earlier request, ?only=<pharmacy> asks
 * one pharmacy, and ?visit=<id> starts from what the doctor prescribed on that visit.
 */
export default function AskForMedicines() {
  const { profile } = useAuth();
  const { like, only, visit } = useLocalSearchParams<Params>();
  const { data, error, reload } = useData<Start>(
    async () => {
      const [from, one, seen] = await Promise.all([like ? medicineRequest(like) : null, only ? pharmacy(only) : null, visit ? doctorVisit(visit) : null]);
      return { from, only: one, notes: seen?.note?.medicines.trim() ?? '' };
    },
    [like, only, visit],
    { wait: !profile }
  );
  // "Start again" empties the form by starting a new one.
  const [round, setRound] = useState(0);
  const soon = usePharmaciesSoon();
  if (soon) return <PharmaciesSoon form />;
  if (!profile || (!data && !error)) return <Loading />;
  if (!data) return <ErrorState message={error} onRetry={reload} />;
  if (data.only?.paused || data.only?.mine) {
    return <ErrorState title="This pharmacy takes no requests now" icon="storefront-outline" message="You can ask the other pharmacies near you instead." retryTitle="Ask other pharmacies" onRetry={() => router.replace('/medicine/new')} />;
  }
  const key = `medicine.${profile.id}.${only ?? ''}`;
  return (
    <AskForm
      key={`${like ?? ''}${only ?? ''}${visit ?? ''}${round}`}
      uid={profile.id}
      start={data}
      draftKey={like || visit ? undefined : key}
      onStartAgain={() => {
        clearDraft(key);
        setRound((n) => n + 1);
      }}
    />
  );
}

/**
 * "Metformin 500 mg twice a day" on a line of the doctor's notes becomes a medicine to check and count.
 * Whole sentences don't: "Same tablets as before" is nothing a pharmacy could look for.
 */
function fromNotes(text: string): Medicine[] {
  return text
    .split(/[\n;]+/)
    .map((line) => line.replace(/^[\s\-•*\d.)]+(?=\p{L})/u, '').trim())
    .flatMap((line) => {
      const m = /^(.+?)[\s,]+(\d+(?:[.,]\d+)?\s?(?:mg|mcg|g|ml|iu|%))(?!\p{L})/iu.exec(line);
      const name = m?.[1] ?? line.replace(/[.,]+$/, '');
      if (name.length < 2 || name.length > 80 || /[.!?]\s/.test(name) || name.split(/\s+/).length > (m ? 5 : 3)) return [];
      return [{ name, strength: m?.[2] ?? '', form: 'tablet' as const, count: usualCount('tablet') }];
    })
    .slice(0, MOST);
}

/** Where an earlier request was. It was kept to about a kilometre, so the middle of a district is one of these too. */
const near2 = (a: number, b: number) => Math.abs(a - b) < 0.006;
function placeOf(r: MedicineRequest): Place {
  const middle = DISTRICTS.some((d) => near2(d.lat, r.lat) && near2(d.lng, r.lng));
  return { district: r.district, lat: r.lat, lng: r.lng, fromGps: !middle };
}

function AskForm({ uid, start, draftKey, onStartAgain }: { uid: string; start: Start; draftKey?: string; onStartAgain: () => void }) {
  const { session } = useAuth();
  const { from, only, notes } = start;
  const { scrollRef, at, reveal } = useReveal<Key>();
  const nameRef = useRef<InputRef>(null);
  const strengthRef = useRef<InputRef>(null);
  const countRef = useRef<InputRef>(null);

  const [d] = useState(() => (draftKey ? readDraft<Draft>(draftKey) : null));
  const [first] = useState(() => (from ? from.items : fromNotes(notes)));
  const [restored, setRestored] = useState(!!d);
  const [step, setStep] = useState(d?.step ?? 0);
  const [items, setItems] = useState<Medicine[]>(d?.items ?? first);
  /** Which medicine is open for typing: one of the list, a new one (the length of the list), or none. */
  const [editing, setEditing] = useState<number | null>(d ? d.editing : first.length ? null : 0);
  const [now, setNow] = useState<Typed>(d?.now ?? EMPTY);
  const [hasRx, setHasRx] = useState<boolean | null>(d?.hasRx ?? from?.has_rx ?? (notes ? true : null));
  const [photo, setPhoto] = useState<PickedFile | null>(null);
  const [need, setNeed] = useState<Need>(d?.need ?? from?.need ?? 'today');
  const [note, setNote] = useState(d?.note ?? from?.note ?? '');
  const [place, setPlace] = useState<Place>(d?.place ?? (from && !from.only_one ? placeOf(from) : { district: '', lat: null, lng: null }));
  const [consent, setConsent] = useState(false);
  const [reach, setReach] = useState<{ at: string; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [err, setErr] = useState<string | null>(null);

  // Going back by accident, or refreshing the page, must not lose what was typed.
  const text = JSON.stringify({ step, items, editing, now, hasRx, need, note, place } satisfies Draft);
  const [untouched] = useState(text);
  const changed = text !== untouched && !sent;
  useEffect(() => {
    if (!draftKey || !changed) return;
    const t = setTimeout(() => saveDraft(draftKey, JSON.parse(text)), 250);
    return () => clearTimeout(t);
  }, [draftKey, changed, text]);

  // Back (in the header, on the phone, or in the browser) goes one step back, not out of the form.
  const letGo = usePreventRemove(step > 0 && !sent && !!session, () => go(step - 1));

  // How many would get the list from there. Without an answer the button just doesn't say a number.
  const spot = place.lat != null && place.lng != null ? `${place.district} ${place.lat} ${place.lng}` : '';
  useEffect(() => {
    if (!spot || only) return;
    let gone = false;
    pharmaciesInReach({ district: place.district, lat: place.lat!, lng: place.lng! }).then(
      (count) => !gone && setReach({ at: spot, count }),
      () => {}
    );
    return () => {
      gone = true;
    };
    // `spot` is the place in one word.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot, only]);
  const count = reach?.at === spot ? reach.count : null;

  const steps = ['What do you need?', 'Prescription and time', only ? 'Check and send' : 'Where do you need them?'];
  const last = step === steps.length - 1;
  const fix = (k: Key) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  function open(i: number) {
    setErrors({});
    setNow(i < items.length ? typed(items[i]) : EMPTY);
    setEditing(i);
  }

  /** Puts the open medicine into the list. Returns the list, or null when something is missing. */
  function keep(): Medicine[] | null {
    if (editing === null) return items;
    const name = now.name.trim();
    // An open box nobody wrote in is no medicine.
    if (!name && !now.strength.trim() && items.length) {
      if (editing === items.length) {
        setEditing(null);
        return items;
      }
    }
    const e: Errors = {};
    if (name.length < 2) e.name = 'Add the name of the medicine.';
    else if (hasContactDetails(name) || hasContactDetails(now.strength)) e.name = NO_CONTACTS;
    const many = Number(now.count);
    if (!many || many > 500) e.count = 'Enter how many you need, up to 500.';
    setErrors(e);
    if (e.name) {
      reveal('name');
      nameRef.current?.focus();
      return null;
    }
    if (e.count) {
      reveal('count');
      countRef.current?.focus();
      return null;
    }
    const one: Medicine = { name, strength: now.strength.trim(), form: now.form, count: many };
    const next = editing < items.length ? items.map((m, i) => (i === editing ? one : m)) : [...items, one];
    setItems(next);
    setEditing(null);
    setNow(EMPTY);
    return next;
  }

  function check(s: number): Errors {
    const e: Errors = {};
    if (s === 1) {
      if (hasRx === null) e.rx = 'Choose one.';
      if (hasContactDetails(note)) e.note = NO_CONTACTS;
    }
    if (s === 2) {
      if (!only && (!place.district || place.lat == null)) e.place = 'Choose the district or share your location.';
      if (!consent) e.consent = only ? 'Tick the box to share this list with the pharmacy.' : 'Tick the box to share this list with pharmacies near you.';
    }
    return e;
  }
  function passes(s: number) {
    const e = check(s);
    setErrors(e);
    const wrong = (Object.keys(e) as Key[])[0];
    if (wrong) reveal(wrong);
    return !wrong;
  }

  const movedAt = useRef(0);
  function go(to: number) {
    movedAt.current = Date.now();
    setErrors({});
    setErr(null);
    setRestored(false);
    setStep(to);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }
  function next() {
    // The second tap of a double tap would land on the new step and show its errors.
    if (Date.now() - movedAt.current < 500) return;
    if (step === 0 ? keep() : passes(step)) go(step + 1);
  }

  const sending = useRef(false);
  async function send() {
    if (sending.current || Date.now() - movedAt.current < 500 || !passes(2)) return;
    sending.current = true;
    setErr(null);
    setBusy(true);
    let path: string | null = null;
    try {
      if (hasRx && photo) path = await uploadPrivateFile('prescriptions', uid, photo, 'prescription');
      // Somebody who picked a pharmacy from the list wants that one, wherever they are.
      const where = only ? { district: only.district, lat: only.lat, lng: only.lng } : place;
      const id = must(
        await supabase.rpc('ask_pharmacies', {
          p_items: items,
          p_need: need,
          p_has_rx: !!hasRx,
          p_rx_photo: path,
          p_note: note.trim(),
          p_district: where.district || nearestDistrict(where.lat!, where.lng!).name,
          p_lat: where.lat,
          p_lng: where.lng,
          p_only: only?.id ?? null,
          p_consent: consent,
        })
      ) as string;
      if (draftKey) clearDraft(draftKey);
      setSent(true);
      letGo();
      router.replace(`/medicine/${id}`);
    } catch (e) {
      // Nobody asked, so the photo has no reason to be there.
      if (path) removeFiles('prescriptions', [path]).catch(() => {});
      setErr(errorText(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const sendTitle = only ? 'Ask this pharmacy' : count === 1 ? 'Ask 1 pharmacy' : count ? `Ask ${count} pharmacies` : 'Ask pharmacies';

  return (
    <Screen
      keyboard
      scrollRef={scrollRef}
      footer={
        <>
          <ErrorText text={err} />
          <BackNext back={step > 0 ? <Button title="Back" kind="secondary" onPress={() => go(step - 1)} accessibilityLabel={`Back to step ${step}`} /> : null}>
            {last ? (
              <Button title={sendTitle} icon="paper-plane-outline" onPress={send} loading={busy} />
            ) : (
              <Button title="Next" icon="arrow-forward" onPress={next} accessibilityLabel={`Next, step ${step + 2} of ${steps.length}`} />
            )}
          </BackNext>
        </>
      }>
      <StepHeader step={step} total={steps.length} title={steps[step]} />

      {restored ? (
        <Row gap={12} wrap style={{ justifyContent: 'space-between', marginTop: -8 }}>
          <T v="small" style={{ flexShrink: 1 }}>
            We kept what you filled in earlier.
          </T>
          <TextLink title="Start again" accessibilityLabel="Start again with an empty form" onPress={onStartAgain} />
        </Row>
      ) : null}

      {only ? (
        <Card tone="sage">
          <Row gap={12}>
            <RoundIcon name="storefront-outline" size={44} />
            <View style={{ flex: 1 }}>
              <T v="strong" raw>
                {trf('Request to {0}', only.name)}
              </T>
              <T v="small">Only this pharmacy gets your list. If they don’t have it, you can ask all of them.</T>
            </View>
          </Row>
        </Card>
      ) : null}

      {step === 0 ? (
        <>
          {notes ? (
            <Card tone="sage">
              <T v="h3">From your notes of the doctor visit</T>
              <T raw>{notes}</T>
              <T v="small">Check every name and strength against the prescription, and set how many you need.</T>
            </Card>
          ) : null}
          {items.length || editing === null ? (
            <Group>
              {items.map((m, i) =>
                i === editing ? null : (
                  <Press
                    key={i}
                    feel="row"
                    onPress={() => (editing === null || keep()) && open(i)}
                    accessibilityRole="button"
                    accessibilityLabel={`${medicineName(m)}, ${amountText(m)}. ${tr('Change')}`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 64 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T v="strong" raw>
                        {medicineName(m)}
                      </T>
                      <T v="small" num raw>
                        {amountText(m)}
                      </T>
                    </View>
                    <Sign name="create-outline" size={20} color={colors.primary} />
                  </Press>
                )
              )}
            </Group>
          ) : null}

          {editing !== null ? (
            <Card>
              <View onLayout={at('name')}>
                <Field
                  ref={nameRef}
                  label="Name of the medicine"
                  value={now.name}
                  onChangeText={(name) => {
                    setNow((m) => ({ ...m, name }));
                    fix('name');
                  }}
                  placeholder="For example Metformin"
                  hint="Copy it from the prescription or the box."
                  maxLength={80}
                  autoCorrect={false}
                  autoCapitalize="words"
                  error={errors.name}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => strengthRef.current?.focus()}
                />
              </View>
              <Field ref={strengthRef} label="Strength (optional)" value={now.strength} onChangeText={(strength) => setNow((m) => ({ ...m, strength }))} placeholder="For example 500 mg" maxLength={40} autoCorrect={false} autoCapitalize="none" />
              <Chips
                label="What kind?"
                options={FORMS}
                value={now.form}
                onChange={(form) =>
                  // The usual number of the new kind, unless somebody typed their own.
                  setNow((m) => ({ ...m, form, count: Number(m.count) === usualCount(m.form) ? String(usualCount(form)) : m.count }))
                }
              />
              <View onLayout={at('count')}>
                <Row gap={10} style={{ alignItems: 'flex-end' }}>
                  <View style={{ flex: 1 }}>
                    <Field
                      ref={countRef}
                      label="How many?"
                      value={now.count}
                      onChangeText={(v) => {
                        setNow((m) => ({ ...m, count: v.replace(/\D/g, '') }));
                        fix('count');
                      }}
                      keyboardType="number-pad"
                      maxLength={3}
                    />
                  </View>
                  <Row gap={8} style={{ paddingBottom: 3 }}>
                    <IconButton name="remove" label="Fewer" repeats size={46} bg={colors.surface} disabled={Number(now.count) <= 1} onPress={() => setNow((m) => ({ ...m, count: String(Math.max(1, Number(m.count) - countStep(m.form))) }))} />
                    <IconButton name="add" label="More" repeats size={46} bg={colors.surface} disabled={Number(now.count) >= 500} onPress={() => setNow((m) => ({ ...m, count: String(Math.min(500, Number(m.count) + countStep(m.form))) }))} />
                  </Row>
                </Row>
                <ErrorText text={errors.count ?? null} />
              </View>
              {items.length || now.name.trim() ? (
                <Row gap={16} wrap>
                  <Button title={editing < items.length ? 'Save this one' : 'Add to the list'} kind="soft" size="md" full={false} icon="checkmark" onPress={keep} />
                  {editing < items.length ? (
                    <TextLink
                      title="Remove"
                      accessibilityLabel={`Remove ${medicineName(items[editing])}`}
                      onPress={() => {
                        const rest = items.filter((_, i) => i !== editing);
                        setItems(rest);
                        setErrors({});
                        setNow(EMPTY);
                        setEditing(rest.length ? null : 0);
                      }}
                    />
                  ) : items.length ? (
                    <TextLink
                      title="Cancel"
                      onPress={() => {
                        setErrors({});
                        setNow(EMPTY);
                        setEditing(null);
                      }}
                    />
                  ) : null}
                </Row>
              ) : null}
            </Card>
          ) : items.length < MOST ? (
            <Button title="Add another medicine" kind="secondary" icon="add" onPress={() => open(items.length)} />
          ) : (
            <T v="small" center>
              That is the most for one request. Ask for the rest in a second one.
            </T>
          )}
        </>
      ) : null}

      {step === 1 ? (
        <>
          <View onLayout={at('rx')} style={{ gap: 12 }}>
            <Chips
              label="Do you have a prescription for these?"
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
              ]}
              value={hasRx === null ? null : hasRx ? 'yes' : 'no'}
              onChange={(v) => {
                setHasRx(v === 'yes');
                fix('rx');
              }}
              error={errors.rx}
            />
            {hasRx ? (
              <Card>
                <T v="h3">Photo of the prescription (optional)</T>
                <T v="small">It helps the pharmacist to read the names. Only the pharmacy you choose can open it, and we delete it once you have the medicines.</T>
                {photo ? (
                  <View style={{ gap: 8 }}>
                    <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 220, borderRadius: 14, backgroundColor: colors.sunken }} contentFit="contain" accessibilityLabel={tr('Your photo of the prescription')} />
                    <TextLink title="Remove this photo" onPress={() => setPhoto(null)} />
                  </View>
                ) : (
                  <PhotoButtons onPicked={(f) => setPhoto(f)} />
                )}
                <T v="caption">Bring the paper with you. The pharmacy has to see it.</T>
              </Card>
            ) : hasRx === false ? (
              <Banner tone="info" icon="information-circle-outline" title="Some medicines need a prescription" body="A pharmacy can’t give you those without one. See a doctor first if you are not sure." />
            ) : null}
          </View>
          <Chips label="When do you need them?" options={NEEDS} value={need} onChange={setNeed} />
          <View onLayout={at('note')}>
            <Field
              label="Anything the pharmacy should know? (optional)"
              value={note}
              onChangeText={(v) => {
                setNote(v);
                fix('note');
              }}
              multiline
              maxLength={300}
              placeholder="For example: another brand is fine"
              error={errors.note ?? (hasContactDetails(note) ? NO_CONTACTS : null)}
            />
          </View>
        </>
      ) : null}

      {step === 2 ? (
        <>
          {only ? null : (
            <View onLayout={at('place')} style={{ gap: 12 }}>
              <LocationPicker
                kind="near"
                value={place}
                onChange={(p) => {
                  setPlace(p);
                  fix('place');
                }}
                error={errors.place}
              />
              {count === 0 ? <Banner tone="warn" icon="storefront-outline" title="No checked pharmacy near there yet" body="Try another district, or call or visit a pharmacy near you." /> : null}
            </View>
          )}

          <View style={{ gap: 8 }}>
            <T v="h2" header>
              Check before you send
            </T>
            <Group>
              <View style={{ padding: 16 }}>
                <MedicineList items={items} />
              </View>
              {[
                { icon: 'time-outline' as const, k: 'Needed', v: tr(needText(need)) },
                { icon: 'document-text-outline' as const, k: 'Prescription', v: tr(!hasRx ? 'No' : photo ? 'Yes, with a photo for the pharmacy you choose' : 'Yes') },
                { icon: 'chatbox-ellipses-outline' as const, k: 'Note', v: note.trim() },
                { icon: 'storefront-outline' as const, k: 'Pharmacy', v: only ? `${only.name}, ${placeText([only.address], only.district)}` : '' },
              ]
                .filter((x) => x.v)
                .map((x) => (
                  <View key={x.k} style={{ padding: 16 }}>
                    <KeyValue icon={x.icon} k={x.k} v={x.v} />
                  </View>
                ))}
            </Group>
            <T v="small">
              {only
                ? 'The pharmacy sees this list, but not your name. It gets your first name and number once you choose it.'
                : 'Pharmacies see this list and about how far away you are, but not your name. The one you choose gets your first name and number.'}
            </T>
          </View>

          <View onLayout={at('consent')}>
            <Checkbox
              checked={consent}
              onChange={(v) => {
                setConsent(v);
                if (v) fix('consent');
              }}
              label={
                only
                  ? 'I agree to share these medicine details with this pharmacy. It sees my prescription photo only if I choose it.'
                  : 'I agree to share these medicine details with pharmacies in my area. My prescription photo goes only to the pharmacy I choose.'
              }
              error={errors.consent}
            />
          </View>
        </>
      ) : null}
    </Screen>
  );
}
