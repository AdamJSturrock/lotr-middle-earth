export type FlightProfile = 'crow' | 'eagle' | 'skyEagle' | 'griffin' | 'wyvern' | 'drake' | 'dragon' | 'gyro' | 'galleon' | 'coatl';
export const flightProfiles: Readonly<Record<FlightProfile, {
  cruise: number;
  turn: number;
  cadence: number;
  boom: number;
  feet: number;
}>>;
export interface FlightPose {
  x: number;
  y: number;
  z: number;
  /** Radians right from -Z. */
  yaw: number;
}
export interface FlightState extends FlightPose {
  speed: number;
  /** Positive pitch climbs. Positive bank turns right. */
  pitch: number;
  bank: number;
  /** Wingbeat phase in radians, starting at horizontal and rising. */
  phase: number;
  flap: number;
  tuck: number;
  brake: number;
  perched: boolean;
}
export interface FlightInput {
  /** Signed axes in [-1, 1]. Positive is right / climb. */
  steer?: number;
  vertical?: number;
  flap?: boolean;
  tuck?: boolean;
  brake?: boolean;
  perch?: boolean;
}
export interface FlightCamera {
  x: number; y: number; z: number;
  tx: number; ty: number; tz: number;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Apply with rotateZ after lookAt. */
  roll: number;
}
export interface FlightOptions extends FlightPose {
  profile?: FlightProfile;
  ground?: (x: number, z: number, y: number) => number;
  /** Adjust the pose for local obstacles at each substep. Previous pose is borrowed. */
  resolve?: (state: FlightState, previous: Readonly<FlightState>) => void;
  /** Vertical wind velocity, in world units per second. */
  draft?: (x: number, z: number, y: number) => number;
  /** Fixed altitude or a local limit above changing terrain. */
  ceiling?: number | ((groundY: number) => number);
  speedScale?: number;
  cameraDistance?: number;
}
export interface FlightController {
  readonly state: FlightState;
  step(dt: number, input?: FlightInput): FlightState;
  reset(pose: FlightPose): FlightState;
  camera(dt: number, lookYaw?: number, lookPitch?: number): FlightCamera;
}
export function createFlight(options: FlightOptions): FlightController;
