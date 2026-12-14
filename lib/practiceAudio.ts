// Browser recordings carry no filename or MIME type in the base64 request.
export function createPracticeAudioFile(audio: Buffer): File {
  if (audio.toString("latin1", 0, 4) === "OggS") {
    return new File([audio], "audio.ogg", { type: "audio/ogg" });
  }
  // MP4 starts with the box size, followed by the file type box identifier.
  if (audio.toString("latin1", 4, 8) === "ftyp") {
    return new File([audio], "audio.mp4", { type: "audio/mp4" });
  }
  return new File([audio], "audio.webm", { type: "audio/webm" });
}
