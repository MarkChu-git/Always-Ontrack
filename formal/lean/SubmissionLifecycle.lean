/-!
# Submission attempt lifecycle

Model of `transitionSubmissionAttempt` in `src/lib/submission-lifecycle.ts`.
`step` returns `none` where the TypeScript throws.

Invariants proved here (catalogue ids in `formal/INVARIANTS.md`):

* L-01 an attempt is dispatched at most once: after `upload_started` no
  sequence of events dispatches it again;
* L-02 `cancelled`, `failed`, `unknown` and `succeeded` are final; in
  particular an upload whose outcome is unknown is never retried;
* L-03 `succeeded` is reached only through `accepted`, i.e. only after the
  server accepted the upload and the submission was then observed.
-/
namespace SubmissionLifecycle

inductive State where
  | prepared | uploading | accepted | succeeded | failed | unknown | cancelled
  deriving DecidableEq, Repr

inductive Event where
  | uploadStarted | uploadAccepted | submissionObserved | uploadRejected
  | uploadOutcomeUnknown | cancel
  deriving DecidableEq, Repr

open State Event

def step : State → Event → Option State
  | prepared, cancel => some cancelled
  | prepared, uploadStarted => some uploading
  | accepted, submissionObserved => some succeeded
  | uploading, uploadAccepted => some accepted
  | uploading, uploadRejected => some failed
  | uploading, uploadOutcomeUnknown => some unknown
  | _, _ => none

/-- Apply events in order; `none` as soon as one is refused. -/
def run : State → List Event → Option State
  | s, [] => some s
  | s, e :: es => (step s e).bind (fun s' => run s' es)

def Final (s : State) : Prop := ∀ e, step s e = none

/-- L-02 -/
theorem final_states :
    Final cancelled ∧ Final failed ∧ Final unknown ∧ Final succeeded := by
  refine ⟨?_, ?_, ?_, ?_⟩ <;> intro e <;> cases e <;> rfl

/-- L-02, the case that matters: an unknown outcome accepts no further event. -/
theorem unknown_is_never_retried (es : List Event) (t : State) :
    run unknown es = some t → es = [] := by
  cases es with
  | nil => intro _; rfl
  | cons e es => cases e <;> simp [run, step]

theorem no_step_returns_to_prepared {s t : State} {e : Event} :
    step s e = some t → t ≠ prepared := by
  cases s <;> cases e <;> simp [step] <;> intro h <;> subst h <;> decide

theorem dispatch_needs_prepared {s t : State} :
    step s uploadStarted = some t → s = prepared := by
  cases s <;> simp [step]

/-- L-01 -/
theorem dispatched_at_most_once :
    ∀ (es : List Event) (s t : State),
      s ≠ prepared → run s es = some t → uploadStarted ∉ es := by
  intro es
  induction es with
  | nil => intro s t _ _; simp
  | cons e es ih =>
    intro s t hs hrun
    simp only [run] at hrun
    cases hstep : step s e with
    | none => simp [hstep] at hrun
    | some s' =>
      simp [hstep] at hrun
      have hne : e ≠ uploadStarted := by
        intro he
        subst he
        exact hs (dispatch_needs_prepared hstep)
      have hrest := ih s' t (no_step_returns_to_prepared hstep) hrun
      simp only [List.mem_cons, not_or]
      exact ⟨fun h => hne h.symm, hrest⟩

/-- L-01 restated from the start: one dispatch, then never again. -/
theorem one_dispatch_per_attempt (es : List Event) (t : State) :
    run prepared (uploadStarted :: es) = some t → uploadStarted ∉ es := by
  intro h
  exact dispatched_at_most_once es uploading t (by decide) (by simpa [run, step] using h)

/-- L-03 -/
theorem succeeded_only_after_accepted {s : State} {e : Event} :
    step s e = some succeeded → s = accepted ∧ e = submissionObserved := by
  cases s <;> cases e <;> simp [step]

end SubmissionLifecycle
