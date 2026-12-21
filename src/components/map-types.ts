export type LatLng = { lat: number; lng: number };

export type PinMapProps = {
  /** Where the map looks when there is no pin. */
  center: LatLng;
  /** Zoom when there is no pin: about 7 for the whole island, 11 for a district. */
  zoom?: number;
  /** The visit's home (or hospital) pin. */
  pin?: LatLng | null;
  /** Makes the pin movable: tap the map or drag the pin. */
  onPinChange?: (p: LatLng) => void;
  /** A second point, such as the carer while they share their location. */
  other?: (LatLng & { label: string }) | null;
  height?: number;
  /** Says what the map shows, for screen readers. */
  label: string;
};
