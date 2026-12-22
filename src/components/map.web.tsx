import 'maplibre-gl/dist/maplibre-gl.css';
import './map.css';

import type { Map as MlMap, Marker } from 'maplibre-gl';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { View } from 'react-native';

import { tr } from '@/lib/i18n';
import { colors, radius } from '@/theme';
import type { PinMapProps } from './map-types';
import { T } from './ui';

export type { LatLng, PinMapProps } from './map-types';

/**
 * Web map: MapLibre with OpenFreeMap tiles. Both are free, need no key and no
 * billing account, and allow commercial use. The library is loaded only when a
 * map is shown, so other screens stay light.
 */
export const MAP_AVAILABLE = true;

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';

type Lib = typeof import('maplibre-gl');

function homeElement(label: string) {
  const el = document.createElement('div');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  el.style.cssText = 'width:36px;height:46px;cursor:inherit;filter:drop-shadow(0 2px 3px rgba(24,33,28,.35))';
  el.innerHTML = `<svg width="36" height="46" viewBox="0 0 36 46" aria-hidden="true"><path d="M18 45C18 45 3 28.6 3 17.5a15 15 0 0 1 30 0C33 28.6 18 45 18 45z" fill="${colors.rose}" stroke="#fff" stroke-width="2"/><path d="M11 18.5 18 12.5l7 6V25a1 1 0 0 1-1 1h-3.6v-4.6h-4.8V26H12a1 1 0 0 1-1-1z" fill="#fff"/></svg>`;
  return el;
}

function otherElement(label: string) {
  const el = document.createElement('div');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  el.title = label;
  el.style.cssText = `width:20px;height:20px;border-radius:50%;background:${colors.primary};border:3px solid #fff;box-shadow:0 0 0 6px rgba(49,92,70,.22),0 1px 3px rgba(24,33,28,.4)`;
  return el;
}

export function PinMap({ center, zoom = 11, pin, onPinChange, other, height = 260, label }: PinMapProps) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const map = useRef<MlMap | null>(null);
  const lib = useRef<Lib | null>(null);
  const home = useRef<Marker | null>(null);
  const them = useRef<Marker | null>(null);
  const onPin = useRef(onPinChange);
  // The first view and title, read once when the map is made.
  const start = useRef({ center: pin ?? center, zoom: pin ? 16 : zoom, title: tr(label) });
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const movable = !!onPinChange;

  useEffect(() => {
    onPin.current = onPinChange;
  });

  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const mod = await import('maplibre-gl');
        const ml = ((mod as { default?: Lib }).default ?? mod) as Lib;
        const el = box.current as unknown as HTMLElement | null;
        if (gone || !el) return;
        const s = start.current;
        const m = new ml.Map({
          container: el,
          style: STYLE,
          center: [s.center.lng, s.center.lat],
          zoom: s.zoom,
          // Sri Lanka with some sea around it: visits don't happen anywhere else.
          maxBounds: [
            [77.6, 4.6],
            [83.9, 11.2],
          ],
          attributionControl: { compact: true },
          // One finger or the mouse wheel scrolls the page; two fingers or Ctrl move the map.
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: {
            'CooperativeGesturesHandler.WindowsHelpText': tr('Use Ctrl + scroll to zoom the map'),
            'CooperativeGesturesHandler.MacHelpText': tr('Use ⌘ + scroll to zoom the map'),
            'CooperativeGesturesHandler.MobileHelpText': tr('Use two fingers to move the map'),
            'NavigationControl.ZoomIn': tr('Zoom in'),
            'NavigationControl.ZoomOut': tr('Zoom out'),
            'AttributionControl.ToggleAttribution': tr('Map credits'),
            'Map.Title': s.title,
          },
        });
        m.touchZoomRotate.disableRotation();
        m.keyboard.disableRotation();
        m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
        let loaded = false;
        m.on('load', () => {
          loaded = true;
        });
        // Only a failed first load hides the map; a missing tile later is harmless.
        m.on('error', () => {
          if (!loaded && !gone && !m.isStyleLoaded()) setState('failed');
        });
        m.on('click', (e) => onPin.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
        lib.current = ml;
        map.current = m;
        setState('ready');
      } catch {
        if (!gone) setState('failed');
      }
    })();
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
      home.current = null;
      them.current = null;
    };
  }, []);

  // Keep the pins and the view in step with the props.
  const pinLat = pin?.lat;
  const pinLng = pin?.lng;
  const otherLat = other?.lat;
  const otherLng = other?.lng;
  const otherLabel = other?.label;
  useEffect(() => {
    const m = map.current;
    const ml = lib.current;
    if (state !== 'ready' || !m || !ml) return;
    m.getCanvas().style.cursor = movable ? 'crosshair' : '';

    if (pinLat != null && pinLng != null) {
      if (!home.current) {
        const marker = new ml.Marker({ element: homeElement(tr('Home pin')), anchor: 'bottom', draggable: movable });
        marker.on('dragend', () => {
          const p = marker.getLngLat();
          onPin.current?.({ lat: p.lat, lng: p.lng });
        });
        home.current = marker.setLngLat([pinLng, pinLat]).addTo(m);
      } else home.current.setLngLat([pinLng, pinLat]);
    } else {
      home.current?.remove();
      home.current = null;
    }

    if (otherLat != null && otherLng != null) {
      if (!them.current) them.current = new ml.Marker({ element: otherElement(otherLabel ?? '') }).setLngLat([otherLng, otherLat]).addTo(m);
      else them.current.setLngLat([otherLng, otherLat]);
    } else {
      them.current?.remove();
      them.current = null;
    }

    if (pinLat != null && pinLng != null && otherLat != null && otherLng != null) {
      const b = new ml.LngLatBounds([pinLng, pinLat], [pinLng, pinLat]).extend([otherLng, otherLat]);
      // Extra room at the bottom for the map credits.
      m.fitBounds(b, { padding: { top: 48, right: 56, bottom: 76, left: 48 }, maxZoom: 16, duration: 600 });
    } else if (pinLat != null && pinLng != null) {
      // Zoom in once the pin is placed; leave the view alone for small moves.
      if (m.getZoom() < 14 || !m.getBounds().contains([pinLng, pinLat])) m.easeTo({ center: [pinLng, pinLat], zoom: Math.max(m.getZoom(), 16), duration: 600 });
    } else {
      m.easeTo({ center: [center.lng, center.lat], zoom, duration: 600 });
    }
  }, [state, movable, pinLat, pinLng, otherLat, otherLng, otherLabel, center.lat, center.lng, zoom]);

  return (
    <View style={{ height, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.sunken, borderWidth: 1, borderColor: colors.rim }}>
      <View ref={box} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} aria-label={tr(label)} />
      {state === 'failed' ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <T v="small" style={{ textAlign: 'center' }}>
            The map could not load right now.
          </T>
        </View>
      ) : null}
    </View>
  );
}
