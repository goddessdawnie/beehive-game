export function selectFitbitReading(payload, deviceName) {
  if (!Array.isArray(payload?.pairedDevices) || payload.nextPageToken) return null;
  const trackers = payload.pairedDevices.filter(device =>
    device?.deviceType === "TRACKER" && (!deviceName || device.name === deviceName));
  if (trackers.length !== 1) return null;
  const device = trackers[0];
  if (!Number.isInteger(device.batteryLevel) || device.batteryLevel < 0 ||
      device.batteryLevel > 100 || typeof device.lastSyncTime !== "string" ||
      !Number.isFinite(Date.parse(device.lastSyncTime))) return null;
  return { level: device.batteryLevel, syncedAt: device.lastSyncTime };
}
