// All display copy lives here, including accessible names and validation messages.
export const copy = {
  name: "The second exam",
  source: "HUD’s recipe",
  sourceTitle: "Open the pinned Fireworks arithmetic recipe on GitHub",
  pause: "Pause",
  play: "Play",
  next: "Next",
  result(r) {
    const n = r.repeated, total = r.startPractice;
    if (!n) return total === 1 ? ["The practice question", "stays off the test."] : [`None of the ${total} practice questions`, "return on the test."];
    if (total === 1) return ["The practice question", "returns on the test."];
    return [n === total ? `All ${n} practice questions` : `${n} of ${total} practice questions`,
            n === 1 ? "returns on the test." : "return on the test."];
  },
  description(r) {
    if (r.mode === "quick") return `Resume with ${r.practice} practice questions. Test size ${r.startExam} → ${r.exam}.`;
    if (r.mode === "fixed") return `Same list on resume. Test size ${r.startExam} → ${r.exam}.`;
    if (r.startExam===r.exam) return `Resume with HUD’s original ${r.exam}-question test.`;
    const action = r.startExam<r.exam ? "grow" : "shrink";
    return `On resume, ${action} the sample test from ${r.startExam} to ${r.exam}.`;
  },
  practice: "Practice",
  test: "Test",
  item: n => `#${n}`,
  expression: ([a,b]) => `${a} × ${b}`,
  illustration: ([i,a,j,b]) => `Practice question ${i} is ${a.join(' times ')}. Test question ${j} is ${b.join(' times ')}.`,
  size: "Test size",
  slide: "Change test size on resume",
  original: n => `Original ${n}`,
  larger: n => `Larger ${n}`,
  seed: "Seed",
  training: "Practice",
  trainingHint: "Practice questions on resume",
  resumed: "On resume",
  scenario: "Starting setup",
  modes: {draw:"Fresh draw",quick:"Short run",fixed:"Fixed list"},
  loading: "Loading Python in this browser",
  recorded: "Saved example",
  working: "Recomputing…",
  bootError: "Couldn’t open the saved example. Reload to try again.",
  ready: "Python",
  error: "Python didn’t load. Showing a saved example.",
  retry: "Retry",
  invalid: "Use a whole seed and positive counts. Previous result shown.",
  limit: max => `Keep each run within ${max.toLocaleString("en-US")} questions here. Previous result shown.`,
  note: "Each split is clean. Simulated resume. Scores unmeasured. HUD didn’t commission this.",
};
