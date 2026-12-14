import assert from "node:assert/strict";
import test from "node:test";
import { createPracticeAudioFile } from "./practiceAudio.js";

for (const [description, header, extension] of [
  ["MP4 file type box", "000000186674797069736f6d", "mp4"],
  ["Ogg page", "4f6767530002", "ogg"],
  ["WebM header", "1a45dfa3", "webm"],
  ["signatures at incorrect offsets", "667479704f676753", "webm"],
] as const) {
  test(`${description} preserves the audio bytes and uses ${extension}`, async () => {
    const audio = Buffer.from(header, "hex");
    const file = createPracticeAudioFile(audio);
    assert.equal(file.name, `audio.${extension}`);
    assert.equal(file.type, `audio/${extension}`);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), audio);
  });
}
