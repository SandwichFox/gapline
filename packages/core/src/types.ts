// Shapes of the F1 live timing topics, as delivered by the SignalR feed after merging.
// Fields are optional because the feed only ever guarantees partial objects.

export type Flagged<T> = T & { _kf?: boolean };

export interface SessionInfo {
  Meeting?: {
    Key?: number;
    Name?: string;
    OfficialName?: string;
    Location?: string;
    Number?: number;
    Country?: { Key?: number; Code?: string; Name?: string };
    Circuit?: { Key?: number; ShortName?: string };
  };
  SessionStatus?: string;
  ArchiveStatus?: { Status?: string };
  Key?: number;
  Type?: string;
  Name?: string;
  Number?: number;
  StartDate?: string;
  EndDate?: string;
  GmtOffset?: string;
  Path?: string;
  /** Set for sessions from an F1 game's telemetry rather than F1's feed. */
  Game?: { Title: string; TrackId: number };
}

export interface TimedValue {
  Value?: string;
  Status?: number;
  OverallFastest?: boolean;
  PersonalFastest?: boolean;
}

export interface Segment {
  Status?: number;
}

export interface TimingSector extends TimedValue {
  PreviousValue?: string;
  Stopped?: boolean;
  Segments?: Segment[];
}

export interface TimingDataLine {
  RacingNumber?: string;
  Line?: number;
  Position?: string;
  ShowPosition?: boolean;
  GapToLeader?: string;
  IntervalToPositionAhead?: { Value?: string; Catching?: boolean };
  TimeDiffToFastest?: string;
  TimeDiffToPositionAhead?: string;
  NumberOfLaps?: number;
  NumberOfPitStops?: number;
  InPit?: boolean;
  PitOut?: boolean;
  Retired?: boolean;
  Stopped?: boolean;
  Status?: number;
  KnockedOut?: boolean;
  Cutoff?: boolean;
  Sectors?: TimingSector[];
  Speeds?: { I1?: TimedValue; I2?: TimedValue; FL?: TimedValue; ST?: TimedValue };
  BestLapTime?: { Value?: string; Lap?: number };
  BestLapTimes?: { Value?: string; Lap?: number }[];
  LastLapTime?: TimedValue;
  Stats?: { TimeDiffToFastest?: string; TimeDifftoPositionAhead?: string }[];
}

export interface TimingData {
  Lines?: Record<string, TimingDataLine>;
  SessionPart?: number;
  CutOffTime?: string;
  CutOffPercentage?: string;
  NoEntries?: number[];
  Withheld?: boolean;
}

export interface Stint {
  LapTime?: string;
  LapNumber?: number;
  LapFlags?: number;
  Compound?: string;
  New?: string;
  TyresNotChanged?: string;
  TotalLaps?: number;
  StartLaps?: number;
}

export interface TimingAppData {
  Lines?: Record<string, { RacingNumber?: string; Line?: number; GridPos?: string; Stints?: Stint[] }>;
}

export interface TimingStats {
  Withheld?: boolean;
  SessionType?: string;
  Lines?: Record<
    string,
    {
      Line?: number;
      RacingNumber?: string;
      PersonalBestLapTime?: { Lap?: number; Position?: number; Value?: string };
      BestSectors?: { Position?: number; Value?: string }[];
      BestSpeeds?: Record<string, { Position?: number; Value?: string }>;
    }
  >;
}

export interface Driver {
  RacingNumber?: string;
  BroadcastName?: string;
  FullName?: string;
  Tla?: string;
  Line?: number;
  TeamName?: string;
  TeamColour?: string;
  FirstName?: string;
  LastName?: string;
  Reference?: string;
  HeadshotUrl?: string;
  CountryCode?: string;
  /** Game sessions: the car the player drives. */
  IsPlayer?: boolean;
}

export type DriverList = Record<string, Driver>;

export interface RaceControlMessage {
  Utc?: string;
  Lap?: number;
  Category?: string;
  SubCategory?: string;
  Message?: string;
  Flag?: string;
  Scope?: string;
  Sector?: number;
  RacingNumber?: string;
  Status?: string;
  Mode?: string;
}

export interface RaceControlMessages {
  Messages?: RaceControlMessage[];
}

export interface TrackStatus {
  Status?: string;
  Message?: string;
}

export interface SessionStatus {
  Status?: string;
  Started?: string;
}

export interface LapCount {
  CurrentLap?: number;
  TotalLaps?: number;
}

export interface ExtrapolatedClock {
  Utc?: string;
  Remaining?: string;
  Extrapolating?: boolean;
}

export interface WeatherData {
  AirTemp?: string;
  Humidity?: string;
  Pressure?: string;
  Rainfall?: string;
  TrackTemp?: string;
  WindDirection?: string;
  WindSpeed?: string;
}

export interface TeamRadioCapture {
  Utc?: string;
  RacingNumber?: string;
  Path?: string;
}

export interface TeamRadio {
  Captures?: TeamRadioCapture[];
}

export interface TyreStintSeries {
  Stints?: Record<string, Stint[]>;
}

export interface CurrentTyres {
  Tyres?: Record<string, { Compound?: string; New?: boolean }>;
}

export interface PitLaneTimeCollection {
  PitTimes?: Record<string, { RacingNumber?: string; Duration?: string; Lap?: string }>;
}

export interface PitStopSeries {
  PitTimes?: Record<
    string,
    {
      Timestamp?: string;
      PitStop?: { RacingNumber?: string; PitStopTime?: string; PitLaneTime?: string; Lap?: string };
    }[]
  >;
}

export interface ChampionshipPrediction {
  Drivers?: Record<
    string,
    {
      RacingNumber?: string;
      CurrentPosition?: number;
      PredictedPosition?: number;
      CurrentPoints?: number;
      PredictedPoints?: number;
    }
  >;
  Teams?: Record<
    string,
    {
      TeamName?: string;
      CurrentPosition?: number;
      PredictedPosition?: number;
      CurrentPoints?: number;
      PredictedPoints?: number;
    }
  >;
}

export interface SessionData {
  Series?: { Utc?: string; Lap?: number; QualifyingPart?: number }[];
  StatusSeries?: { Utc?: string; TrackStatus?: string; SessionStatus?: string }[];
}

export interface LapSeries {
  [racingNumber: string]: { RacingNumber?: string; LapPosition?: string[] };
}

export interface TopThree {
  Withheld?: boolean;
  Lines?: {
    Position?: string;
    RacingNumber?: string;
    Tla?: string;
    LapTime?: string;
    DiffToAhead?: string;
  }[];
}

export interface Heartbeat {
  Utc?: string;
}

export interface TlaRcm {
  Timestamp?: string;
  Message?: string;
}

/** Game sessions: what the car reports that the broadcast doesn't (F1 25 telemetry). */
export interface GameCar {
  /** An online player who keeps their telemetry private: the rest is empty. */
  Restricted?: boolean;
  Fuel?: { Kg: number; Laps: number; Mix: number };
  /** Battery charge (0..1), deploy mode, and MJ harvested and deployed this lap. */
  Ers?: { Store: number; Mode: number; Harvested: number; Deployed: number };
  Drs?: { Allowed: boolean; Fault: boolean };
  /** Wheel arrays: rear left, rear right, front left, front right. */
  Tyres?: {
    Compound: string;
    Visual: string;
    Age: number;
    Wear: number[];
    Damage: number[];
    Blisters: number[];
    Surface: number[];
    Inner: number[];
    Pressure: number[];
  };
  Brakes?: { Temp: number[]; Damage: number[] };
  /** Damage in %. */
  Damage?: {
    FrontLeftWing: number;
    FrontRightWing: number;
    RearWing: number;
    Floor: number;
    Diffuser: number;
    Sidepod: number;
    Gearbox: number;
    Engine: number;
    EngineBlown: boolean;
    EngineSeized: boolean;
  };
  /** Power unit wear in %. */
  Wear?: { ICE: number; MGUH: number; MGUK: number; ES: number; CE: number; TC: number };
  EngineTemp?: number;
}

export interface GameCarStatus {
  Cars?: Record<string, GameCar>;
}

/** Game sessions: the player's car setup. Pairs are front, rear; tyre pressures rear left, rear right, front left, front right. */
export interface GameSetup {
  FrontWing: number;
  RearWing: number;
  /** Differential adjustment on and off throttle, %. */
  DiffOn: number;
  DiffOff: number;
  /** Degrees. */
  Camber: [number, number];
  Toe: [number, number];
  Suspension: [number, number];
  AntiRollBar: [number, number];
  RideHeight: [number, number];
  /** %. */
  BrakePressure: number;
  /** % to the front. */
  BrakeBias: number;
  EngineBraking: number;
  /** PSI. */
  TyrePressure: [number, number, number, number];
  Ballast: number;
  /** Kg of fuel at the start. */
  Fuel: number;
}

/** Game sessions: the track's outline, learned from where the cars drive (in position units). */
export interface GameTrack {
  TrackId?: number;
  /** Metres. */
  Length?: number;
  X?: number[];
  Y?: number[];
  /** Where sectors 2 and 3 start, as fractions of the lap. */
  Sectors?: number[];
  /** Where the marshal zones start, as fractions of the lap. */
  Zones?: number[];
  /** Share of the lap the outline covers (0..1). */
  Coverage?: number;
  /**
   * The real circuit (MultiViewer's outline, F1's circuit key) fitted onto the game's coordinates;
   * the learned outline above stays as the fallback.
   */
  Circuit?: GameCircuitFit;
}

export interface GameCircuitFit {
  Key: number;
  Year: number;
  /** Game positions to the circuit's: x' = a·x + b·y + e, y' = c·x + d·y + f, as [a, b, c, d, e, f]. */
  Transform: number[];
  /** Where the game's line is on the circuit's outline, as a fraction of its length. */
  Offset: number;
  /** The game's lap runs the outline backwards (reverse layouts). */
  Reverse: boolean;
  /** How far the cars' line is from the outline after the fit (position units, 1/10 m). */
  Rms: number;
}

/** All merged topics. Telemetry (car data, positions) lives outside this, see telemetry.ts. */
export interface Topics {
  Heartbeat: Heartbeat;
  SessionInfo: SessionInfo;
  SessionStatus: SessionStatus;
  SessionData: SessionData;
  TrackStatus: TrackStatus;
  LapCount: LapCount;
  ExtrapolatedClock: ExtrapolatedClock;
  TimingData: TimingData;
  TimingAppData: TimingAppData;
  TimingStats: TimingStats;
  DriverList: DriverList;
  RaceControlMessages: RaceControlMessages;
  WeatherData: WeatherData;
  TeamRadio: TeamRadio;
  TyreStintSeries: TyreStintSeries;
  CurrentTyres: CurrentTyres;
  PitLaneTimeCollection: PitLaneTimeCollection;
  PitStopSeries: PitStopSeries;
  ChampionshipPrediction: ChampionshipPrediction;
  LapSeries: LapSeries;
  TopThree: TopThree;
  TlaRcm: TlaRcm;
  GameCarStatus: GameCarStatus;
  GameSetup: GameSetup;
  GameTrack: GameTrack;
}

export type TopicName = keyof Topics;

export const TOPIC_NAMES: readonly TopicName[] = [
  'Heartbeat',
  'SessionInfo',
  'SessionStatus',
  'SessionData',
  'TrackStatus',
  'LapCount',
  'ExtrapolatedClock',
  'TimingData',
  'TimingAppData',
  'TimingStats',
  'DriverList',
  'RaceControlMessages',
  'WeatherData',
  'TeamRadio',
  'TyreStintSeries',
  'CurrentTyres',
  'PitLaneTimeCollection',
  'PitStopSeries',
  'ChampionshipPrediction',
  'LapSeries',
  'TopThree',
  'TlaRcm',
  'GameCarStatus',
  'GameSetup',
  'GameTrack',
];

/** Topics only game sessions have; F1's feed doesn't know them. */
export const GAME_TOPICS: readonly TopicName[] = ['GameCarStatus', 'GameSetup', 'GameTrack'];

/** Topics we subscribe to on the live feed (`.z` topics are compressed telemetry). */
export const LIVE_SUBSCRIBE_TOPICS: readonly string[] = [
  ...TOPIC_NAMES.filter((t) => !GAME_TOPICS.includes(t)),
  'CarData.z',
  'Position.z',
];

/** Compact telemetry topics used internally (see telemetry.ts). */
export type TelemetryTopic = 'TelemetryCar' | 'TelemetryPos';

/** One entry of a session timeline. `t` is UTC epoch ms on F1's clock. */
export interface FeedEvent {
  t: number;
  topic: TopicName | TelemetryTopic;
  data: unknown;
  /** When true the data is a complete topic state that replaces (not merges into) the current one. */
  full?: boolean;
}

export function isTopicName(name: string): name is TopicName {
  return (TOPIC_NAMES as readonly string[]).includes(name);
}
