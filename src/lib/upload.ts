import * as ImagePicker from 'expo-image-picker';

import { rememberDemoFile } from './demo';
import { isDemo, supabase } from './supabase';

export type PickedFile = { uri: string; mimeType: string; ext: string };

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
  const mimeType = asset.mimeType ?? 'image/jpeg';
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
