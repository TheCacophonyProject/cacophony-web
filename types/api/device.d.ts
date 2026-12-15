import type {
  DeviceId,
  GroupId,
  integer,
  IsoFormattedDateString,
  LatLng,
  RecordingId,
  SaltId,
  ScheduleId,
  StationId,
  UserId,
} from "./common.ts";
import {
  AudioRecordingMode,
  DeviceActionStatus,
  DeviceThermalModelOutputLabel,
  type DeviceType,
  type DeviceCommsMode,
} from "./consts.ts";
import { type ApiGroupUserResponse } from "./group.ts";

export type DeviceBatteryChargeState =
  | "NOT_CHARGING"
  | "CHARGING"
  | "FULL"
  | "DISCHARGING";

export interface ApiDeviceResponse {
  deviceName: string;
  groupName: string;
  groupId: GroupId;
  id: DeviceId;
  saltId: SaltId;
  active: boolean;
  admin: boolean;
  type: DeviceType;

  isHealthy?: boolean;
  public?: boolean; // Assumed to be private unless otherwise specified.
  lastConnectionTime?: IsoFormattedDateString;
  earliestThermalRecordingTime?: IsoFormattedDateString;
  lastThermalRecordingTime?: IsoFormattedDateString;
  earliestAudioRecordingTime?: IsoFormattedDateString;
  lastAudioRecordingTime?: IsoFormattedDateString;
  location?: LatLng;
  scheduleId?: ScheduleId;
  users?: ApiGroupUserResponse[];
}
export interface MaskRegion {
  regionData: { x: number; y: number }[];
  alertOnEnter?: boolean;
}

export type MaskRegions = Record<string, MaskRegion>;

export interface ApiMaskRegionsData {
  maskRegions: Record<string, MaskRegion>;
}

interface SettingsBase {
  updated: IsoFormattedDateString;
}

export type ThermalRecordingSettings = {
  useLowPowerMode: boolean;
  // Low power mode with 'instant classify' is "medium power" mode.
  // The device boots up and uploads any classifications after a detection.
  instantClassify?: boolean;
} & SettingsBase;

export type AudioRecordingSettings = {
  audioMode?: AudioRecordingMode;
  audioSeed?: number;
} & SettingsBase;

export type WindowsSettings = {
  startRecording: string;
  stopRecording: string;
  powerOn?: string;
  powerOff?: string;
} & SettingsBase;

export type BatterySettings = {
  chemistry?: string;
  manualCellCount?: number;
} & SettingsBase;

export type DeviceModelOutput = keyof typeof DeviceThermalModelOutputLabel;

export type TrapMode = "armed" | "safe";
// Species for a trap, each with the confidence from 0 to 100 that the device's
// classifier needs to act on it (see TrapSpeciesConfidence).
export type TrapSpeciesConfidences = Partial<Record<DeviceModelOutput, integer>>;
export type TrapSettings = {
  protect: TrapSpeciesConfidences;
  target: TrapSpeciesConfidences;
  // This setting is about whether the trap will trigger before there is any
  // AI classification, or if it waits for a positive classification before triggering.
  defaultState: TrapMode;
} & SettingsBase;

// The device's comms (what a trap or the Celium network is connected to), as the device
// reports it, and as it can be changed from here. Sidekick calls "trap-control" "uart".
export type CommsPowerOutput = "on" | "off" | "comms-only";
export type CommsSettings = {
  enabled: boolean;
  mode?: DeviceCommsMode;
  // Species the non-trap outputs (at-esl) send classifications of, with the confidence
  // from 0 to 100 that the device's classifier needs for each. Not the trap's `target`.
  target?: TrapSpeciesConfidences;
  bluetooth?: boolean;
  powerOutput?: CommsPowerOutput;
  // A duration like "30s".
  powerUpDuration?: string;
} & SettingsBase;

export type ImageMimeTypes =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif";
export interface ApiDeviceHistorySettings extends Record<string, unknown> {
  referenceImagePOV?: string; // S3 Key for a device reference image
  referenceImagePOVFileSize?: number;
  referenceImagePOVMimeType?: ImageMimeTypes;
  referenceImageInSitu?: string; // S3 Key for a device reference image
  referenceImageInSituFileSize?: number;
  referenceImageInSituMimeType?: ImageMimeTypes;
  warp?: {
    dimensions?: { width: number; height: number };
    origin: [number, number];
    topLeft: [number, number];
    topRight: [number, number];
    bottomLeft: [number, number];
    bottomRight: [number, number];
  };
  maskRegions?: MaskRegions; // FIXME: Should also have settings base?
  ratThresh?: { version?: number; gridSize?: number; thresholds?: unknown[][] };
  thermalRecording?: ThermalRecordingSettings;
  audioRecording?: AudioRecordingSettings;
  windows?: WindowsSettings;
  battery?: BatterySettings;
  trap?: TrapSettings;
  comms?: CommsSettings;
  location?: LatLng;
  synced?: boolean;
}

export type DeviceHistorySetBy =
  | "automatic"
  | "user"
  | "config"
  | "register"
  | "re-register";

// Only seen in a test environment
export interface ApiDeviceHistory {
  location: LatLng | null;
  fromDateTime: IsoFormattedDateString;
  setBy: DeviceHistorySetBy;
  deviceName: string;
  saltId: SaltId;
  stationId: StationId | null;
  uuid: number;
  settings: ApiDeviceHistorySettings | null;
  DeviceId: DeviceId;
  GroupId: GroupId;
}

export type DeviceActionDecision =
  | "release" // "reset"?
  | "dispatch"
  | "hold"
  | "wait"
  | "more-info";
export type ActionStatus = keyof typeof DeviceActionStatus;

export interface ApiDeviceActionRequest {
  uuid: string;
  deviceId: DeviceId;
  classification: string;
  availableActions: DeviceActionDecision[];
  actionDateTime: IsoFormattedDateString;
  confidence?: number;
}

export interface ApiDeviceActionUpdateRequest {
  state: ActionStatus;
  action?: DeviceActionDecision;
  actionDateTime: IsoFormattedDateString;
}

export interface ApiDeviceActionResponse {
  uuid: string;
  deviceId: DeviceId;
  status: ActionStatus;
  chosenAction?: DeviceActionDecision;
  availableActions: DeviceActionDecision[];
}

export interface ActionStateTransition {
  state: ActionStatus;
  dateTime: IsoFormattedDateString;
  userId?: UserId;
  action?: DeviceActionDecision;
  availableActions?: DeviceActionDecision[];
  classification?: string;
  confidence?: number;
}

export interface ApiDeviceAction {
  uuid: string;
  history: ActionStateTransition[];
  status: ActionStatus;
  deviceId: DeviceId;
  createdAt: IsoFormattedDateString;
  updatedAt: IsoFormattedDateString;
  recordingId?: RecordingId;
}
