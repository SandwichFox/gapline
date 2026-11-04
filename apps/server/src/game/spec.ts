// EA SPORTS F1 25 UDP telemetry (packet format 2025), the structs as EA's specification declares
// them, field by field and in order (without the m_ prefix). All are packed and little-endian.
// Wheel arrays are ordered rear left, rear right, front left, front right.

import type { Struct } from './struct';

export const PACKET_FORMAT = 2025;
export const CARS = 22;

export const PacketHeader = [
  ['packetFormat', 'u16'], // 2025
  ['gameYear', 'u8'], // 25
  ['gameMajorVersion', 'u8'],
  ['gameMinorVersion', 'u8'],
  ['packetVersion', 'u8'],
  ['packetId', 'u8'],
  ['sessionUID', 'u64'],
  ['sessionTime', 'f32'],
  ['frameIdentifier', 'u32'],
  ['overallFrameIdentifier', 'u32'],
  ['playerCarIndex', 'u8'],
  ['secondaryPlayerCarIndex', 'u8'], // 255 if no second player
] as const satisfies Struct;

export const CarMotionData = [
  ['worldPositionX', 'f32'],
  ['worldPositionY', 'f32'],
  ['worldPositionZ', 'f32'],
  ['worldVelocityX', 'f32'],
  ['worldVelocityY', 'f32'],
  ['worldVelocityZ', 'f32'],
  ['worldForwardDirX', 'i16'],
  ['worldForwardDirY', 'i16'],
  ['worldForwardDirZ', 'i16'],
  ['worldRightDirX', 'i16'],
  ['worldRightDirY', 'i16'],
  ['worldRightDirZ', 'i16'],
  ['gForceLateral', 'f32'],
  ['gForceLongitudinal', 'f32'],
  ['gForceVertical', 'f32'],
  ['yaw', 'f32'],
  ['pitch', 'f32'],
  ['roll', 'f32'],
] as const satisfies Struct;

export const PacketMotionData = [
  ['header', PacketHeader],
  ['carMotionData', CarMotionData, CARS],
] as const satisfies Struct;

export const MarshalZone = [
  ['zoneStart', 'f32'], // fraction (0..1) of the lap
  ['zoneFlag', 'i8'], // -1 invalid, 0 none, 1 green, 2 blue, 3 yellow
] as const satisfies Struct;

export const WeatherForecastSample = [
  ['sessionType', 'u8'],
  ['timeOffset', 'u8'],
  ['weather', 'u8'],
  ['trackTemperature', 'i8'],
  ['trackTemperatureChange', 'i8'],
  ['airTemperature', 'i8'],
  ['airTemperatureChange', 'i8'],
  ['rainPercentage', 'u8'],
] as const satisfies Struct;

export const PacketSessionData = [
  ['header', PacketHeader],
  ['weather', 'u8'], // 0 clear, 1 light cloud, 2 overcast, 3 light rain, 4 heavy rain, 5 storm
  ['trackTemperature', 'i8'],
  ['airTemperature', 'i8'],
  ['totalLaps', 'u8'],
  ['trackLength', 'u16'], // metres
  ['sessionType', 'u8'],
  ['trackId', 'i8'], // -1 unknown
  ['formula', 'u8'],
  ['sessionTimeLeft', 'u16'], // seconds
  ['sessionDuration', 'u16'],
  ['pitSpeedLimit', 'u8'],
  ['gamePaused', 'u8'],
  ['isSpectating', 'u8'],
  ['spectatorCarIndex', 'u8'],
  ['sliProNativeSupport', 'u8'],
  ['numMarshalZones', 'u8'],
  ['marshalZones', MarshalZone, 21],
  ['safetyCarStatus', 'u8'], // 0 none, 1 full, 2 virtual, 3 formation lap
  ['networkGame', 'u8'],
  ['numWeatherForecastSamples', 'u8'],
  ['weatherForecastSamples', WeatherForecastSample, 64],
  ['forecastAccuracy', 'u8'],
  ['aiDifficulty', 'u8'],
  ['seasonLinkIdentifier', 'u32'],
  ['weekendLinkIdentifier', 'u32'],
  ['sessionLinkIdentifier', 'u32'],
  ['pitStopWindowIdealLap', 'u8'],
  ['pitStopWindowLatestLap', 'u8'],
  ['pitStopRejoinPosition', 'u8'],
  ['steeringAssist', 'u8'],
  ['brakingAssist', 'u8'],
  ['gearboxAssist', 'u8'],
  ['pitAssist', 'u8'],
  ['pitReleaseAssist', 'u8'],
  ['ERSAssist', 'u8'],
  ['DRSAssist', 'u8'],
  ['dynamicRacingLine', 'u8'],
  ['dynamicRacingLineType', 'u8'],
  ['gameMode', 'u8'],
  ['ruleSet', 'u8'],
  ['timeOfDay', 'u32'],
  ['sessionLength', 'u8'],
  ['speedUnitsLeadPlayer', 'u8'],
  ['temperatureUnitsLeadPlayer', 'u8'],
  ['speedUnitsSecondaryPlayer', 'u8'],
  ['temperatureUnitsSecondaryPlayer', 'u8'],
  ['numSafetyCarPeriods', 'u8'],
  ['numVirtualSafetyCarPeriods', 'u8'],
  ['numRedFlagPeriods', 'u8'],
  ['equalCarPerformance', 'u8'],
  ['recoveryMode', 'u8'],
  ['flashbackLimit', 'u8'],
  ['surfaceType', 'u8'],
  ['lowFuelMode', 'u8'],
  ['raceStarts', 'u8'],
  ['tyreTemperature', 'u8'],
  ['pitLaneTyreSim', 'u8'],
  ['carDamage', 'u8'],
  ['carDamageRate', 'u8'],
  ['collisions', 'u8'],
  ['collisionsOffForFirstLapOnly', 'u8'],
  ['mpUnsafePitRelease', 'u8'],
  ['mpOffForGriefing', 'u8'],
  ['cornerCuttingStringency', 'u8'],
  ['parcFermeRules', 'u8'],
  ['pitStopExperience', 'u8'],
  ['safetyCar', 'u8'],
  ['safetyCarExperience', 'u8'],
  ['formationLap', 'u8'],
  ['formationLapExperience', 'u8'],
  ['redFlags', 'u8'],
  ['affectsLicenceLevelSolo', 'u8'],
  ['affectsLicenceLevelMP', 'u8'],
  ['numSessionsInWeekend', 'u8'],
  ['weekendStructure', 'u8', 12],
  ['sector2LapDistanceStart', 'f32'], // metres
  ['sector3LapDistanceStart', 'f32'],
] as const satisfies Struct;

export const LapData = [
  ['lastLapTimeInMS', 'u32'],
  ['currentLapTimeInMS', 'u32'],
  ['sector1TimeMSPart', 'u16'],
  ['sector1TimeMinutesPart', 'u8'],
  ['sector2TimeMSPart', 'u16'],
  ['sector2TimeMinutesPart', 'u8'],
  ['deltaToCarInFrontMSPart', 'u16'],
  ['deltaToCarInFrontMinutesPart', 'u8'],
  ['deltaToRaceLeaderMSPart', 'u16'],
  ['deltaToRaceLeaderMinutesPart', 'u8'],
  ['lapDistance', 'f32'], // metres around the lap; negative before the line is first crossed
  ['totalDistance', 'f32'],
  ['safetyCarDelta', 'f32'],
  ['carPosition', 'u8'],
  ['currentLapNum', 'u8'],
  ['pitStatus', 'u8'], // 0 none, 1 pitting, 2 in the pit area
  ['numPitStops', 'u8'],
  ['sector', 'u8'], // 0..2
  ['currentLapInvalid', 'u8'],
  ['penalties', 'u8'], // seconds of time penalties
  ['totalWarnings', 'u8'],
  ['cornerCuttingWarnings', 'u8'],
  ['numUnservedDriveThroughPens', 'u8'],
  ['numUnservedStopGoPens', 'u8'],
  ['gridPosition', 'u8'],
  ['driverStatus', 'u8'], // 0 garage, 1 flying lap, 2 in lap, 3 out lap, 4 on track
  ['resultStatus', 'u8'], // 0 invalid, 1 inactive, 2 active, 3 finished, 4 DNF, 5 DSQ, 6 not classified, 7 retired
  ['pitLaneTimerActive', 'u8'],
  ['pitLaneTimeInLaneInMS', 'u16'],
  ['pitStopTimerInMS', 'u16'],
  ['pitStopShouldServePen', 'u8'],
  ['speedTrapFastestSpeed', 'f32'], // km/h
  ['speedTrapFastestLap', 'u8'], // 255 = not set
] as const satisfies Struct;

export const PacketLapData = [
  ['header', PacketHeader],
  ['lapData', LapData, CARS],
  ['timeTrialPBCarIdx', 'u8'],
  ['timeTrialRivalCarIdx', 'u8'],
] as const satisfies Struct;

/** The event packet: a code, then a 12-byte union of details (see events in packets.ts). */
export const PacketEventData = [
  ['header', PacketHeader],
  ['eventStringCode', 'str', 4],
  ['eventDetails', 'u8', 12],
] as const satisfies Struct;

export const LiveryColour = [
  ['red', 'u8'],
  ['green', 'u8'],
  ['blue', 'u8'],
] as const satisfies Struct;

export const ParticipantData = [
  ['aiControlled', 'u8'],
  ['driverId', 'u8'], // 255 if a network human
  ['networkId', 'u8'],
  ['teamId', 'u8'],
  ['myTeam', 'u8'],
  ['raceNumber', 'u8'],
  ['nationality', 'u8'],
  ['name', 'str', 32], // UTF-8, null terminated
  ['yourTelemetry', 'u8'], // 0 restricted, 1 public
  ['showOnlineNames', 'u8'],
  ['techLevel', 'u16'],
  ['platform', 'u8'],
  ['numColours', 'u8'],
  ['liveryColours', LiveryColour, 4],
] as const satisfies Struct;

export const PacketParticipantsData = [
  ['header', PacketHeader],
  ['numActiveCars', 'u8'],
  ['participants', ParticipantData, CARS],
] as const satisfies Struct;

export const CarTelemetryData = [
  ['speed', 'u16'], // km/h
  ['throttle', 'f32'], // 0..1
  ['steer', 'f32'],
  ['brake', 'f32'], // 0..1
  ['clutch', 'u8'],
  ['gear', 'i8'], // -1 reverse, 0 neutral
  ['engineRPM', 'u16'],
  ['drs', 'u8'], // 0 off, 1 on
  ['revLightsPercent', 'u8'],
  ['revLightsBitValue', 'u16'],
  ['brakesTemperature', 'u16', 4], // °C
  ['tyresSurfaceTemperature', 'u8', 4],
  ['tyresInnerTemperature', 'u8', 4],
  ['engineTemperature', 'u16'],
  ['tyresPressure', 'f32', 4], // psi
  ['surfaceType', 'u8', 4],
] as const satisfies Struct;

export const PacketCarTelemetryData = [
  ['header', PacketHeader],
  ['carTelemetryData', CarTelemetryData, CARS],
  ['mfdPanelIndex', 'u8'],
  ['mfdPanelIndexSecondaryPlayer', 'u8'],
  ['suggestedGear', 'i8'],
] as const satisfies Struct;

export const CarSetupData = [
  ['frontWing', 'u8'],
  ['rearWing', 'u8'],
  ['onThrottle', 'u8'], // differential adjustment on throttle, %
  ['offThrottle', 'u8'], // differential adjustment off throttle, %
  ['frontCamber', 'f32'], // degrees
  ['rearCamber', 'f32'],
  ['frontToe', 'f32'],
  ['rearToe', 'f32'],
  ['frontSuspension', 'u8'],
  ['rearSuspension', 'u8'],
  ['frontAntiRollBar', 'u8'],
  ['rearAntiRollBar', 'u8'],
  ['frontSuspensionHeight', 'u8'],
  ['rearSuspensionHeight', 'u8'],
  ['brakePressure', 'u8'], // %
  ['brakeBias', 'u8'], // % to the front
  ['engineBraking', 'u8'], // %
  ['rearLeftTyrePressure', 'f32'], // PSI
  ['rearRightTyrePressure', 'f32'],
  ['frontLeftTyrePressure', 'f32'],
  ['frontRightTyrePressure', 'f32'],
  ['ballast', 'u8'],
  ['fuelLoad', 'f32'], // kg
] as const satisfies Struct;

export const PacketCarSetupData = [
  ['header', PacketHeader],
  ['carSetups', CarSetupData, CARS],
  ['nextFrontWingValue', 'f32'],
] as const satisfies Struct;

export const CarStatusData = [
  ['tractionControl', 'u8'],
  ['antiLockBrakes', 'u8'],
  ['fuelMix', 'u8'], // 0 lean, 1 standard, 2 rich, 3 max
  ['frontBrakeBias', 'u8'],
  ['pitLimiterStatus', 'u8'],
  ['fuelInTank', 'f32'], // kg
  ['fuelCapacity', 'f32'],
  ['fuelRemainingLaps', 'f32'],
  ['maxRPM', 'u16'],
  ['idleRPM', 'u16'],
  ['maxGears', 'u8'],
  ['drsAllowed', 'u8'],
  ['drsActivationDistance', 'u16'], // metres; 0 = not available
  ['actualTyreCompound', 'u8'],
  ['visualTyreCompound', 'u8'], // 16 soft, 17 medium, 18 hard, 7 inter, 8 wet
  ['tyresAgeLaps', 'u8'],
  ['vehicleFiaFlags', 'i8'], // -1 invalid, 0 none, 1 green, 2 blue, 3 yellow
  ['enginePowerICE', 'f32'], // W
  ['enginePowerMGUK', 'f32'],
  ['ersStoreEnergy', 'f32'], // J (4 MJ full)
  ['ersDeployMode', 'u8'], // 0 none, 1 medium, 2 hotlap, 3 overtake
  ['ersHarvestedThisLapMGUK', 'f32'],
  ['ersHarvestedThisLapMGUH', 'f32'],
  ['ersDeployedThisLap', 'f32'],
  ['networkPaused', 'u8'],
] as const satisfies Struct;

export const PacketCarStatusData = [
  ['header', PacketHeader],
  ['carStatusData', CarStatusData, CARS],
] as const satisfies Struct;

export const FinalClassificationData = [
  ['position', 'u8'],
  ['numLaps', 'u8'],
  ['gridPosition', 'u8'],
  ['points', 'u8'],
  ['numPitStops', 'u8'],
  ['resultStatus', 'u8'],
  ['resultReason', 'u8'],
  ['bestLapTimeInMS', 'u32'],
  ['totalRaceTime', 'f64'], // seconds, without penalties
  ['penaltiesTime', 'u8'],
  ['numPenalties', 'u8'],
  ['numTyreStints', 'u8'],
  ['tyreStintsActual', 'u8', 8],
  ['tyreStintsVisual', 'u8', 8],
  ['tyreStintsEndLaps', 'u8', 8],
] as const satisfies Struct;

export const PacketFinalClassificationData = [
  ['header', PacketHeader],
  ['numCars', 'u8'],
  ['classificationData', FinalClassificationData, CARS],
] as const satisfies Struct;

export const CarDamageData = [
  ['tyresWear', 'f32', 4], // %
  ['tyresDamage', 'u8', 4],
  ['brakesDamage', 'u8', 4],
  ['tyreBlisters', 'u8', 4],
  ['frontLeftWingDamage', 'u8'],
  ['frontRightWingDamage', 'u8'],
  ['rearWingDamage', 'u8'],
  ['floorDamage', 'u8'],
  ['diffuserDamage', 'u8'],
  ['sidepodDamage', 'u8'],
  ['drsFault', 'u8'],
  ['ersFault', 'u8'],
  ['gearBoxDamage', 'u8'],
  ['engineDamage', 'u8'],
  ['engineMGUHWear', 'u8'],
  ['engineESWear', 'u8'],
  ['engineCEWear', 'u8'],
  ['engineICEWear', 'u8'],
  ['engineMGUKWear', 'u8'],
  ['engineTCWear', 'u8'],
  ['engineBlown', 'u8'],
  ['engineSeized', 'u8'],
] as const satisfies Struct;

export const PacketCarDamageData = [
  ['header', PacketHeader],
  ['carDamageData', CarDamageData, CARS],
] as const satisfies Struct;

export const LapHistoryData = [
  ['lapTimeInMS', 'u32'],
  ['sector1TimeMSPart', 'u16'],
  ['sector1TimeMinutesPart', 'u8'],
  ['sector2TimeMSPart', 'u16'],
  ['sector2TimeMinutesPart', 'u8'],
  ['sector3TimeMSPart', 'u16'],
  ['sector3TimeMinutesPart', 'u8'],
  ['lapValidBitFlags', 'u8'], // 1 lap, 2 sector 1, 4 sector 2, 8 sector 3 valid
] as const satisfies Struct;

export const TyreStintHistoryData = [
  ['endLap', 'u8'], // 255 = current tyre
  ['tyreActualCompound', 'u8'],
  ['tyreVisualCompound', 'u8'],
] as const satisfies Struct;

export const PacketSessionHistoryData = [
  ['header', PacketHeader],
  ['carIdx', 'u8'],
  ['numLaps', 'u8'],
  ['numTyreStints', 'u8'],
  ['bestLapTimeLapNum', 'u8'],
  ['bestSector1LapNum', 'u8'],
  ['bestSector2LapNum', 'u8'],
  ['bestSector3LapNum', 'u8'],
  ['lapHistoryData', LapHistoryData, 100],
  ['tyreStintsHistoryData', TyreStintHistoryData, 8],
] as const satisfies Struct;

/** The details of each event (the union in PacketEventData); events not listed carry none. */
export const EventDetails = {
  FTLP: [
    ['vehicleIdx', 'u8'],
    ['lapTime', 'f32'], // seconds
  ],
  RTMT: [
    ['vehicleIdx', 'u8'],
    ['reason', 'u8'],
  ],
  DRSD: [['reason', 'u8']], // 0 wet track, 1 safety car, 2 red flag, 3 minimum lap not reached
  TMPT: [['vehicleIdx', 'u8']],
  RCWN: [['vehicleIdx', 'u8']],
  PENA: [
    ['penaltyType', 'u8'],
    ['infringementType', 'u8'],
    ['vehicleIdx', 'u8'],
    ['otherVehicleIdx', 'u8'],
    ['time', 'u8'], // seconds, 255 = none
    ['lapNum', 'u8'],
    ['placesGained', 'u8'],
  ],
  SPTP: [
    ['vehicleIdx', 'u8'],
    ['speed', 'f32'],
    ['isOverallFastestInSession', 'u8'],
    ['isDriverFastestInSession', 'u8'],
    ['fastestVehicleIdxInSession', 'u8'],
    ['fastestSpeedInSession', 'f32'],
  ],
  STLG: [['numLights', 'u8']],
  DTSV: [['vehicleIdx', 'u8']],
  SGSV: [
    ['vehicleIdx', 'u8'],
    ['stopTime', 'f32'],
  ],
  FLBK: [
    ['flashbackFrameIdentifier', 'u32'],
    ['flashbackSessionTime', 'f32'],
  ],
  BUTN: [['buttonStatus', 'u32']],
  OVTK: [
    ['overtakingVehicleIdx', 'u8'],
    ['beingOvertakenVehicleIdx', 'u8'],
  ],
  SCAR: [
    ['safetyCarType', 'u8'], // 0 none, 1 full, 2 virtual, 3 formation lap
    ['eventType', 'u8'], // 0 deployed, 1 returning, 2 returned, 3 resume race
  ],
  COLL: [
    ['vehicle1Idx', 'u8'],
    ['vehicle2Idx', 'u8'],
  ],
} as const satisfies Record<string, Struct>;
