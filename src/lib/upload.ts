import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { rememberDemoFile } from './demo';
import { isDemo, supabase } from './supabase';

export type PickedFile = { uri: string; mimeType: string; ext: string };

const WEB = Platform.OS === 'web';

/** A computer's browser opens the same file window for both buttons, so only phones and tablets get "Take photo". */
export const canTakePhoto = !WEB || (typeof window !== 'undefined' && !!window.matchMedia?.('(any-pointer: coarse)').matches);

const NOT_A_PHOTO = 'This file can’t be opened as a photo. Choose a JPG or PNG photo, or take a new one.';
/** Long side of an uploaded photo. Enough to read the small print on a NIC, and quick to send on mobile data. */
const MAX_SIDE = 2000;
/** A face in a circle of 80 points at most: this is plenty, and a list of carers loads many of them. */
export const AVATAR_SIDE = 640;

/**
 * A browser hands over the file as it is: often 5 MB or more, sometimes not a photo at all.
 * This makes it a normal JPEG, which also drops the place and time phones write into photos.
 */
async function browserPhoto(uri: string, maxSide: number): Promise<PickedFile> {
  // An <img> turns a photo the right way up in every browser. createImageBitmap needs an option for
  // that, and browsers from before 2023 refuse the whole photo because of it.
  const photo = new window.Image();
  photo.src = uri;
  await photo.decode().catch(() => {
    throw new Error(NOT_A_PHOTO);
  });
  const { naturalWidth: w, naturalHeight: h } = photo;
  if (!w || !h) throw new Error(NOT_A_PHOTO);
  const k = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(NOT_A_PHOTO);
  ctx.fillStyle = '#fff'; // JPEG has no see-through parts
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
  if (!jpeg) throw new Error(NOT_A_PHOTO);
  return { uri: URL.createObjectURL(jpeg), mimeType: 'image/jpeg', ext: 'jpg' };
}

/**
 * The same on a phone. A phone's camera writes where and when the photo was taken into the file,
 * and Android's picker keeps that. Writing the photo anew leaves it out, so a profile photo never
 * tells anyone where a person lives. Opened at the size we keep, so a big photo can't use up the memory.
 */
async function phonePhoto(uri: string, maxSide: number): Promise<PickedFile> {
  try {
    const opened = await ImageManipulator.manipulate(uri, { maxWidth: maxSide, maxHeight: maxSide }).renderAsync();
    const saved = await opened.saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
    opened.release();
    return { uri: saved.uri, mimeType: 'image/jpeg', ext: 'jpg' };
  } catch {
    // Never fall back to the file as the camera wrote it.
    throw new Error(NOT_A_PHOTO);
  }
}

/** Lets the user take a photo or pick one from the gallery. Returns null if they cancel. `maxSide`: the long side we keep. */
export async function pickPhoto(source: 'camera' | 'library', front = false, maxSide = MAX_SIDE): Promise<PickedFile | null> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Please allow access in your phone settings to add a photo.');

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    // The photo is written anew below, once, at the size and quality we keep.
    quality: 1,
    cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (WEB) return browserPhoto(asset.uri, maxSide);
  if (asset.mimeType && !asset.mimeType.startsWith('image/')) throw new Error(NOT_A_PHOTO);
  return phonePhoto(asset.uri, maxSide);
}

/** Folders nobody opens without a reason: carers' documents, pharmacies' licences, families' prescriptions. */
export type PrivateBucket = 'provider-docs' | 'pharmacy-docs' | 'prescriptions';

/** Uploads into the person's own part of a private folder. Returns the storage path. */
export async function uploadPrivateFile(bucket: PrivateBucket, userId: string, file: PickedFile, label: string): Promise<string> {
  const path = `${userId}/${label}-${Date.now()}.${file.ext}`;
  if (isDemo) {
    rememberDemoFile(path, file.uri);
    return path;
  }
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: file.mimeType });
  if (error) throw error;
  return path;
}

/** Short-lived link for whoever may see a private file: the owner, a reviewer, or the pharmacy that was chosen. */
export async function signedUrl(path: string, bucket: PrivateBucket = 'provider-docs'): Promise<string | null> {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}

/** Takes someone's own files away again. Throws when they can't be removed. */
export async function removeFiles(bucket: PrivateBucket, paths: string[]) {
  if (isDemo || !paths.length) return;
  const { error } = await supabase.storage.from(bucket).remove(paths);
  if (error) throw error;
}

/**
 * Removes someone's older profile photos, all but the ones in `keep`. Each new photo is a new
 * file, and without this the old faces would stay readable for anyone who kept their address.
 * Best effort: a photo that could not be removed is removed next time.
 */
export async function tidyAvatars(userId: string, keep: (string | null)[]) {
  if (isDemo) return;
  try {
    const { data } = await supabase.storage.from('avatars').list(userId, { limit: 100 });
    const old = (data ?? []).map((f) => `${userId}/${f.name}`).filter((path) => !keep.some((url) => url?.endsWith(`/avatars/${path}`)));
    if (old.length) await supabase.storage.from('avatars').remove(old);
  } catch {
    // Nothing the person can do about it.
  }
}

/** Uploads a profile photo to the public avatars bucket and returns its URL. */
export async function uploadAvatar(userId: string, file: PickedFile): Promise<string> {
  if (isDemo) return file.uri;
  const path = `${userId}/avatar-${Date.now()}.${file.ext}`;
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await supabase.storage.from('avatars').upload(path, body, { contentType: file.mimeType, upsert: true });
  if (error) throw error;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

/**
 * Deletes someone's own photos and documents. The database can't do this itself when an
 * account is deleted, and a NIC photo must not stay behind. Throws when they can't be removed.
 */
export async function deleteMyFiles(userId: string) {
  if (isDemo) return;
  for (const bucket of ['provider-docs', 'avatars', 'pharmacy-docs', 'prescriptions']) {
    const { data, error } = await supabase.storage.from(bucket).list(userId, { limit: 1000 });
    // The last two are new in migration 12.
    if (error && /bucket.*not found/i.test(error.message)) continue;
    if (error) throw error;
    if (!data?.length) continue;
    const { error: e } = await supabase.storage.from(bucket).remove(data.map((f) => `${userId}/${f.name}`));
    if (e) throw e;
  }
}
