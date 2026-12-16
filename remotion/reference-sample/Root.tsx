import { Composition } from "remotion";
import { REF_SIZE, RefSample, type RefSampleProps } from "./RefSample";

// SAMPLE ONLY: its own Remotion entry so the production Root stays untouched.
const EMPTY: RefSampleProps = { duration_s: 2, person: { src: "person.webm" }, beats: [], whips: [], washes: [], shots: [], zooms: [] };

export function RefRoot() {
  return (
    <Composition
      id="RefSample"
      component={RefSample}
      width={REF_SIZE.width}
      height={REF_SIZE.height}
      fps={REF_SIZE.fps}
      durationInFrames={Math.ceil(EMPTY.duration_s * REF_SIZE.fps)}
      defaultProps={EMPTY}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.duration_s * REF_SIZE.fps) })}
    />
  );
}
