import assert from "node:assert/strict";
import test from "node:test";
import { microphoneHelp, startPracticeRecorder } from "./practiceRecorder";

test("distinguishes access, missing input, and a busy device without exposing browser details", () => {
  const blocked = new DOMException("private details", "NotAllowedError");
  assert.match(microphoneHelp(blocked, true), /Android Settings/);
  assert.doesNotMatch(microphoneHelp(blocked, false), /Android|private details/);
  assert.match(microphoneHelp({ name: "NotFoundError" }, true), /No microphone/);
  assert.match(microphoneHelp({ name: "NotReadableError" }, true), /call or app/);
  assert.doesNotMatch(microphoneHelp(new Error("private details"), true), /private details/);
});

for (const failure of ["none", "probe", "constructor", "start", "both"]) {
  test(`recorder startup with failure at ${failure}`, (t) => {
    const stream = {} as MediaStream;
    const attempts: Array<string | undefined> = [];
    class TestRecorder {
      static isTypeSupported() {
        if (failure === "probe") throw new Error("Cannot probe formats");
        return true;
      }

      constructor(input: MediaStream, options?: MediaRecorderOptions) {
        assert.equal(input, stream);
        attempts.push(options?.mimeType);
        if (options && failure === "constructor") throw new Error("Unsupported format");
      }

      start(interval?: number) {
        if (failure === "both" || (interval && failure === "start")) throw new Error("Cannot start");
      }
    }
    const original = Object.getOwnPropertyDescriptor(globalThis, "MediaRecorder");
    t.after(() => {
      if (original) Object.defineProperty(globalThis, "MediaRecorder", original);
      else Reflect.deleteProperty(globalThis, "MediaRecorder");
    });
    Object.defineProperty(globalThis, "MediaRecorder", { value: TestRecorder, configurable: true });
    if (failure === "both") assert.throws(() => startPracticeRecorder(stream), /Cannot start/);
    else assert.ok(startPracticeRecorder(stream) instanceof TestRecorder);
    const preferred = "audio/webm;codecs=opus";
    if (failure === "none") assert.deepEqual(attempts, [preferred]);
    else if (failure === "probe") assert.deepEqual(attempts, [undefined]);
    else assert.deepEqual(attempts, [preferred, undefined]);
  });
}
