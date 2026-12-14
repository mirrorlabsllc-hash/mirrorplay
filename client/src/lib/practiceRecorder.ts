export function microphoneHelp(error: unknown, android: boolean): string {
  const name = error && typeof error === "object" && "name" in error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return android
        ? "Allow the mic for this site in your browser. In Android Settings, check Apps → your browser → Permissions → Microphone."
        : "Allow microphone access for this site and for your browser in device settings, then retry.";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "No microphone was detected. Check your device or disconnect your headset, then retry.";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "The microphone couldn’t start. Check that mic access is on and close any call or app that may be using it, then retry.";
    default:
      return "Your browser couldn’t open the microphone. Check site permissions or open Mirror Play directly in your browser.";
  }
}

export function startPracticeRecorder(stream: MediaStream): MediaRecorder {
  // Some mobile browsers advertise a format but reject it during setup.
  // The default encoder can still use the same stream without a second prompt.
  try {
    const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]
      .find(type => MediaRecorder.isTypeSupported?.(type));
    if (mimeType) {
      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.start(100);
      return recorder;
    }
  } catch {
    // Fall through to the browser's default format and chunk timing.
  }
  const recorder = new MediaRecorder(stream);
  recorder.start();
  return recorder;
}
