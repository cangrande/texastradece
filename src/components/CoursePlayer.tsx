"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { postJson } from "./api";
import { Markdown } from "./Markdown";
import type { CourseState } from "@/lib/course";

type Lesson = { id: string; title: string; topic: string; body_markdown: string; review_status: string };
type Question = { id: string; prompt: string; options: string[] };
type QuizResult = { passed: boolean; correct: number; total: number; results: { correct: boolean; explanation: string | null }[] };

const BEAT_MS = 15_000;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function CoursePlayer({ initial, approved, name }: { initial: CourseState; approved: boolean; name: string }) {
  const [state, setState] = useState(initial);
  const firstOpen = initial.lessons.find((l) => l.unlocked && !l.completed) ?? initial.lessons[0];
  const [activeId, setActiveId] = useState(initial.currentLessonId && initial.lessons.find((l) => l.id === initial.currentLessonId && l.unlocked) ? initial.currentLessonId : firstOpen.id);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [visible, setVisible] = useState(true);
  const [serverSecs, setServerSecs] = useState(0);
  const [syncedAt, setSyncedAt] = useState(Date.now());
  const [tick, setTick] = useState(0);
  const [note, setNote] = useState("");
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [quizError, setQuizError] = useState("");

  const active = state.lessons.find((l) => l.id === activeId)!;
  const running = state.status === "in_progress" && active.unlocked && !active.timeMet;
  const runningRef = useRef(running);
  runningRef.current = running;

  const refresh = useCallback(async () => {
    const res = await fetch("/api/course", { credentials: "same-origin" });
    const data = (await res.json()) as any;
    if (data.ok) setState(data.state);
    return data.ok ? (data.state as CourseState) : null;
  }, []);

  // load lesson body
  useEffect(() => {
    setLesson(null);
    setQuestions(null);
    setQuizResult(null);
    setQuizError("");
    fetch(`/api/lesson/${encodeURIComponent(activeId)}`, { credentials: "same-origin" })
      .then((r) => r.json() as Promise<any>)
      .then((d) => d.ok && setLesson(d.lesson));
    const l = state.lessons.find((x) => x.id === activeId);
    setServerSecs(l?.accumulatedSeconds ?? 0);
    setSyncedAt(Date.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  // 15s heartbeat, only while the tab is visible. Hidden tab sends a pause and stops the timer.
  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible");
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (!running || !visible) return;
    let stopped = false;
    const beat = async () => {
      if (stopped || document.visibilityState !== "visible" || !runningRef.current) return;
      const { data } = await postJson<{ accumulated: number; lessonTimeMet: boolean; credited: number; reason?: string }>("/api/progress/heartbeat", { lessonId: activeId, event: "beat" });
      if (stopped) return;
      if (typeof data.accumulated === "number") {
        setServerSecs(data.accumulated);
        setSyncedAt(Date.now());
      }
      setNote(data.reason === "gap_too_large_no_credit" ? "Timer restarted: the gap since the last check was too long, so that time was not counted." : "");
      if (data.lessonTimeMet) await refresh();
    };
    beat();
    const t = setInterval(beat, BEAT_MS);
    return () => {
      stopped = true;
      clearInterval(t);
      void fetch("/api/progress/heartbeat", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ lessonId: activeId, event: "pause" }) });
    };
  }, [running, visible, activeId, refresh]);

  // smooth on-screen counter (display only; the server is the source of truth)
  useEffect(() => {
    if (!running || !visible) return;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [running, visible]);

  const interp = running && visible ? Math.min(Math.floor((Date.now() - syncedAt) / 1000), 15) : 0;
  void tick;
  const shown = Math.min(active.requiredSeconds, Math.max(serverSecs, active.accumulatedSeconds) + interp);
  const pct = Math.round((shown / active.requiredSeconds) * 100);
  const totalPct = Math.round((state.totalSeconds / state.requiredTotal) * 100);

  async function openQuiz() {
    setQuizError("");
    setQuizResult(null);
    const res = await fetch(`/api/quiz?lessonId=${encodeURIComponent(activeId)}`, { credentials: "same-origin" });
    const d = (await res.json()) as any;
    if (!d.ok) return setQuizError(d.error ?? "Quiz unavailable.");
    setQuestions(d.questions);
    setAnswers(new Array(d.questions.length).fill(-1));
  }
  async function submitQuiz() {
    if (answers.some((a) => a < 0)) return setQuizError("Answer every question.");
    setQuizError("");
    const { data } = await postJson<QuizResult>("/api/quiz", { lessonId: activeId, answers });
    if (!data.ok) return setQuizError(data.error ?? "Could not grade quiz.");
    setQuizResult(data as QuizResult);
    if (data.passed) await refresh();
  }

  const nextLesson = state.lessons[state.lessons.findIndex((l) => l.id === activeId) + 1];

  if (state.status !== "in_progress" && !state.reviewer) {
    return (
      <>
        <h1>Course complete</h1>
        <div className="card">
          <p>{name}, you completed all 8 lessons and quizzes ({fmt(state.totalSeconds)} of required time).</p>
          <p>Certificate number: <strong>{state.certificateNumber}</strong></p>
          <p><a className="btn" href={`/api/certificate/${state.enrollmentId}`} target="_blank" rel="noreferrer">{approved ? "Download certificate (PDF)" : "Download SAMPLE certificate (PDF)"}</a></p>
          {!approved && <p className="notice">Pending TDLR Approval: this certificate is a watermarked SAMPLE and is not valid for CE credit.</p>}
          <p className="muted">Keep a copy of your certificate for at least 1 year.</p>
        </div>
      </>
    );
  }

  return (
    <>
      <h1>Your course</h1>
      {state.reviewer && (
        <div className="notice" role="status">
          <strong>Reviewer fast-inspect mode.</strong> All 8 lessons are unlocked for TDLR content evaluation. Timers and quizzes still work so you can see them, but no certificate is issued for this account.
        </div>
      )}
      <p className="muted">Overall: {fmt(state.totalSeconds)} of {fmt(state.requiredTotal)} ({totalPct}%). Time only counts while this tab is visible. Every lesson needs its full time and a passed quiz.</p>
      <div className="bar"><div style={{ width: `${totalPct}%` }} /></div>
      <div className="player">
        <aside>
          <ul className="lessons">
            {state.lessons.map((l) => (
              <li key={l.id}>
                <button className={l.id === activeId ? "active" : ""} disabled={!l.unlocked} onClick={() => setActiveId(l.id)}>
                  <strong>{l.id}</strong> {l.title}<br />
                  <span className="muted">{l.completed ? "Complete" : !l.unlocked ? "Locked" : l.timeMet ? "Quiz needed" : `${fmt(l.accumulatedSeconds)} / ${fmt(l.requiredSeconds)}`}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <section className="card" style={{ margin: 0 }}>
          <span className="draft">{active.reviewStatus}</span>
          <h2 style={{ marginTop: 8 }}>{active.id} {active.title}</h2>
          <div className="bar"><div style={{ width: `${pct}%` }} /></div>
          <p className="muted" aria-live="polite">
            {fmt(shown)} / {fmt(active.requiredSeconds)}{" "}
            {active.timeMet ? "(time requirement met)" : running ? (visible ? "(timer running)" : "(paused: tab hidden)") : ""}
          </p>
          {note && <p className="err">{note}</p>}
          {!visible && running && <p className="err">Timer paused. Return to this tab to continue.</p>}
          {lesson ? <Markdown source={lesson.body_markdown} /> : <p>Loading lesson...</p>}

          <h3>Review quiz</h3>
          {active.completed && <p className="okmsg">Lesson complete.</p>}
          {!questions && (
            <>
              {!active.timeMet && !state.reviewer && <p className="muted">The quiz unlocks when you have spent the full {fmt(active.requiredSeconds)} in this lesson.</p>}
              <button className="btn" disabled={!active.timeMet && !state.reviewer} onClick={openQuiz}>{active.quizPassed ? "Retake quiz" : "Take quiz"}</button>
            </>
          )}
          {quizError && <p className="err" role="alert">{quizError}</p>}
          {questions && (
            <div>
              <span className="draft">DRAFT - PENDING SME REVIEW</span>
              {questions.map((q, qi) => (
                <div className="q" key={q.id}>
                  <strong>{qi + 1}. {q.prompt}</strong>
                  {q.options.map((o, oi) => (
                    <label key={oi}>
                      <input type="radio" name={q.id} checked={answers[qi] === oi} onChange={() => setAnswers(answers.map((a, i) => (i === qi ? oi : a)))} />
                      <span>{o}</span>
                    </label>
                  ))}
                  {quizResult && <div className={quizResult.results[qi].correct ? "okmsg" : "err"}>{quizResult.results[qi].correct ? "Correct. " + (quizResult.results[qi].explanation ?? "") : "Not correct."}</div>}
                </div>
              ))}
              {!quizResult?.passed && <button className="btn" onClick={submitQuiz}>Submit answers</button>}
              {quizResult && (
                <p className={quizResult.passed ? "okmsg" : "err"}>
                  {quizResult.correct} of {quizResult.total} correct. {quizResult.passed ? "Passed." : "You need at least 2 of 3. Review the lesson and try again."}
                </p>
              )}
              {quizResult?.passed && nextLesson && (
                <button className="btn secondary" onClick={() => { const n = nextLesson; void refresh().then(() => setActiveId(n.id)); }}>Next lesson</button>
              )}
              {quizResult?.passed && !nextLesson && <p className="okmsg">That was the last lesson. <a href="/course">Reload</a> to see your certificate.</p>}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
