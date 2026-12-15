export enum RecordingType {
  ThermalRaw = "thermalRaw",
  Audio = "audio",
  InfraredVideo = "irRaw",
}

export enum RecordingPermission {
  DELETE = "delete",
  TAG = "tag",
  VIEW = "view",
  UPDATE = "update",
}

export enum AudioRecordingMode {
  AudioOrThermal = "AudioOrThermal",
  AudioAndThermal = "AudioAndThermal",
  AudioOnly = "AudioOnly",
  Disabled = "Disabled",
}

export enum DeviceActionStatus {
  pending = "pending", // Device action asking for user input has been created
  requested = "requested", // User input has been requested (once an associated recording is received)
  responded = "responded", // User has provided input
  acknowledged = "acknowledged", // Device has acknowledged receipt of user instructions
  completed = "completed", // Device has completed user instructions
  failed = "failed", // Completing provided instructions failed.
}

export enum DeviceThermalModelOutputLabel {
  bird = "bird",
  cat = "cat",
  deer = "deer",
  dog = "dog",
  "false-positive" = "false-positive",
  hedgehog = "hedgehog",
  human = "human",
  kiwi = "kiwi",
  leporidae = "leporidae",
  mustelid = "mustelid",
  penguin = "penguin",
  possum = "possum",
  rodent = "rodent",
  sheep = "sheep",
  vehicle = "vehicle",
  wallaby = "wallaby",
  macropod = "macropod",
}

// The confidence from 0 to 100 that the device's classifier needs for each species
// to trap or protect. They are tuned for the classifier, so aren't set by users.
export const TrapSpeciesConfidence: Record<
  DeviceThermalModelOutputLabel,
  number
> = {
  bird: 80,
  cat: 80,
  deer: 80,
  dog: 80,
  "false-positive": 80,
  hedgehog: 80,
  human: 80,
  kiwi: 80,
  leporidae: 80,
  mustelid: 80,
  penguin: 80,
  possum: 80,
  rodent: 80,
  sheep: 80,
  vehicle: 80,
  wallaby: 80,
  macropod: 80,
};

export enum ServerThermalModelOutputLabel {
  bird = "bird",
  cat = "cat",
  chicken = "chicken",
  deer = "deer",
  dog = "dog",
  "false-positive" = "false-positive",
  hedgehog = "hedgehog",
  human = "human",
  kiwi = "kiwi",
  leporidae = "leporidae",
  mustelid = "mustelid",
  penguin = "penguin",
  possum = "possum",
  rodent = "rodent",
  sheep = "sheep",
  vehicle = "vehicle",
  wallaby = "wallaby",
  macropod = "macropod",
  weka = "weka",
}

export enum TagMode {
  Any = "any",
  UnTagged = "untagged",
  Tagged = "tagged",
  HumanTagged = "human-tagged",
  AutomaticallyTagged = "automatic-tagged",
  NoHuman = "no-human", // untagged or automatic only
  AutomaticOnly = "automatic-only",
  HumanOnly = "human-only",
  AutomaticHuman = "automatic+human",
  AutomaticHumanUrlSafe = "automatic-and-human",
}

export enum RecordingProcessingState {
  Corrupt = "CORRUPT",
  Tracking = "tracking",
  TrackAndAnalyse = "trackAndAnalyse",
  ReTrack = "retrack",
  Finished = "FINISHED",
  FinishedFailed = "FINISHED.failed",
  Analyse = "analyse",
  Reprocess = "reprocess",
  ReTrackFailed = "retrack.failed",
  TrackingFailed = "tracking.failed",
  AnalyseFailed = "analyse.failed",
  ReprocessFailed = "reprocess.failed",
  AnalyseTest = "analyse.test", // Value only used for testing, should not be processed.
}

export enum AcceptableTag {
  Cool = "cool",
  RequiresReview = "requires review",
  Note = "note",
  InteractionWithTrap = "interaction with trap",
  MissedTrack = "missed track",
  MultipleAnimals = "multiple animals",
  TrappedInTrap = "trapped in trap",
  MissedRecording = "missed recording",
  DigitalTrigger = "trap triggered",
  Inside = "inside",
  Outside = "outside",
  Incursion = "incursion",
}

export enum DeviceCommsMode {
  TrapControl = "trap-control",
  Simple = "simple",
  JsonOut = "json-out",
  AtEsl = "at-esl",
}

export enum DeviceType {
  Audio = "audio",
  Thermal = "thermal",

  TrapIrCam = "trapcam",

  Hybrid = "hybrid-thermal-audio",
  Unknown = "unknown",
}
export type DeviceTypeUnion = `${DeviceType}`;

export enum UserGlobalPermission {
  Write = "write",
  Read = "read",
  Off = "off",
}

export enum HttpStatusCode {
  Ok = 200,
  OkNoContent = 204,
  MovedPermanently = 301,
  NotModified = 304,
  BadRequest = 400,
  AuthorizationError = 401,
  Forbidden = 403,
  NotFound = 404,
  Unprocessable = 422,
  ServerError = 500,
}

export const DeviceEventTypes = [
  "alert",
  "attiny-sleep",
  "audioBait",
  "daytime-power-off",
  "powered-off",
  "power-on-test",
  "rpi-power-on",
  "salt-update",
  "systemError",
  "test",
  "throttle",
  "versionData",
  "config",
  "bad-thermal-frame",
  "stop-reported",
] as const;

export type DeviceEventType = (typeof DeviceEventTypes)[number];

export enum EventEnv {
  Tc2Dev = "tc2-dev",
  Tc2Test = "tc2-test",
  Tc2Prod = "tc2-prod",
  Unknown = "unknown",
}
