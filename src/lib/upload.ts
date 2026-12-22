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

/**
 * A browser hands over the file as it is: often 5 MB or more, sometimes not a photo at all.
 * This makes it a normal JPEG, which also drops the place and time phones write into photos.
 */
async function browserPhoto(uri: string): Promise<PickedFile> {
  // An <img> turns a photo the right way up in every browser. createImageBitmap needs an option for
  // that, and browsers from before 2023 refuse the whole photo because of it.
  const photo = new window.Image();
  photo.src = uri;
  await photo.decode().catch(() => {
    throw new Error(NOT_A_PHOTO);
  });
  const { naturalWidth: w, naturalHeight: h } = photo;
  if (!w || !h) throw new Error(NOT_A_PHOTO);
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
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

/** Lets the user take a photo or pick one from the gallery. Returns null if they cancel. */
export async function pickPhoto(source: 'camera' | 'library', front = false): Promise<PickedFile | null> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Please allow access in your phone settings to add a photo.');

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.6,
    cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (WEB) return browserPhoto(asset.uri);
  const mimeType = asset.mimeType ?? 'image/jpeg';
  if (!mimeType.startsWith('image/')) throw new Error(NOT_A_PHOTO);
  return { uri: asset.uri, mimeType, ext: mimeType.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg' };
}

/** Uploads to the private provider-docs bucket under the user's own folder. Returns the storage path. */
export async function uploadProviderFile(userId: string, file: PickedFile, label: string): Promise<string> {
  const path = `${userId}/${label}-${Date.now()}.${file.ext}`;
  if (isDemo) {
    rememberDemoFile(path, file.uri);
    return path;
  }
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await supabase.storage.from('provider-docs').upload(path, body, { contentType: file.mimeType });
  if (error) throw error;
  return path;
}

/** Short-lived link so the owner or a reviewer can view a private document. */
export async function signedUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('provider-docs').createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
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
  for (const bucket of ['provider-docs', 'avatars']) {
    const { data, error } = await supabase.storage.from(bucket).list(userId, { limit: 1000 });
    if (error) throw error;
    if (!data?.length) continue;
    const { error: e } = await supabase.storage.from(bucket).remove(data.map((f) => `${userId}/${f.name}`));
    if (e) throw e;
  }
}
